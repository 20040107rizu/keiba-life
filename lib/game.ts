import { cpuNames, horseNames, pickupHorseNames, ssrCoat, ssrSex, starterNames } from './roster';
import { BOARDING_FEE, DEFAULT_STABLE_CAP, formatYen, LOAN_AMOUNT, LOAN_REPAY_RATE, OWNER_ALLOWANCE, RELIEF_COOLDOWN, RELIEF_THRESHOLD, START_ALLOWANCE } from './economy';
import { automaticJockey, jockeyOf } from './jockeys';
// lib/game.ts
// ゲームロジック本体（UIから使う関数・型はすべてここから export）
import { classes, races, type Race } from './races';
import { clamp, seeded, shuffle, type Random } from './random';
import { CURRENT_MODEL, goingFrom, simulateRace, strength, type Going, type RaceSnapshot } from './race-engine';
import type { OddsContext } from './odds';
import { combo, frameOf, makeOdds, winningCombos } from './odds';

export { types, picks, ordered, combo, makeOdds, frameOf, takeout, winningCombos, popularity, type OddsFunction } from './odds';
export { goingNames, mudMark, rating, winProbabilities, CURRENT_MODEL, type Going, type RaceModel } from './race-engine';
export { strength, simulateRace, liveOrder, liveComment, formatTime, distanceBand, paceLabel, type RaceSnapshot, type LiveRunner } from './race-engine';

// ───────── 定数 ─────────
export const stats = ['スピード', 'スタミナ', 'パワー', '瞬発力', '根性', '賢さ'];
export const aptitudes = ['短距離', 'マイル', '中距離', '長距離', '芝', 'ダート'];
export const styles = ['逃げ', '先行', '差し', '追込'];
export const forms = ['絶不調', '不調', '普通', '好調', '絶好調'];
export const rarity = ['R', 'SR', 'SSR'];
export const growthTypes = ['早熟', '普通', '晩成'];
/**
 * 能力値・成長限界に上限はない（v16.19 で 1200 の上限をなくした）。
 * かわりに成長限界は 1150 を超えると伸びにくくなる（softCeiling）。STAT_GAUGE はメーターが満タンになる目安
 */
export const STAT_SOFT = 1150;
export const STAT_GAUGE = 1300;
/** 成長限界の逓減：1150 までそのまま、超えた分は対数で縮める（上限なし。生の 1280→約1219、1400→約1243） */
export const softCeiling = (raw: number) => raw <= STAT_SOFT ? raw : STAT_SOFT + 60 * Math.log(1 + (raw - STAT_SOFT) / 60);
/**
 * 加齢：実際の競走馬と同じく、新しいシーズン（第1週）に全頭そろって1歳（v16.20。それまでは入厩から104週ごと）。
 * HORSE_AGE_WEEKS・Horse.ageDue は古いセーブとの互換のため残しているが、加齢には使わない
 */
export const HORSE_AGE_WEEKS = 104;
/** 次の加齢（新シーズン）までの週数 */
export const weeksToNextAge = (time: number) => Math.floor((Math.max(1, time) - 1) / 52) * 52 + 53 - time;
export const RETIRE_AGE = 11;


/** 1日あたりの効果。gain は stats の順 */
export const menus = [
  { name: '坂路', fatigue: 10, gain: [5, 0, 3, 2, 0, 0], risk: 0.002 },
  { name: 'ウッドチップ', fatigue: 9, gain: [0, 6, 0, 0, 2, 1], risk: 0.0015 },
  { name: 'プール', fatigue: 4, gain: [0, 4, 2, 0, 0, 0], risk: 0.0003 },
  { name: '併せ馬', fatigue: 14, gain: [3, 0, 2, 3, 5, 0], risk: 0.011 },
  { name: 'ゲート練習', fatigue: 5, gain: [1, 0, 0, 2, 0, 5], risk: 0.001 },
  { name: '休養', fatigue: -20, gain: [0, 0, 0, 0, 0, 0], risk: 0 },
  { name: '調整', fatigue: 2, gain: [1, 1, 1, 1, 1, 1], risk: 0.0005 },
];
export const defaultPlan = [0, 1, 5, 2, 4, 5, 6];

