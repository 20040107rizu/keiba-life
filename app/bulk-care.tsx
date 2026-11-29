'use client';

import { useMemo, useState } from 'react';
import { Users } from 'lucide-react';
import { formatYen } from '../lib/economy';
import { ITEMS } from '../lib/gacha';
import { isRacing, premiumMenus, rarity, ticketItem, type Game } from '../lib/game';
import { PREMIUM_FATIGUE_LIMIT, planBulkFeed, planBulkPremium } from '../lib/bulk';

/**
 * トレーニング画面の「まとめて有料調教・エサ」。対象の馬を選び（最初は全現役馬）、同じ有料調教の予約や同じエサをまとめて行う。
 * 除外される馬（ケガ・疲労過多・所持金不足・効果なし・在庫切れ）は理由つきで出す
 */
export function BulkCare({ game, reserved, onPremium, onFeed }: {
  game: Game; reserved: number;
  onPremium: (ids: string[], index: number, useTickets: boolean) => void;
  onFeed: (ids: string[], itemId: string) => void;
}) {
  const racing = game.horses.filter(isRacing);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'premium' | 'feed'>('premium');
  const [picked, setPicked] = useState<string[] | null>(null);
  const [menu, setMenu] = useState(1);
  const [useTickets, setUseTickets] = useState(true);
  const feeds = ITEMS.filter(i => i.kind === 'feed' && game.items?.[i.id]);
  const [feed, setFeed] = useState(feeds[0]?.id ?? 'carrot');
  const ids = (picked ?? racing.map(h => h.id)).filter(id => racing.some(h => h.id === id));
  const tickets = game.items?.[ticketItem(menu)] ?? 0;
  const premium = useMemo(() => planBulkPremium(game, ids, menu, useTickets, reserved), [game, ids.join(','), menu, useTickets, reserved]);
  const feedPlan = useMemo(() => planBulkFeed(game, ids, feed), [game, ids.join(','), feed]);
  const toggle = (id: string) => setPicked(ids.includes(id) ? ids.filter(v => v !== id) : [...ids, id]);
  if (!racing.length) return null;
  if (!open) return <button className="button outline bulk-open" onClick={() => setOpen(true)}><Users size={17} />複数の馬にまとめて有料調教・エサ</button>;
  const skipped = mode === 'premium' ? premium.skipped : feedPlan.skipped;
  const count = mode === 'premium' ? premium.targets.length : feedPlan.targets.length;
  return <section className="card bulk-care" id="bulk-care">
    <div className="bulk-head"><h2>まとめて有料調教・エサ</h2><button className="text-button" onClick={() => setOpen(false)}>閉じる</button></div>
    <div className="bulk-tabs" role="tablist">
      <button role="tab" aria-selected={mode === 'premium'} onClick={() => setMode('premium')}>有料調教</button>
      <button role="tab" aria-selected={mode === 'feed'} disabled={!feeds.length} title={feeds.length ? undefined : '下の「エサ」で買えます'} onClick={() => setMode('feed')}>エサ{feeds.length ? '' : '（なし）'}</button>
    </div>
    {mode === 'premium' ? <>
      <div className="bulk-menus">{premiumMenus.map((m, i) => <button key={m.name} aria-pressed={menu === i} onClick={() => setMenu(i)}>
        <strong>{m.name.replace('外厩の', '').replace('トップ調教師との', '')}</strong><small>{formatYen(m.price, true)} · 疲労+{m.fatigue}{(game.items?.[ticketItem(i)] ?? 0) ? ' · 券' + game.items![ticketItem(i)] : ''}</small></button>)}</div>
      {tickets > 0 && <label className="bulk-check"><input type="checkbox" checked={useTickets} onChange={e => setUseTickets(e.target.checked)} />調教券を先に使う（{premiumMenus[menu].name}の券 残り{tickets}枚）</label>}
      <p className="muted">疲労{PREMIUM_FATIGUE_LIMIT}%以上・ケガの馬は除外します。別の有料調教を予約済みの馬は入れ替えます（代金は返金、券は戻ります）。</p>
    </> : <>
      <div className="bulk-menus">{feeds.map(i => <button key={i.id} aria-pressed={feed === i.id} onClick={() => setFeed(i.id)}><strong>{i.name}</strong><small>×{game.items?.[i.id]} · {i.effect}</small></button>)}</div>
      <p className="muted">持っている数まで、効果がある馬にだけ与えます（与えるとすぐ効きます）。</p>
    </>}
    <div className="bulk-pick"><span>対象の馬（{ids.length}/{racing.length}頭）</span>
      <button className="text-button" onClick={() => setPicked(racing.map(h => h.id))}>全頭</button><button className="text-button" onClick={() => setPicked([])}>選択を外す</button></div>
    <ul className="bulk-list">{racing.map(h => {
      const skip = skipped.find(s => s.id === h.id);
      const on = ids.includes(h.id);
      return <li key={h.id} className={on ? (skip ? 'skip' : 'on') : ''}><label><input type="checkbox" checked={on} onChange={() => toggle(h.id)} />
        <span className="bulk-name"><b className={'rk r' + h.rarity}>{rarity[h.rarity]}</b>{h.name}</span>
        <small>{on && skip ? '除外：' + skip.reason : h.injury ? 'ケガ 残り' + h.injury + '週' : '疲労 ' + h.fatigue + '%'}</small></label></li>;
    })}</ul>
    <div className="bulk-total">{mode === 'premium'
      ? <p><b>{count}頭</b>に予約 · 代金 <b>{formatYen(premium.cost)}</b>{premium.ticketsUsed ? ' · 調教券 ' + premium.ticketsUsed + '枚' : ''}{premium.refund ? ' · 入れ替えの返金 ' + formatYen(premium.refund) : ''}{skipped.length ? ' · 除外 ' + skipped.length + '頭' : ''}</p>
      : <p><b>{count}頭</b>に与える · 残り {feedPlan.left}個{skipped.length ? ' · 除外 ' + skipped.length + '頭' : ''}</p>}
      <button className="button gold-button" disabled={!count} onClick={() => mode === 'premium' ? onPremium(ids, menu, useTickets && tickets > 0) : onFeed(ids, feed)}>
        {mode === 'premium' ? count + '頭に予約する' : count + '頭に与える'}</button></div>
  </section>;
}
