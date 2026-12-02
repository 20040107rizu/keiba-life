'use client';

import { ordered, types, type Result } from '../lib/game';
import { officialPayouts, ticketSummary } from '../lib/payouts';
import { groupTickets } from '../lib/multi-bet';
import { Yen } from './ui';

const yen = (n: number) => n.toLocaleString('ja-JP') + '円';
const comboText = (type: number, numbers: number[]) => (type === 2 ? '枠 ' : '') + numbers.join(ordered(type) ? '→' : '-');

/** 結果画面：自分の馬券の集計（賭け金合計・払戻合計・収支と券ごと）と、そのレースの払戻金（券種ごとの確定倍率） */
export function ResultMoney({ result }: { result: Result }) {
  const mine = ticketSummary(result);
  const official = officialPayouts(result);
  return <>
    <section className="card result-money">
      <h2>あなたの馬券</h2>
      <div className="money-summary">
        <div><small>賭け金合計</small><strong><Yen value={mine.stake}/></strong></div>
        <div><small>払戻合計</small><strong><Yen value={mine.paid}/></strong></div>
        <div className={mine.net > 0 ? 'plus' : mine.net < 0 ? 'minus' : ''}><small>収支</small><strong><Yen value={mine.net} sign/></strong></div>
      </div>
      {result.prize > 0 && <p className="muted">厩舎賞金 <b><Yen value={result.prize}/></b>（馬券とは別に入りました）</p>}
      {mine.rows.length ? <table className="money-table">
        <thead><tr><th scope="col">券種・組み合わせ</th><th scope="col">賭け金</th><th scope="col">倍率</th><th scope="col">払戻</th></tr></thead>
        <tbody>{groupTickets(result.tickets).map((g, i) => {
          const rows = g.indexes.map(k => mine.rows[k]);
          const paid = rows.reduce((a, r) => a + r.paid, 0);
          const hits = rows.filter(r => r.paid > 0);
          if (!g.plan) { const r = rows[0]; return <tr key={i} className={r.paid > 0 ? 'hit' : ''}>
            <th scope="row"><b>{types[r.ticket.type]}</b> {comboText(r.ticket.type, r.ticket.numbers)}</th>
            <td><Yen value={r.ticket.stake}/></td>
            <td>{r.rate ? r.rate.toFixed(1) + '倍' : '—'}</td>
            <td>{r.paid > 0 ? <strong><Yen value={r.paid}/></strong> : <span className="muted">不的中</span>}</td>
          </tr>; }
          // ボックス・ながし・フォーメーション：1行にまとめ、当たった組み合わせを下に出す
          return <tr key={i} className={'group' + (paid > 0 ? ' hit' : '')}>
            <th scope="row"><b>{g.label}</b> <small>（{rows.length}点×{g.stake.toLocaleString('ja-JP')}円）</small>
              {hits.length > 0 && <span className="group-hits">{hits.map((r, k) => <em key={k}>的中 {comboText(r.ticket.type, r.ticket.numbers)}</em>)}</span>}</th>
            <td><Yen value={g.stake * rows.length}/></td>
            <td>{hits.length ? hits.map(r => r.rate.toFixed(1)).join('・') + '倍' : '—'}</td>
            <td>{paid > 0 ? <strong><Yen value={paid}/></strong> : <span className="muted">不的中</span>}</td>
          </tr>;
        })}</tbody>
      </table> : <p className="muted">このレースの馬券はありません（賭け金 0円）。</p>}
    </section>
    <section className="card result-money">
      <h2>払戻金</h2>
      <p className="muted">確定した倍率です（100円あたりの払戻）。</p>
      <table className="money-table official">
        <thead><tr><th scope="col">券種</th><th scope="col">組み合わせ</th><th scope="col">倍率</th><th scope="col">100円</th></tr></thead>
        <tbody>{official.flatMap(o => o.combos.map((c, k) => <tr key={o.type + '-' + k}>
          {k === 0 && <th scope="row" rowSpan={o.combos.length}>{o.name}</th>}
          <td className="combo">{comboText(o.type, c.numbers)}</td>
          <td>{c.odds ? c.odds.toFixed(1) + '倍' : '—'}</td>
          <td>{c.odds ? yen(Math.round(c.odds * 100)) : '—'}</td>
        </tr>))}</tbody>
      </table>
    </section>
  </>;
}