// ───────── 型 ─────────
export type Silks = { pattern: number; body: string; sleeve: string; cap: string };
export type HorseAppearance = { coat?: number; blaze?: number; hood?: string; silks?: Silks };
export type Horse = {
  appearance?: HorseAppearance;
  id: string; name: string; customName?: boolean; purchasePrice?: number; age: number; ageDue?: number; sex: string;
  /** 秘伝の配合飼料を与えたシーズンと回数（なければ0回） */
  royal?: { season: number; count: number };
  /** 能力値（stats の順、0〜1200） */
  values: number[];
  /** 能力ごとの成長限界 */
  potential: number[];
  /** 0=早熟 1=普通 2=晩成 */
  growth: number;
  /** 適性（aptitudes の順、0=G〜7=S） */
  apt: number[];
  style: number; form: number; fatigue: number;
  /** ケガの残り休養週数 */
  injury: number;
  injuryName?: string;
  level: number; wins: number; starts: number; earnings: number; rarity: number;
  retired?: boolean;
  /** ケガ明け（復帰後の初戦まで、または3週間） */
  recovery?: boolean;
  rehab?: number;
  /** 血統（父・母、それぞれ最大3代前まで） */
  pedigree?: Pedigree;
  /** 生まれた時点（time）。配合で生まれた馬のみ */
  born?: number;
  /** 育成牧場にいる間の終了時点（time）。設定中はレースに出られない */
  foalUntil?: number;
  /** 体質（ケガのしやすさの倍率。インブリードで上がることがある。未設定は1） */
  frailty?: number;
  /** インブリードの表記（例：「ロードオブグラス 3×3（25%）」） */
  inbreed?: string;
};
/** 血統表の1頭分。sire=父、dam=母 */
export type PedigreeNode = { id: string; name: string; sire?: PedigreeNode; dam?: PedigreeNode };
export type Pedigree = { sire: PedigreeNode; dam: PedigreeNode };
/** 受胎中の繁殖牝馬。foal は種付け時に決まり、dueTime に誕生する */
export type Pregnancy = { id: string; damId: string; sireId: string; sireName: string; damName: string; matedAt: number; dueTime: number; foal: Horse };
export type Entry = {
  jockeyId?: string;
  number: number; frame: number; horse: Horse; strength: number; owned: boolean;
  /** リーグの友だちの馬のとき：持ち主のユーザーIDとニックネーム */
  ownerId?: string; owner?: string;
};
/** g：ボックス・ながし・フォーメーションで買ったときの買い方の記録（lib/multi-bet.ts。表示をまとめるだけで払戻には使わない・v16.29〜） */
export type Ticket = { type: number; numbers: number[]; stake: number; g?: string };
export type Card = { registered: string | null; jockeyId?: string; registrationFee?: number; entries: Entry[]; tickets: Ticket[] };
export type Result = {
  key: string; race: Race; order: Entry[]; payouts: number[]; tickets: Ticket[]; prize: number;
  /** 着順ごとの走破タイム（秒） */
  times: number[];
  finishTimes?: number[];
  /** 着順ごとの着差（1着は空） */
  margins: string[];
  /** 実況用の途中経過（古い結果は容量節約のため空） */
  timeline: RaceSnapshot[];
  pace: number;
  notes: string[];
  /** 馬番-1 の位置に確定単勝オッズ */
  winOdds: number[];
  /** レース計算のモデル（v16.31〜は 2。古い結果はなし＝1） */
  model?: 2;
  /** 馬場状態（0=良〜3=不良。model 2 のみ） */
  going?: Going;
};
export type Game = {
  time: number; points: number; stableCap: number; tutorialDone: boolean; horses: Horse[]; plans: Record<string, number[]>; cards: Record<string, Card>;
  history: Result[]; silks: Silks; spent: number; returned: number; prize: number; report: string[]; market: Horse[];
  /** 受胎中の繁殖牝馬（配合） */
  pregnancies: Pregnancy[];
  soldHorses: {horse: Horse; time: number; price: number}[];
  /** 無利子借入の残り。未設定は0 */
  debt?: number;
  /** 次に借入できる時点（time）。未設定はすぐ利用可 */
  loanReadyAt?: number;
  /** 次に預かり馬を受け取れる時点（time）。未設定はすぐ利用可 */
  giftReadyAt?: number;
  /** 今週の有料調教（馬ID → premiumMenus の番号）。選んだ時点で代金は支払い済み、週送りで実施される */
  premium?: Record<string, number>;
  /** 直近の週送りでの調教結果（演出と週レポート用） */
  lastTraining?: TrainingLog[];
  /** アイテムガチャで手に入れた持ち物（アイテムID → 個数）。未設定は空 */
  items?: Record<string, number>;
  /** 今週の有料調教のうち、調教券で予約した馬のID（取り消すと券が戻る） */
  premiumTicket?: string[];
  /** オーナーズカップ（毎週月曜の友だち対抗戦）で賞金を精算した回の発走時刻（ms）。二重に受け取らないための記録 */
  cupPaid?: number[];
};

export type TrainingKind = 'hill' | 'wood' | 'pool' | 'pair' | 'gate' | 'adjust' | 'rest' | 'nursery' | 'abroad';
export const trainingKinds: TrainingKind[] = ['hill', 'wood', 'pool', 'pair', 'gate', 'adjust', 'rest', 'nursery', 'abroad'];
export type TrainingLog = {
  id: string; name: string; before: number[]; after: number[]; weeks: number; kind: TrainingKind;
  session?: string; injury?: string; form: number; fatigue: number;
};

/** お金を払う上位の調教。週のメニューに1回分が加わる（疲労・ケガのリスクも相応に増える） */
export type PremiumMenu = { name: string; price: number; fatigue: number; gain: number[]; risk: number; kind: TrainingKind; note: string };
export const premiumMenus: PremiumMenu[] = [
  { name: '外厩の坂路調教', price: 600_000, fatigue: 16, gain: [14, 0, 9, 5, 0, 0], risk: 0.004, kind: 'hill', note: '専用坂路で本数をこなす。スピードとパワー向き' },
  { name: '外厩のプール調教', price: 400_000, fatigue: 6, gain: [0, 13, 6, 0, 4, 0], risk: 0.0006, kind: 'pool', note: '脚への負担が小さい。スタミナ向きで安全' },
  { name: 'トップ調教師との併せ馬', price: 1_800_000, fatigue: 20, gain: [8, 6, 6, 9, 12, 6], risk: 0.008, kind: 'pair', note: '一流の相手に揉まれて全体が伸びる。根性と瞬発力が特に伸びる' },
  { name: '海外短期遠征', price: 4_500_000, fatigue: 28, gain: [10, 10, 10, 10, 10, 10], risk: 0.012, kind: 'abroad', note: '現地で徹底的に鍛える。全能力が大きく伸びるが消耗も大きい' },
];

// ───────── 馬の生成 ─────────
/** 得意距離を中心に山なり、芝かダートのどちらかが得意な適性を作る */
export function makeAptitude(random: Random): number[] {
  const best = Math.floor(random() * 4);
  const distance = [0, 1, 2, 3].map(band => clamp(7 - Math.abs(band - best) * 2 - Math.floor(random() * 2), 0, 7));
  const turf = random() < 0.65;
  const good = 5 + Math.floor(random() * 3);
  const bad = Math.floor(random() * 5);
  return [...distance, turf ? good : bad, turf ? bad : good];
}

export function makeHorse(id: string, name: string, quality: number, base: number, random: Random = Math.random, ceilingBonus = 0): Horse {
  const values = Array.from({ length: 6 }, () => base + Math.floor(random() * 150));
  const ceiling = ([900, 1000, 1100][quality] ?? 900) + ceilingBonus;
  const potential = values.map(v => Math.max(v + 120, Math.round(softCeiling(ceiling + (random() - 0.5) * 200))));
  const g = random();
  return {
    id, name, age: 3, sex: random() < 0.5 ? '牡' : '牝', values, potential, growth: g < 0.3 ? 0 : g < 0.75 ? 1 : 2,
    apt: makeAptitude(random), style: Math.floor(random() * 4), form: 2 + Math.floor(random() * 3),
    fatigue: 0, injury: 0, level: 0, wins: 0, starts: 0, earnings: 0, rarity: quality,
  };
}

