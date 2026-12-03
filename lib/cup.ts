// lib/cup.ts
// オーナーズカップ：現実の1週間に1回、リーグのみんなが自分の馬を1頭ずつ出す友だち対抗戦。
// 毎週月曜 0:00（日本時間）発走。登録はその前の1週間で、締切までは何度でも変えられる。
// 結果は「発走時刻から作った乱数」と「Firestore に保存された登録（登録時点の馬の状態）」だけで決まるので、
// 誰の端末で計算しても同じになる。最初に開いた人が結果を保存し（あとから書き換え不可）、ほかの人はそれを読む。
// 通信はしない（lib/cup-online.ts が Firebase とやりとりする）。
import { formatYen, LOAN_REPAY_RATE } from './economy';
import { isFoal, makeHorse, prizeFor, strength, type Entry, type Game, type Horse, type Result, type Silks } from './game';
import { apprentice, automaticJockey, jockeyOf } from './jockeys';
import { frameOf, makeOdds } from './odds';
import { goingFrom, goingNames, simulateRace, type Going, type RaceModel } from './race-engine';
import type { Race } from './races';
import { seeded, shuffle } from './random';
import { cpuNames } from './roster';
import { noteNames } from './names';
import { plausibleHorse } from './sanity';

export const CUP_TITLE = 'オーナーズカップ';
/** 東京・芝2400m。1着10億円（有馬記念の1着5億円の2倍）。2〜5着は通常のレースと同じ割合 */
export const CUP_RACE: Race = { week: 0, title: CUP_TITLE, venue: '東京', distance: 2400, surface: '芝', level: 8, prize: 1_000_000_000 };
/**
 * コースは毎週かわる（v16.23）：実際のJRAの大レースの舞台を順番に回る。発走時刻（週の番号）だけで決まるので、
 * 誰の端末でも同じコースで計算される。2026年11月30日（月）の回が最初の 東京 芝2400m（それまでと同じ）。
 */
export const CUP_COURSES: { venue: string; surface: Race['surface']; distance: number; model: string }[] = [
  { venue: '東京', surface: '芝', distance: 2400, model: 'ジャパンカップ' },
  { venue: '中山', surface: '芝', distance: 2500, model: '有馬記念' },
  { venue: '京都', surface: '芝', distance: 3200, model: '天皇賞（春）' },
  { venue: '阪神', surface: '芝', distance: 1600, model: '阪神ジュベナイルフィリーズ' },
  { venue: '東京', surface: 'ダート', distance: 1600, model: 'フェブラリーステークス' },
  { venue: '阪神', surface: '芝', distance: 2200, model: '宝塚記念' },
  { venue: '中山', surface: '芝', distance: 1200, model: 'スプリンターズステークス' },
  { venue: '東京', surface: '芝', distance: 2000, model: '天皇賞（秋）' },
  { venue: '中京', surface: 'ダート', distance: 1800, model: 'チャンピオンズカップ' },
  { venue: '京都', surface: '芝', distance: 3000, model: '菊花賞' },
  { venue: '東京', surface: '芝', distance: 1600, model: '安田記念' },
  { venue: '中山', surface: '芝', distance: 2000, model: '皐月賞' },
];
/** 2026-11-30 0:00 JST の回の週番号（ここを1つ目のコースにする） */
const CUP_FIRST_WEEK = 2969;
/** その回のコース（レースの条件）。賞金・格は CUP_RACE と同じ */
export function cupRace(raceAt: number): Race & { model: string } {
  const week = Math.round((raceAt - CUP_OFFSET) / WEEK_MS);
  const n = CUP_COURSES.length;
  const c = CUP_COURSES[(((week - CUP_FIRST_WEEK) % n) + n) % n];
  return { ...CUP_RACE, venue: c.venue, surface: c.surface, distance: c.distance, model: c.model };
}
/** 「東京 芝2400m」 */
export const cupCourseLabel = (raceAt: number) => { const r = cupRace(raceAt); return r.venue + ' ' + r.surface + r.distance + 'm'; };
/** model 2 の回の馬場の表示（古い回は空） */
export const cupGoingLabel = (raceAt: number) => (cupModel(raceAt) === 2 ? '馬場 ' + goingNames[cupGoing(raceAt)] : '');
/** フルゲート（frameOf が16頭まで） */
export const CUP_GATE = 16;
/** 2026-11-30 の回まで：登録が少ないときは、ほかの厩舎の馬（CPU）でこの頭数まで埋めていた（過去の回の中継を作り直すためだけに残す） */
export const CUP_MIN_FIELD = 12;
/**
 * 2026-12-07 0:00 JST の回から、登録した馬だけで走る（1頭でも開催。v16.26）。
 * これより前の回は CPU で12頭まで埋める（保存済みの結果・中継をそのまま再現するため）。
 * この回からの結果は Firestore に v=2・size（＝出走した持ち主の数）を付けて保存し、ルールが size == uids の数を確かめる
 * （古い版の端末が CPU 入りの結果を先に保存してしまうのを防ぐ）。
 */
