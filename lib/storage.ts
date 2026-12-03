import { legacyHorseName, legacyJockey } from './legacy-roster';
import { DEFAULT_STABLE_CAP, MAX_STABLE_CAP, YEN_PER_POINT, formatYen } from './economy';
// lib/storage.ts
// セーブ処理：バージョン付きで保存し、古いデータは順番に移行する。
// 保存先は GameStorage の実装を差し替えるだけで変えられる（将来は Supabase 版を作って setGameStorage）。
import { OLD_DEEP_POTENTIAL, SPECIAL_PICKUPS, itemOf } from './gacha';
import { HORSE_AGE_WEEKS, initialGame, makeMarket, premiumMenus, strength, trainingKinds, type TrainingLog, type Card, type Entry, type Game, type Horse, type HorseAppearance, type PedigreeNode, type Pregnancy, type Result, type Ticket } from './game';
import { races } from './races';

export const SAVE_VERSION = 6;
export type SaveData = { version: number; savedAt: string; game: Game };

export interface GameStorage {
  load(): Promise<Game>;
  save(game: Game): Promise<void>;
}

// ───────── 移行処理 ─────────
type Data = Record<string, unknown>;
const isObject = (x: unknown): x is Data => typeof x === 'object' && x !== null && !Array.isArray(x);
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const num = (x: unknown, fallback: number) => (typeof x === 'number' && Number.isFinite(x) ? x : fallback);
const str = (x: unknown, fallback: string) => (typeof x === 'string' ? x : fallback);
const nums = (x: unknown, length: number, fallback: number) => Array.from({ length }, (_, i) => num(list(x)[i], fallback));

/** v1 → v2：能力に「瞬発力」を追加（4番目）、成長限界・成長型・出走数・獲得賞金、結果のタイム・展開などを追加 */
function v1HorseToV2(raw: unknown): unknown {
  if (!isObject(raw)) return raw;
  const values = list(raw.values);
  if (values.length === 5) {
    const [speed, stamina, power, guts, wits] = values.map(v => num(v, 500));
    return { ...raw, values: [speed, stamina, power, Math.round((speed + power) / 2), guts, wits] };
  }
  return raw;
}
function v1ToV2(data: Data): Data {
  const fixEntry = (e: unknown) => (isObject(e) ? { ...e, horse: v1HorseToV2(e.horse), frame: num(e.frame, num(e.number, 1)) } : e);
  const cards = isObject(data.cards)
    ? Object.fromEntries(Object.entries(data.cards).map(([k, c]) => [k, isObject(c) ? { ...c, entries: list(c.entries).map(fixEntry) } : c]))
    : {};
  return {
    ...data,
    horses: list(data.horses).map(v1HorseToV2),
    market: [],
    cards,
    history: list(data.history).map(r => (isObject(r) ? { ...r, order: list(r.order).map(fixEntry) } : r)),
  };
}

const moneyKeys = new Set(['points', 'prize', 'spent', 'returned', 'earnings', 'stake', 'payout', 'payouts', 'bestPayout']);
function convertMoney(value: unknown, money = false): unknown {
  if (Array.isArray(value)) return value.map(item => convertMoney(item, money));
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, convertMoney(item, moneyKeys.has(key))]));
  return money && typeof value === 'number' ? value * YEN_PER_POINT : value;
}
function v3ToV4(data: Data): Data {
  return {
    ...(convertMoney(data) as Data),
    stableCap: DEFAULT_STABLE_CAP,
    tutorialDone: false,
    report: list(data.report).map(line => str(line, '').replace(/([\d,]+)\s*pt\b/g, (_, amount: string) => formatYen(Number(amount.replaceAll(',', '')) * YEN_PER_POINT))),
  };
}

function v4ToV5(data: Data): Data {
  const names = new Map<string, string>();
  for (const h of list(data.horses).filter(isObject)) {
    if (typeof h.id !== 'string' || typeof h.name !== 'string') continue;
    names.set(h.id, h.customName === true ? h.name : legacyHorseName(h.id, h.name, num(h.rarity, 0)));
  }
  function visit(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(visit);
    if (!isObject(value)) return value;
    const out = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, visit(item)]));
    if (typeof value.jockeyId === 'string') out.jockeyId = legacyJockey(value.jockeyId);
    if (value.customName !== true && typeof value.id === 'string' && typeof value.name === 'string') {
      out.name = names.get(value.id) ?? legacyHorseName(value.id, value.name, num(value.rarity, 0));
    }
    for (const side of ['sire', 'dam']) {
      const id = value[side + 'Id'], name = value[side + 'Name'];
      if (typeof id === 'string' && typeof name === 'string') out[side + 'Name'] = names.get(id) ?? legacyHorseName(id, name);
    }
    return out;
  }
  return { ...(visit(data) as Data), tutorialDone: true };
}