// ───────── セリ・ガチャの排出設定 ─────────
/** セリ：3枠（下位R・中位R/SR・上位SR/まれにSSR）。週ごとに固定（同じ週は再読込しても同じ） */
export const MARKET_SSR_RATE = 0.05;
/** セリ馬は同ランクのガチャ馬より初期能力が低め */
export const marketBase = (quality: number) => 400 + quality * 55;
/** ガチャ：SSR 3% / SR 22% / R 75%。同ランクのセリ馬より初期能力・成長上限が高い */
export const GACHA_RATES = { ssr: 0.03, sr: 0.22 };
export const gachaBase = (quality: number) => 420 + quality * 110;
export const GACHA_CEILING_BONUS = 80;

// ───────── ピックアップ中の馬名（そのピックアップガチャでしか出さない） ─────────
/** ピックアップの入れ替え間隔（週）と同時にピックアップする頭数（lib/gacha.ts から再エクスポート） */
export const PICKUP_WEEKS = 4;
export const PICKUP_COUNT = 3;
export const pickupPeriod = (time: number) => Math.floor((Math.max(1, time) - 1) / PICKUP_WEEKS);
/** その週にピックアップされている3頭の馬名（ピックアップの12頭を3頭ずつ順番に） */
export function pickupNames(time: number): string[] {
  const names = pickupHorseNames, period = pickupPeriod(time);
  return Array.from({ length: PICKUP_COUNT }, (_, k) => names[(period * PICKUP_COUNT + k) % names.length]);
}

/** 通常SSRの馬名は実在の馬なので、性別（と分かっている毛色）を合わせる */
function realSsr(horse: Horse): Horse {
  if (horse.rarity !== 2) return horse;
  const coat = ssrCoat[horse.name];
  return { ...horse, sex: ssrSex[horse.name] ?? '牡', ...(coat === undefined ? {} : { appearance: { ...horse.appearance, coat } }) };
}
export function makeMarket(time: number) {
  const random = seeded('market-' + time);
  const qualities = [0, random() < 0.35 ? 1 : 0, random() < MARKET_SSR_RATE ? 2 : 1];
  // ピックアップ中の馬はセリにも出さない
  const used = new Set<string>(pickupNames(time));
  return qualities.map((quality, i) => {
    const names = horseNames[quality];
    let index = (time + i + 3) % names.length;
    for (let n = 0; used.has(names[index]) && n < names.length; n++) index = (index + 1) % names.length;
    used.add(names[index]);
    return realSsr(makeHorse('market-' + time + '-' + i, names[index], quality, marketBase(quality), random));
  });
}
/** セリ価格（ランク別）：R 200万 / SR 500万 / SSR 1,500万 */
export const marketPrices = [2_000_000, 5_000_000, 15_000_000];

/** 成長限界がSSS（1150以上）になってよい能力の数（新馬ガチャのSSR・ディープ以外のピックアップ馬） */
export const SSS_CEILING_MAX = 4;
const SSS_CEILING = 1150;
/**
 * 成長限界のSSS（1150以上）を最大4つに整える。高い順に4つを残し（同じ値なら今の能力が高い方）、
 * 残りは 1100〜1145 の SS に下げる（1頭の中で同じ値に揃えない）
 */
export function capSssCeiling(potential: number[], values: number[], random: () => number = Math.random) {
  const high = potential.map((p, i) => [p, i] as const).filter(([p]) => p >= SSS_CEILING)
    .sort((a, b) => b[0] - a[0] || values[b[1]] - values[a[1]] || a[1] - b[1]);
  if (high.length <= SSS_CEILING_MAX) return [...potential];
  const out = [...potential], used = new Set<number>();
  for (const [, i] of high.slice(SSS_CEILING_MAX)) {
    let v = 1100 + Math.floor(random() * 46);
    while (used.has(v)) v = v >= 1145 ? 1100 : v + 1;
    used.add(v);
    out[i] = Math.max(values[i], Math.min(SSS_CEILING - 5, v));
  }
  return out;
}

/** ガチャ産の馬をランク指定で1頭作る（exclude の馬名は避ける。SSRは成長限界SSSを最大4つ） */
export function gachaHorse(quality: number, exclude?: string | Iterable<string>): Horse {
  const skip = new Set(typeof exclude === 'string' ? [exclude] : exclude ?? []);
  const left = horseNames[quality].filter(n => !skip.has(n));
  const names = left.length ? left : horseNames[quality];
  const horse = makeHorse(crypto.randomUUID(), names[Math.floor(Math.random() * names.length)], quality, gachaBase(quality), Math.random, GACHA_CEILING_BONUS);
  return quality >= 2 ? realSsr({ ...horse, potential: capSssCeiling(horse.potential, horse.values) }) : horse;
}
export function drawHorse(minQuality = 0, exclude?: Iterable<string>): Horse {
  const roll = Math.random();
  return gachaHorse(Math.max(minQuality, roll < GACHA_RATES.ssr ? 2 : roll < GACHA_RATES.ssr + GACHA_RATES.sr ? 1 : 0), exclude);
}

/** ガチャを引く。10連はSR以上が最低1頭（全部Rだった場合、最後の1頭をSR以上で引き直す） */
export function drawHorses(count: number, time?: number): Horse[] {
  // 新馬ガチャのSSRには、いまピックアップ中の3頭は出さない（そのピックアップガチャでしか出ない）
  const exclude = time === undefined ? [] : pickupNames(time);
  const horses = Array.from({ length: count }, () => drawHorse(0, exclude));
  if (count >= 10 && horses.every(h => h.rarity === 0)) horses[count - 1] = drawHorse(1, exclude);
  return horses;
}