export const CUP_ENTRANTS_ONLY_FROM = 1_796_569_200_000;
export const cupFillsCpu = (raceAt: number) => raceAt < CUP_ENTRANTS_ONLY_FROM;
/**
 * 2026-12-14 の回からは新しいレース計算（model 2：適性・馬場・調子をしっかり反映）で走る。結果の文書は v=3。
 * それより前の回は誰の端末でも古い計算（model 1）で再計算する（中継・着順が変わらないように）。
 */
export const CUP_MODEL2_FROM = 1_797_174_000_000;
export const cupModel = (raceAt: number): RaceModel => (raceAt >= CUP_MODEL2_FROM ? 2 : 1);
/** その回の馬場状態（model 2 の回だけ。古い回は良） */
export const cupGoing = (raceAt: number): Going => (cupModel(raceAt) === 2 ? goingFrom(seeded('owners-cup-going:' + raceAt)) : 0);
/** 埋める馬の強さ（G2級。友だちのよく育った馬なら勝てる） */
const CPU_BASE = 430 + 6 * 58;

export const WEEK_MS = 604_800_000;
/** Unix 時刻 0 から最初の「月曜 0:00（日本時間）」までのずれ（1970-01-04 15:00 UTC） */
export const CUP_OFFSET = 313_200_000;
const JST = 9 * 3_600_000;

/** now のあとに来る最初の発走時刻（月曜 0:00 JST）。その1週間前から登録できる */
export const cupRaceAt = (now: number) => Math.floor((now - CUP_OFFSET) / WEEK_MS) * WEEK_MS + CUP_OFFSET + WEEK_MS;
export const isCupRaceAt = (t: unknown): t is number => typeof t === 'number' && Number.isSafeInteger(t) && t > 0 && (t - CUP_OFFSET) % WEEK_MS === 0;
/** すでに発走した回（新しい順に count 回分） */
export const pastCupTimes = (now: number, count: number) => Array.from({ length: count }, (_, i) => cupRaceAt(now) - WEEK_MS * (i + 1));

const DOW = ['日', '月', '火', '水', '木', '金', '土'];
/** 「12月7日（月）」（日本時間） */
export function cupDate(raceAt: number) {
  const d = new Date(raceAt + JST);
  return (d.getUTCMonth() + 1) + '月' + d.getUTCDate() + '日（' + DOW[d.getUTCDay()] + '）';
}
/** 締切までの残り（「2日 3時間」「3時間 12分」「12分 30秒」） */
export function cupCountdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
  if (d) return d + '日 ' + h + '時間';
  if (h) return h + '時間 ' + m + '分';
  return m + '分 ' + (s % 60) + '秒';
}

/** 出られる馬：現役（育成中・引退ではない）でケガをしていない。クラス・年齢は問わない */
export const cupEligible = (h: Horse) => !h.retired && !isFoal(h) && !h.injury;