/** キー＝移行元のバージョン。新しい形式を追加したらここに1つ足す */
const migrations: Record<number, (data: Data) => Data> = {
  1: v1ToV2,
  /** v2 → v3：配合（血統・仔馬・受胎）を追加。新しい項目はすべて省略可能なので、受胎リストだけ用意する */
  3: v3ToV4,
  4: v4ToV5,
  5: data => ({ ...data, soldHorses: [], tutorialDone: true }),
  2: data => ({ ...data, pregnancies: list(data.pregnancies) }),
};

function sanitizeNode(raw: unknown, depth = 0): PedigreeNode | undefined {
  if (!isObject(raw) || depth > 4) return undefined;
  const result: PedigreeNode = { id: str(raw.id, 'unknown'), name: str(raw.name, '不明') };
  const sire = sanitizeNode(raw.sire, depth + 1);
  const dam = sanitizeNode(raw.dam, depth + 1);
  if (sire) result.sire = sire;
  if (dam) result.dam = dam;
  return result;
}

function sanitizeAppearance(raw: unknown): HorseAppearance | undefined {
  if (!isObject(raw)) return undefined;
  const appearance: HorseAppearance = {};
  const color = (value: unknown): value is string => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
  if (typeof raw.coat === 'number' && Number.isInteger(raw.coat) && raw.coat >= 0 && raw.coat < 6) appearance.coat = raw.coat;
  if (typeof raw.blaze === 'number' && Number.isInteger(raw.blaze) && raw.blaze >= 0 && raw.blaze < 4) appearance.blaze = raw.blaze;
  if (raw.hood === '' || color(raw.hood)) appearance.hood = raw.hood;
  if (isObject(raw.silks)) {
    const { pattern, body, sleeve, cap } = raw.silks;
    if (typeof pattern === 'number' && Number.isInteger(pattern) && pattern >= 0 && pattern < 6 && color(body) && color(sleeve) && color(cap)) {
      appearance.silks = { pattern, body, sleeve, cap };
    }
  }
  return Object.keys(appearance).length ? appearance : undefined;
}

/** 壊れたセーブ対策の目安（ゲームの上限ではない） */
const STAT_SANITY = 9999;
export function sanitizeHorse(raw: unknown, index: number): Horse | null {
  if (!isObject(raw)) return null;
  const rarityValue = num(raw.rarity, 0);
  const values = nums(raw.values, 6, 500).map(v => Math.max(0, Math.min(STAT_SANITY, Math.round(v))));
  const ceiling = [900, 1000, 1100][rarityValue] ?? 900;
  const stored = list(raw.potential).length === 6 ? nums(raw.potential, 6, ceiling).map(v => Math.min(STAT_SANITY, v)) : values.map(v => Math.max(v + 150, ceiling));
  // 上限1200のころのディープ（決まった成長限界のまま）は今の成長限界へ
  const potential = raw.name === 'ディープインパクト' && stored.every((v, i) => v === OLD_DEEP_POTENTIAL[i]) ? [...SPECIAL_PICKUPS['ディープインパクト'].potential] : stored;
  const appearance = sanitizeAppearance(raw.appearance);
  return {
    ...(appearance ? { appearance } : {}),
    id: str(raw.id, 'horse-' + index),
    ...(typeof raw.ageDue === 'number' ? { ageDue: raw.ageDue } : {}),
    ...(isObject(raw.royal) && typeof raw.royal.season === 'number' && typeof raw.royal.count === 'number' ? { royal: { season: raw.royal.season, count: Math.max(0, Math.floor(raw.royal.count)) } } : {}),
    name: str(raw.name, '名無しの馬'),
    ...(typeof raw.purchasePrice === 'number' && raw.purchasePrice > 0 ? {purchasePrice:raw.purchasePrice} : {}),
    ...(raw.customName === true ? { customName: true } : {}),
    age: num(raw.age, 3),
    sex: str(raw.sex, '牡'),
    values,
    potential,
    growth: num(raw.growth, 1),
    apt: nums(raw.apt, 6, 3),
    style: num(raw.style, 1),
    form: Math.max(0, Math.min(4, num(raw.form, 2))),
    fatigue: Math.max(0, Math.min(100, num(raw.fatigue, 0))),
    injury: Math.max(0, num(raw.injury, 0)),
    injuryName: typeof raw.injuryName === 'string' ? raw.injuryName : undefined,
    level: Math.max(0, Math.min(8, num(raw.level, 0))),
    wins: num(raw.wins, 0),
    starts: num(raw.starts, num(raw.wins, 0)),
    earnings: num(raw.earnings, 0),
    rarity: rarityValue,
    retired: raw.retired === true ? true : undefined,
    recovery: raw.recovery === true ? true : undefined,
    rehab: typeof raw.rehab === 'number' ? raw.rehab : undefined,
    ...optionalBreeding(raw),
  };
}

