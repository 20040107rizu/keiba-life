// lib/gacha.ts
// ガチャの種類：新馬ガチャ（game.ts の drawHorses）・ピックアップガチャ（3頭それぞれ別のガチャ）・繁殖馬ガチャ・アイテムガチャ
import { BROODMARE_MAX_AGE } from './breeding';
import { GACHA_CEILING_BONUS, SSS_CEILING_MAX, capSssCeiling, GACHA_RATES, HORSE_AGE_WEEKS, PICKUP_COUNT, PICKUP_WEEKS, addItem, softCeiling, gachaBase, gachaHorse, isRacing, makeAptitude, makeHorse, pickupNames, pickupPeriod, year, type Game, type Horse } from './game';
import { clamp, seeded } from './random';
import { horseNames } from './roster';

const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2));
const rollRarity = (random: () => number, ssr: number, sr: number) => { const r = random(); return r < ssr ? 2 : r < ssr + sr ? 1 : 0; };

// ───────── ピックアップガチャ（1頭ごとに別のガチャ） ─────────
export { PICKUP_COUNT, PICKUP_WEEKS, pickupNames };
/**
 * ピックアップは1頭ごとに別のガチャ：その馬 0.6%（平均約167回に1回）・ほかのSSR 2.4%（SSR合計は通常と同じ3%）・SR 22%・R 75%。
 * v16.20 で 2% → 0.6%（約50回 → 約167回）。天井はない
 */
export const PICKUP_PICK_RATE = 0.006;
export const PICKUP_RATES = { pick: PICKUP_PICK_RATE, ssr: GACHA_RATES.ssr - PICKUP_PICK_RATE, sr: GACHA_RATES.sr };
/**
 * 別格の馬：ピックアップされたときは決まった能力で、排出率は0.4%（平均250回に1回。ほかのSSR 2.6%、SSR合計は3%のまま。v16.20 で 1% → 0.4%）。
 * 能力の順は [スピード, スタミナ, パワー, 瞬発力, 根性, 賢さ]、適性は [短距離, マイル, 中距離, 長距離, 芝, ダート]
 */
export const SPECIAL_PICKUPS: Record<string, { values: number[]; potential: number[]; apt: number[]; style: number; growth: number; rate: number }> = {
  'ディープインパクト': { values: [820, 780, 740, 880, 760, 760], potential: [1250, 1230, 1210, 1250, 1220, 1210], apt: [3, 6, 7, 7, 7, 2], style: 3, growth: 1, rate: 0.004 },
};
/** v16.18 までのディープの成長限界（上限1200のころ）。セーブにこの値のまま残っていれば読み込み時に今の値へ */
export const OLD_DEEP_POTENTIAL = [1200, 1180, 1160, 1200, 1170, 1160];
export const isSpecialPickup = (name: string) => !!SPECIAL_PICKUPS[name];
/** そのピックアップ馬のガチャの排出率（ピックアップ馬・ほかのSSR・SR・R） */
export function pickupRates(name: string) {
  const pick = SPECIAL_PICKUPS[name]?.rate ?? PICKUP_RATES.pick;
  return { pick, ssr: GACHA_RATES.ssr - pick, sr: GACHA_RATES.sr, r: 1 - GACHA_RATES.ssr - GACHA_RATES.sr };
}

/** ピックアップ馬の性別（実在の馬名なので実際の性別に合わせる。ここに無いSSRの馬名は牡） */
const pickupSex: Record<string, string> = { 'アーモンドアイ': '牝', 'ウオッカ': '牝', 'ジェンティルドンナ': '牝' };
/** ピックアップ馬の毛色（horse-art の coats の番号：0 鹿毛・1 黒鹿毛・2 青鹿毛・3 栗毛・4 芦毛）。実在の馬に合わせる */
const pickupCoat: Record<string, number> = {
  'ディープインパクト': 0, 'オルフェーヴル': 3, 'キタサンブラック': 0, 'アーモンドアイ': 0, 'イクイノックス': 2, 'シンボリルドルフ': 0,
  'ナリタブライアン': 1, 'オグリキャップ': 4, 'ウオッカ': 0, 'ジェンティルドンナ': 0, 'コントレイル': 2, 'ドウデュース': 0,
};
/**
 * ディープ以外のピックアップ馬は通常SSRより強い：今の能力 +40、成長限界の中心 +60（SSSは最大4つのまま）。
 * ただし合計はディープ（別格）より必ず下：能力の合計は ディープ−100、成長限界の合計は ディープ−40 まで
 */
