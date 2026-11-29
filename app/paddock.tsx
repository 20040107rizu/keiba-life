'use client';

import { useEffect, useRef, useState } from 'react';
import { Video } from 'lucide-react';
import type { Entry } from '../lib/game';
import { appearanceOf } from './horse-art';
import { WALK_SPEED, walkSheets } from './paddock-walk';
import { rail } from './ui';

const BASE = '/paddock/v2/';
/** 背景（馬のいないパドック）の大きさと、馬の立つ位置（背景の高さに対する割合） */
const PLATE = { w: 960, h: 720, ground: 0.712, height: 0.36, focus: 0.58 };
const darkText = [1, 5, 7, 8];

type Sheet = { walk: HTMLImageElement; cloth: HTMLImageElement };
const sheets = new Map<string, Promise<Sheet>>();
let platePic: Promise<HTMLImageElement> | undefined;
const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = src;
});
/** 歩く写真は look.photo（芦毛の濃さ 4d/4w・尾花栗毛 3f も）、ゼッケンの形は毛色（同じ構図） */
const sheetFor = (photo: string, coat: number) => {
  let p = sheets.get(photo);
  if (!p) { p = Promise.all([load(BASE + 'walk-' + photo + '.webp'), load(BASE + 'cloth-' + coat + '.webp')]).then(([walk, cloth]) => ({ walk, cloth })); sheets.set(photo, p); }
  return p;
};

/** 体格：パワーが高い馬ほど少し大きく（±4%） */
const bodyScale = (e: Entry) => 0.96 + 0.08 * Math.min(1, Math.max(0, ((e.horse.values?.[2] ?? 600) - 400) / 600));

/**
 * ホーム上部の映像：次のレースのパドック。出走馬が馬番順に1頭ずつ、引き手に引かれて画面を横切る。
 * 馬は毛色ごとの歩く連続写真（public/paddock/v2/walk-*.webp）で、ゼッケンを枠の色に染めて馬番を描く。
 * 字幕（枠・馬番・名前・人気・オッズ）は、いま画面の中央にいる馬に合わせて切り替える。
 * 演出オフ・視差効果を減らす設定では、1番人気の馬が中央に立つ静止画にする。画面外・アプリが裏のときは止める。
 */