function optionalBreeding(raw: Data): Partial<Horse> {
  const out: Partial<Horse> = {};
  if (isObject(raw.pedigree)) {
    const sire = sanitizeNode(raw.pedigree.sire);
    const dam = sanitizeNode(raw.pedigree.dam);
    if (sire && dam) out.pedigree = { sire, dam };
  }
  if (typeof raw.born === 'number') out.born = raw.born;
  if (typeof raw.foalUntil === 'number') out.foalUntil = raw.foalUntil;
  if (typeof raw.frailty === 'number' && Number.isFinite(raw.frailty)) out.frailty = Math.max(0.5, Math.min(3, raw.frailty));
  if (typeof raw.inbreed === 'string') out.inbreed = raw.inbreed;
  return out;
}

function sanitizePregnancy(raw: unknown, index: number): Pregnancy | null {
  if (!isObject(raw)) return null;
  const foal = sanitizeHorse(raw.foal, index);
  if (!foal) return null;
  return {
    id: str(raw.id, 'preg-' + index), damId: str(raw.damId, ''), sireId: str(raw.sireId, ''),
    sireName: str(raw.sireName, '不明'), damName: str(raw.damName, '不明'),
    matedAt: num(raw.matedAt, 1), dueTime: num(raw.dueTime, 1), foal,
  };
}

function sanitizeEntry(raw: unknown, index: number, raceTitle: string): Entry | null {
  if (!isObject(raw)) return null;
  const horse = sanitizeHorse(raw.horse, index);
  if (!horse) return null;
  const race = races.find(r => r.title === raceTitle);
  const number = num(raw.number, index + 1);
  const entry: Entry = { number, frame: num(raw.frame, number), horse, strength: num(raw.strength, race ? strength(horse, race) : 600), owned: raw.owned === true };
  if (typeof raw.jockeyId === 'string') entry.jockeyId = raw.jockeyId;
  if (typeof raw.ownerId === 'string') entry.ownerId = raw.ownerId;
  if (typeof raw.owner === 'string') entry.owner = raw.owner;
  return entry;
}

/** 馬券1点。g（買い方の記録）は短い文字列のときだけ残す */
function sanitizeTicket(t: Record<string, unknown>): Ticket {
  const ticket: Ticket = { type: num(t.type, 0), numbers: list(t.numbers).map(n => num(n, 1)), stake: num(t.stake, 100) };
  if (typeof t.g === 'string' && t.g.length <= 240) ticket.g = t.g;
  return ticket;
}

function sanitizeResult(raw: unknown): Result | null {
  if (!isObject(raw) || !isObject(raw.race)) return null;
  const race = raw.race as Result['race'];
  const order = list(raw.order).map((e, i) => sanitizeEntry(e, i, race.title)).filter((e): e is Entry => !!e);
  const tickets = list(raw.tickets).filter(isObject).map(sanitizeTicket);
  return {
    key: str(raw.key, ''),
    race,
    order,
    tickets,
    payouts: tickets.map((_, i) => num(list(raw.payouts)[i], 0)),
    prize: num(raw.prize, 0),
    times: list(raw.times).map(t => num(t, 0)),
    ...(Array.isArray(raw.finishTimes) ? {finishTimes:raw.finishTimes.map(t=>num(t,0))} : {}),
    margins: list(raw.margins).map(m => str(m, '')),
    timeline: Array.isArray(raw.timeline) ? (raw.timeline as Result['timeline']) : [],
    pace: num(raw.pace, 0),
    notes: list(raw.notes).map(n => str(n, '')),
    winOdds: list(raw.winOdds).map(o => num(o, 0)),
    ...(raw.model === 2 ? { model: 2 as const, going: Math.min(3, Math.max(0, Math.round(num(raw.going, 0)))) as 0 | 1 | 2 | 3 } : {}),
  };
}

