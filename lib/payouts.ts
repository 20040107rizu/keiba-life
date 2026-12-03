// lib/payouts.ts
// レース結果の払戻金（券種ごとの確定の組み合わせと倍率）と、自分の馬券の集計。
// 倍率は runRace と同じ makeOdds（出走表＝馬番順、購入票込み）と着順から求める＝実際の払戻と一致する
import { combo, makeOdds, resultOddsContext, types, winningCombos, type Result } from './game';

export type OfficialPayout = { type: number; name: string; combos: { numbers: number[]; odds: number }[] };

export function officialPayouts(result: Result): OfficialPayout[] {
  const field = [...result.order].sort((a, b) => a.number - b.number);
  const odds = makeOdds(field, result.tickets, resultOddsContext(result));
  const finish = result.order.map(e => e.number);
  return types.map((name, type) => ({
    type, name,
    combos: winningCombos(type, finish, field.length).map(numbers => ({ numbers, odds: odds(type, numbers, 0, finish) })),
  }));
}

/** 自分の馬券の集計：券ごとの賭け金・確定倍率・払戻と、合計・収支 */
export function ticketSummary(result: Result) {
  const field = [...result.order].sort((a, b) => a.number - b.number);
  const odds = makeOdds(field, result.tickets, resultOddsContext(result));
  const finish = result.order.map(e => e.number);
  const rows = result.tickets.map((t, i) => {
    const paid = result.payouts[i] ?? 0;
    const hit = paid > 0;
    const hitCombo = winningCombos(t.type, finish, field.length).some(ns => combo(t.type, ns) === combo(t.type, t.numbers));
    // 的中：実際の払戻 ÷ 賭け金。外れ：その組み合わせの確定オッズ（同着・票なしは 0）
    const rate = hit ? Math.round((paid / t.stake) * 10) / 10 : odds(t.type, t.numbers, 0, finish);
    return { ticket: t, paid, hit: hit || (hitCombo && paid > 0), rate };
  });
  const stake = result.tickets.reduce((a, t) => a + t.stake, 0);
  const paid = rows.reduce((a, r) => a + r.paid, 0);
  return { rows, stake, paid, net: paid - stake };
}
