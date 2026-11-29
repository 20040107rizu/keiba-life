'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import { formatYen, gachaPrice } from '../lib/economy';
import { GACHA_RATES, MARKET_SSR_RATE, marketPrices, premiumMenus, types, type Entry, type Game, type Horse, type Result } from '../lib/game';
import { classes, type Race } from '../lib/races';
import { appearanceOf, preloadRaceGait, raceHorsePhoto } from './horse-art';
import { Sheet } from './stable-updates';
import { rail } from './ui';

/* ───────── 馬のシルエット（レース中継と同じ走りの素材から作る） ───────── */
type Tone = 'gold' | { r: number; g: number; b: number; a: number };
const goldStops: [number, [number, number, number]][] = [[0, [96, 60, 8]], [0.35, [214, 156, 34]], [0.7, [255, 220, 104]], [1, [255, 248, 200]]];
function goldAt(t: number): [number, number, number] {
  for (let i = 1; i < goldStops.length; i++) {
    const [t1, c1] = goldStops[i];
    const [t0, c0] = goldStops[i - 1];
    if (t <= t1) { const k = (t - t0) / (t1 - t0 || 1); return [0, 1, 2].map(j => Math.round(c0[j] + (c1[j] - c0[j]) * k)) as [number, number, number]; }
  }
  return goldStops[goldStops.length - 1][1];
}
const lookCache: { current?: ReturnType<typeof appearanceOf> } = {};
const baseLook = () => (lookCache.current ??= appearanceOf({ id: 'silhouette', appearance: { coat: 0 } } as unknown as Horse));
const frameCache = new Map<string, HTMLCanvasElement[]>();

async function silhouetteFrames(tone: Tone): Promise<HTMLCanvasElement[]> {
  const key = tone === 'gold' ? 'gold' : [tone.r, tone.g, tone.b, tone.a].join(',');
  const cached = frameCache.get(key);
  if (cached) return cached;
  const look = baseLook();
  await preloadRaceGait([look.coatIndex]);
  const frames: HTMLCanvasElement[] = [];
  for (let i = 0; i < 8; i++) {
    const src = raceHorsePhoto(i, look, look.silks.cap);
    const ctx = src?.getContext('2d', { willReadFrequently: true });
    if (!src || !ctx) continue;
    const data = ctx.getImageData(0, 0, src.width, src.height);
    const px = data.data;
    for (let p = 0; p < px.length; p += 4) {
      if (px[p + 3] < 8) continue;
      if (tone === 'gold') {
        const lum = (px[p] * 0.3 + px[p + 1] * 0.59 + px[p + 2] * 0.11) / 255;
        const [r, g, b] = goldAt(Math.min(1, Math.max(0, (lum - 0.02) * 1.55)));
        px[p] = r; px[p + 1] = g; px[p + 2] = b;
      } else {
        px[p] = tone.r; px[p + 1] = tone.g; px[p + 2] = tone.b; px[p + 3] = Math.round(px[p + 3] * tone.a);
      }
    }
    ctx.putImageData(data, 0, 0);
    frames.push(src);
  }
  frameCache.set(key, frames);
  return frames;
}

/** 走る馬のシルエット。animate=true で脚が動く */
export function Silhouette({ tone = 'gold', animate = false, className = '', fps = 14 }: { tone?: Tone; animate?: boolean; className?: string; fps?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true;
    let timer = 0;
    void silhouetteFrames(tone).then(frames => {
      const canvas = ref.current;
      const ctx = canvas?.getContext('2d');
      if (!alive || !canvas || !ctx || !frames.length) return;
      let n = 0;
      const draw = () => { ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(frames[n % frames.length], 0, 0); n++; };
      draw();
      if (animate) timer = window.setInterval(draw, 1000 / fps);
    });
    return () => { alive = false; window.clearInterval(timer); };
  }, [tone, animate, fps]);
  return <canvas ref={ref} width={224} height={156} className={'sil ' + className} aria-hidden="true" />;
}

/* ───────── ローディング画面 ───────── */
export function LoadingScreen({ compact = false }: { compact?: boolean }) {
  return <div className={'ld' + (compact ? ' compact' : '')} role="status" aria-label="読み込み中">
    <div className="ld-glow" />
    <div className="ld-lines" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ top: 18 + ((i * 37) % 30) + '%', animationDelay: -(i * 0.23) + 's', width: 60 + ((i * 53) % 90) + 'px', animationDuration: 0.7 + (i % 3) * 0.25 + 's' }} />)}</div>
    <div className="ld-horse"><Silhouette tone="gold" animate className="ld-sil" /></div>
    <div className="ld-rail" aria-hidden="true" />
    <div className="ld-track" aria-hidden="true" />
    <div className="ld-text"><b>NOW LOADING</b><span aria-hidden="true"><i>◆</i><i>◆</i><i>◆</i></span><em /></div>
  </div>;
}