export function initialGame(): Game {
  const horses: Horse[] = [
    { ...makeHorse('starter-1', starterNames[0], 1, 540), values: [724, 638, 587, 655, 522, 609], potential: [1020, 960, 940, 1000, 900, 950], growth: 1, apt: [4, 5, 6, 4, 7, 5], style: 1, form: 4, fatigue: 14, sex: '牡' },
    { ...makeHorse('starter-2', starterNames[1], 1, 500), values: [682, 704, 606, 650, 603, 575], potential: [960, 1050, 900, 940, 980, 930], growth: 2, apt: [4, 6, 6, 7, 7, 5], style: 2, form: 3, fatigue: 28, sex: '牝' },
    { ...makeHorse('starter-3', starterNames[2], 0, 450), values: [625, 565, 681, 575, 598, 479], potential: [900, 820, 980, 860, 900, 820], growth: 0, apt: [6, 7, 4, 2, 6, 7], style: 0, form: 2, fatigue: 42, sex: '牡' },
  ];
  return {
    time: 1, points: 30_000_000, stableCap: DEFAULT_STABLE_CAP, tutorialDone: false, horses, plans: {}, cards: {}, history: [],
    silks: { pattern: 1, body: '#1F6B3A', sleeve: '#C9A24B', cap: '#1F6B3A' },
    spent: 0, returned: 0, prize: 0, report: [], market: makeMarket(1), pregnancies: [], soldHorses: [],
  };
}

// ───────── カレンダー・出走条件 ─────────
export const year = (time: number) => Math.floor((time - 1) / 52) + 1;
export const week = (time: number) => ((time - 1) % 52) + 1;
export const raceKey = (time: number, race: Race) => year(time) + '-' + race.week + '-' + race.title;
/** その週・その競馬場・芝/ダートの馬場状態（同じ週の同じ競馬場は同じ馬場。誰の端末でも同じ） */
export const goingFor = (time: number, race: Race): Going => goingFrom(seeded('going:' + year(time) + '-' + race.week + '-' + race.venue + '-' + race.surface));
/** 出馬表・レースのオッズの前提（model 2） */
export const oddsContext = (time: number, race: Race): OddsContext => ({ race, going: goingFor(time, race), model: CURRENT_MODEL });
/** 結果のオッズの前提（古い結果は model 1 のまま＝払戻表示が変わらない） */
export const resultOddsContext = (r: Pick<Result, 'race' | 'model' | 'going'>): OddsContext | undefined => (r.model === 2 ? { race: r.race, going: r.going ?? 0, model: 2 } : undefined);
export const available = (game: Game) => races.filter(r => r.week >= week(game.time) && !game.history.some(v => v.key === raceKey(game.time, r)));
export const nextRace = (game: Game) => available(game)[0];

/** 厩舎の頭数（現役馬と育成中の仔馬。引退馬・繁殖馬は数えない） */
export const activeCount = (game: Game) => game.horses.filter(h => !h.retired).length;
export const isFoal = (h: Horse) => h.foalUntil !== undefined;
/** 引退しておらず、育成中でもない現役馬 */
export const isRacing = (h: Horse) => !h.retired && !isFoal(h);
export const racingCount = (horses: Horse[]) => horses.filter(isRacing).length;

/** 金欠時に届く預かり馬（ガチャと同じ作りのR） */
export function makeReliefHorse(existing: Horse[] = []): Horse {
  const used = new Set(existing.map(h => h.name));
  const names = horseNames[0].filter(name => !used.has(name));
  const pool = names.length ? names : horseNames[0];
  const horse = makeHorse(crypto.randomUUID(), pool[Math.floor(Math.random() * pool.length)], 0, gachaBase(0), Math.random, GACHA_CEILING_BONUS);
  return { ...horse, purchasePrice: 0 };
}

export const canTakeLoan = (game: Game) =>
  game.points < RELIEF_THRESHOLD && !(game.debt) && (game.loanReadyAt ?? 0) <= game.time;

export function takeLoan(game: Game): Game {
  if (!canTakeLoan(game)) return game;
  return { ...game, points: game.points + LOAN_AMOUNT, debt: LOAN_AMOUNT, loanReadyAt: game.time + RELIEF_COOLDOWN };
}


export function eligible(horse: Horse, race: Race) {
  if (isFoal(horse) || horse.retired || horse.injury || horse.fatigue >= 90 || (race.age && race.age !== horse.age)) return false;
  if (race.level === 8 && race.age === 3) return horse.wins > 0;
  return race.level <= 1 ? horse.level === race.level : horse.level === race.level || (horse.level >= 5 && race.level >= 5 && race.level <= horse.level);
}

const BAND_LABEL = ['短距離', 'マイル', '中距離', '長距離'];
/** 出走条件のクラスの説明（eligible と同じ決まり） */
export function classCondition(race: Race): string {
  if (race.level === 8 && race.age === 3) return '1勝以上した馬（クラスは問わない）';
  if (race.level === 0) return '新馬（まだレースに出ていない馬）';
  if (race.level === 1) return '未勝利の馬';
  if (race.level >= 5 && race.level < 8) return classes[race.level] + '以上のクラスの馬';
  return classes[race.level] + 'の馬';
}
/** 出走登録の画面に出す出走条件（ゲームの決まりそのもの。セーブには入れない） */
export function entryConditions(race: Race): { label: string; value: string }[] {
  const band = race.distance <= 1400 ? 0 : race.distance <= 1800 ? 1 : race.distance <= 2400 ? 2 : 3;
  return [
    { label: '格', value: classes[race.level] },
    { label: 'クラス', value: classCondition(race) },
    { label: '年齢・性別', value: (race.age ? race.age + '歳限定' : '3歳以上') + '・牡牝とも' },
    { label: 'コース', value: race.venue + ' ' + race.surface + race.distance + 'm（' + BAND_LABEL[band] + '）' + (race.course ? '・' + race.course + '回り' : '') },
    { label: '状態', value: 'ケガ・休養中、疲労90%以上の馬は出られません' },
  ];
}

// ───────── 成長・衰え・ケガ ─────────
const PEAK: [number, number][] = [[3, 4], [4, 5], [5, 6]];
/** 能力ごとの衰えやすさ（スピード・瞬発力は早く、賢さはほとんど衰えない） */
const DECLINE = [0.0012, 0.0006, 0.0009, 0.0012, 0.0005, 0.0003];
const FORM_TRAINING = [0.8, 0.9, 1, 1.1, 1.2];

