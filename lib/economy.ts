export const BOARDING_FEE = 50_000;
export const OWNER_ALLOWANCE = 500_000;
/** 出走手当（実際のJRAと同じく、着順に関係なく自分の馬が1回走るごとに出る。v16.23）。預託料が手当を上回る大きな厩舎でも、走らせれば所持金が0のまま動かなくならない */
export const START_ALLOWANCE = 400_000;
export const RELIEF_THRESHOLD = 1_000_000;
export const LOAN_AMOUNT = 10_000_000;
export const LOAN_REPAY_RATE = 0.2;
export const RELIEF_COOLDOWN = 8;
export const YEN_PER_POINT = 3000;
/** 厩舎の上限：最初は50頭（以前のセーブも50頭に引き上げ）。10頭ずつ拡張でき、最大100頭 */
export const DEFAULT_STABLE_CAP = 50;
export const MAX_STABLE_CAP = 100;
export const STABLE_STEP = 10;
/** 拡張の価格（段階ごとに上がる）：50→60 3,000万・60→70 5,000万・70→80 8,000万・80→90 1.2億・90→100 1.8億円 */
export const EXPANSION_PRICES = [30_000_000, 50_000_000, 80_000_000, 120_000_000, 180_000_000];
export const expansionPrice = (cap: number) =>
  EXPANSION_PRICES[Math.min(EXPANSION_PRICES.length - 1, Math.max(0, Math.floor((cap - DEFAULT_STABLE_CAP) / STABLE_STEP)))];
/** 拡張後の上限 */
export const expandedCap = (cap: number) => Math.min(MAX_STABLE_CAP, cap + STABLE_STEP);
export const gachaPrice = (count: number) => count === 10 ? 27_000_000 : 3_000_000;
/** 繁殖馬ガチャ（配合の親になる引退馬）：1連 500万・10連 4,500万円 */
export const breederGachaPrice = (count: number) => count === 10 ? 45_000_000 : 5_000_000;
/** アイテムガチャ（エサ・調教券）：1連 50万・10連 450万円 */
export const itemGachaPrice = (count: number) => count === 10 ? 4_500_000 : 500_000;
/**
 * 金額を「兆・億・万」で区切った文字列の配列にする（端数も落とさない）。100万円未満はカンマ区切りのまま。
 * 例：49,000,000 → ['4,900万円']、1,234,567,890 → ['12億', '3,456万', '7,890円']
 */
export function yenParts(value: number): string[] {
  const v = Math.round(value), sign = v < 0 ? '-' : '';
  let rest = Math.abs(v);
  if (rest < 1_000_000) return [sign + rest.toLocaleString('ja-JP') + '円'];
  const out: string[] = [];
  for (const [unit, label] of [[1e12, '兆'], [1e8, '億'], [1e4, '万']] as const) {
    const n = Math.floor(rest / unit);
    rest -= n * unit;
    if (n) out.push(n.toLocaleString('ja-JP') + label);
  }
  if (rest) out.push(rest.toLocaleString('ja-JP'));
  out[out.length - 1] += '円';
  out[0] = sign + out[0];
  return out;
}
/** 端数を落とさない「億・万」表記（100万円未満はカンマ区切り） */
export const formatYenJa = (value: number) => yenParts(value).join('');
export const formatYen = (value: number, compact = false) => {
  if (!compact || Math.abs(value) < 10_000) return value.toLocaleString('ja-JP') + '円';
  const unit = Math.abs(value) >= 100_000_000 ? 100_000_000 : 10_000;
  return (value / unit).toLocaleString('ja-JP', { maximumFractionDigits: unit === 10_000 ? 0 : 1 }) + (unit === 10_000 ? '万円' : '億円');
};