/* ───────── 上部の帯（レース名・格・距離・開催まで） ───────── */
export const gradeLabel = (level: number) => ['新馬', '未勝利', '1勝', '2勝', '3勝', 'OP', 'G3', 'G2', 'G1'][level] ?? classes[level];
function Laurel() {
  const leaf = (side: 1 | -1, i: number) => {
    const a = (-70 + i * 22) * Math.PI / 180;
    const x = 32 + side * (22 * Math.cos(a) + 2), y = 30 + 24 * Math.sin(a);
    return <ellipse key={side + '_' + i} cx={x} cy={y} rx="5.2" ry="2.1" transform={`rotate(${side * (i * 22 - 20)} ${x} ${y})`} />;
  };
  return <g className="laurel">{[0, 1, 2, 3, 4, 5].flatMap(i => [leaf(1, i), leaf(-1, i)])}</g>;
}
export function GradeHex({ level }: { level: number }) {
  const label = gradeLabel(level);
  return <svg className={'grade-hex lv' + level} viewBox="0 0 64 60" role="img" aria-label={classes[level]}>
    <Laurel />
    <polygon points="32,8 48,17 48,39 32,48 16,39 16,17" />
    <text x="32" y="33" textAnchor="middle" fontSize={label.length > 2 ? 11 : 15}>{label}</text>
  </svg>;
}
export function RaceBand({ race, weeksLeft }: { race?: Race; weeksLeft: number }) {
  return <div className="rb">
    <Silhouette tone={{ r: 255, g: 255, b: 255, a: 0.1 }} className="rb-sil" />
    {race ? <>
      <GradeHex level={race.level} />
      <span className={'rb-surface ' + (race.surface === '芝' ? 'turf' : 'dirt')}>{race.surface.slice(0, 1)}</span>
      <b className="rb-dist">{race.distance}m</b>
      <strong className="rb-title">{race.title}</strong>
      <span className="rb-clock"><Clock size={15} />{weeksLeft > 0 ? <><small>開催まで</small><b>{weeksLeft}</b><small>週</small></> : <><b className="now">今週</b><small>開催</small></>}</span>
    </> : <strong className="rb-title">今季の開催は終了しました</strong>}
  </div>;
}

/* ───────── 縁のアイコンボタン ───────── */
export function SideTile({ label, color, icon, badge, onClick, coach, ariaLabel }: { label: string; color: string; icon: ReactNode; badge?: boolean | number; onClick: () => void; coach?: string; ariaLabel?: string }) {
  return <button type="button" className="side-tile" data-coach={coach} data-tile={label} aria-label={(ariaLabel ?? label) + (badge ? '（お知らせあり）' : '')} onClick={onClick}>
    <span className="tile-art" style={{ background: `linear-gradient(160deg, ${color}, color-mix(in srgb, ${color} 55%, #000))` }}>{icon}</span>
    <span className="tile-label">{label}</span>
    {badge ? <i className="tile-badge" aria-hidden="true">!</i> : null}
  </button>;
}

/* ───────── 券種タブ ───────── */
export const betColors = ['#e53935', '#f08a00', '#1aa58f', '#1e6bd6', '#2e9e4b', '#1a3d9c', '#8e3bb8', '#e0457b'];
export function BetTabs({ active, onInfo, onType }: { active: number | 'info'; onInfo: () => void; onType: (index: number) => void }) {
  return <div className="bt-tabs" role="tablist" aria-label="券種">
    <button role="tab" aria-selected={active === 'info'} className={active === 'info' ? 'on' : ''} style={{ ['--tab' as string]: '#f2b705' }} onClick={onInfo}>情報</button>
    {types.map((name, i) => <button key={name} role="tab" aria-selected={active === i} className={active === i ? 'on' : ''} style={{ ['--tab' as string]: betColors[i] }} onClick={() => onType(i)}>{name}</button>)}
  </div>;
}

/* ───────── 出走表 ───────── */
export const shortClass = gradeLabel;
function placeColor(p: number) { return p === 1 ? 'p1' : p === 2 ? 'p2' : p === 3 ? 'p3' : 'px'; }
function rankOf(values: number[]) { const order = values.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v); const rank = new Array<number>(values.length); order.forEach((x, r) => { rank[x.i] = r; }); return rank; }
const markFor = (rank: number) => (rank === 0 ? '◎' : rank === 1 ? '○' : rank === 2 ? '▲' : rank <= 4 ? '△' : '');

