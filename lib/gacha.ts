// lib/gacha.ts
// ガチャの種類：新馬ガチャ（game.ts の drawHorses）・ピックアップガチャ（3頭それぞれ別のガチャ）・繁殖馬ガチャ・アイテムガチャ
import { BROODMARE_MAX_AGE } from './breeding';
import { GACHA_CEILING_BONUS, GACHA_RATES, HORSE_AGE_WEEKS, PICKUP_COUNT, PICKUP_WEEKS, STAT_MAX, addItem, gachaBase, gachaHorse, isRacing, makeAptitude, makeHorse, pickupNames, pickupPeriod, type Game, type Horse } from './game';
import { clamp, seeded } from './random';
import { horseNames } from './roster';

const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2));
const rollRarity = (random: () => number, ssr: number, sr: number) => { const r = random(); return r < ssr ? 2 : r < ssr + sr ? 1 : 0; };

// ───────── ピックアップガチャ（1頭ごとに別のガチャ） ─────────
export { PICKUP_COUNT, PICKUP_WEEKS, pickupNames };
/** ピックアップは1頭ごとに別のガチャ：その馬 2%・ほかのSSR 1%（SSR合計は通常と同じ3%）・SR 22%・R 75% */
export const PICKUP_RATES = { pick: 0.02, ssr: GACHA_RATES.ssr - 0.02, sr: GACHA_RATES.sr };
/**
 * 別格の馬：ピックアップされたときは決まった能力で、排出率は1%（ほかのSSR 2%、SSR合計は3%のまま）。
 * 能力の順は [スピード, スタミナ, パワー, 瞬発力, 根性, 賢さ]、適性は [短距離, マイル, 中距離, 長距離, 芝, ダート]
 */
export const SPECIAL_PICKUPS: Record<string, { values: number[]; potential: number[]; apt: number[]; style: number; growth: number; rate: number }> = {
  'ディープインパクト': { values: [820, 780, 740, 880, 760, 760], potential: [1200, 1180, 1160, 1200, 1170, 1160], apt: [3, 6, 7, 7, 7, 2], style: 3, growth: 1, rate: 0.01 },
};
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
/** 成長限界がSSS（1150以上）になってよい能力の数（別格のディープ以外のピックアップ馬） */
export const PICKUP_SSS_MAX = 4;
const SSS_CEILING = 1150;
/**
 * ピックアップ馬の成長限界を、SSS（1150以上）が最大4つになるように整える。
 * 高い順に4つを残し、残りは 1100〜1145 の SS に下げる（期間ごとに決まった値・同じ値に揃えない）
 */
export function capPickupCeiling(potential: number[], values: number[], id: string) {
  const high = potential.map((p, i) => [p, i] as const).filter(([p]) => p >= SSS_CEILING)
    .sort((a, b) => b[0] - a[0] || values[b[1]] - values[a[1]] || a[1] - b[1]);
  if (high.length <= PICKUP_SSS_MAX) return [...potential];
  const random = seeded(id + '-cap'), out = [...potential], used = new Set<number>();
  for (const [, i] of high.slice(PICKUP_SSS_MAX)) {
    let v = 1100 + Math.floor(random() * 46);
    while (used.has(v)) v = v >= 1145 ? 1100 : v + 1;
    used.add(v);
    out[i] = Math.max(values[i], Math.min(SSS_CEILING - 5, v));
  }
  return out;
}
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
    const base = makeHorse(id, names[k], 2, gachaBase(2), random, GACHA_CEILING_BONUS);
    const rolled = Math.floor(random() * 6), blaze = Math.floor(random() * 4);
    const special = SPECIAL_PICKUPS[base.name];
    const fixed = special ? { values: [...special.values], potential: [...special.potential], apt: [...special.apt], style: special.style, growth: special.growth } : {};
    const capped = special ? {} : { potential: capPickupCeiling(base.potential, base.values, id) };
    return { ...base, ...capped, ...fixed, sex: pickupSex[base.name] ?? '牡', appearance: { coat: pickupCoat[base.name] ?? (rolled === 5 ? 0 : rolled), blaze } };
  });
  const endsAt = (period + 1) * PICKUP_WEEKS + 1;
  return { horses, period, endsAt, weeksLeft: endsAt - Math.max(1, time) };
}

/**
 * k 番目のピックアップ馬のガチャを count 回まわす。
 * 「ほかのSSR」には今期のピックアップ3頭の馬名を入れない（表示と違う能力の同名馬が出ないように）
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
  const values = Array.from({ length: 6 }, () => clamp(breederBase[rarity] + Math.floor(random() * 60), 0, STAT_MAX));
  const potential = values.map(v => clamp(v + 80 + Math.floor(random() * 60), 0, STAT_MAX));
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
  { id: 'royal', name: '秘伝の配合飼料', rarity: 2, kind: 'feed', effect: '全能力が12ずつ上がる（成長限界まで）' },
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
 * エサの値段（1個）。にんじん 20万・オーツ麦 60万・秘伝の配合飼料 500万円。
 * アイテムガチャ（1連50万・10連450万）より割高にして、ガチャの価値を残す（配合飼料は成長限界までしか伸びない）
 */
export const FEED_PRICES: Record<string, number> = { carrot: 200_000, oats: 600_000, royal: 5_000_000 };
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
    { ...horse, values: horse.values.map((v, i) => Math.max(v, Math.min(horse.potential[i], v + 12))) };
  return { ...game, items: addItem(game.items, itemId, -1), horses: game.horses.map(h => (h.id === horseId ? fed : h)) };
}
