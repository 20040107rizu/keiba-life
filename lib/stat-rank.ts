// lib/stat-rank.ts
// 能力値（上限なし。1150 を超えると成長限界が伸びにくい）を D〜SSS のランクで表す。SSS より上は作らず、値そのものを見せる。セーブには保存せず、値からその場で求める
//
// しきい値の根拠（scripts なしで lib/game.ts の生成式から）：
//  - ガチャの入厩時の能力：R 420〜570・SR 530〜680・SSR 640〜790（gachaBase＋0〜149）→ だいたい D〜A
//  - 成長限界（potential）：R 880〜1080・SR 980〜1180・SSR 1080〜約1220（ceiling±100、1150超は softCeiling で逓減）
//  - 毎週ふつうに調教すると、約2年（208週）で限界の約98%まで伸びる（限界の8割を超えると伸びが鈍る）
//  → SSS（1150以上）は、限界1150以上（SSRの約6割の能力・SRの一部）の馬を、何シーズンも休まず鍛えて届く
export const STAT_RANKS = [
  { label: 'D', min: 0 },
  { label: 'C', min: 500 },
  { label: 'B', min: 600 },
  { label: 'A', min: 700 },
  { label: 'S', min: 850 },
  { label: 'SS', min: 1000 },
  { label: 'SSS', min: 1150 },
] as const;
export type StatRankLabel = (typeof STAT_RANKS)[number]['label'];

/** ランクの段（0=D … 6=SSS） */
export function statTier(value: number): number {
  let tier = 0;
  STAT_RANKS.forEach((r, i) => { if (value >= r.min) tier = i; });
  return tier;
}
export const statRank = (value: number): StatRankLabel => STAT_RANKS[statTier(value)].label;
/** 次のランクまでの残り（SSS なら 0） */
export function toNextRank(value: number): number {
  const next = STAT_RANKS[statTier(value) + 1];
  return next ? next.min - value : 0;
}