/** 予想印：総合・能力・調子・人気の4つの見立て */
export function marksOf(entries: Entry[], pop: Map<number, number>) {
  const total = entries.map(e => e.strength);
  const ability = entries.map(e => e.horse.values.reduce((a, b) => a + b, 0) / e.horse.values.length);
  const shape = entries.map(e => e.horse.form * 12 - e.horse.fatigue * 0.5 - (e.horse.injury ? 40 : 0) + (e.horse.recovery ? -8 : 0));
  const crowd = entries.map(e => -(pop.get(e.number) ?? 9));
  const ranks = [total, ability, shape, crowd].map(rankOf);
  return entries.map((_, i) => ranks.map(r => markFor(r[i])));
}
function recentOf(game: Game, horseId: string) {
  return game.history.flatMap((r: Result) => {
    const i = r.order.findIndex(e => e.owned && e.horse.id === horseId);
    return i < 0 ? [] : [{ level: r.race.level, place: i + 1 }];
  }).slice(0, 3);
}
const ownerBadge = (e: Entry) => (e.owned ? 'mine' : e.ownerId ? 'friend' : '');

export function RaceTable({ entries, game, odds, pop, name, sub, picked, wrap, caption }: {
  entries: Entry[]; game: Game; odds: (type: number, numbers: number[]) => number; pop: Map<number, number>;
  name: (e: Entry) => string; sub: (e: Entry) => string; picked?: number[];
  wrap?: (e: Entry, row: ReactNode) => ReactNode; caption?: ReactNode;
}) {
  const marks = marksOf(entries, pop);
  return <section className="rt card" aria-label="出走表">
    <div className="rt-head"><span>枠</span><span>馬名</span><span>人気</span><span>オッズ</span></div>
    {caption}
    {entries.map((e, idx) => {
      const recent = e.owned ? recentOf(game, e.horse.id) : [];
      const row = <>
        <span className="rt-frame" style={{ background: rail[e.number - 1], color: [1, 5, 7, 8].includes(e.number) ? '#141f2a' : '#fff' }}>{e.number}</span>
        <span className="runner-identity rt-name"><span className="rt-sex"><i className={e.horse.sex === '牝' ? 'f' : 'm'}>{e.horse.sex === '牝' ? '牝' : '牡'}</i>{ownerBadge(e) && <b className={'rt-arrow ' + ownerBadge(e)}>◀</b>}</span><span className="rt-nm"><strong>{name(e)}</strong><small>{sub(e)}</small></span></span>
        <span className="rt-pop"><b>{pop.get(e.number) ?? '-'}</b></span>
        <span className="rt-odds">{odds(0, [e.number]).toFixed(1)}</span>
        <span className="rt-line"><span className="rt-marks"><em>予想</em>{marks[idx].map((m, i) => <i key={i} className={m ? 'on' : ''}>{m || '・'}</i>)}</span>
        <span className="rt-form"><em>近走</em>{[0, 1, 2].map(i => recent[i]
          ? <i key={i} className={'has ' + placeColor(recent[i].place)}><u className={'lv' + recent[i].level}>{shortClass(recent[i].level)}</u><b>{recent[i].place}</b></i>
          : <i key={i}><u>&nbsp;</u><b>–</b></i>)}</span></span>
      </>;
      return wrap ? wrap(e, row) : <div key={e.number} className={'rt-row' + (picked?.includes(e.number) ? ' picked' : '')}>{row}</div>;
    })}
  </section>;
}