export function growthRate(h: Horse): number {
  const [start, end] = PEAK[h.growth] ?? PEAK[1];
  if (h.age < start) return 1;
  if (h.age <= end) return 0.85;
  return Math.max(0.2, 0.55 - (h.age - end - 1) * 0.12);
}
/** 限界の8割を超えると伸びが鈍る */
const headroom = (value: number, potential: number) => {
  const ratio = value / Math.max(1, potential);
  if (ratio < 0.8) return 1;
  if (ratio < 1) return clamp((1 - ratio) / 0.2, 0.05, 1);
  // 限界を超えた分はさらに鈍る（上限はないが、超えるほど伸びない）
  return 0.05 * Math.exp(-(ratio - 1) / 0.03);
};
/** ケガのしやすさ：疲労35%を超えると急増、高齢でも増える */
export const injuryFactor = (fatigue: number, age: number) =>
  (1 + Math.max(0, fatigue - 35) / 15) ** 2 * (age >= 7 ? 1 + (age - 6) * 0.075 : 1);

const INJURIES: [string, number, number][][] = [
  [['ソエ', 1, 2], ['打撲', 1, 3], ['挫石', 1, 2]],
  [['捻挫', 4, 7], ['筋肉痛（コズミ）', 3, 5], ['球節炎', 5, 9]],
  [['骨折', 12, 20], ['屈腱炎', 16, 24]],
];
function rollInjury(fatigue: number, random: Random): { name: string; weeks: number } {
  const bias = fatigue / 100;
  const r = random();
  const tier = r < 0.68 - bias * 0.25 ? 0 : r < 0.95 - bias * 0.1 ? 1 : 2;
  const list = INJURIES[tier];
  const [name, min, max] = list[Math.floor(random() * list.length)];
  return { name, weeks: min + Math.floor(random() * (max - min + 1)) };
}

type WeekLog = { injury?: string };

/** 育成牧場での1週：疲労・ケガなしで、成長限界の約6割に向けて少しずつ伸びる */
const NURSERY_TARGET = 0.6;
const NURSERY_RATE = 0.08;
function nurseryWeek(h: Horse, random: Random): Horse {
  const values = h.values.map((v, i) => {
    const target = h.potential[i] * NURSERY_TARGET;
    return Math.max(0, Math.floor(v + Math.max(0, target - v) * NURSERY_RATE * (0.8 + random() * 0.4) + random()));
  });
  return { ...h, values, fatigue: 0, form: 2 };
}
function trainWeek(h: Horse, sequence: number[], raceWeek: boolean, random: Random, session?: PremiumMenu): { horse: Horse; log: WeekLog } {
  const log: WeekLog = {};
  if (h.injury) {
    // 休養中：疲労回復、長期休養は少し能力が落ちる
    const left = h.injury - 1;
    const values = h.injury > 4 ? h.values.map(v => Math.round(v * 0.998)) : h.values;
    return { horse: { ...h, values, injury: left, injuryName: left ? h.injuryName : undefined, recovery: left === 0, rehab: 0, fatigue: Math.max(0, h.fatigue - 40), form: Math.min(h.form, 2) }, log };
  }
  let fatigue = h.fatigue;
  const gains = [0, 0, 0, 0, 0, 0];
  let injury = 0;
  let injuryName: string | undefined;
  const rate = growthRate(h) * 0.65 * (FORM_TRAINING[h.form] ?? 1);
  const steps: { fatigue: number; gain: number[]; risk: number }[] = sequence.map(index => menus[index] ?? menus[5]);
  if (session) steps.splice(3, 0, session);
  for (const m of steps) {
    fatigue = clamp(fatigue + m.fatigue, 0, 100);
    const tired = fatigue > 60 ? 1 - (fatigue - 60) / 80 : 1;
    const luck = 0.85 + random() * 0.3;
    m.gain.forEach((g, i) => {
      if (g) gains[i] += g * rate * tired * luck * headroom(h.values[i] + gains[i], h.potential[i]);
    });
    if (m.risk > 0 && random() < m.risk * injuryFactor(fatigue, h.age) * (h.frailty ?? 1)) {
      const hurt = rollInjury(fatigue, random);
      injury = hurt.weeks;
      injuryName = hurt.name;
      log.injury = hurt.name + '（全治' + hurt.weeks + '週）';
      break;
    }
  }
  // 年齢による衰え
  const [, peakEnd] = PEAK[h.growth] ?? PEAK[1];
  const over = Math.max(0, h.age - peakEnd);
  const values = h.values.map((v, i) => {
    const decline = over ? v * DECLINE[i] * over * 0.5 : 0;
    const raw = v + gains[i] - decline;
    return Math.max(0, Math.floor(raw + random()));
  });
  // 調子：疲労・調整・平均への回帰
  const adjusted = sequence.includes(6) && raceWeek;
  const score = random() * 2 - 1 + (fatigue < 25 ? 0.3 : 0) - (fatigue > 65 ? 0.7 : 0) + (adjusted ? 0.7 : 0) + (2 - h.form) * 0.15;
  const form = injury ? Math.max(0, h.form - 1) : clamp(h.form + (score > 0.55 ? 1 : score < -0.55 ? -1 : 0), 0, 4);
  const rehab = (h.rehab ?? 0) + 1;
  return {
    horse: { ...h, values, fatigue, form, injury, injuryName, recovery: !!h.recovery && rehab < 3, rehab },
    log,
  };
}