/** Firestore の leagues/{id}/cups/{raceAt}/entries/{uid}（horse は登録時点の馬の状態） */
export type CupEntry = { userId: string; nickname: string; horse: Horse; jockeyId: string; updatedAt: number };
/** 着順の1頭分（userId がない馬はCPU） */
export type CupRunner = { number: number; userId?: string; nickname?: string; horseId: string; name: string; jockeyId: string };
/** Firestore の leagues/{id}/cups/{raceAt}（結果。最初に開いた人が保存し、書き換え不可） */
export type CupResult = { raceAt: number; uids: string[]; runners: CupRunner[]; times: number[]; margins: string[]; pace: number; size: number };

/** 登録する馬の状態（勝負服は持ち主のものを着せる） */
export function cupSnapshot(horse: Horse, silks: Silks): Horse {
  const { pedigree: _pedigree, ...rest } = horse;
  void _pedigree;
  return { ...rest, appearance: { ...horse.appearance, silks: horse.appearance?.silks ?? silks } };
}

/** 保存された登録を検証して読む（壊れたものは null） */
export function parseCupEntry(userId: string, raw: Record<string, unknown>): CupEntry | null {
  try {
    // 書き換えたデータのありえない能力は届く範囲に収める（誰の端末でも同じ値になるので結果は変わらない）
    const horse = plausibleHorse(typeof raw.horse === 'string' ? JSON.parse(raw.horse) : null, 0);
    if (!horse) return null;
    const nickname = typeof raw.nickname === 'string' && raw.nickname ? raw.nickname.slice(0, 20) : 'ななし';
    noteNames([{ userId, nickname }]);
    const jockeyId = typeof raw.jockeyId === 'string' ? raw.jockeyId : apprentice.id;
    const updatedAt = typeof raw.updatedAt === 'number' ? raw.updatedAt : 0;
    return { userId, nickname, horse, jockeyId, updatedAt };
  } catch {
    return null;
  }
}

const cupId = (userId: string, horseId: string) => 'cup:' + userId + ':' + horseId;
const originalId = (id: string) => id.split(':').slice(2).join(':');

/**
 * 出馬表。登録（持ち主ごとに1頭）を userId 順に並べ、発走時刻の乱数で馬番を決める。
 * 2026-11-30 の回までは、足りない分をCPU馬で CUP_MIN_FIELD 頭まで埋めた（12/7 からは登録した馬だけ）。同じ騎手が2頭に乗ることはない（あとの方は騎手なし）。
 * me を渡すと、その人の馬を「自分の馬」として表示用に印を付ける（結果には影響しない）。
 */
export function cupField(raceAt: number, entries: CupEntry[], me?: string): Entry[] {
  const random = seeded('owners-cup:' + raceAt);
  const race = cupRace(raceAt);
  const sorted = [...entries].sort((a, b) => (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0));
  const picked = shuffle(random, sorted).slice(0, CUP_GATE);
  const size = cupFillsCpu(raceAt) ? Math.max(CUP_MIN_FIELD, picked.length) : picked.length;
  const gates = shuffle(random, Array.from({ length: size }, (_, i) => i + 1));
  const used = new Set<string>();
  const taken = new Set(picked.map(e => e.horse.name));
  const names = shuffle(random, cpuNames.filter(n => !taken.has(n)));
  const runners: Entry[] = picked.map((e, i) => {
    const known = jockeyOf(e.jockeyId).id === e.jockeyId && e.jockeyId !== apprentice.id && !used.has(e.jockeyId);
    if (known) used.add(e.jockeyId);
    const horse = { ...e.horse, id: cupId(e.userId, e.horse.id) };
    const number = gates[i];
    return { number, frame: frameOf(number, size), horse, strength: strength(horse, race, { model: cupModel(raceAt), going: cupGoing(raceAt) }), owned: !!me && e.userId === me, ownerId: e.userId, owner: e.nickname, jockeyId: known ? e.jockeyId : apprentice.id };
  });
  for (let i = picked.length; i < size; i++) {
    const number = gates[i];
    const cpu = makeHorse('cup-' + raceAt + '-' + i, names[i % names.length], 0, CPU_BASE, random);
    cpu.age = 3 + Math.floor(random() * 4);
    // その週のコースに合う適性（東京 芝2400m の週はそれまでと同じ 中距離・芝）
    cpu.apt[race.distance <= 1400 ? 0 : race.distance <= 1800 ? 1 : race.distance <= 2400 ? 2 : 3] = 4 + Math.floor(random() * 4);
    cpu.apt[race.surface === '芝' ? 4 : 5] = 4 + Math.floor(random() * 4);
    cpu.form = 1 + Math.floor(random() * 4);
    cpu.fatigue = Math.floor(random() * 30);
    cpu.level = 8;
    runners.push({ number, frame: frameOf(number, size), horse: cpu, strength: strength(cpu, race, { model: cupModel(raceAt), going: cupGoing(raceAt) }), owned: false, jockeyId: automaticJockey(number) });
  }
  return runners.sort((a, b) => a.number - b.number);
}