export function PaddockHero({ entries, title, winOdds, pop, name, motion }: {
  entries: Entry[]; title: string; winOdds: (number: number) => number; pop: Map<number, number>;
  name: (e: Entry) => string; motion: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [reduced, setReduced] = useState(false);
  const [visible, setVisible] = useState(true);
  const [at, setAt] = useState(-1);
  const [ready, setReady] = useState(false);
  const play = motion && !reduced;
  const favourite = entries.reduce((best, e) => ((pop.get(e.number) ?? 99) < (pop.get(best.number) ?? 99) ? e : best), entries[0]);
  const coatKey = entries.map(e => appearanceOf(e.horse).photo).join(',');

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!media) return;
    const sync = () => setReduced(media.matches);
    sync();
    media.addEventListener?.('change', sync);
    return () => media.removeEventListener?.('change', sync);
  }, []);
  useEffect(() => {
    const node = box.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.15 });
    io.observe(node);
    const onVis = () => setVisible(document.visibilityState === 'visible' && node.getBoundingClientRect().bottom > 0);
    document.addEventListener('visibilitychange', onVis);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  useEffect(() => {
    const node = canvas.current;
    const holder = box.current;
    if (!node || !holder || !entries.length) return;
    const ctx = node.getContext('2d');
    if (!ctx) return;
    let alive = true;
    let raf = 0;
    const looks = entries.map(e => appearanceOf(e.horse));
    const coats = looks.map(l => l.coatIndex);
    const photos = looks.map(l => l.photo);
    const tint = document.createElement('canvas');
    const tctx = tint.getContext('2d')!;
    let plate: HTMLImageElement | undefined;
    const loaded = new Map<string, Sheet>();
    let size = { w: 0, h: 0, dpr: 1 };
    const resize = () => {
      const r = holder.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      size = { w: r.width, h: r.height, dpr };
      node.width = Math.max(1, Math.round(r.width * dpr));
      node.height = Math.max(1, Math.round(r.height * dpr));
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { resize(); if (!play) draw(0); }) : undefined;
    ro?.observe(holder);

    // 背景を画面に「cover」で合わせる
    const layout = () => {
      const s = Math.max(size.w / PLATE.w, size.h / PLATE.h);
      const ox = (size.w - PLATE.w * s) / 2;
      const oy = (size.h - PLATE.h * s) * PLATE.focus;
      return { s, ox, oy, ground: oy + PLATE.ground * PLATE.h * s, height: PLATE.height * PLATE.h * s };
    };
    const horse = (e: Entry, coat: number, x: number, frame: number, L: ReturnType<typeof layout>) => {
      const meta = walkSheets[coat];
      const sheet = loaded.get(photos[entries.indexOf(e)] ?? String(coat));
      if (!meta || !sheet) return;
      const k = (L.height * bodyScale(e)) / meta.h;
      const w = meta.w * k, h = meta.h * k;
      const y = L.ground - h;
      const f = ((frame % meta.count) + meta.count) % meta.count;
      const sx = (f % meta.cols) * meta.w, sy = Math.floor(f / meta.cols) * meta.h;
      // 足もとの影
      const g = ctx.createRadialGradient(x + w * 0.55, L.ground - h * 0.01, 1, x + w * 0.55, L.ground - h * 0.01, w * 0.48);
      g.addColorStop(0, 'rgba(52,40,28,0.30)'); g.addColorStop(1, 'rgba(52,40,28,0)');
      ctx.save(); ctx.translate(0, L.ground); ctx.scale(1, 0.09); ctx.translate(0, -L.ground);
      ctx.fillStyle = g; ctx.fillRect(x - w * 0.1, L.ground - w * 0.6, w * 1.3, w * 1.2); ctx.restore();
      ctx.drawImage(sheet.walk, sx, sy, meta.w, meta.h, x, y, w, h);
      // ゼッケン：白い布を枠の色に染め（陰影は残す）、馬番を描く
      const tw = Math.ceil(w * size.dpr), th = Math.ceil(h * size.dpr);
      if (tint.width !== tw || tint.height !== th) { tint.width = tw; tint.height = th; }
      const color = rail[e.number - 1] ?? '#fff';
      if (color.toLowerCase() !== '#fff') {
        tctx.globalCompositeOperation = 'source-over';
        tctx.clearRect(0, 0, tw, th);
        tctx.drawImage(sheet.cloth, sx, sy, meta.w, meta.h, 0, 0, tw, th);
        tctx.globalCompositeOperation = 'source-in';
        tctx.fillStyle = color; tctx.fillRect(0, 0, tw, th);
        ctx.globalCompositeOperation = 'multiply';
        ctx.drawImage(tint, x, y, w, h);
        ctx.globalCompositeOperation = 'source-over';
      }
      const [cx, cy, ch] = meta.text[f] ?? meta.text[0];
      tctx.globalCompositeOperation = 'source-over';
      tctx.clearRect(0, 0, tw, th);
      const ks = k * size.dpr;
      tctx.font = '900 ' + Math.max(8, ch * 0.62 * ks) + 'px system-ui, -apple-system, "Hiragino Sans", sans-serif';
      tctx.textAlign = 'center'; tctx.textBaseline = 'middle';
      tctx.fillStyle = darkText.includes(e.number) ? '#1a2229' : '#fff';
      tctx.fillText(String(e.number), cx * ks, cy * ks + ch * 0.04 * ks);
      tctx.globalCompositeOperation = 'destination-in';
      tctx.drawImage(sheet.cloth, sx, sy, meta.w, meta.h, 0, 0, tw, th);
      ctx.globalAlpha = 0.92; ctx.drawImage(tint, x, y, w, h); ctx.globalAlpha = 1;
    };

    // 行列：馬番順に間隔 gap で並んで左へ歩く。1周 = 頭数 × gap
    let started = performance.now();
    let shown = -1;
    const draw = (now: number) => {
      ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
      ctx.clearRect(0, 0, size.w, size.h);
      const L = layout();
      if (plate) ctx.drawImage(plate, L.ox, L.oy, PLATE.w * L.s, PLATE.h * L.s);
      const pxPerSprite = L.height / 200;
      const speed = WALK_SPEED * pxPerSprite;
      const widest = Math.max(...coats.map(c => (walkSheets[c]?.w ?? 360) * pxPerSprite * 1.04));
      if (!play) {
        const i = Math.max(0, entries.indexOf(favourite));
        horse(favourite, coats[i], size.w / 2 - widest * 0.52, 0, L);
        return;
      }
      const t = (now - started) / 1000;
      const gap = Math.max(widest * 1.18, size.w * 0.62);
      const travel = size.w + widest + 24;
      const cycle = Math.max(entries.length * gap, travel + gap);
      let best = -1, bestDist = Infinity;
      entries.forEach((e, i) => {
        const d = (((t * speed - i * gap) % cycle) + cycle) % cycle; // 入ってからの距離
        if (d > travel) return;
        const x = size.w + 12 - d;
        const meta = walkSheets[coats[i]];
        const frame = Math.floor(t * (meta?.fps ?? 16) + i * 7);
        horse(e, coats[i], x, frame, L);
        const center = Math.abs(x + widest * 0.5 - size.w / 2);
        if (center < bestDist) { bestDist = center; best = i; }
      });
      if (best !== shown) { shown = best; setAt(best); }
    };
    const loop = (now: number) => {
      if (!alive) return;
      draw(now);
      raf = requestAnimationFrame(loop);
    };
    platePic ??= load(BASE + 'plate.webp');
    void Promise.all([platePic, ...[...new Set(photos)].map(ph => sheetFor(ph, coats[photos.indexOf(ph)]).then(s => loaded.set(ph, s)))]).then(([p]) => {
      if (!alive) return;
      plate = p as HTMLImageElement;
      setReady(true);
      // 1頭目が少し入った状態から始める
      started = performance.now() - 1000 * (size.w * 0.42) / Math.max(1, WALK_SPEED * (layout().height / 200));
      if (play && visible) raf = requestAnimationFrame(loop); else draw(0);
    }).catch(() => {});
    return () => { alive = false; cancelAnimationFrame(raf); ro?.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coatKey, entries.length, play, visible, favourite?.number]);

  const e = play ? (at >= 0 ? entries[at] : undefined) : favourite;
  const dark = e && darkText.includes(e.number);
  return <div ref={box} className={'pd' + (play ? ' playing' : '') + (ready ? ' ready' : '')} aria-hidden="true">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className="pd-video" src={BASE + 'plate.webp'} alt="" width={PLATE.w} height={PLATE.h} />
    <canvas ref={canvas} className="pd-canvas" />
    <div className="pd-cap">
      <p className="pd-label"><Video size={13} strokeWidth={2.6} /><b>パドック</b><span>{title}</span></p>
      {e && <p className="pd-runner" key={e.number}>
        <i style={{ background: rail[e.number - 1], color: dark ? '#141f2a' : '#fff' }}>{e.number}</i>
        <strong>{name(e)}</strong>
        <small>{pop.get(e.number) ?? '-'}番人気</small><b>{winOdds(e.number).toFixed(1)}</b>
      </p>}
    </div>
  </div>;
}
