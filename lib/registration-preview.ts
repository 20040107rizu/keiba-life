import { winProbabilities } from './race-engine';
import { makeOdds, type OddsContext } from './odds';
import type { Card } from './game';
import type { Race } from './races';

/**
 * 出走登録の画面の見込み。v16.31〜は、レースと同じ実効の能力（適性・馬場・調子・騎手）から出した勝率をそのまま出す
 * （オッズの元と同じ数字なので、見込みとオッズが食い違わない）。
 */
export function registrationPreview(race: Race, card: Card, _raceKey: string, ctx: OddsContext) {
 const entry = card.entries.find(e => e.owned && e.horse.id === card.registered);
 if (!entry) return undefined;
 const p = winProbabilities(race, card.entries, ctx.going ?? 0);
 return {
  winPct: (p[card.entries.indexOf(entry)] ?? 0) * 100,
  trials: 0,
  odds: makeOdds(card.entries, card.tickets, ctx)(0, [entry.number]),
 };
}
