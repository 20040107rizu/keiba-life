export const BOARDING_FEE = 50_000;
export const OWNER_ALLOWANCE = 500_000;
export const RELIEF_THRESHOLD = 1_000_000;
export const LOAN_AMOUNT = 10_000_000;
export const LOAN_REPAY_RATE = 0.2;
export const RELIEF_COOLDOWN = 8;
export const YEN_PER_POINT = 3000;
export const DEFAULT_STABLE_CAP = 10;
export const MAX_STABLE_CAP = 30;
export const expansionPrice = (cap: number) => 5_000_000 + Math.max(0, Math.floor((cap - 10) / 2)) * 3_000_000;
export const gachaPrice = (count: number) => count === 10 ? 27_000_000 : 3_000_000;
/** 繁殖馬ガチャ（配合の親になる引退馬）：1連 500万・10連 4,500万円 */
export const breederGachaPrice = (count: number) => count === 10 ? 45_000_000 : 5_000_000;
/** アイテムガチャ（エサ・調教券）：1連 50万・10連 450万円 */
export const itemGachaPrice = (count: number) => count === 10 ? 4_500_000 : 500_000;
export const formatYen = (value: number, compact = false) => {
  if (!compact || Math.abs(value) < 10_000) return value.toLocaleString('ja-JP') + '円';
  const unit = Math.abs(value) >= 100_000_000 ? 100_000_000 : 10_000;
  return (value / unit).toLocaleString('ja-JP', { maximumFractionDigits: unit === 10_000 ? 0 : 1 }) + (unit === 10_000 ? '万円' : '億円');
};