export const PICKUP_VALUE_BONUS = 40;
export const PICKUP_CEILING_BONUS = 60;
const DEEP = SPECIAL_PICKUPS['ディープインパクト'];
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
function belowSpecial(values: number[], potential: number[]) {
  const v = [...values], p = [...potential];
  const trim = (a: number[], limit: number, floor: (i: number) => number) => {
    for (let excess = sum(a) - limit; excess > 0; excess--) {
      let best = -1;
      a.forEach((x, i) => { if (x > floor(i) && (best < 0 || x > a[best])) best = i; });
      if (best < 0) break;
      a[best]--;
    }
  };
  // SSSは必ず4つ（高い順に4つを1150以上へ。上限4つは capSssCeiling で済んでいる）
  [...p.keys()].sort((a, b) => p[b] - p[a] || a - b).slice(0, 4).forEach(i => { if (p[i] < 1150) p[i] = 1150 + Math.max(0, Math.round((p[i] - 1100) / 5)); });
  trim(v, sum(DEEP.values) - 100, () => 0);
  // 成長限界はSSでない能力（1150未満）から下げる。足りなければSSSも（1150は割らない）
  trim(p, sum(DEEP.potential) - 40, i => (p[i] < 1150 ? Math.max(v[i], 1100) : p[i]));
  trim(p, sum(DEEP.potential) - 40, i => Math.max(v[i], p[i] >= 1150 ? 1150 : 1100));
  return { values: v, potential: p.map((x, i) => Math.max(x, v[i])) };
}
/** ピックアップ馬の成長限界を、SSS（1150以上）が最大4つになるように整える（期間ごとに決まった値。中身は game.ts の capSssCeiling） */
export const PICKUP_SSS_MAX = SSS_CEILING_MAX;
export const capPickupCeiling = (potential: number[], values: number[], id: string) => capSssCeiling(potential, values, seeded(id + '-cap'));
/**
 * 今のピックアップ馬（4週ごとにSSRの馬名を3頭ずつ順番に入れ替え）。
 * 能力は期間ごとに固定で、引いた馬もこの能力で入厩する
 */
export function pickupFor(time: number) {
  const period = pickupPeriod(time);
  const names = pickupNames(time);
  const horses = Array.from({ length: PICKUP_COUNT }, (_, k): Horse => {
    const id = 'pickup-' + period + (k ? '-' + k : '');
    const random = seeded(id);
    const base = makeHorse(id, names[k], 2, gachaBase(2) + PICKUP_VALUE_BONUS, random, GACHA_CEILING_BONUS + PICKUP_CEILING_BONUS);
    const rolled = Math.floor(random() * 6), blaze = Math.floor(random() * 4);
    const special = SPECIAL_PICKUPS[base.name];
    const fixed = special ? { values: [...special.values], potential: [...special.potential], apt: [...special.apt], style: special.style, growth: special.growth } : {};
    const capped = special ? {} : belowSpecial(base.values, capPickupCeiling(base.potential, base.values, id));
    return { ...base, ...capped, ...fixed, sex: pickupSex[base.name] ?? '牡', appearance: { coat: pickupCoat[base.name] ?? (rolled === 5 ? 0 : rolled), blaze } };
  });
  const endsAt = (period + 1) * PICKUP_WEEKS + 1;
  return { horses, period, endsAt, weeksLeft: endsAt - Math.max(1, time) };
}

/**
 * k 番目のピックアップ馬のガチャを count 回まわす。
 * 「ほかのSSR」は通常SSRの馬名から（ピックアップの12頭は通常SSRに入っていないので、ほかのピックアップ馬は出ない）
 */
export function drawPickup(count: number, time: number, pick = 0, random: () => number = Math.random): Horse[] {
  const { horses: featured } = pickupFor(time);
  const target = featured[Math.max(0, Math.min(featured.length - 1, Math.floor(pick)))];
  const names = featured.map(h => h.name);
  const rate = pickupRates(target.name).pick;
  const one = (min = 0): Horse => {
    // min=1 は10連の保証枠：SR以上の中で同じ比率で引き直す
    const r = min ? random() * (GACHA_RATES.ssr + GACHA_RATES.sr) : random();
    if (r < rate)
      return { ...target, id: uid(), potential: [...target.potential], values: [...target.values], apt: [...target.apt], appearance: { ...target.appearance } };
    const quality = r < GACHA_RATES.ssr ? 2 : r < GACHA_RATES.ssr + GACHA_RATES.sr ? 1 : 0;
    return gachaHorse(quality, names);
  };
  const horses = Array.from({ length: count }, () => one());
  if (count >= 10 && horses.every(h => h.rarity === 0)) horses[count - 1] = one(1);
  return horses;
}

