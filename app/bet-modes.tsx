'use client';
// 馬券の買い方（v16.29）：通常・ボックス・ながし・フォーメーションの切り替えと、列（1着/2着/3着・軸/相手）の切り替え
import { ordered, picks, types, type Ticket } from '../lib/game';
import { groupTickets, maxAxes, modeLabel, modesFor, placeName, positionChoices, validPositions, type BetMode } from '../lib/multi-bet';
import { amount, marker, Yen } from './ui';

export function BetPlanner({ type, mode, setMode, cols, col, setCol, multi, setMulti, axisPos, setAxisPos, points }: {
  type: number; mode: BetMode; setMode: (m: BetMode) => void; cols: number[][]; col: number; setCol: (i: number) => void;
  multi: boolean; setMulti: (v: boolean) => void; axisPos?: number[]; setAxisPos: (p: number[]) => void; points: number;
}) {
  const modes = modesFor(type);
  if (modes.length < 2) return null;
  const k = picks[type];
  const unit = type === 2 ? '枠' : '頭';
  const columns = mode === 'formation' ? Array.from({ length: k }, (_, i) => ({ label: placeName(type, i), n: cols[i]?.length ?? 0 }))
    : mode === 'nagashi' ? [{ label: '軸', n: cols[0].length, max: maxAxes(type) }, { label: '相手', n: cols[1].length }] : [];
  const axes = Math.min(cols[0].length, maxAxes(type)) || 1;
  const pos = validPositions(type, axes, axisPos);
  return <div className="bet-planner">
    <div className="bet-modes" role="radiogroup" aria-label="買い方">
      {modes.map(m => <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{modeLabel[m]}</button>)}
    </div>
    {columns.length > 0 && <div className="bet-cols" role="tablist" aria-label={mode === 'formation' ? '選ぶ列' : '軸と相手'}>
      {columns.map((c, i) => <button key={c.label} type="button" role="tab" aria-selected={col === i} className={col === i ? 'on' : ''} onClick={() => setCol(i)}>
        <b>{c.label}</b><small>{c.n}{unit}{'max' in c && c.max ? '／' + c.max + unit + 'まで' : ''}</small></button>)}
    </div>}
    {mode === 'nagashi' && ordered(type) && <div className="bet-options">
      <label className="bet-multi"><input type="checkbox" checked={multi} onChange={e => setMulti(e.target.checked)}/>マルチ<small>（着順を問わない・点数が増えます）</small></label>
      {!multi && <span className="bet-pos" role="radiogroup" aria-label="軸の着順">{positionChoices(type, axes).map(p => {
        const on = p.join() === pos.join();
        return <button key={p.join()} type="button" role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => setAxisPos(p)}>{p.map(x => x + 1).join('・')}着固定</button>;
      })}</span>}
    </div>}
    <p className="bet-mode-note">{mode === 'normal' ? (type === 2 ? '枠を' : ordered(type) ? '着順どおりに馬を' : '馬を') + k + 'つ選択'
      : mode === 'box' ? '選んだ' + unit + 'の全部の組み合わせを買います（' + k + unit + '以上）'
      : mode === 'nagashi' ? '軸' + (maxAxes(type) > 1 ? '（1〜' + maxAxes(type) + unit + '）' : '') + 'と相手の組み合わせを買います'
      : '列ごとに' + unit + 'を選ぶと、その組み合わせを全部買います'}{points > 0 && mode !== 'normal' && <b> いま {points}点</b>}</p>
  </div>;
}

/** 列ごとの馬（ドックの表示用） */
export function PlanPicks({ type, mode, cols, selected }: { type: number; mode: BetMode; cols: number[][]; selected: number[] }) {
  if (mode === 'normal') return <>{selected.length ? selected.map((n, i) => <span className="ticket-number" key={n}>{i > 0 && ordered(type) && ' → '}{marker(n)}</span>) : '未選択'}</>;
  const groups = mode === 'box' ? [{ label: '', ns: cols[0] }] : mode === 'nagashi' ? [{ label: '軸', ns: cols[0] }, { label: '相手', ns: cols[1] }]
    : cols.slice(0, picks[type]).map((ns, i) => ({ label: placeName(type, i).replace('頭目', ''), ns }));
  if (!groups.some(g => g.ns.length)) return <>未選択</>;
  return <>{groups.map((g, i) => <span className="plan-col" key={i}>{i > 0 && <i className="plan-sep">{mode === 'formation' ? '→' : '／'}</i>}{g.label && <small>{g.label}</small>}{g.ns.length ? g.ns.map(n => <span className="ticket-number" key={n}>{marker(n)}</span>) : <small>－</small>}</span>)}</>;
}

/** 購入済みの馬券：同じ買い方はまとめて「三連複 ボックス 1-3-5-7（4点）」 */
export function PurchasedTickets({ tickets, title }: { tickets: Ticket[]; title: string }) {
  const groups = groupTickets(tickets);
  const total = tickets.reduce((a, t) => a + t.stake, 0);
  return <section className="card purchased"><h2>{title}</h2>
    {groups.map((g, i) => {
      const t = tickets[g.indexes[0]];
      return <div className="purchased-row" key={i}>{g.plan
        ? <><p><b>{g.label}</b></p><p className="muted">{g.indexes.length}点 × {amount(g.stake)}円 = <Yen value={g.stake * g.indexes.length}/></p></>
        : <p>{types[t.type]} {t.numbers.map((n, j) => <span className="ticket-number" key={j}>{j > 0 && ordered(t.type) && ' → '}{marker(n)}</span>)} · {amount(t.stake)}円</p>}</div>;
    })}
    {tickets.length > 1 && <p className="purchased-total">合計 {tickets.length}点 <Yen value={total}/></p>}
  </section>;
}
