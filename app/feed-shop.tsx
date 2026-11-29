'use client';

import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { formatYen } from '../lib/economy';
import { FEED_BUY_MAX, FEED_PRICES, ITEMS } from '../lib/gacha';
import { rarity, type Game } from '../lib/game';

/** トレーニング画面「エサ」カードの下の、お金でエサを買う欄。数を選んで買う（持っている数も出す） */
export function FeedShop({ game, reserved, onBuy }: { game: Game; reserved: number; onBuy: (itemId: string, count: number) => void }) {
  const feeds = ITEMS.filter(i => i.kind === 'feed' && FEED_PRICES[i.id]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const money = game.points - reserved;
  return <div className="feed-shop">
    <h3>エサを買う</h3>
    <ul>{feeds.map(item => {
      const n = counts[item.id] ?? 1, price = FEED_PRICES[item.id], total = price * n;
      const set = (v: number) => setCounts({ ...counts, [item.id]: Math.max(1, Math.min(FEED_BUY_MAX, v)) });
      return <li key={item.id} className={'r' + item.rarity}>
        <div className="feed-shop-name"><strong><b className={'rk r' + item.rarity}>{rarity[item.rarity]}</b>{item.name}</strong><small>{item.effect}</small><small>1個 {formatYen(price, true)} · 持っている数 {game.items?.[item.id] ?? 0}個</small></div>
        <div className="feed-shop-buy">
          <div className="stepper" role="group" aria-label={item.name + 'の数'}>
            <button type="button" aria-label="1個減らす" disabled={n <= 1} onClick={() => set(n - 1)}><Minus size={15} /></button>
            <output aria-live="polite">{n}</output>
            <button type="button" aria-label="1個増やす" disabled={n >= FEED_BUY_MAX || money < price * (n + 1)} onClick={() => set(n + 1)}><Plus size={15} /></button>
          </div>
          <button type="button" className="button outline" disabled={money < total} onClick={() => onBuy(item.id, n)}>{formatYen(total, true)}で買う</button>
        </div>
      </li>;
    })}</ul>
  </div>;
}