// ───────── 繁殖馬ガチャ ─────────
/** 繁殖牝馬・種牡馬として来る引退馬の名前（ゲームの種牡馬・お手伝いの繁殖牝馬とは別） */
export const breederNames = {
  mare: ['ビワハイジ', 'エアメサイア', 'シンハライト', 'スカーレットブーケ', 'フサイチパンドラ', 'ダンシングキイ', 'トゥザヴィクトリー', 'ハルーワスウィート', 'ドナブリーニ', 'ラヴズオンリーユー'],
  sire: ['ルーラーシップ', 'ハービンジャー', 'ブラックタイド', 'スクリーンヒーロー', 'ジャスタウェイ', 'ゴールドアリュール', 'クロフネ', 'ヘニーヒューズ', 'ネオユニヴァース', 'マンハッタンカフェ'],
};
/** 繁殖馬ガチャの排出は新馬ガチャと同じ（SSR 3%・SR 22%・R 75%、10連はSR以上1頭保証） */
export const BREEDER_RATES = GACHA_RATES;
/** ランク別の能力（引退時の能力の下限。ここから+60のばらつき） */
export const breederBase = [820, 900, 980];

function makeBreeder(rarity: number, taken: Set<string>, time: number, random: () => number): Horse {
  const sex = random() < 0.5 ? '牝' : '牡';
  const pool = breederNames[sex === '牝' ? 'mare' : 'sire'];
  const free = pool.filter(n => !taken.has(n));
  const name = (free.length ? free : pool)[Math.floor(random() * (free.length || pool.length))];
  taken.add(name);
  const values = Array.from({ length: 6 }, () => Math.max(0, breederBase[rarity] + Math.floor(random() * 60)));
  const potential = values.map(v => Math.round(softCeiling(v + 80 + Math.floor(random() * 60))));
  const g = random();
  return {
    id: 'breeder-' + uid(), name, age: 5 + Math.floor(random() * 4), ageDue: time + HORSE_AGE_WEEKS, sex, values, potential,
    growth: g < 0.3 ? 0 : g < 0.75 ? 1 : 2, apt: makeAptitude(random), style: Math.floor(random() * 4), form: 2,
    fatigue: 0, injury: 0, level: 0, wins: 0, starts: 0, earnings: 0, rarity, retired: true,
    // 毛色：実在の馬名なので、まれな白毛は出さない（クロフネは芦毛）
    appearance: { coat: name === 'クロフネ' ? 4 : Math.floor(random() * 4), blaze: Math.floor(random() * 4) },
  };
}

/** 繁殖馬ガチャを引く。引退馬として厩舎に入る（頭数の上限には数えない）。配合の父・母に選べる */
export function drawBreeders(game: Game, count: number, random: () => number = Math.random): Horse[] {
  const taken = new Set(game.horses.map(h => h.name));
  const rarities: number[] = Array.from({ length: count }, () => rollRarity(random, BREEDER_RATES.ssr, BREEDER_RATES.sr));
  if (count >= 10 && !rarities.some(r => r > 0)) rarities[count - 1] = random() < BREEDER_RATES.ssr / (BREEDER_RATES.ssr + BREEDER_RATES.sr) ? 2 : 1;
  return rarities.map(r => makeBreeder(r, taken, game.time, random));
}
export const breederRole = (h: Horse) => (h.sex === '牝' ? (h.age <= BROODMARE_MAX_AGE ? '繁殖牝馬' : '功労馬') : '種牡馬');

// ───────── アイテムガチャ ─────────
export type ItemDef = { id: string; name: string; rarity: number; kind: 'feed' | 'ticket'; effect: string };
/** ticket-N は premiumMenus[N] の有料調教を1回無料にする券 */
export const ITEMS: ItemDef[] = [
  { id: 'carrot', name: '特選にんじん', rarity: 0, kind: 'feed', effect: '疲労が25%減る' },
  { id: 'ticket-1', name: 'プール調教券', rarity: 0, kind: 'ticket', effect: '外厩のプール調教（40万円）が1回無料' },
  { id: 'oats', name: '高級オーツ麦', rarity: 1, kind: 'feed', effect: '調子が1段階上がり、疲労が10%減る' },
  { id: 'ticket-0', name: '坂路調教券', rarity: 1, kind: 'ticket', effect: '外厩の坂路調教（60万円）が1回無料' },
  { id: 'ticket-2', name: '併せ馬調教券', rarity: 1, kind: 'ticket', effect: 'トップ調教師との併せ馬（180万円）が1回無料' },
  { id: 'royal', name: '秘伝の配合飼料', rarity: 2, kind: 'feed', effect: '全能力が5ずつ上がる（成長限界まで・1頭につき1シーズン2回まで）' },
  { id: 'ticket-3', name: '海外遠征券', rarity: 2, kind: 'ticket', effect: '海外短期遠征（450万円）が1回無料' },
];
/** アイテム：SSR 5%・SR 25%・R 70%。同じランクの中は均等。10連はSR以上が1つ以上 */
export const ITEM_RATES = { ssr: 0.05, sr: 0.25 };
export const itemOf = (id: string) => ITEMS.find(i => i.id === id);
export const itemRate = (item: ItemDef) => {
  const share = [1 - ITEM_RATES.ssr - ITEM_RATES.sr, ITEM_RATES.sr, ITEM_RATES.ssr][item.rarity];
  return share / ITEMS.filter(i => i.rarity === item.rarity).length;
};

