// lib/multi-bet.ts
// 馬券の買い方（v16.29）：通常・ボックス・ながし・フォーメーション（JRAのマークシート・即PATと同じ考え方）。
// 買うときに組み合わせへ展開し、1点ずつ普通の Ticket として保存する（払戻・オッズの計算は今までと同じ）。
// 同じ買い方で買った券には共通の g（買い方の記録）を付け、結果や購入済みの一覧では「三連複 ボックス 1-3-5-7（4点）」のようにまとめて見せる。
import { ordered, picks, types } from './odds';

export type BetMode = 'normal' | 'box' | 'nagashi' | 'formation';
/**
 * cols の意味：box＝[選んだ馬]、nagashi＝[軸, 相手]、formation＝[1着(1頭目), 2着(2頭目), 3着(3頭目)]、normal＝[選んだ順]。
 * pos：着順のある券種のながしで、軸を置く着（0始まり。未指定なら1着から順に）。multi：マルチ（軸と相手の着順を問わない）。
 */
export type BetPlan = { type: number; mode: BetMode; cols: number[][]; multi?: boolean; pos?: number[] };

/** 1回に買える点数の上限（三連単ボックス7頭＝210点は買える、8頭＝336点は不可） */
export const MAX_POINTS = 300;
/** 1レースで持てる券の上限（共有する結果の上限と同じ） */
export const MAX_TICKETS_PER_RACE = 500;

export const modeLabel: Record<BetMode, string> = { normal: '通常', box: 'ボックス', nagashi: 'ながし', formation: 'フォーメーション' };
/** その券種で使える買い方（単勝・複勝は通常だけ） */
export const modesFor = (type: number): BetMode[] => (picks[type] >= 2 ? ['normal', 'box', 'nagashi', 'formation'] : ['normal']);
/** ながしの軸の頭数の上限（2頭の券種は1頭、3頭の券種は2頭） */
export const maxAxes = (type: number) => picks[type] - 1;

const key = (type: number, ns: number[]) => (ordered(type) ? ns : [...ns].sort((a, b) => a - b)).join('-');
const uniq = (xs: number[]) => [...new Set(xs.filter(n => Number.isSafeInteger(n) && n > 0))];

function combinations(xs: number[], k: number): number[][] {
  if (k === 0) return [[]];
  const out: number[][] = [];
  xs.forEach((x, i) => { for (const rest of combinations(xs.slice(i + 1), k - 1)) out.push([x, ...rest]); });
  return out;
}
function permutations(xs: number[], k: number): number[][] {
  if (k === 0) return [[]];
  const out: number[][] = [];
  xs.forEach((x, i) => { for (const rest of permutations([...xs.slice(0, i), ...xs.slice(i + 1)], k - 1)) out.push([x, ...rest]); });
  return out;
}

/** 買い方を組み合わせの一覧へ（同じ馬2回なし・着順のない券種は並べ替えた重複をまとめる）。券の numbers は着順のない券種なら小さい順 */
export function expandPlan(plan: BetPlan): number[][] {
  const { type, mode } = plan;
  const k = picks[type];
  const ord = ordered(type);
  const cols = plan.cols.map(uniq);
  let raw: number[][] = [];
  if (mode === 'normal') {
    const ns = cols[0] ?? [];
    raw = ns.length === k ? [ns] : [];
  } else if (mode === 'box') {
    raw = ord ? permutations(cols[0] ?? [], k) : combinations(cols[0] ?? [], k);
  } else if (mode === 'formation') {
    if (cols.length < k) return [];
    const go = (i: number, acc: number[]) => {
      if (i === k) { raw.push(acc); return; }
      for (const n of cols[i]) if (!acc.includes(n)) go(i + 1, [...acc, n]);
    };
    go(0, []);
  } else {
    const axes = (cols[0] ?? []).slice(0, maxAxes(type));
    const partners = (cols[1] ?? []).filter(n => !axes.includes(n));
    const need = k - axes.length;
    if (!axes.length || need < 1) return [];
    for (const rest of combinations(partners, need)) {
      if (!ord) raw.push([...axes, ...rest]);
      else if (plan.multi) raw.push(...permutations([...axes, ...rest], k));
      else {
        // 軸の着（pos）を固定し、残りの着に相手を並べる
        const pos = validPositions(type, axes.length, plan.pos);
        for (const order of permutations(rest, need)) {
          const slots: number[] = new Array(k);
          pos.forEach((p, i) => { slots[p] = axes[i]; });
          let j = 0;
          for (let s = 0; s < k; s++) if (slots[s] === undefined) slots[s] = order[j++];
          raw.push(slots);
        }
      }
    }
  }
  const seen = new Set<string>();
  const out: number[][] = [];
  for (const ns of raw) {
    if (ns.length !== k || new Set(ns).size !== k) continue;
    const canon = ord ? ns : [...ns].sort((a, b) => a - b);
    const id = key(type, canon);
    if (!seen.has(id)) { seen.add(id); out.push(canon); }
  }
  return out;
}

/** 着順のある券種のながしで、軸を置ける着の組み合わせ。未指定・不正なら1着から順に */
export function validPositions(type: number, axes: number, pos?: number[]): number[] {
  const k = picks[type];
  const p = (pos ?? []).slice(0, axes);
  const ok = p.length === axes && new Set(p).size === axes && p.every(x => Number.isInteger(x) && x >= 0 && x < k) && p.every((x, i) => i === 0 || x > p[i - 1]);
  return ok ? p : Array.from({ length: axes }, (_, i) => i);
}
/** 軸の着の選び方（例：三連単 軸1頭＝[[0],[1],[2]]、軸2頭＝[[0,1],[0,2],[1,2]]） */
export const positionChoices = (type: number, axes: number) => combinations(Array.from({ length: picks[type] }, (_, i) => i), axes);
export const placeName = (type: number, i: number) => (ordered(type) ? i + 1 + '着' : i + 1 + '頭目');

