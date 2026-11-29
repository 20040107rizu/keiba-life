// lib/gacha-odds.ts
// ガチャの提供割合（1頭・1品ずつ）。実際に引く処理（game.ts の gachaHorse・gacha.ts の drawPickup / drawBreeders / drawItems）と同じ定数・同じ除外から計算する
import { GACHA_RATES, pickupNames, rarity as rarityNames } from './game';
import { BREEDER_RATES, ITEMS, ITEM_RATES, breederNames, itemRate, pickupRates } from './gacha';
import { horseNames, pickupHorseNames } from './roster';

/** ピックアップの12頭は、それぞれのピックアップガチャでしか出ない */
export const PICKUP_ONLY = 'ピックアップの12頭（' + pickupHorseNames.join('・') + '）は、それぞれのピックアップガチャでしか出ません。';

export type OddsEntry = { name: string; rate: number; note?: string };
export type OddsGroup = { label: string; rarity?: number; total: number; entries: OddsEntry[]; note?: string };
export type GachaOdds = { groups: OddsGroup[]; guarantee: string; footnotes: string[] };

/** ランク別の排出率（R・SR・SSR の順） */
const shares = (r: { ssr: number; sr: number }) => [1 - r.ssr - r.sr, r.sr, r.ssr];
/** 10連で10回ともRになる確率（このときだけ最後の1回をSR以上で引き直す） */
export const allRChance = (r: { ssr: number; sr: number }) => Math.pow(1 - r.ssr - r.sr, 10);

/** 同じランクの中は均等（gachaHorse：除外した馬名を抜いた残りから1頭。残りが無ければ全員から） */
function horseGroup(quality: number, total: number, exclude: string[]): OddsGroup {
  const skip = new Set(exclude);
  const left = horseNames[quality].filter(n => !skip.has(n));
  const pool = left.length ? left : horseNames[quality];
  return { label: rarityNames[quality], rarity: quality, total, entries: pool.map(name => ({ name, rate: total / pool.length })) };
}
const guaranteeText = (r: { ssr: number; sr: number }, what: string) =>
  `10連は、10回ともRになったとき（約${fmtRate(allRChance(r))}）だけ最後の1${what}をSR以上で引き直します（SSRとSRは ${fmtRate(r.ssr / (r.ssr + r.sr))}：${fmtRate(r.sr / (r.ssr + r.sr))} の比率）。そのため10連全体ではSR以上が上の表より少し出やすくなります。上の割合は1回ごとのものです。`;

/** 新馬ガチャ：SSR・SR・R とも同じランクの中で均等。ピックアップの12頭は SSR の馬名に入っていない（念のため今期の3頭も除外） */
export function horseGachaOdds(time: number): GachaOdds {
  const exclude = pickupNames(time), s = shares(GACHA_RATES);
  return {
    groups: [2, 1, 0].map(q => horseGroup(q, s[q], exclude)),
    guarantee: guaranteeText(GACHA_RATES, '頭'),
    footnotes: [PICKUP_ONLY],
  };
}

/** k 番目のピックアップガチャ：その馬（0.6%、別格は0.4%）・ほかのSSR（通常SSRの馬名。ピックアップの12頭は出ない）・SR・R */
export function pickupGachaOdds(time: number, k: number): GachaOdds {
  const names = pickupNames(time), name = names[Math.max(0, Math.min(names.length - 1, k))];
  const rate = pickupRates(name);
  const s = shares(GACHA_RATES);
  const other = horseGroup(2, rate.ssr, names);
  return {
    groups: [
      { label: 'ピックアップ', rarity: 2, total: rate.pick, entries: [{ name, rate: rate.pick, note: '絵の能力のまま入厩' }] },
      { ...other, label: 'ほかのSSR' },
      horseGroup(1, s[1], names), horseGroup(0, s[0], names),
    ],
    guarantee: guaranteeText(GACHA_RATES, '頭') + `引き直しの1頭が${name}になるのは ${fmtRate(rate.pick / (GACHA_RATES.ssr + GACHA_RATES.sr))}です。`,
    footnotes: [PICKUP_ONLY],
  };
}

/**
 * 繁殖馬ガチャ：牝馬・牡馬が半々、名前はそれぞれの10頭から均等（持っている馬と同じ名前は出ない。全員持っていれば全員から）。
 * ランク（能力の高さ）は名前と関係なく SSR・SR・R の割合で決まる
 */
export function breederGachaOdds(owned: string[]): GachaOdds {
  const have = new Set(owned);
  const group = (key: 'mare' | 'sire', label: string): OddsGroup => {
    const pool = breederNames[key], free = pool.filter(n => !have.has(n));
    const from = free.length ? free : pool;
    return { label, total: 0.5, entries: pool.map(name => from.includes(name)
      ? { name, rate: 0.5 / from.length } : { name, rate: 0, note: '持っているので出ません' }) };
  };
  const s = shares(BREEDER_RATES);
  return {
    groups: [group('mare', '繁殖牝馬'), group('sire', '種牡馬')],
    guarantee: guaranteeText(BREEDER_RATES, '頭'),
    footnotes: [
      `ランク（能力）は馬名と関係なく、SSR ${fmtRate(s[2])}・SR ${fmtRate(s[1])}・R ${fmtRate(s[0])} で決まります（どの馬もどのランクでも来ます）。`,
      '同じ10連の中では、同じ名前はなるべく重なりません（10頭とも出たあとは重なります）。',
    ],
  };
}

/** アイテムガチャ：同じランクの中で均等 */
export function itemGachaOdds(): GachaOdds {
  const s = shares(ITEM_RATES);
  return {
    groups: [2, 1, 0].map(q => ({ label: rarityNames[q], rarity: q, total: s[q],
      entries: ITEMS.filter(i => i.rarity === q).map(i => ({ name: i.name, rate: itemRate(i), note: i.effect })) })),
    guarantee: guaranteeText(ITEM_RATES, 'つ'),
    footnotes: [],
  };
}

/** 割合の表示（0.333…% → 0.33%、5.357% → 5.36%、3% → 3%） */
export function fmtRate(n: number) {
  const v = n * 100;
  const s = v >= 10 ? v.toFixed(1) : v.toFixed(2);
  return s.replace(/\.?0+$/, '') + '%';
}