/* ───────── ガチャショップ ───────── */
type ShopItem = {
  id: string; name: string; image: string; say: string;
  rates: ReactNode; actions: { label: string; price?: string; run: () => void; disabled?: boolean; coach?: string }[];
};
export function GachaShop({ game, activeCount, onDraw, onGo, onClose }: {
  game: Game; activeCount: number;
  onDraw: (count: number) => void; onGo: (target: 'market' | 'training' | 'breed') => void; onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const [rates, setRates] = useState(false);
  const drag = useRef<number | null>(null);
  const cheapest = game.market.length ? Math.min(...game.market.map(h => marketPrices[h.rarity])) : 0;
  const pct = (n: number) => Math.round(n * 1000) / 10 + '%';
  const items: ShopItem[] = [
    { id: 'newhorse', name: '新馬ガチャ', image: '/shop/newhorse.webp', say: '新しい仲間をGETしよう！！',
      rates: <><p className="muted">1頭ごとの排出割合です。</p>
        <dl className="rate-list"><div><dt>SSR</dt><dd>{pct(GACHA_RATES.ssr)}</dd></div><div><dt>SR</dt><dd>{pct(GACHA_RATES.sr)}</dd></div><div><dt>R</dt><dd>{pct(1 - GACHA_RATES.ssr - GACHA_RATES.sr)}</dd></div></dl>
        <p className="muted">10連は、SR以上が必ず1頭含まれます。厩舎の空きが必要です（現在 {game.stableCap - activeCount - game.pregnancies.length} 頭分）。</p></>,
      actions: [
        { label: '1連まわす', price: formatYen(gachaPrice(1), true), run: () => onDraw(1) },
        { label: '10連まわす', price: formatYen(gachaPrice(10), true), run: () => onDraw(10) },
      ] },
    { id: 'auction', name: 'セリ市場', image: '/shop/auction.webp', say: game.market.length ? '今週の出品は' + game.market.length + '頭！ ' + formatYen(cheapest, true) + 'から' : '今週のセリは完売しました',
      rates: <><p className="muted">出品は毎週入れ替わる3頭です。値段はランクごとに決まっています。</p>
        <dl className="rate-list"><div><dt>R</dt><dd>{formatYen(marketPrices[0], true)}</dd></div><div><dt>SR</dt><dd>{formatYen(marketPrices[1], true)}</dd></div><div><dt>SSR</dt><dd>{formatYen(marketPrices[2], true)}</dd></div></dl>
        <p className="muted">1枠目はR、2枠目は35%でSR、3枠目は{pct(MARKET_SSR_RATE)}でSSR（外れるとSR）が並びます。</p></>,
      actions: [{ label: 'セリを見る', run: () => onGo('market') }] },
    { id: 'training', name: '有料調教', image: '/shop/training.webp', say: 'お金をかけて、しっかり鍛えよう！',
      rates: <><p className="muted">今週の調教に1回分を加えます。実施前なら取り消して全額返金できます。</p>
        <dl className="rate-list">{premiumMenus.map(m => <div key={m.name}><dt>{m.name}</dt><dd>{formatYen(m.price, true)}</dd></div>)}</dl></>,
      actions: [{ label: '有料調教へ', run: () => onGo('training') }] },
    { id: 'breeding', name: '配合', image: '/shop/breeding.webp', say: '血統をつないで、次の名馬を育てよう！',
      rates: <><p className="muted">引退した牡馬・牝馬から父と母を選んで種付けすると、仔馬が生まれて育成牧場で育ちます。</p>
        <p className="muted">現在受胎中：{game.pregnancies.length}頭。</p></>,
      actions: [{ label: '配合へ', run: () => onGo('breed') }] },
  ];
  const n = items.length;
  const item = items[index];
  const go = (d: number) => { setDir(d); setIndex((index + d + n) % n); };
  const at = (k: number) => items[(index + k + n) % n];
  return <section className="gs">
    <div className="gs-head"><h1>ガチャショップ</h1><button className="gs-close" aria-label="閉じる" onClick={onClose}><X size={22} strokeWidth={3} /></button></div>
    <div className="gs-stage" onPointerDown={e => { drag.current = e.clientX; }} onPointerUp={e => { if (drag.current !== null && Math.abs(e.clientX - drag.current) > 40) go(e.clientX < drag.current ? 1 : -1); drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <div key={item.id} className="gs-pic" style={{ ['--from' as string]: dir > 0 ? '36px' : '-36px' }} data-item={item.id}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.image} alt={item.name} draggable={false} width={800} height={600} />
        <strong className="gs-name">{item.name}</strong>
      </div>
      <button className="gs-rates" onClick={() => setRates(true)}>提供割合</button>
    </div>
    <div className="gs-thumbs" aria-label="ガチャ一覧">
      <button className="gs-arrow" aria-label="前のガチャ" onClick={() => go(-1)}><ChevronLeft size={30} strokeWidth={3.5} /></button>
      {[-1, 0, 1].map(k => { const it = at(k); return <button key={k} className={k === 0 ? 'cur' : ''} aria-label={it.name} aria-current={k === 0} onClick={() => go(k)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={it.image} alt="" draggable={false} width={160} height={120} /><span>{it.name}</span></button>; })}
      <button className="gs-arrow" aria-label="次のガチャ" onClick={() => go(1)}><ChevronRight size={30} strokeWidth={3.5} /></button>
    </div>
    <div className="gs-dots" aria-hidden="true">{items.map((it, i) => <i key={it.id} className={i === index ? 'on' : ''} />)}</div>
    <div className="gs-say"><p>{item.say}</p></div>
    <div className={'gs-actions n' + item.actions.length}>{item.actions.map(a => <button key={a.label} className="gs-btn" disabled={a.disabled} onClick={a.run}>{a.price && <b>{a.price}</b>}<span>{a.label}</span></button>)}</div>
    {rates && <Sheet title={item.name + '：提供割合'} close={() => setRates(false)}>{item.rates}</Sheet>}
  </section>;
}
