'use client';
// 提供割合の「1頭・1品ずつ」の表（ランクごとにたためる）
import type { GachaOdds } from '../lib/gacha-odds';
import { fmtRate } from '../lib/gacha-odds';

export function OddsList({ odds, unit = '頭' }: { odds: GachaOdds; unit?: string }) {
  return <div className="odds">
    <h3 className="odds-title">1{unit}ずつの排出率</h3>
    {odds.groups.map((g, gi) => {
      const live = g.entries.filter(e => e.rate > 0);
      const same = live.length > 1 && live.every(e => Math.abs(e.rate - live[0].rate) < 1e-12);
      return <details key={g.label} className="odds-group" open={gi === 0}>
        <summary>
          {g.rarity !== undefined && <span className={'rarity-badge rarity-' + ['r', 'sr', 'ssr'][g.rarity]}>{['R', 'SR', 'SSR'][g.rarity]}</span>}
          <b>{g.rarity !== undefined && g.label === ['R', 'SR', 'SSR'][g.rarity] ? '' : g.label}</b>
          <small>{live.length}{unit}{same ? ' · 1' + unit + ' ' + fmtRate(live[0].rate) : ''}</small>
          <strong>{fmtRate(g.total)}</strong>
        </summary>
        <ul>{g.entries.map(e => <li key={e.name} className={e.rate ? undefined : 'off'}>
          <span>{e.name}{e.note && <small>{e.note}</small>}</span><b>{fmtRate(e.rate)}</b>
        </li>)}</ul>
      </details>;
    })}
    {odds.footnotes.map(f => <p key={f} className="muted odds-note">{f}</p>)}
    <p className="muted odds-note">※ {odds.guarantee}</p>
  </div>;
}