const simulate = (raceAt: number, field: Entry[]) => simulateRace(cupRace(raceAt), field, seeded('owners-cup-race:' + raceAt), { model: cupModel(raceAt), going: cupGoing(raceAt) });

/** 結果を計算する（登録が1頭もなければ null＝その週は開催なし） */
export function computeCup(raceAt: number, entries: CupEntry[]): CupResult | null {
  if (!entries.length) return null;
  const field = cupField(raceAt, entries);
  const sim = simulate(raceAt, field);
  const runners = sim.finish.map(n => field.find(e => e.number === n)!).map(e => ({
    number: e.number, horseId: e.ownerId ? originalId(e.horse.id) : e.horse.id, name: e.horse.name, jockeyId: e.jockeyId ?? apprentice.id,
    ...(e.ownerId ? { userId: e.ownerId, nickname: e.owner ?? 'ななし' } : {}),
  }));
  return { raceAt, uids: [...new Set(runners.flatMap(r => (r.userId ? [r.userId] : [])))].sort(), runners, times: sim.times, margins: sim.margins, pace: sim.pace, size: field.length };
}

/** 保存された結果を検証して読む */
export function parseCupResult(raw: Record<string, unknown>): CupResult | null {
  try {
    if (!isCupRaceAt(raw.raceAt) || typeof raw.order !== 'string') return null;
    const v = JSON.parse(raw.order) as Partial<CupResult>;
    if (!Array.isArray(v.runners) || !v.runners.length) return null;
    // 12/7 の回からは CPU 馬の入った結果は無効（古い版の端末が計算したもの）
    if (!cupFillsCpu(raw.raceAt) && v.runners.some(r => !r || typeof r.userId !== 'string')) return null;
    // 12/14 の回からは新しい計算（v=3）の結果だけ有効（古い版の端末が古い計算で書いたものは無視）
    if (cupModel(raw.raceAt) === 2 && raw.v !== 3) return null;
    const runners: CupRunner[] = v.runners.filter(r => r && typeof r.number === 'number' && typeof r.name === 'string').map(r => ({
      number: r.number, horseId: String(r.horseId ?? ''), name: r.name, jockeyId: String(r.jockeyId ?? apprentice.id),
      ...(typeof r.userId === 'string' ? { userId: r.userId, nickname: String(r.nickname ?? 'ななし') } : {}),
    }));
    const nums = (x: unknown) => (Array.isArray(x) ? x.map(Number).filter(Number.isFinite) : []);
    noteNames(runners);
    return {
      raceAt: raw.raceAt, uids: [...new Set(runners.flatMap(r => (r.userId ? [r.userId] : [])))].sort(), runners,
      times: nums(v.times), margins: Array.isArray(v.margins) ? v.margins.map(String) : [], pace: Number(v.pace) || 0, size: Number(v.size) || runners.length,
    };
  } catch {
    return null;
  }
}
/** Firestore に書く形 */
export const cupResultDoc = (r: CupResult) => ({
  raceAt: r.raceAt, uids: r.uids, order: JSON.stringify({ runners: r.runners, times: r.times, margins: r.margins, pace: r.pace, size: r.size }),
  ...(cupFillsCpu(r.raceAt) ? {} : { v: cupModel(r.raceAt) === 2 ? 3 : 2, size: r.size }),
});