/** 点数（組み合わせの数） */
export const countPlan = (plan: BetPlan) => expandPlan(plan).length;

/** 「N点 × 金額 = 合計」の検証。問題があれば日本語の理由 */
export function checkPlan(plan: BetPlan, stakePerPoint: number, funds: number, existing = 0): { points: number; total: number; error: string } {
  const points = countPlan(plan);
  const total = points * stakePerPoint;
  const error = !points ? '' // 選び途中（ボタンは押せないだけ。案内は画面側）
    : points > MAX_POINTS ? '一度に買えるのは' + MAX_POINTS + '点までです（いま' + points + '点）。馬を減らしてください。'
    : existing + points > MAX_TICKETS_PER_RACE ? '1レースで買える馬券は' + MAX_TICKETS_PER_RACE + '点までです（あと' + Math.max(0, MAX_TICKETS_PER_RACE - existing) + '点）。'
    : stakePerPoint < 100 || stakePerPoint % 100 ? '金額は1点100円単位です。'
    : total > funds ? '所持金が足りません（合計 ' + total.toLocaleString('ja-JP') + '円）。'
    : '';
  return { points, total, error };
}

// ───────── 保存用の記録（Ticket.g）と表示 ─────────
const MODE_CODE: Record<BetMode, string> = { normal: 'n', box: 'b', nagashi: 'r', formation: 'f' };
const CODE_MODE: Record<string, BetMode> = { n: 'normal', b: 'box', r: 'nagashi', f: 'formation' };
/** 例「k3x9q~b~1,3,5,7」「…~r~3/1,5,7~M」「…~r~3/1,5,7~P1」。id は同じ買い方を2回買ったときに分けるため */
export function encodePlan(plan: BetPlan, id: string): string {
  const cols = plan.cols.map(c => uniq(c).join(',')).join('/');
  const extra = plan.multi ? '~M' : plan.mode === 'nagashi' && ordered(plan.type) ? '~P' + validPositions(plan.type, Math.min(plan.cols[0]?.length ?? 0, maxAxes(plan.type)), plan.pos).join(',') : '';
  return (id + '~' + MODE_CODE[plan.mode] + '~' + cols + extra).slice(0, 240);
}
export function decodePlan(type: number, g: unknown): BetPlan | null {
  if (typeof g !== 'string' || g.length > 240) return null;
  const [, code, cols, extra] = g.split('~');
  const mode = CODE_MODE[code];
  if (!mode || mode === 'normal' || typeof cols !== 'string') return null;
  const parsed = cols.split('/').map(c => (c ? c.split(',').map(Number).filter(n => Number.isSafeInteger(n) && n > 0) : []));
  const plan: BetPlan = { type, mode, cols: parsed };
  if (extra === 'M') plan.multi = true;
  else if (extra?.startsWith('P')) plan.pos = extra.slice(1).split(',').map(Number);
  return plan;
}
const joinNs = (type: number, ns: number[]) => (type === 2 ? '枠' : '') + ns.join(',');
/** 「三連複 ボックス 1-3-5-7」「馬連 ながし 軸3 → 1,5,7」「三連単 フォーメーション 1着 1,3 → 2着 1,3,5 → 3着 全」 */
export function planLabel(plan: BetPlan): string {
  const { type } = plan;
  const head = types[type] + ' ' + modeLabel[plan.mode] + ' ';
  if (plan.mode === 'box') return head + (type === 2 ? '枠' : '') + uniq(plan.cols[0] ?? []).join('-');
  if (plan.mode === 'formation') return head + plan.cols.slice(0, picks[type]).map((c, i) => placeName(type, i) + ' ' + joinNs(type, uniq(c))).join(' → ');
  if (plan.mode === 'nagashi') {
    const axes = uniq(plan.cols[0] ?? []);
    const where = ordered(type) && !plan.multi ? validPositions(type, axes.length, plan.pos).map(p => p + 1 + '着').join('・') + '固定 ' : '';
    return head + where + '軸' + joinNs(type, axes) + ' → ' + joinNs(type, uniq(plan.cols[1] ?? [])) + (plan.multi ? ' マルチ' : '');
  }
  return head + (plan.cols[0] ?? []).join(ordered(type) ? '→' : '-');
}

/** 券の一覧を、買い方ごとのまとまりに（g のない券・読めない g は1点ずつ） */
export type TicketLike = { type: number; numbers: number[]; stake: number; g?: string };
export function groupTickets<T extends TicketLike>(tickets: T[]): { plan: BetPlan | null; label: string; indexes: number[]; stake: number }[] {
  const groups: { plan: BetPlan | null; label: string; indexes: number[]; stake: number }[] = [];
  const byKey = new Map<string, number>();
  tickets.forEach((t, i) => {
    const plan = t.g ? decodePlan(t.type, t.g) : null;
    const k = plan ? t.type + '|' + t.g + '|' + t.stake : '';
    const at = k ? byKey.get(k) : undefined;
    if (at !== undefined) { groups[at].indexes.push(i); return; }
    if (k) byKey.set(k, groups.length);
    groups.push({ plan, label: plan ? planLabel(plan) : types[t.type] + ' ' + (t.type === 2 ? '枠 ' : '') + t.numbers.join(ordered(t.type) ? '→' : '-'), indexes: [i], stake: t.stake });
  });
  return groups;
}

/** 倍率の表示：1000倍以上は小数を省いてカンマ区切り（ドックで数字が切れないように・v16.30） */
export const oddsText = (v: number) => (v >= 1000 ? Math.round(v).toLocaleString('ja-JP') : v.toFixed(1));
