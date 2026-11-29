// 画面で共通に使う小さな部品
import { classes } from '../lib/races';
import { HorsePortrait } from './horse-art';
import type { Entry, Horse, Silks } from '../lib/game';
import { statRank } from '../lib/stat-rank';
import { yenParts } from '../lib/economy';

/** 大きな金額も切らずに出す（億・万で区切り、狭いときは区切りで折り返す） */
export function Yen({value,sign=false}:{value:number;sign?:boolean}){const parts=yenParts(value);if(sign&&value>0)parts[0]='+'+parts[0];return <span className="yen">{parts.map((p,i)=><span key={i}>{p}</span>)}</span>}
export const amount=(n:number)=>n.toLocaleString('ja-JP');
export const rail=['#fff','#182023','#d83739','#2254a1','#f0ce31','#218340','#e97825','#e880a3'];
export const grade=(level:number)=>classes[level];
export const marker=(n:number)=> <span className="gate" style={{background:rail[n-1],color:n===1||n===5?'#141f2a':'white'}}>{n}</span>;
/** 出走馬の名前（友だちの馬は持ち主のニックネーム付き） */
export const runnerName=(e:Entry)=>e.horse.name+(e.owned?' ★':e.owner?'（'+e.owner+'）':'');

export function Silk({silk}:{silk:Silks}){
 return <div className="silk-art"><div className="cap" style={{backgroundColor:silk.cap}}/><div className="jersey" style={{backgroundColor:silk.sleeve}}><div className={'jersey-body pattern-'+silk.pattern} style={{backgroundColor:silk.body}}>{silk.pattern===5?'✦ ✦ ✦':''}</div></div></div>;
}
export function Grade({level}:{level:number}){return <span className={'grade '+(level===8?'gold':'')}>{grade(level)}</span>}
export function Meter({value,max=100}:{value:number;max?:number}){
 return <span className="meter"><span style={{width:Math.max(0,Math.min(100,value/max*100))+'%',background:max===100 && value>=60?'#bf443f':max===100 && value>=30?'#d99b27':undefined}}/></span>;
}
export function HorsePhoto({horse,detail=false}:{horse:Horse;detail?:boolean}){return <HorsePortrait horse={horse} detail={detail} className="horse-photo"/>}

export function RankBadge({horse}:{horse:Horse}) {
 const rank=['R','SR','SSR'][horse.rarity]??'R';
 return <span className={'rarity-badge rarity-'+rank.toLowerCase()}>{rank}</span>;
}

/** 自分の馬が出るレースの帯：「自分の馬 出走」と馬番（枠の色）・馬名・騎手 */
export function OwnBand({ entry, name, jockey, inline }: { entry: { number: number; frame?: number }; name: string; jockey?: string; inline?: boolean }) {
  const f = ((entry.frame || entry.number) - 1) % 8;
  return <div className={'own-band' + (inline ? ' inline' : '')}><b>自分の馬 出走</b><i style={{ background: rail[f], color: f === 0 || f === 4 ? '#141f2a' : '#fff' }}>{entry.number}</i><strong>{name}</strong>{jockey && <small>{jockey}</small>}</div>;
}

/** 能力値のランク（D〜SSS）。レア度（R/SR/SSR）の札とは形を変え、斜体の文字を角丸の四角に入れる */
export function StatRank({ value, small }: { value: number; small?: boolean }) {
  const label = statRank(value);
  return <span className={'stat-rank sr-' + label.toLowerCase() + (small ? ' small' : '')} title={'ランク' + label} aria-label={'ランク' + label}>{label}</span>;
}

/**
 * 能力の「今」と「成長予想」（成長限界 potential。毎週鍛えると約2年でここまで伸びる）を並べる表。
 * ガチャの表紙（ピックアップ）と結果画面で使う
 */
export function GrowthStats({ horse, className }: { horse: Horse; className?: string }) {
  return <table className={'growth-stats' + (className ? ' ' + className : '')}>
    <thead><tr><th scope="col"><span className="sr-only">能力</span></th><th scope="col">今</th><th scope="col">成長予想</th></tr></thead>
    <tbody>{STAT_LABELS.map((label, i) => <tr key={label}>
      <th scope="row">{label}</th>
      <td><StatRank value={horse.values[i]} small /><span>{horse.values[i]}</span></td>
      <td><StatRank value={horse.potential[i]} small /><span>{horse.potential[i]}</span></td>
    </tr>)}</tbody>
  </table>;
}
const STAT_LABELS = ['スピード', 'スタミナ', 'パワー', '瞬発力', '根性', '賢さ'];