/**
 * 中継で見るための Result。登録から計算し直し、保存された着順と同じときだけ返す
 * （端末の違いで計算がずれたら、中継は出さず着順の表だけにする）。
 */
export function cupReplay(result: CupResult, entries: CupEntry[], me?: string): Result | null {
  const field = cupField(result.raceAt, entries, me);
  if (field.length !== result.size) return null;
  const sim = simulate(result.raceAt, field);
  if (sim.finish.join() !== result.runners.map(r => r.number).join()) return null;
  const order = sim.finish.map(n => field.find(e => e.number === n)!);
  const model = cupModel(result.raceAt);
  const odds = makeOdds(field, [], model === 2 ? { race: cupRace(result.raceAt), going: cupGoing(result.raceAt), model: 2 } : undefined);
  const mine = order.findIndex(e => e.owned);
  return {
    key: 'cup:' + result.raceAt, race: cupRace(result.raceAt), order, payouts: [], tickets: [], prize: mine >= 0 ? prizeFor(CUP_RACE, mine) : 0,
    times: sim.times, finishTimes: sim.finishTimes, margins: sim.margins, timeline: sim.timeline, pace: sim.pace, notes: sim.notes,
    winOdds: field.map(e => odds(0, [e.number])),
    ...(model === 2 ? { model: 2 as const, going: cupGoing(result.raceAt) } : {}),
  };
}

export type CupSettlement = { raceAt: number; rank: number; prize: number; fee: number; name: string; size: number };
const PAID_KEEP = 120;

/**
 * 結果の賞金を受け取る。精算した回は game.cupPaid に記録するので、何度呼んでも1回分しか入らない
 * （何週も開かなかった人は、開いたときにまとめて入る）。騎乗料はここで引く。馬を売った・引退した後でも賞金は持ち主に入る。
 */
export function settleCup(game: Game, results: CupResult[], userId: string): { game: Game; settled: CupSettlement[] } {
  const paidList = game.cupPaid ?? [];
  const paid = new Set(paidList);
  const oldest = paidList.length >= PAID_KEEP ? Math.min(...paidList) : 0;
  let { points, prize: total, debt = 0 } = game;
  let horses = game.horses;
  const settled: CupSettlement[] = [];
  const report: string[] = [];
  for (const r of [...results].sort((a, b) => a.raceAt - b.raceAt)) {
    if (paid.has(r.raceAt) || r.raceAt <= oldest) continue;
    const rank = r.runners.findIndex(x => x.userId === userId);
    if (rank < 0) continue;
    const runner = r.runners[rank];
    const prize = prizeFor(CUP_RACE, rank);
    const fee = jockeyOf(runner.jockeyId).fee;
    const repayment = Math.min(debt, Math.floor(prize * LOAN_REPAY_RATE));
    debt -= repayment;
    points = Math.max(0, points - fee) + prize - repayment;
    total += prize;
    if (prize) horses = horses.map(h => (h.id === runner.horseId ? { ...h, earnings: (h.earnings ?? 0) + prize } : h));
    paid.add(r.raceAt);
    settled.push({ raceAt: r.raceAt, rank: rank + 1, prize, fee, name: runner.name, size: r.size });
    report.unshift(CUP_TITLE + ' ' + cupDate(r.raceAt) + '｜' + runner.name + ' ' + (rank + 1) + '着（' + r.size + '頭）'
      + (prize ? ' 賞金 ' + formatYen(prize) : '') + (fee ? ' · 騎乗料 -' + formatYen(fee) : '') + (repayment ? ' · 借入返済 -' + formatYen(repayment) : ''));
  }
  if (!settled.length) return { game, settled };
  const cupPaid = [...paid].sort((a, b) => b - a).slice(0, PAID_KEEP);
  return {
    game: { ...game, points, prize: total, horses, cupPaid, ...(game.debt !== undefined || debt ? { debt } : {}), report: [...report, ...game.report] },
    settled,
  };
}
