'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import { formatYen, gachaPrice, itemGachaPrice } from '../lib/economy';
import { ITEMS, PICKUP_COUNT, PICKUP_WEEKS, isSpecialPickup, pickupFor, pickupRates } from '../lib/gacha';
import { horseGachaOdds, itemGachaOdds, pickupGachaOdds } from '../lib/gacha-odds';
import { OddsList } from './gacha-odds';
import { aptitudes, forms, goingNames, mudMark, rarity, stats, styles, types, type Entry, type Game, type Horse, type Result } from '../lib/game';
import { classes, type Race } from '../lib/races';
import { HorsePortrait, appearanceOf, preloadRaceGait, raceHorsePhoto } from './horse-art';
import { Sheet } from './stable-updates';
import { GrowthStats, rail } from './ui';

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
  await preloadRaceGait([look.photo]);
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
/** badgeIcon を渡すと「!」の代わりにそのアイコンを赤丸に出す（厩舎＝ケガの絆創膏）。badgeLabel は読み上げ用 */
export function SideTile({ label, color, icon, badge, badgeIcon, badgeLabel, onClick, coach, ariaLabel }: { label: string; color: string; icon: ReactNode; badge?: boolean | number; badgeIcon?: ReactNode; badgeLabel?: string; onClick: () => void; coach?: string; ariaLabel?: string }) {
  return <button type="button" className="side-tile" data-coach={coach} data-tile={label} aria-label={(ariaLabel ?? label) + (badge ? '（' + (badgeLabel ?? 'お知らせあり') + '）' : '')} onClick={onClick}>
    <span className="tile-art" style={{ background: `linear-gradient(160deg, ${color}, color-mix(in srgb, ${color} 55%, #000))` }}>{icon}</span>
    <span className={'tile-label' + (label.length >= 4 ? ' long' : '')}>{label}</span>
    {badge ? <i className={'tile-badge' + (badgeIcon ? ' icon' : '')} aria-hidden="true">{badgeIcon ?? '!'}</i> : null}
  </button>;
}