function sanitizeTraining(data: Data): Partial<Game> {
  const out: Partial<Game> = {};
  if (isObject(data.premium)) {
    const premium: Record<string, number> = {};
    for (const [id, index] of Object.entries(data.premium)) {
      if (typeof index === 'number' && Number.isInteger(index) && premiumMenus[index]) premium[id] = index;
    }
    if (Object.keys(premium).length) out.premium = premium;
    const tickets = list(data.premiumTicket).filter((id): id is string => typeof id === 'string' && premium[id] !== undefined);
    if (tickets.length) out.premiumTicket = [...new Set(tickets)];
  }
  if (isObject(data.items)) {
    const items: Record<string, number> = {};
    for (const [id, count] of Object.entries(data.items)) {
      if (itemOf(id) && typeof count === 'number' && Number.isFinite(count) && count >= 1) items[id] = Math.min(999, Math.floor(count));
    }
    if (Object.keys(items).length) out.items = items;
  }
  const logs = list(data.lastTraining).filter(isObject).map((raw): TrainingLog => ({
    id: str(raw.id, ''), name: str(raw.name, ''), before: nums(raw.before, 6, 0), after: nums(raw.after, 6, 0),
    weeks: Math.max(1, num(raw.weeks, 1)),
    kind: trainingKinds.find(k => k === raw.kind) ?? 'rest',
    ...(typeof raw.session === 'string' ? { session: raw.session } : {}),
    ...(typeof raw.injury === 'string' ? { injury: raw.injury } : {}),
    form: Math.max(0, Math.min(4, num(raw.form, 2))), fatigue: Math.max(0, Math.min(100, num(raw.fatigue, 0))),
  })).filter(log => log.id);
  if (logs.length) out.lastTraining = logs;
  return out;
}

function sanitizeGame(data: Data): Game {
  const base = initialGame();
  const time = Math.max(1, Math.round(num(data.time, 1)));
  const horses = list(data.horses).map(sanitizeHorse).filter((h): h is Horse => !!h)
    .map(h => h.ageDue === undefined ? { ...h, ageDue: time + HORSE_AGE_WEEKS } : h);
  const cards: Record<string, Card> = {};
  if (isObject(data.cards)) {
    for (const [key, c] of Object.entries(data.cards)) {
      if (!isObject(c)) continue;
      const title = key.split('-').slice(2).join('-');
      const tickets = list(c.tickets).filter(isObject).map(sanitizeTicket);
      cards[key] = {
        registered: typeof c.registered === 'string' ? c.registered : null,
        ...(typeof c.jockeyId === 'string' ? { jockeyId: c.jockeyId } : {}),
        ...(typeof c.registrationFee === 'number' ? { registrationFee: c.registrationFee } : {}),
        entries: list(c.entries).map((e, i) => sanitizeEntry(e, i, title)).filter((e): e is Entry => !!e),
        tickets,
      };
    }
  }
  const plans: Record<string, number[]> = {};
  if (isObject(data.plans)) {
    for (const [id, plan] of Object.entries(data.plans)) plans[id] = nums(plan, 7, 5).map(i => Math.max(0, Math.min(6, Math.round(i))));
  }
  const silks = isObject(data.silks) ? { pattern: num(data.silks.pattern, 1), body: str(data.silks.body, base.silks.body), sleeve: str(data.silks.sleeve, base.silks.sleeve), cap: str(data.silks.cap, base.silks.cap) } : base.silks;
  const market = list(data.market).map(sanitizeHorse).filter((h): h is Horse => !!h);
  return {
    time,
    points: num(data.points, base.points),
    stableCap: Math.min(MAX_STABLE_CAP, Math.max(DEFAULT_STABLE_CAP, Math.round(num(data.stableCap, DEFAULT_STABLE_CAP)))),
    tutorialDone: data.tutorialDone === true,
    horses: Array.isArray(data.horses) ? horses : base.horses,
    plans,
    cards,
    history: list(data.history).map(sanitizeResult).filter((r): r is Result => !!r),
    silks,
    spent: num(data.spent, 0),
    returned: num(data.returned, 0),
    prize: num(data.prize, 0),
    report: list(data.report).map(r => str(r, '')),
    market: market.length ? market : makeMarket(time),
    soldHorses: list(data.soldHorses).filter(isObject).flatMap((item,i) => {
      const horse = sanitizeHorse(item.horse,i);
      return horse ? [{ horse, time:num(item.time,1), price:num(item.price,0) }] : [];
    }),
    pregnancies: list(data.pregnancies).map(sanitizePregnancy).filter((p): p is Pregnancy => !!p),
    ...(num(data.debt, 0) > 0 ? { debt: Math.max(0, Math.round(num(data.debt, 0))) } : {}),
    ...(typeof data.loanReadyAt === 'number' ? { loanReadyAt: data.loanReadyAt } : {}),
    ...(typeof data.giftReadyAt === 'number' ? { giftReadyAt: data.giftReadyAt } : {}),
    ...sanitizeTraining(data),
    ...sanitizeCup(data),
  };
}