export function drawItems(count: number, random: () => number = Math.random): ItemDef[] {
  const pick = (rarity: number) => { const list = ITEMS.filter(i => i.rarity === rarity); return list[Math.floor(random() * list.length)]; };
  const out = Array.from({ length: count }, () => pick(rollRarity(random, ITEM_RATES.ssr, ITEM_RATES.sr)));
  if (count >= 10 && out.every(i => i.rarity === 0)) out[count - 1] = pick(random() < ITEM_RATES.ssr / (ITEM_RATES.ssr + ITEM_RATES.sr) ? 2 : 1);
  return out;
}
export function receiveItems(game: Game, items: ItemDef[]): Game {
  let owned = game.items;
  for (const item of items) owned = addItem(owned, item.id, 1);
  return { ...game, items: owned };
}

// ───────── エサ屋（お金で買う） ─────────
/**
 * エサの値段（1個）。にんじん 20万・オーツ麦 60万・秘伝の配合飼料 800万円（v16.20 で 500万→800万）。
 * アイテムガチャ（1連50万・10連450万）より割高にして、ガチャの価値を残す（配合飼料は成長限界までしか伸びない）
 */
export const FEED_PRICES: Record<string, number> = { carrot: 200_000, oats: 600_000, royal: 8_000_000 };
/** 秘伝の配合飼料（v16.20 で弱く）：全能力 +5（成長限界まで）、1頭につき1シーズン2回まで（お金で能力を買い続けられないように） */
export const ROYAL_GAIN = 5;
export const ROYAL_PER_SEASON = 2;
/** その馬に今シーズン与えた配合飼料の数（シーズンが変わると0） */
export const royalUsed = (horse: Horse, time: number) => (horse.royal && horse.royal.season === year(time) ? horse.royal.count : 0);
export const FEED_BUY_MAX = 99;
/** エサを買う。reserved（騎乗手当の予約分）は使わない。買えないときは例外 */
export function buyFeed(game: Game, itemId: string, count: number, reserved = 0): Game {
  const item = itemOf(itemId), price = FEED_PRICES[itemId];
  const n = Math.floor(count);
  if (!item || item.kind !== 'feed' || !price) throw new Error('そのエサは売っていません。');
  if (!(n >= 1 && n <= FEED_BUY_MAX)) throw new Error('数を選んでください（1〜' + FEED_BUY_MAX + '個）。');
  if (game.points - reserved < price * n) throw new Error('所持金が足りません。');
  return { ...game, points: game.points - price * n, items: addItem(game.items, itemId, n) };
}

/** エサを与えられない理由（与えられるときは空文字） */
export function feedBlock(game: Game, itemId: string, horse: Horse | undefined): string {
  const item = itemOf(itemId);
  if (!item || item.kind !== 'feed') return 'エサを選んでください。';
  if (!(game.items?.[itemId])) return item.name + 'を持っていません。';
  if (!horse || !isRacing(horse)) return '現役の馬にだけ与えられます。';
  if (itemId === 'carrot' && horse.fatigue <= 0) return horse.name + 'は疲れていません。';
  if (itemId === 'oats' && horse.form >= 4 && horse.fatigue <= 0) return horse.name + 'はすでに絶好調です。';
  if (itemId === 'royal' && horse.values.every((v, i) => v >= horse.potential[i])) return horse.name + 'は成長限界に達しています。';
  if (itemId === 'royal' && royalUsed(horse, game.time) >= ROYAL_PER_SEASON) return horse.name + 'には今シーズンもう与えられません（1シーズン' + ROYAL_PER_SEASON + '回まで）。';
  return '';
}
/** エサを与える（効果はすぐに出る）。与えられないときは例外 */
export function feedHorse(game: Game, itemId: string, horseId: string): Game {
  const horse = game.horses.find(h => h.id === horseId);
  const block = feedBlock(game, itemId, horse);
  if (block || !horse) throw new Error(block || '馬が見つかりません。');
  const fed: Horse =
    itemId === 'carrot' ? { ...horse, fatigue: Math.max(0, horse.fatigue - 25) } :
    itemId === 'oats' ? { ...horse, form: Math.min(4, horse.form + 1), fatigue: Math.max(0, horse.fatigue - 10) } :
    { ...horse, values: horse.values.map((v, i) => Math.max(v, Math.min(horse.potential[i], v + ROYAL_GAIN))), royal: { season: year(game.time), count: royalUsed(horse, game.time) + 1 } };
  return { ...game, items: addItem(game.items, itemId, -1), horses: game.horses.map(h => (h.id === horseId ? fed : h)) };
}
