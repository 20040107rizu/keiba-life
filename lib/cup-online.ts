// lib/cup-online.ts
// オーナーズカップの通信部分（Firestore）。計算は lib/cup.ts
//   leagues/{id}/cups/{発走時刻ms}                … 結果（最初に開いた人が保存。書き換え不可）
//   leagues/{id}/cups/{発走時刻ms}/entries/{uid}  … 登録（登録時点の馬の状態。締切まで本人が書き換え可）
//   leagues/{id}/cups/{発走時刻ms}/jockeys/{騎手} … 騎手の予約（1人の騎手は1頭だけ）
// 締切（発走時刻）はルールがサーバーの時刻で守る。端末の時計がずれていても、締切後の登録や締切前の結果は書けない。
import { computeCup, cupResultDoc, isCupRaceAt, parseCupEntry, parseCupResult, pastCupTimes, type CupEntry, type CupResult } from './cup';
import type { Horse } from './game';
import { apprentice } from './jockeys';
import { leagueSession } from './online';

// ───────── サーバーの時刻 ─────────
let offset = 0;
/** 公開サイトの Date ヘッダーで端末の時計のずれを測る（1秒単位）。失敗したら端末の時計のまま */
export async function syncServerClock() {
  try {
    const start = Date.now();
    const res = await fetch('/version.json?clock=' + start, { cache: 'no-store' });
    const end = Date.now();
    const date = Date.parse(res.headers.get('date') ?? '');
    if (Number.isFinite(date)) offset = Math.abs(date + 500 - (start + end) / 2) > 2000 ? date + 500 - (start + end) / 2 : 0;
  } catch { /* オフライン */ }
  return offset;
}
export const serverNow = () => Date.now() + offset;

type Session = NonNullable<Awaited<ReturnType<typeof leagueSession>>>;
const cupDoc = (s: Session, raceAt: number) => s.fs.doc(s.db, 'leagues', s.leagueId, 'cups', String(raceAt));
const millis = (v: unknown) => (v && typeof (v as { toMillis?: unknown }).toMillis === 'function' ? (v as { toMillis: () => number }).toMillis() : typeof v === 'number' ? v : 0);

export type CupWeek = { raceAt: number; entries: CupEntry[]; jockeys: Record<string, string>; result: CupResult | null };

async function readEntries(s: Session, raceAt: number, server = false) {
  const ref = s.fs.collection(cupDoc(s, raceAt), 'entries');
  const snap = server ? await s.fs.getDocsFromServer(ref) : await s.fs.getDocs(ref);
  return snap.docs.map(d => parseCupEntry(d.id, { ...d.data(), updatedAt: millis(d.data().updatedAt) })).filter((e): e is CupEntry => !!e);
}

/** その回の登録・騎手の予約・結果 */
export async function loadCupWeek(raceAt: number): Promise<CupWeek | null> {
  const s = await leagueSession();
  if (!s || !isCupRaceAt(raceAt)) return null;
  const [result, entries, jockeys] = await Promise.all([
    s.fs.getDoc(cupDoc(s, raceAt)),
    readEntries(s, raceAt),
    s.fs.getDocs(s.fs.collection(cupDoc(s, raceAt), 'jockeys')),
  ]);
  return {
    raceAt, entries,
    jockeys: Object.fromEntries(jockeys.docs.map(d => [d.id, String(d.data().uid ?? '')])),
    result: result.exists() ? parseCupResult(result.data()) : null,
  };
}

/** 出走登録・変更（騎手を替えたら前の騎手の予約は外す）。締切後や騎手が埋まっていたらエラー */
export async function saveCupEntry(raceAt: number, horse: Horse, jockeyId: string) {
  const s = await leagueSession();
  if (!s) throw new Error('設定から名前を登録すると参加できます。');
  const entryRef = s.fs.doc(cupDoc(s, raceAt), 'entries', s.userId);
  const lockRef = (id: string) => s.fs.doc(cupDoc(s, raceAt), 'jockeys', id);
  const [current, lock] = await Promise.all([
    s.fs.getDocFromServer(entryRef),
    jockeyId === apprentice.id ? Promise.resolve(null) : s.fs.getDocFromServer(lockRef(jockeyId)),
  ]);
  if (lock?.exists() && lock.data().uid !== s.userId) throw new Error('その騎手は、ほかの人の馬に乗ることが決まりました。');
  const batch = s.fs.writeBatch(s.db);
  const before = current.exists() ? String(current.data().jockeyId ?? '') : '';
  if (before && before !== jockeyId && before !== apprentice.id) batch.delete(lockRef(before));
  if (jockeyId !== apprentice.id && !lock?.exists()) batch.set(lockRef(jockeyId), { uid: s.userId });
  batch.set(entryRef, { nickname: s.nickname, horseId: horse.id, horse: JSON.stringify(horse), jockeyId, updatedAt: s.fs.serverTimestamp() });
  try {
    await batch.commit();
  } catch {
    throw new Error('登録できませんでした。締切を過ぎたか、通信できませんでした。');
  }
}