export function advance(game: Game, count: number, planHorse: string, random: Random = Math.random) {
  let time = game.time;
  let horses = game.horses.map(h => h.ageDue === undefined ? { ...h, ageDue: game.time + HORSE_AGE_WEEKS } : h);
  let pregnancies = game.pregnancies ?? [];
  const before = horses;
  let points = game.points;
  let giftReadyAt = game.giftReadyAt;
  let boardingTotal = 0;
  let allowanceTotal = 0;
  const events = new Map<string, string[]>();
  const kinds = new Map<string, TrainingKind>();
  const hurtNames = new Map<string, string>();
  const refundLines: string[] = [];
  const sessions = new Map<string, PremiumMenu>();
  let items = game.items;
  for (const [id, index] of Object.entries(game.premium ?? {})) {
    const m = premiumMenus[index];
    const target = horses.find(x => x.id === id);
    if (!m) continue;
    if (target && isRacing(target) && !target.injury && target.age + 1 < RETIRE_AGE) sessions.set(id, m);
    else if (game.premiumTicket?.includes(id)) {
      items = addItem(items, ticketItem(index), 1);
      refundLines.push((target?.name ?? '馬') + '｜' + m.name + 'を取り止め（調教券を返却）');
    } else {
      points += m.price;
      refundLines.push((target?.name ?? '馬') + '｜' + m.name + 'を取り止め（' + formatYen(m.price) + ' 返金）');
    }
  }
  for (let i = 0; i < count; i++) {
    points += OWNER_ALLOWANCE;
    allowanceTotal += OWNER_ALLOWANCE;
    const boarding = horses.filter(h => !h.retired).length * BOARDING_FEE;
    boardingTotal += Math.min(points, boarding);
    points = Math.max(0, points - boarding);
    time++;
    const raceWeek = races.some(r => r.week === week(time));
    horses = horses.map(h => {
      // 新シーズン（第1週）になったら1歳（育成牧場の仔馬は入厩まで据え置き）
      const aged = !isFoal(h) && week(time) === 1;
      const age = h.age + Number(aged);
      if (h.retired || age >= RETIRE_AGE) return { ...h, age, retired: true };
      const session = i === 0 ? sessions.get(h.id) : undefined;
      if (i === 0) kinds.set(h.id, h.foalUntil !== undefined ? 'nursery' : h.injury ? 'rest' : session ? session.kind : dominantKind(game.plans[h.id] ?? defaultPlan));
      if (h.foalUntil !== undefined) {
        const grown = nurseryWeek({ ...h, age }, random);
        if (time < h.foalUntil) return grown;
        events.set(h.id, [...(events.get(h.id) ?? []), '育成を終えて入厩（デビュー可能）']);
        return { ...grown, foalUntil: undefined, ageDue: time + HORSE_AGE_WEEKS };
      }
      const sequence = i === 0 || h.id === planHorse ? game.plans[h.id] ?? defaultPlan : Array(7).fill(5);
      const { horse, log } = trainWeek({ ...h, age }, sequence, raceWeek, random, session);
      if (session) events.set(h.id, [...(events.get(h.id) ?? []), '有料調教：' + session.name]);
      if (log.injury) { events.set(h.id, [...(events.get(h.id) ?? []), 'ケガ：' + log.injury]); hurtNames.set(h.id, log.injury); }
      return horse;
    });
    // 出産：予定週を迎えた仔馬が生まれ、育成牧場に入る
    for (const p of pregnancies.filter(v => v.dueTime <= time)) {
      horses = [...horses, { ...p.foal, born: time }];
      events.set(p.foal.id, ['誕生！ 父' + p.sireName + '・母' + p.damName]);
    }
    pregnancies = pregnancies.filter(v => v.dueTime > time);
    const occupied = horses.filter(h => !h.retired).length + pregnancies.length;
    if (points < RELIEF_THRESHOLD && racingCount(horses) === 0 && occupied < game.stableCap && time >= (giftReadyAt ?? 0)) {
      const gift = { ...makeReliefHorse(horses), ageDue: time + HORSE_AGE_WEEKS };
      horses = [...horses, gift];
      giftReadyAt = time + RELIEF_COOLDOWN;
      events.set(gift.id, ['知り合いの牧場から預かった']);
    }
  }
  const report = horses.filter((h, i) => !before[i]?.retired).map(h => {
    const old = before.find(v => v.id === h.id) ?? h;
    const parts = h.values.map((value, i) => (value !== old.values[i] ? stats[i] + (value > old.values[i] ? ' +' : ' ') + (value - old.values[i]) : '')).filter(Boolean);
    const total = h.values.reduce((sum, value, i) => sum + value - old.values[i], 0);
    const gains = parts.join('・') + (parts.length > 1 ? '（計 ' + (total > 0 ? '+' : '') + total + '）' : '');
    const status = h.retired ? '引退' : h.foalUntil !== undefined ? '育成中' : forms[h.form] + '・疲労 ' + h.fatigue + '%';
    const injury = h.injury ? '休養 残り' + h.injury + '週' + (h.injuryName ? '（' + h.injuryName + '）' : '') : h.recovery ? 'ケガ明け' : '';
    return h.name + '｜' + [gains, status, injury, ...(events.get(h.id) ?? [])].filter(Boolean).join(' / ');
  });
  // 出馬表：開催前のものは残す。馬券（前売りを含む）のあるレースは、開催週に入ったら自分の馬を最新の状態にし、
  // 出られなくなっていれば出走取消として、その馬を含む馬券を返還。開催されずに過ぎた馬券は全額返還（二重精算・取り残し防止）
  const cardNotes: string[] = [];
  const cards: Record<string, Card> = {};
  for (const [key, card] of Object.entries(game.cards)) {
    const race = races.find(r => raceKey(game.time, r) === key);
    const upcoming = !!race && year(time) === year(game.time) && race.week >= week(time);
    if (!card.tickets.length) { if (upcoming) cards[key] = card; continue; }
    if (!race || !upcoming) {
      const back = card.tickets.reduce((sum, t) => sum + t.stake, 0);
      points += back;
      cardNotes.push((race?.title ?? 'レース') + '｜開催されなかった馬券 ' + formatYen(back) + ' を返還');
      continue;
    }
    if (race.week !== week(time)) { cards[key] = card; continue; }
    const day = raceDayCard({ ...game, time, horses }, race, card);
    points += day.refund;
    if (day.note) cardNotes.push(day.note);
    else cardNotes.push(race.title + '｜前売りの馬券があります（今週発走）');
    cards[key] = day.card;
  }
  report.unshift('オーナー手当 +' + formatYen(allowanceTotal));
  if (boardingTotal) report.unshift('預託料 -' + formatYen(boardingTotal));
  report.unshift(...refundLines);
  report.unshift(...cardNotes);
  const lastTraining: TrainingLog[] = horses.flatMap(h => {
    const old = before.find(v => v.id === h.id);
    if (!old || old.retired) return [];
    const session = sessions.get(h.id);
    return [{
      id: h.id, name: h.name, before: old.values, after: h.values, weeks: count, kind: kinds.get(h.id) ?? 'rest',
      ...(session ? { session: session.name } : {}), ...(hurtNames.has(h.id) ? { injury: hurtNames.get(h.id) } : {}),
      form: h.form, fatigue: h.fatigue,
    }];
  });
  return { ...game, premium: undefined as Game['premium'], premiumTicket: undefined as Game['premiumTicket'], items, time, points, horses, cards, report, market: makeMarket(time), pregnancies, lastTraining, ...(giftReadyAt !== undefined ? { giftReadyAt } : {}) };
}

