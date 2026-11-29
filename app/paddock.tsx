'use client';

import { useEffect, useRef, useState } from 'react';
import { Video } from 'lucide-react';
import type { Entry } from '../lib/game';
import { rail } from './ui';

/**
 * ホーム上部の映像：次のレースのパドック（周回）の映像を流し、出走馬の枠・馬番・人気・単勝オッズを順番に字幕で出す。
 * 映像は public/video/paddock/paddock.mp4（約9秒のループ・音なし）。演出オフ・視差効果を減らす設定・画面外では止めて静止画にする。
 */
export function PaddockHero({ entries, title, winOdds, pop, name, motion }: {
  entries: Entry[]; title: string; winOdds: (number: number) => number; pop: Map<number, number>;
  name: (e: Entry) => string; motion: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [reduced, setReduced] = useState(false);
  const [visible, setVisible] = useState(true);
  const [at, setAt] = useState(0);
  const play = motion && !reduced;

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
    const v = video.current;
    if (!v) return;
    if (play && visible) void v.play().catch(() => {});
    else v.pause();
  }, [play, visible]);
  // 字幕：馬番順に1頭ずつ（3.2秒ごと）。止めているときは1番人気の馬を出したまま
  useEffect(() => {
    if (!play || !visible || entries.length < 2) return;
    const timer = window.setInterval(() => setAt(i => (i + 1) % entries.length), 3200);
    return () => window.clearInterval(timer);
  }, [play, visible, entries.length]);
  const favourite = entries.reduce((best, e) => ((pop.get(e.number) ?? 99) < (pop.get(best.number) ?? 99) ? e : best), entries[0]);
  const e = play ? entries[at % entries.length] : favourite;
  const dark = e && [1, 5, 7, 8].includes(e.number);

  return <div ref={box} className={'pd' + (play ? ' playing' : '')} aria-hidden="true">
    {play
      ? <video ref={video} className="pd-video" src="/video/paddock/paddock.mp4" poster="/video/paddock/paddock.webp" muted loop playsInline autoPlay preload="auto" disablePictureInPicture />
      // eslint-disable-next-line @next/next/no-img-element
      : <img className="pd-video" src="/video/paddock/paddock.webp" alt="" width={640} height={480} />}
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