/** 登録を取り消す（騎手の予約も外す） */
export async function withdrawCupEntry(raceAt: number) {
  const s = await leagueSession();
  if (!s) return;
  const entryRef = s.fs.doc(cupDoc(s, raceAt), 'entries', s.userId);
  const current = await s.fs.getDocFromServer(entryRef);
  if (!current.exists()) return;
  const batch = s.fs.writeBatch(s.db);
  const jockeyId = String(current.data().jockeyId ?? '');
  if (jockeyId && jockeyId !== apprentice.id) batch.delete(s.fs.doc(cupDoc(s, raceAt), 'jockeys', jockeyId));
  batch.delete(entryRef);
  try {
    await batch.commit();
  } catch {
    throw new Error('取り消せませんでした。締切を過ぎたか、通信できませんでした。');
  }
}

/** 締切までは、登録した馬の最新の状態を反映する（変わっていなければ書かない）。締切後は書けない */
export async function refreshCupEntry(raceAt: number, latest: Horse, previous: CupEntry) {
  const s = await leagueSession();
  if (!s) return false;
  const text = JSON.stringify(latest);
  if (JSON.stringify(previous.horse) === text) return false;
  await s.fs.setDoc(s.fs.doc(cupDoc(s, raceAt), 'entries', s.userId), { nickname: s.nickname, horseId: latest.id, horse: text, jockeyId: previous.jockeyId, updatedAt: s.fs.serverTimestamp() });
  return true;
}

/**
 * 発走後の回の結果を用意する。保存済みならそれを読み、なければ登録から計算して保存する
 * （同時に2人が保存しようとしても、2人目は書き換えできないので、保存された方を読み直す）。
 * final=true は「もう変わらない」（結果がある、または登録が無いまま締切を過ぎた）。
 */
export async function ensureCupResult(raceAt: number): Promise<{ result: CupResult | null; final: boolean }> {
  const s = await leagueSession();
  if (!s) return { result: null, final: false };
  const ref = cupDoc(s, raceAt);
  const saved = await s.fs.getDocFromServer(ref);
  if (saved.exists()) return { result: parseCupResult(saved.data()), final: true };
  if (serverNow() < raceAt + 5000) return { result: null, final: false };
  const entries = await readEntries(s, raceAt, true);
  const computed = computeCup(raceAt, entries);
  if (!computed) return { result: null, final: serverNow() > raceAt + 600_000 };
  try {
    await s.fs.setDoc(ref, { ...cupResultDoc(computed), createdBy: s.userId, createdAt: s.fs.serverTimestamp() });
    return { result: computed, final: true };
  } catch {
    const again = await s.fs.getDocFromServer(ref).catch(() => null);
    return again?.exists() ? { result: parseCupResult(again.data()), final: true } : { result: null, final: false };
  }
}

/** 自分が出た回の結果（新しい順） */
export async function fetchMyCupResults(): Promise<CupResult[]> {
  const s = await leagueSession();
  if (!s) return [];
  const q = s.fs.query(s.fs.collection(s.db, 'leagues', s.leagueId, 'cups'), s.fs.where('uids', 'array-contains', s.userId), s.fs.limit(60));
  const snap = await s.fs.getDocs(q);
  return snap.docs.map(d => parseCupResult(d.data())).filter((r): r is CupResult => !!r).sort((a, b) => b.raceAt - a.raceAt);
}

/**
 * 開いたときの追いつき：直近8回で、まだ結果のない回を用意し、自分が出た回の結果を返す。
 * 何週も開かなかった人の分も、ほかの人が開いた時点で結果ができていて、ここでまとめて読める。
 */
export async function catchUpCups(entered: number[] = []): Promise<{ mine: CupResult[]; latest: CupResult | null }> {
  const s = await leagueSession();
  if (!s) return { mine: [], latest: null };
  await syncServerClock();
  const key = 'keiba-ui:cup-done:' + s.leagueId;
  let done: number[] = [];
  try { done = JSON.parse(localStorage.getItem(key) ?? '[]') as number[]; } catch { done = []; }
  const now = serverNow();
  const times = [...new Set([...pastCupTimes(now, 8), ...entered.filter(t => isCupRaceAt(t) && t <= now)])].sort((a, b) => b - a);
  let latest: CupResult | null = null;
  for (const t of times) {
    if (done.includes(t) && t !== times[0]) continue;
    const got = await ensureCupResult(t).catch(() => ({ result: null, final: false }));
    if (got.final && !done.includes(t)) done.push(t);
    if (t === times[0]) latest = got.result;
  }
  try { localStorage.setItem(key, JSON.stringify(done.sort((a, b) => b - a).slice(0, 40))); } catch { /* 容量不足 */ }
  return { mine: await fetchMyCupResults(), latest };
}
