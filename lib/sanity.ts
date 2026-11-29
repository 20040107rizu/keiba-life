// lib/sanity.ts
// ほかのプレイヤーのデータ（ランキング・リーグの馬・カップの登録・レース結果）を読むときの「ありえない値」対策。
// 端末のデータを書き換えれば何でも送れてしまうので、読む側で、ふつうに遊んで届く範囲より十分大きい上限で切る。
// 上限の根拠（sim/long.ts・テスト）：能力・成長限界は配合を重ねても 1300 前後（ディープ 1250＋限界超えの伸び 8%以内）、
// 10シーズン遊んでも獲得賞金は 70億円ほど。上限はその何倍もとってあり、ふつうのプレイヤーには当たらない。
import { MAX_STABLE_CAP } from './economy';
import type { Horse } from './game';
import type { HorseScore, Summary } from './ranking';
import { sanitizeHorse } from './storage';

/** 能力・成長限界の上限（ふつうは 1350 まで） */
export const PEER_STAT_MAX = 1500;
/** 1週あたりに増やせる賞金の上限（G1をすべて勝っても1週 10億円に届かない。カップ1着10億円も含めて余裕をとる） */
export const PEER_PRIZE_PER_WEEK = 3_000_000_000;
/** 公開する馬（現役）の数の上限 */
export const PEER_HORSES_MAX = MAX_STABLE_CAP;
/** ゲーム内の週の上限（1,000シーズン） */
export const PEER_TIME_MAX = 52_000;

const finite = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const clamp = (v: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, finite(v, lo)));

/** そのゲーム内時間までに届きうる賞金の上限 */
export const prizeCap = (gameTime: number) => (clamp(gameTime, 1, PEER_TIME_MAX) + 52) * PEER_PRIZE_PER_WEEK;

/** ほかの人の馬：型を整え、能力・成長限界・年齢・成績を届く範囲に収める（壊れていれば null） */
export function plausibleHorse(raw: unknown, index: number, gameTime = PEER_TIME_MAX): Horse | null {
  const h = sanitizeHorse(raw, index);
  if (!h) return null;
  const potential = h.potential.map(v => clamp(v, 0, PEER_STAT_MAX));
  const values = h.values.map((v, i) => clamp(v, 0, Math.min(PEER_STAT_MAX, Math.round(potential[i] * 1.1))));
  const starts = Math.round(clamp(h.starts, 0, 5000));
  return {
    ...h, values, potential,
    age: Math.round(clamp(h.age, 2, 40)),
    starts, wins: Math.round(clamp(h.wins, 0, starts)),
    earnings: clamp(h.earnings, 0, prizeCap(gameTime)),
    level: Math.round(clamp(h.level, 0, 8)),
  };
}

/** ほかの人の馬の一覧（現役だけ・上限の頭数まで） */
export function plausibleHorses(raw: unknown, gameTime: number): Horse[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, PEER_HORSES_MAX).map((h, i) => plausibleHorse(h, i, gameTime)).filter((h): h is Horse => !!h && !h.retired);
}

const plausibleScore = (s: unknown): HorseScore | null => {
  if (!s || typeof s !== 'object') return null;
  const v = s as Record<string, unknown>;
  return {
    id: String(v.id ?? ''), name: String(v.name ?? '').slice(0, 30),
    total: clamp(v.total, 0, PEER_STAT_MAX * 6), streak: Math.round(clamp(v.streak, 0, 500)),
    growth: clamp(v.growth, -PEER_STAT_MAX * 6, PEER_STAT_MAX * 6), score: clamp(v.score, 0, 500 * 120 + PEER_STAT_MAX * 6),
  };
};

/** ランキングの成績：賞金・回収・最高払戻は、そのゲーム内時間で届く範囲まで。G1は1週1勝まで */
export function plausibleSummary(raw: unknown, gameTime: number): Summary {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const cap = prizeCap(gameTime);
  const spent = clamp(v.spent, 0, cap * 10);
  return {
    prize: clamp(v.prize, 0, cap),
    g1: Math.round(clamp(v.g1, 0, clamp(gameTime, 1, PEER_TIME_MAX))),
    spent,
    returned: clamp(v.returned, 0, cap * 10),
    bestPayout: clamp(v.bestPayout, 0, cap),
    strongest: (Array.isArray(v.strongest) ? v.strongest : []).slice(0, 20).map(plausibleScore).filter((s): s is HorseScore => !!s),
    hot: (Array.isArray(v.hot) ? v.hot : []).slice(0, 20).map(plausibleScore).filter((s): s is HorseScore => !!s),
  };
}

/** 共有されたレース結果の金額：厩舎賞金は1レース 20億円、馬券は1枚 1兆円・払戻は 1,000億円まで */
export function plausibleMoney(prize: unknown, tickets: { type: number; numbers: number[]; stake: number; payout: number }[]) {
  return {
    prize: clamp(prize, 0, 2_000_000_000),
    tickets: (Array.isArray(tickets) ? tickets : []).slice(0, 500).map(t => ({
      type: Math.round(clamp(t?.type, 0, 7)), numbers: Array.isArray(t?.numbers) ? t.numbers.slice(0, 3).map(n => Math.round(clamp(n, 1, 18))) : [],
      stake: clamp(t?.stake, 0, 1e12), payout: clamp(t?.payout, 0, 1e11),
    })),
  };
}