const menuKinds: TrainingKind[] = ['hill', 'wood', 'pool', 'pair', 'gate', 'rest', 'adjust'];
/** 1週のメニューのうち、いちばん多い調教の種類（演出に使う） */
export function dominantKind(sequence: number[]): TrainingKind {
  const counts = new Map<TrainingKind, number>();
  for (const index of sequence) {
    const kind = menuKinds[index] ?? 'rest';
    if (kind !== 'rest' && kind !== 'adjust') counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (best) return best[0];
  return sequence.some(i => i === 6) ? 'adjust' : 'rest';
}

/** 有料調教 i 番の調教券のアイテムID */
export const ticketItem = (menu: number) => 'ticket-' + menu;
/** 持ち物の個数を増減する（0になった項目は消す） */
export function addItem(items: Record<string, number> | undefined, id: string, delta: number): Record<string, number> | undefined {
  const next = { ...(items ?? {}) };
  const count = (next[id] ?? 0) + delta;
  if (count > 0) next[id] = count; else delete next[id];
  return Object.keys(next).length ? next : undefined;
}

/**
 * 有料調教を選ぶ／取り消す（代金は選んだ時点で払い、取り消すと全額戻る）。買えない場合は null。
 * useTicket=true なら代金の代わりに調教券を1枚使う（取り消すと券が戻る）
 */
export function setPremium(game: Game, horseId: string, index: number | null, reserved = 0, useTicket = false): Game | null {
  const old = game.premium?.[horseId];
  const oldTicket = old !== undefined && !!game.premiumTicket?.includes(horseId);
  const refund = old === undefined || oldTicket ? 0 : premiumMenus[old]?.price ?? 0;
  let items = oldTicket ? addItem(game.items, ticketItem(old), 1) : game.items;
  const next = { ...(game.premium ?? {}) };
  delete next[horseId];
  let tickets = (game.premiumTicket ?? []).filter(id => id !== horseId);
  let points = game.points + refund;
  if (index !== null) {
    const m = premiumMenus[index];
    if (!m) return null;
    if (useTicket) {
      if (!(items?.[ticketItem(index)])) return null;
      items = addItem(items, ticketItem(index), -1);
      tickets = [...tickets, horseId];
    } else {
      if (points - reserved < m.price) return null;
      points -= m.price;
    }
    next[horseId] = index;
  }
  const premium = Object.keys(next).length ? next : undefined;
  return { ...game, points, premium, items, premiumTicket: premium && tickets.length ? tickets : undefined };
}

// ───────── 出馬表 ─────────
export function field(game: Game, race: Race, registered: string | null, jockeyId?: string): Entry[] {
  const random = seeded(raceKey(game.time, race));
  const active = game.horses.find(h => h.id === registered);
  const size = 8;
  const gate = Math.floor(random() * size);
  const taken = new Set(active ? [active.name] : []);
  const names = shuffle(random, cpuNames.filter(n => !taken.has(n)));
  const band = race.distance <= 1400 ? 0 : race.distance <= 1800 ? 1 : race.distance <= 2400 ? 2 : 3;
  const going = goingFor(game.time, race);
  const early = year(game.time) === 1 && race.week <= 6 && race.level <= 1;
  return Array.from({ length: size }, (_, i) => {
    const owned = i === gate && !!active;
    const cpu = makeHorse('cpu-' + raceKey(game.time, race) + '-' + i, names[i % names.length], 0, (early ? 540 + race.level * 32 : 430 + race.level * 58), random);
    cpu.age = race.age ?? 3 + Math.floor(random() * 4);
    cpu.apt[band] = 4 + Math.floor(random() * 4);
    cpu.apt[race.surface === '芝' ? 4 : 5] = 4 + Math.floor(random() * 4);
    cpu.form = 1 + Math.floor(random() * 4);
    cpu.fatigue = Math.floor(random() * 30);
    cpu.recovery = random() < 0.08;
    cpu.level = race.level;
    const h = owned && active ? active : cpu;
    return { number: i + 1, frame: i + 1, horse: h, strength: strength(h, race, { going }), owned, jockeyId: owned ? jockeyOf(jockeyId).id : automaticJockey(i + 1) };
  });
}

/**
 * 馬券を買ってある（前売りを含む）出馬表を、開催週の状態にする。
 * 自分の馬は最新の能力・調子で走る。出走できなくなっていたら（ケガ・疲労・クラス違い・売却など）出走取消にして、
 * その枠には別の馬を入れ、その馬を含む馬券（枠連はその枠を含む馬券）と登録料を返還する
 */
export function raceDayCard(game: Game, race: Race, card: Card): { card: Card; refund: number; note?: string } {
  const own = card.entries.find(e => e.owned);
  if (!own) return { card, refund: 0 };
  const horse = game.horses.find(h => h.id === own.horse.id);
  if (horse && eligible(horse, race))
    return { card: { ...card, entries: card.entries.map(e => (e === own ? { ...e, horse, strength: strength(horse, race, { going: goingFor(game.time, race) }) } : e)) }, refund: 0 };
  const size = card.entries.length;
  const names = new Set(card.entries.filter(e => e !== own).map(e => e.horse.name));
  const pool = field(game, race, null);
  const sub = [pool[own.number - 1], ...pool].find(e => e && !names.has(e.horse.name)) ?? pool[own.number - 1];
  const entry: Entry = { ...sub, number: own.number, frame: own.frame, owned: false, jockeyId: automaticJockey(own.number) };
  const hit = (t: Ticket) => (t.type === 2 ? t.numbers.includes(frameOf(own.number, size)) : t.numbers.includes(own.number));
  const tickets = card.tickets.filter(t => !hit(t));
  const back = card.tickets.filter(hit).reduce((sum, t) => sum + t.stake, 0);
  const fee = card.registrationFee ?? 0;
  const name = horse?.name ?? horseName(game, own.horse.id, own.horse.name);
  return {
    card: { ...card, registered: null, registrationFee: undefined, entries: card.entries.map(e => (e === own ? entry : e)), tickets },
    refund: back + fee,
    note: race.title + '｜' + name + 'が出走取消。' + (back ? 'この馬を含む馬券 ' + formatYen(back) + (fee ? '・登録料 ' + formatYen(fee) : '') + ' を返還' : fee ? '登録料 ' + formatYen(fee) + ' を返還' : '馬券の返還はありません'),
  };
}

export function cardFor(game: Game, race: Race): Card {
  const saved = game.cards[raceKey(game.time, race)];
  if (saved?.tickets.length) return saved;
  const registered = saved?.registered ?? null;
  return { ...saved, registered, entries: field(game, race, registered, saved?.jockeyId), tickets: [] };
}

// ───────── レース開催 ─────────
export const prizeTable = [7_000_000, 5_900_000, 8_200_000, 11_900_000, 18_100_000, 21_000_000, 43_000_000, 70_000_000, 150_000_000];
const prizeShare = [1, 0.4, 0.25, 0.15, 0.1];
export const prizeFor = (race: Race, rank: number) =>
  Math.round((race.prize ?? races.find(r => r.title === race.title)?.prize ?? prizeTable[race.level] ?? 0) * (prizeShare[rank] ?? 0));
export const registrationFee = (race: Race) => race.level <= 1 ? 0 : Math.floor(prizeFor(race, 0) / 10_000) * 100;
export const registrationFeeLabel = (race: Race) => {
  const fee = registrationFee(race);
  return fee ? formatYen(fee) : '無料';
};
export const horseName = (game: Game, id: string, fallback: string) => game.horses.find(h => h.id === id)?.name ?? game.soldHorses.find(s=>s.horse.id===id)?.horse.name ?? fallback;
const KEEP_TIMELINE = 30;

export function runRace(game: Game, race: Race, card: Card, random: Random = Math.random): { game: Game; result: Result } {
  const key = raceKey(game.time, race);
  const existing = game.history.find(r => r.key === key);
  if (existing) return { game, result: existing };

  const going = goingFor(game.time, race);
  const sim = simulateRace(race, card.entries, random, { model: 2, going });
  const order = sim.finish.map(n => card.entries.find(e => e.number === n)).filter((e): e is Entry => !!e);
  const odds = makeOdds(card.entries, card.tickets, oddsContext(game.time, race));
  const size = card.entries.length;
  const payouts = card.tickets.map(t => {
    const hit = winningCombos(t.type, sim.finish, size).some(ns => combo(t.type, ns) === combo(t.type, t.numbers));
    return hit ? Math.round(t.stake * odds(t.type, t.numbers, 0, sim.finish)) : 0;
  });
  const prizes = order.map((e, i) => (e.owned ? prizeFor(race, i) : 0));
  const prize = prizes.reduce((a, b) => a + b, 0);
  const returned = payouts.reduce((a, b) => a + b, 0);
  const notes = [...sim.notes];
  const report: string[] = [];
  const starters = order.filter(e => e.owned).length;
  const startPay = starters * START_ALLOWANCE;
  if (startPay) report.push('出走手当 +' + formatYen(startPay));

  const horses = game.horses.map(h => {
    const index = order.findIndex(e => e.owned && e.horse.id === h.id);
    if (index === -1) return h;
    const fatigue = Math.min(100, h.fatigue + Math.round(12 + race.distance / 250));
    const formMove = index === 0 && random() < 0.5 ? 1 : index >= size - 2 && random() < 0.4 ? -1 : 0;
    let updated: Horse = {
      ...h,
      level: index === 0 ? Math.min(8, Math.max(race.level + 1, h.level)) : h.level === 0 ? 1 : h.level,
      wins: h.wins + Number(index === 0),
      starts: (h.starts ?? 0) + 1,
      earnings: (h.earnings ?? 0) + prizes[index],
      fatigue,
      form: clamp(h.form + formMove, 0, 4),
      recovery: false,
    };
    if (random() < 0.002 * injuryFactor(fatigue, h.age) * (h.frailty ?? 1)) {
      const hurt = rollInjury(fatigue, random);
      updated = { ...updated, injury: hurt.weeks, injuryName: hurt.name };
      const line = h.name + '｜レース後に' + hurt.name + '（全治' + hurt.weeks + '週）';
      notes.push(line);
      report.push(line);
    }
    return updated;
  });

  const result: Result = {
    key, race, order, payouts, tickets: card.tickets, prize,
    times: sim.times, finishTimes: sim.finishTimes, margins: sim.margins, timeline: sim.timeline, pace: sim.pace, notes,
    winOdds: card.entries.map(e => odds(0, [e.number])),
    model: 2, going,
  };
  const cards = { ...game.cards };
  delete cards[key];
  const history = [result, ...game.history.map((r, i) => (i + 1 >= KEEP_TIMELINE && r.timeline.length ? { ...r, timeline: [] } : r))];
  const owed = game.debt ?? 0;
  const repayment = Math.min(owed, Math.floor(prize * LOAN_REPAY_RATE));
  if (repayment) report.unshift('借入返済 -' + formatYen(repayment));
  return {
    result,
    game: {
      ...game, horses, cards, history,
      points: Math.max(0, game.points - card.entries.filter(e => e.owned).reduce((sum, e) => sum + jockeyOf(e.jockeyId).fee, 0)) + prize - repayment + returned + startPay,
      prize: game.prize + prize, returned: game.returned + returned,
      debt: owed - repayment,
      report: report.length ? [...report, ...game.report] : game.report,
    },
  };
}