/* ───────── 券種タブ（出走表のパネル上辺につながるフォルダー型） ───────── */
export const betColors = ['#e53935', '#f08a00', '#1aa58f', '#1e6bd6', '#2e9e4b', '#1a3d9c', '#8e3bb8', '#e0457b'];
export const infoColor = '#d99a00';
export const tabColor = (active: number | 'info') => (active === 'info' ? infoColor : betColors[active] ?? infoColor);
export function BetTabs({ active, onInfo, onType }: { active: number | 'info'; onInfo: () => void; onType: (index: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = ref.current?.querySelector<HTMLElement>('[aria-selected=true]');
    const box = ref.current;
    if (on && box && typeof box.scrollTo === 'function') box.scrollTo({ left: Math.max(0, on.offsetLeft - box.clientWidth / 2 + on.offsetWidth / 2) });
  }, [active]);
  return <div ref={ref} className="bt-tabs" role="tablist" aria-label="券種（下の出走表を切り替え）">
    <button role="tab" aria-selected={active === 'info'} aria-controls="race-table" className={active === 'info' ? 'on' : ''} style={{ ['--tab' as string]: infoColor }} onClick={onInfo}>情報</button>
    {types.map((name, i) => <button key={name} role="tab" aria-selected={active === i} aria-controls="race-table" className={active === i ? 'on' : ''} style={{ ['--tab' as string]: betColors[i] }} onClick={() => onType(i)}>{name}</button>)}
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

/** 出馬表の1行に出す「今回の条件への向き」：距離・芝ダの適性、調子、疲労、（道悪のとき）道悪の向き */
const APT_LETTER = 'GFEDCBAS';
const aptTone = (a: number) => (a >= 6 ? 'good' : a >= 4 ? 'mid' : 'bad');
export function FitLine({ horse, race, going }: { horse: Horse; race: Race; going: number }) {
  const d = race.distance <= 1400 ? 0 : race.distance <= 1800 ? 1 : race.distance <= 2400 ? 2 : 3;
  const sf = race.surface === '芝' ? 4 : 5;
  const mud = mudMark(horse);
  const formTone = horse.form >= 3 ? 'good' : horse.form <= 1 ? 'bad' : 'mid';
  return <span className="rt-fit">
    <i className={aptTone(horse.apt[d])}>{aptitudes[d]}<b>{APT_LETTER[horse.apt[d]]}</b></i>
    <i className={aptTone(horse.apt[sf])}>{race.surface === '芝' ? '芝' : 'ダ'}<b>{APT_LETTER[horse.apt[sf]]}</b></i>
    <i className={formTone}>{forms[horse.form]}</i>
    {horse.fatigue >= 30 && <i className={horse.fatigue >= 60 ? 'bad' : 'mid'}>疲労{horse.fatigue}%</i>}
    {going > 0 && <i className={mud === '◎' ? 'good' : mud === '×' ? 'bad' : 'mid'}>道悪<b>{mud}</b></i>}
  </span>;
}
/** 馬場状態のバッジ（良・稍重・重・不良） */
export const GoingBadge = ({ going }: { going: number }) => <span className={'going-badge g' + going}>馬場 {goingNames[going]}</span>;

export function RaceTable({ entries, game, odds, pop, name, sub, picked, wrap, caption, tabs, active, race, going }: {
  entries: Entry[]; game: Game; odds: (type: number, numbers: number[]) => number; pop: Map<number, number>;
  name: (e: Entry) => string; sub: (e: Entry) => string; picked?: number[];
  wrap?: (e: Entry, row: ReactNode) => ReactNode; caption?: ReactNode;
  /** 券種タブ（BetTabs）。渡すと表の上辺にくっついた1枚のパネルになる */
  tabs?: ReactNode; active?: number | 'info';
  /** 渡すと各馬に今回の条件への向き（適性・調子・道悪）を出す */
  race?: Race; going?: number;
}) {
  const marks = marksOf(entries, pop);
  const tone = tabColor(active ?? 'info');
  return <section className={'rt card' + (tabs ? ' bp' : '')} aria-label="出馬表・馬券" style={{ ['--tone' as string]: tone }}>
    {tabs && <div className="bp-top"><p className="bp-title"><b>出馬表・馬券</b><small>券種を選ぶと、この表で馬を選べます</small></p>{tabs}</div>}
    <div className="rt-head" id="race-table"><span>枠</span><span>馬名</span><span>人気</span><span>{active === undefined || active === 'info' ? 'オッズ' : '単勝'}</span></div>
    {caption}
    {entries.map((e, idx) => {
      const recent = e.owned ? recentOf(game, e.horse.id) : [];
      const row = <>
        <span className="rt-frame" style={{ background: rail[e.number - 1], color: [1, 5, 7, 8].includes(e.number) ? '#141f2a' : '#fff' }}>{e.number}</span>
        <span className="runner-identity rt-name"><span className="rt-sex"><i className={e.horse.sex === '牝' ? 'f' : 'm'}>{e.horse.sex === '牝' ? '牝' : '牡'}</i>{ownerBadge(e) && <b className={'rt-arrow ' + ownerBadge(e)}>◀</b>}</span><span className="rt-nm"><strong>{name(e)}</strong><small>{e.owned ? <em className="rt-tag mine">自分の馬</em> : e.ownerId ? <em className="rt-tag friend">{(e.owner ?? '友だち') + 'さんの馬'}</em> : null}{sub(e)}</small></span></span>
        <span className="rt-pop"><b>{pop.get(e.number) ?? '-'}</b></span>
        <span className="rt-odds">{odds(0, [e.number]).toFixed(1)}</span>
        <span className="rt-line"><span className="rt-marks"><em>予想</em>{marks[idx].map((m, i) => <i key={i} className={m ? 'on' : ''}>{m || '・'}</i>)}</span>
        <span className="rt-form"><em>近走</em>{[0, 1, 2].map(i => recent[i]
          ? <i key={i} className={'has ' + placeColor(recent[i].place)}><u className={'lv' + recent[i].level}>{shortClass(recent[i].level)}</u><b>{recent[i].place}</b></i>
          : <i key={i}><u>&nbsp;</u><b>–</b></i>)}</span></span>
        {race && <FitLine horse={e.horse} race={race} going={going ?? 0}/>}
      </>;
      return wrap ? wrap(e, row) : <div key={e.number} className={'rt-row' + (picked?.includes(e.number) ? ' picked' : '') + (e.owned ? ' own' : '')}>{row}</div>;
    })}
  </section>;
}

/* ───────── ガチャショップ（ガチャだけを横スライドで並べる） ───────── */
export type GachaKind = 'horse' | 'pickup' | 'breeder' | 'item';
type ShopItem = {
  id: string; name: string; label?: ReactNode; short?: string; image?: string; art?: ReactNode; thumb?: ReactNode; say: string;
  rates: ReactNode; actions: { label: string; price?: string; run: () => void; disabled?: boolean }[];
};
const pct = (n: number) => Math.round(n * 1000) / 10 + '%';
const bestApt = (h: Horse) => {
  const d = h.apt.slice(0, 4);
  const best = d.indexOf(Math.max(...d));
  return aptitudes[best] + '・' + (h.apt[4] >= h.apt[5] ? '芝' : 'ダート');
};

/** ピックアップ馬の絵：その馬の絵と、実際の能力値（当たるとこの能力で入厩） */
function PickupArt({ horse, weeksLeft, k }: { horse: Horse; weeksLeft: number; k: number }) {
  return <div className={'pk-art k' + k}>
    <HorsePortrait horse={horse} view="charge" className="pk-horse" />
    <span className="pk-term">期間限定・あと{weeksLeft}週</span>
    <div className="pk-card">
      <p className="pk-title"><b className="pk-rank">{rarity[horse.rarity]}</b><strong>{horse.name}</strong></p>
      <small>{isSpecialPickup(horse.name) && <span className="pk-special">別格</span>}{horse.sex}・{styles[horse.style]}・{bestApt(horse)}</small>
      <GrowthStats horse={horse} className="pk-growth" />
    </div>
  </div>;
}

export function GachaShop({ game, activeCount, onDraw, onClose }: {
  game: Game; activeCount: number;
  onDraw: (kind: GachaKind, count: number, pick?: number) => void; onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const [rates, setRates] = useState(false);
  const drag = useRef<number | null>(null);
  const room = game.stableCap - activeCount - game.pregnancies.length;
  const pickup = pickupFor(game.time);
  const owned = ITEMS.filter(i => game.items?.[i.id]);
  const horseActions = (kind: GachaKind, price: (n: number) => number, pick?: number) => [1, 10].map(n => ({ label: n + '連まわす', price: formatYen(price(n), true), run: () => onDraw(kind, n, pick) }));
  const items: ShopItem[] = [
    { id: 'horse', name: '新馬ガチャ', image: '/shop/newhorse.webp', say: '新しい仲間をGETしよう！！',
      rates: <><p className="muted">ピックアップの12頭（ディープインパクトなど）は、それぞれのピックアップガチャでしか出ません（新馬ガチャ・ほかのピックアップ・セリには出ません）。10連は、SR以上が必ず1頭含まれます。厩舎の空きが必要です（現在 {room} 頭分）。</p>
        <OddsList odds={horseGachaOdds(game.time)} /></>,
      actions: horseActions('horse', gachaPrice) },
    ...pickup.horses.map((h, k): ShopItem => { const rate = pickupRates(h.name); return { id: 'pickup-' + k, name: h.name + ' ピックアップ', short: h.name,
      label: <>{h.name}<small>ピックアップ</small></>,
      art: <PickupArt horse={h} weeksLeft={pickup.weeksLeft} k={k} />,
      thumb: <div className={'pk-thumb k' + k}><HorsePortrait horse={h} view="charge" /></div>,
      say: isSpecialPickup(h.name) ? h.name + '、別格の能力で登場！' : h.name + 'の排出率アップ中！',
      rates: <><p className="muted">{isSpecialPickup(h.name) ? h.name + '（SSR）は別格の能力のため、排出率は' + pct(rate.pick) + 'です。' : h.name + '（SSR）の排出率が上がっています。ピックアップ馬は通常のSSRより今の能力が高く、成長限界のSSSが4つそろいます。'}{PICKUP_WEEKS}週ごとに、ピックアップの{PICKUP_COUNT}頭がまとめて入れ替わります（あと{pickup.weeksLeft}週）。</p>
        <p className="muted">{h.name}は、絵に出ている能力のまま入厩します。ピックアップの12頭は、それぞれのピックアップガチャでしか出ません（新馬ガチャ・ほかのピックアップ・セリには出ません）。10連はSR以上が必ず1頭含まれます。厩舎の空きが必要です（現在 {room} 頭分）。</p>
        <OddsList odds={pickupGachaOdds(game.time, k)} /></>,
      actions: horseActions('pickup', gachaPrice, k) }; }),
    // 繁殖馬ガチャは v16.23 で廃止（引いた繁殖馬はそのまま配合に使える。drawBreeders はセーブ互換・テスト用に残す）
    { id: 'item', name: 'アイテムガチャ', image: '/shop/training.webp', say: owned.length ? '持ち物：' + owned.map(i => i.name + '×' + game.items![i.id]).join('、') : 'レアなエサや調教券が手に入る！',
      rates: <><p className="muted">エサは厩舎の馬の調教画面で与えると、すぐ効きます（調教画面の「エサを買う」でお金でも買えます）。調教券は有料調教を選ぶときに、代金の代わりに使えます。</p>
        <OddsList odds={itemGachaOdds()} unit="品" /></>,
      actions: [1, 10].map(n => ({ label: n + '連まわす', price: formatYen(itemGachaPrice(n), true), run: () => onDraw('item', n) })) },
  ];
  const n = items.length;
  const item = items[index];
  const go = (d: number) => { setDir(d); setIndex((index + d + n) % n); };
  const at = (k: number) => items[(index + k + n) % n];
  const pic = (it: ShopItem, w: number, h: number) => it.image
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={it.image} alt={it.name} draggable={false} width={w} height={h} /> : null;
  return <section className="gs">
    <div className="gs-head"><h1>ガチャショップ</h1><button className="gs-close" aria-label="閉じる" onClick={onClose}><X size={22} strokeWidth={3} /></button></div>
    <div className="gs-stage" onPointerDown={e => { drag.current = e.clientX; }} onPointerUp={e => { if (drag.current !== null && Math.abs(e.clientX - drag.current) > 40) go(e.clientX < drag.current ? 1 : -1); drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <div key={item.id} className={'gs-pic' + (item.art ? ' has-art' : '')} style={{ ['--from' as string]: dir > 0 ? '36px' : '-36px' }} data-item={item.id.startsWith('pickup') ? 'pickup' : item.id}>
        {item.art ?? pic(item, 800, 600)}
        <strong className="gs-name">{item.label ?? item.name}</strong>
      </div>
      <button className="gs-rates" onClick={() => setRates(true)}>提供割合</button>
    </div>
    <div className="gs-thumbs" aria-label="ガチャ一覧">
      <button className="gs-arrow" aria-label="前のガチャ" onClick={() => go(-1)}><ChevronLeft size={30} strokeWidth={3.5} /></button>
      {[-1, 0, 1].map(k => { const it = at(k); return <button key={k} className={k === 0 ? 'cur' : ''} aria-label={it.name} aria-current={k === 0} onClick={() => go(k)}>
        {it.thumb ?? pic(it, 160, 120)}<span className={(it.short ?? it.name).length >= 8 ? 'long' : undefined}>{it.short ?? it.name}</span></button>; })}
      <button className="gs-arrow" aria-label="次のガチャ" onClick={() => go(1)}><ChevronRight size={30} strokeWidth={3.5} /></button>
    </div>
    <div className="gs-dots" aria-hidden="true">{items.map((it, i) => <i key={it.id} className={i === index ? 'on' : ''} />)}</div>
    <div className="gs-say"><p>{item.say}</p></div>
    <div className={'gs-actions n' + item.actions.length}>{item.actions.map(a => <button key={a.label} className="gs-btn" disabled={a.disabled} onClick={a.run}>{a.price && <b>{a.price}</b>}<span>{a.label}</span></button>)}</div>
    {rates && <Sheet title={item.name + '：提供割合'} close={() => setRates(false)}>{item.rates}</Sheet>}
  </section>;
}
