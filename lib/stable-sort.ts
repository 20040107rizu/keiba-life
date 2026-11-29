// 厩舎の並び替え（v16.24）。総合力＝今の6つの能力値の合計
import { stats, type Horse } from './game';

export type StableSort = 'rank' | 'total' | 'name' | 'age' | `stat${0 | 1 | 2 | 3 | 4 | 5}`;
export const STABLE_SORTS: { value: StableSort; label: string }[] = [
  { value: 'total', label: '総合力順' },
  ...stats.map((s, i) => ({ value: ('stat' + i) as StableSort, label: s + '順' })),
  { value: 'rank', label: 'ランク順' },
  { value: 'name', label: '名前順' },
  { value: 'age', label: '年齢順' },
];
export const isStableSort = (v: unknown): v is StableSort => STABLE_SORTS.some(s => s.value === v);
/** 総合力（今の能力値の合計） */
export const totalPower = (h: Horse) => h.values.reduce((s, v) => s + v, 0);
const statIndex = (key: StableSort) => (key.startsWith('stat') ? Number(key.slice(4)) : -1);

/** 並び替え。数値はどれも高い順、同じなら総合力→名前 */
export function sortHorses(horses: Horse[], key: StableSort): Horse[] {
  const i = statIndex(key);
  const byName = (a: Horse, b: Horse) => a.name.localeCompare(b.name, 'ja');
  return [...horses].sort((a, b) =>
    key === 'name' ? byName(a, b)
    : key === 'age' ? a.age - b.age || byName(a, b)
    : key === 'rank' ? b.rarity - a.rarity || byName(a, b)
    : (i >= 0 ? b.values[i] - a.values[i] : 0) || totalPower(b) - totalPower(a) || byName(a, b));
}
/** カードに出す数値：能力で並べているときはその能力、ほかは総合力 */
export function powerLabel(h: Horse, key: StableSort): { label: string; value: number } {
  const i = statIndex(key);
  return i >= 0 ? { label: stats[i], value: h.values[i] } : { label: '総合', value: totalPower(h) };
}
