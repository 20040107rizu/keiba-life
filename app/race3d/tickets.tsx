import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { combo, makeOdds, ordered, resultOddsContext, types, winningCombos, type Result } from '../../lib/game';

const units=(n:number)=>n.toLocaleString('ja-JP')+'円';
/** 的中圏内の顔ぶれがこの時間変わらなければ並べ替える（接戦で札が行き来しないように） */
const SETTLE_MS=700;

/**
 * レース中の「自分の馬券」。的中圏内（確定後は的中）の券を先頭に並べ替え、横スクロールを先頭に戻す。
 * 並べ替えは圏内の顔ぶれが変わったときだけ、少し落ち着いてから行う（FLIPで滑らかに動かす）
 */
export function RaceTickets({result,positions,started,finished,balance}:{
 result:Result;positions:number[];started:boolean;finished:boolean;balance:number;
}){
 const quotes=useMemo(()=>{
  if(!result.tickets.length)return [];
  // The tote model is seeded by draw order, while the stored result uses finish order.
  const field=[...result.order].sort((a,b)=>a.number-b.number);
  const odds=makeOdds(field,result.tickets,resultOddsContext(result));
  return result.tickets.map(t=>({min:odds(t.type,t.numbers),max:odds(t.type,t.numbers,0,undefined,'max')}));
 },[result]);
 const ranks=finished?result.order.map(entry=>entry.number):positions;
 const hits=result.tickets.map((t,i)=>finished?(result.payouts[i]??0)>0:started&&winningCombos(t.type,ranks,result.order.length).some(numbers=>combo(t.type,numbers)===combo(t.type,t.numbers)));
 const hitKey=hits.map(h=>h?1:0).join('');
 const [shown,setShown]=useState(hitKey);
 useEffect(()=>{
  if(hitKey===shown)return;
  const timer=window.setTimeout(()=>setShown(hitKey),finished?0:SETTLE_MS);
  return ()=>window.clearTimeout(timer);
 },[hitKey,shown,finished]);
 const order=useMemo(()=>result.tickets.map((_,i)=>i).sort((a,b)=>Number(shown[b]==='1')-Number(shown[a]==='1')||a-b),[result.tickets,shown]);
 const strip=useRef<HTMLDivElement>(null);
 const places=useRef(new Map<number,number>());
 useLayoutEffect(()=>{
  const node=strip.current;
  if(!node)return;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cards=[...node.querySelectorAll<HTMLElement>('[data-ticket]')];
  for(const card of cards){
   const id=Number(card.dataset.ticket),x=card.offsetLeft,before=places.current.get(id);
   places.current.set(id,x);
   if(before===undefined||before===x||reduced)continue;
   card.animate([{transform:`translateX(${before-x}px)`},{transform:'none'}],{duration:420,easing:'cubic-bezier(.2,.8,.2,1)'});
  }
  if(shown.includes('1')){const go=requestAnimationFrame(()=>node.scrollTo({left:0,behavior:reduced?'auto':'smooth'}));return ()=>cancelAnimationFrame(go);}
 },[order.join(','),shown]);
 const inRange=[...shown].filter(c=>c==='1').length;
 return <aside className="watch-tickets" aria-label="自分の馬券">
  <div className="watch-ticket-heading"><strong>自分の馬券{result.tickets.length?<small> {result.tickets.length}枚</small>:null}</strong>
   {started&&result.tickets.length>0&&<em className={'watch-ticket-count'+(inRange?' on':'')}>{finished?'的中 '+inRange:'的中圏内 '+inRange}</em>}
   <span>所持金 <b>{units(balance)}</b></span></div>
  {result.tickets.length?<div className="watch-ticket-scroll" ref={strip}>{order.map(i=>{
   const t=result.tickets[i];
   // 表示は落ち着いた状態（shown）に合わせる：札の文言と並び順がずれないように
   const hit=finished?hits[i]:shown[i]==='1';
   const paid=result.payouts[i]??0;
   const min=quotes[i]?.min??0,max=quotes[i]?.max??0;
   const span=(a:number,b:number,format:(n:number)=>string)=>a===b?format(a):format(a)+'〜'+format(b);
   return <div className="watch-ticket" data-hit={hit} data-ticket={i} key={i}>
    <strong>{types[t.type]} {t.numbers.join(ordered(t.type)?'→':'–')}{t.type===2?' 枠':''}</strong>
    <b>{finished?(paid>0?'的中確定':'不的中'):hit?'的中圏内':!started?'発走前':'圏外'}</b>
    <span>オッズ {span(min,max,n=>n.toFixed(1)+'倍')} · 購入 {units(t.stake)}</span>
    <span>{finished?'払戻 '+units(paid):'的中時の目安 '+span(Math.round(t.stake*min),Math.round(t.stake*max),units)}</span>
   </div>;
  })}</div>:<small>購入した馬券はありません。</small>}
 </aside>;
}
