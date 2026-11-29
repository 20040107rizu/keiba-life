// lib/bulk.ts
// 複数の馬にまとめて有料調教を予約する・エサを与える（1頭ずつの setPremium／feedHorse を順に使う）
import { feedBlock, feedHorse, itemOf } from './gacha';
import { isRacing, premiumMenus, setPremium, ticketItem, type Game, type Horse } from './game';

/** まとめて有料調教を予約するとき、疲労がこれ以上の馬は除外する（有料調教はさらに疲労が増えるため） */
export const PREMIUM_FATIGUE_LIMIT = 70;
export type Skipped = { id: string; name: string; reason: string };

/** 有料調教を予約できない理由（できるときは空文字） */
export function premiumBlock(game: Game, horse: Horse, index: number): string {
  if (!isRacing(horse)) return horse.retired ? '引退馬' : '育成中';
  if (horse.injury) return 'ケガで休養中';
  if (horse.fatigue >= PREMIUM_FATIGUE_LIMIT) return '疲労' + horse.fatigue + '%（' + PREMIUM_FATIGUE_LIMIT + '%以上は除外）';
  if (game.premium?.[horse.id] === index) return 'この調教を予約済み';
  return '';
}

/**
 * まとめて有料調教の見積もり。調教券を優先するときは券の枚数まで券で、残りはお金で予約する。
 * 別の有料調教を予約済みの馬は入れ替え（お金の予約は返金、券の予約は券が戻る）。お金が足りなくなった馬からは除外
 */
export function planBulkPremium(game: Game, ids: string[], index: number, useTickets: boolean, reserved = 0) {
  const menu = premiumMenus[index];
  const targets: { id: string; ticket: boolean }[] = [];
  const skipped: Skipped[] = [];
  let money = game.points - reserved;
  let tickets = useTickets ? game.items?.[ticketItem(index)] ?? 0 : 0;
  let cost = 0, refund = 0, ticketsUsed = 0;
  for (const id of ids) {
    const horse = game.horses.find(h => h.id === id);
    if (!horse || !menu) continue;
    const block = premiumBlock(game, horse, index);
    if (block) { skipped.push({ id, name: horse.name, reason: block }); continue; }
    const old = game.premium?.[id];
    const oldTicket = old !== undefined && !!game.premiumTicket?.includes(id);
    const back = old === undefined || oldTicket ? 0 : premiumMenus[old]?.price ?? 0;
    if (tickets > 0) { tickets--; ticketsUsed++; money += back; refund += back; targets.push({ id, ticket: true }); continue; }
    if (money + back < menu.price) { skipped.push({ id, name: horse.name, reason: '所持金不足' }); continue; }
    money += back - menu.price; refund += back; cost += menu.price;
    targets.push({ id, ticket: false });
  }
  return { targets, skipped, cost, refund, ticketsUsed };
}

export function applyBulkPremium(game: Game, ids: string[], index: number, useTickets: boolean, reserved = 0) {
  const plan = planBulkPremium(game, ids, index, useTickets, reserved);
  let next = game;
  for (const t of plan.targets) next = setPremium(next, t.id, index, reserved, t.ticket) ?? next;
  return { game: next, plan };
}

/** まとめてエサの見積もり：持っている数まで、効果がある馬に与える */
export function planBulkFeed(game: Game, ids: string[], itemId: string) {
  const item = itemOf(itemId);
  let stock = game.items?.[itemId] ?? 0;
  const targets: string[] = [];
  const skipped: Skipped[] = [];
  for (const id of ids) {
    const horse = game.horses.find(h => h.id === id);
    if (!horse || !item) continue;
    const block = feedBlock({ ...game, items: { ...(game.items ?? {}), [itemId]: 1 } }, itemId, horse);
    if (block) { skipped.push({ id, name: horse.name, reason: block.replace(horse.name + 'は', '') }); continue; }
    if (stock <= 0) { skipped.push({ id, name: horse.name, reason: item.name + 'が足りません' }); continue; }
    stock--; targets.push(id);
  }
  return { targets, skipped, left: stock };
}

export function applyBulkFeed(game: Game, ids: string[], itemId: string) {
  const plan = planBulkFeed(game, ids, itemId);
  let next = game;
  for (const id of plan.targets) next = feedHorse(next, itemId, id);
  return { game: next, plan };
}