/** オーナーズカップで精算済みの回（発走時刻 ms）。新しい120回分だけ残す */
function sanitizeCup(data: Data): Partial<Game> {
  const paid = [...new Set(list(data.cupPaid).filter((v): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0))].sort((a, b) => b - a).slice(0, 120);
  return paid.length ? { cupPaid: paid } : {};
}

/** 保存データ（どのバージョンでも）を最新の Game に変換する */
export function migrate(raw: unknown): Game {
  let version = 1;
  let data: Data;
  if (isObject(raw) && typeof raw.version === 'number' && isObject(raw.game)) {
    version = raw.version;
    data = raw.game;
  } else if (isObject(raw)) {
    data = raw; // v1：Game をそのまま保存していた
  } else {
    return initialGame();
  }
  while (version < SAVE_VERSION) {
    const step = migrations[version];
    if (step) data = step(data);
    version++;
  }
  return sanitizeGame(data);
}

export const serialize = (game: Game): string => JSON.stringify({ version: SAVE_VERSION, savedAt: new Date().toISOString(), game } satisfies SaveData);

// ───────── 予備の保存先（IndexedDB）とバックアップからの自動復元（v16.23） ─────────
// セーブは localStorage と IndexedDB の両方に書く（どちらかが消えたり壊れたりしても、もう片方から黙って戻す）。
// ログイン中はクラウド（saves/{uid}）にも保存される（lib/online.ts）。読み込み時はいちばん新しいものを使い、欠けた方を書き直す。
export type BackupStore = { get(key: string): Promise<string | null>; put(key: string, text: string): Promise<void> };
const noBackup: BackupStore = { async get() { return null; }, async put() { throw new Error('IndexedDB が使えません'); } };
export function createIdbBackup(dbName = 'keiba-life', storeName = 'saves'): BackupStore {
  let opening: Promise<IDBDatabase> | null = null;
  const open = () => (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(storeName)) req.result.createObjectStore(storeName); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { opening = null; reject(req.error); };
  }));
  const run = <T>(mode: IDBTransactionMode, body: (s: IDBObjectStore) => IDBRequest<T>) => open().then(db => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const req = body(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
  return {
    async get(key) { try { const v = await run('readonly', s => s.get(key)); return typeof v === 'string' ? v : null; } catch { return null; } },
    async put(key, text) { await run('readwrite', s => s.put(text, key)); },
  };
}
let backup: BackupStore = typeof indexedDB === 'undefined' ? noBackup : createIdbBackup();
/** 予備の保存先を差し替える（テスト用） */
export function setBackupStore(store: BackupStore | null) { backup = store ?? noBackup; }
export const backupStore = () => backup;

/** セーブ文字列の保存時刻（ms）。読めないときは NaN、時刻がない古い形式は 0 */
export function savedAtOf(text: string | null): number {
  if (!text) return NaN;
  try {
    const raw = JSON.parse(text) as { savedAt?: unknown };
    if (!isObject(raw)) return NaN;
    const t = typeof raw.savedAt === 'string' ? Date.parse(raw.savedAt) : 0;
    return Number.isFinite(t) ? t : 0;
  } catch { return NaN; }
}
export type SaveSource = 'device' | 'backup' | 'cloud';
/** クラウドへは端末の数秒あとに書くので、クラウドが勝つのは端末より1分以上新しいときだけ（同じセーブなら端末の完全な方を使う） */
export const CLOUD_MARGIN = 60_000;
/** いちばん新しい読めるセーブ。同じ時刻なら先に並べた方（端末）を使う */
export function newestSave(candidates: { source: SaveSource; text: string | null }[]): { source: SaveSource; text: string } | null {
  let best: { source: SaveSource; text: string; at: number } | null = null;
  for (const c of candidates) {
    const t = savedAtOf(c.text);
    if (!c.text || Number.isNaN(t)) continue;
    const at = c.source === 'cloud' ? t - CLOUD_MARGIN : t;
    if (!best || at > best.at) best = { source: c.source, text: c.text, at };
  }
  return best && { source: best.source, text: best.text };
}
let recovered: SaveSource | null = null;
/** 端末のセーブがなくてバックアップから戻したとき、その出どころを1回だけ返す（画面で知らせる用） */
export function takeRecovery(): SaveSource | null { const r = recovered; recovered = null; return r; }
export function noteRecovery(source: SaveSource | null) { recovered = source; }

// ───────── localStorage ＋ IndexedDB 実装 ─────────
export function createLocalStorage(key = 'keiba-life', legacyKeys: string[] = []): GameStorage {
  const store = () => (typeof window === 'undefined' ? null : window.localStorage);
  return {
    async load() {
      const ls = store();
      let text: string | null = null;
      try { text = ls ? ls.getItem(key) ?? legacyKeys.map(k => ls.getItem(k)).find((v): v is string => !!v) ?? null : null; } catch { text = null; }
      const spare = await backup.get(key);
      const pick = newestSave([{ source: 'device', text }, { source: 'backup', text: spare }]);
      if (text && (!pick || pick.text !== text) && Number.isNaN(savedAtOf(text))) {
        // 壊れたデータは消さずに退避しておく
        try { ls?.setItem(key + '-broken', text); } catch { /* 容量不足などは無視 */ }
      }
      if (!pick) return initialGame();
      if (pick.source === 'backup') {
        try { ls?.setItem(key, pick.text); } catch { /* 容量不足は無視 */ }
        if (Number.isNaN(savedAtOf(text))) noteRecovery('backup');
      } else if (pick.text !== spare) {
        void backup.put(key, pick.text).catch(() => undefined);
      }
      try { return migrate(JSON.parse(pick.text)); } catch { return initialGame(); }
    },
    async save(game) {
      const ls = store();
      const text = serialize(game);
      let stored = false;
      try {
        ls?.setItem(key, text);
        stored = !!ls;
      } catch {
        // 容量不足（長く遊ぶと履歴が大きくなる）：古いレースの中継データだけ外して保存し直す（着順・払戻・戦績は残る）
        try { ls?.setItem(key, serialize(compactForQuota(game))); stored = !!ls; } catch { stored = false; }
      }
      try { await backup.put(key, text); stored = true; } catch { /* 予備に書けなくても localStorage があればよい */ }
      if (!stored && ls) throw new Error('端末に保存できませんでした');
    },
  };
}

/** メモリ上だけに保存（テスト用） */
export function createMemoryStorage(initial?: Game): GameStorage {
  let text = initial ? serialize(initial) : '';
  return {
    async load() { return text ? migrate(JSON.parse(text)) : initialGame(); },
    async save(game) { text = serialize(game); },
  };
}

let backend: GameStorage = createLocalStorage();
/** 保存先を差し替える（オンライン化のときに Supabase 版などを渡す） */
export function setGameStorage(storage: GameStorage) {
  backend = storage;
}

/** page.tsx から使う窓口。中身は setGameStorage で差し替え可能 */
export const gameStorage: GameStorage = {
  load: () => backend.load(),
  save: game => backend.save(game),
};

/** 端末の保存容量が足りないとき用：直近5レース以外の中継データ（timeline）を外す。着順・タイム・払戻・ランキングに使う値はそのまま */
export function compactForQuota(game: Game): Game {
  return { ...game, history: game.history.map((r, i) => (i < 5 || !r.timeline?.length ? r : { ...r, timeline: [] })) };
}

