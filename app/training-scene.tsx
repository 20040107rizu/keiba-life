'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { formatYen } from '../lib/economy';
import { STAT_GAUGE, stats, type Game, type Horse, type TrainingKind, type TrainingLog } from '../lib/game';
import { seeded } from '../lib/random';
import { appearanceOf, preloadRaceGait, raceHorsePhoto } from './horse-art';
import { HorsePhoto, RankBadge, StatRank } from './ui';
import { statTier } from '../lib/stat-rank';

/** 1週の伸びがこの値以上なら「大きく伸びた」として強調する */
export const bigGain = (weeks: number) => 10 + (Math.max(1, weeks) - 1) * 4;
const gainsOf = (log: TrainingLog) => log.after.map((v, i) => v - (log.before[i] ?? v));
const totalOf = (log: TrainingLog) => gainsOf(log).reduce((a, b) => a + b, 0);
const timed: TrainingKind[] = ['hill', 'wood', 'pair', 'abroad'];

type Rating = 'great' | 'good' | 'ok' | 'small';
function ratingOf(log: TrainingLog): Rating {
  const per = totalOf(log) / Math.max(1, log.weeks * 0.85);
  return per >= 38 ? 'great' : per >= 26 ? 'good' : per >= 14 ? 'ok' : 'small';
}
const kindTitle: Record<TrainingKind, string> = {
  hill: '坂路調教', wood: 'ウッドチップ調教', pool: 'プール調教', pair: '併せ馬', gate: 'ゲート練習',
  adjust: '調整', rest: '休養', nursery: '育成牧場', abroad: '海外遠征',
};
const courseLabel: Partial<Record<TrainingKind, string>> = { hill: '坂路 4F', wood: 'ウッド 5F', pair: '併せ馬 4F', abroad: '遠征先 4F' };

function verdict(log: TrainingLog): { text: string; tone: Rating | 'hurt' | 'calm' } {
  if (log.injury) return { text: '調教中に' + log.injury, tone: 'hurt' };
  if (log.kind === 'rest') return { text: 'しっかり疲れを抜いた', tone: 'calm' };
  if (log.kind === 'nursery') return { text: 'のびのび成長中', tone: 'calm' };
  const r = ratingOf(log);
  if (timed.includes(log.kind)) return { text: { great: '好時計！', good: '好内容', ok: 'まずまずの時計', small: '軽めの内容' }[r], tone: r };
  return { text: { great: '絶好の動き！', good: '動きは上々', ok: '無難な内容', small: '軽めの調整' }[r], tone: r };
}
/** 4F・5Fの時計（能力と出来から決まる、同じ結果なら同じ表示） */
function clockOf(log: TrainingLog): number {
  const random = seeded(log.id + ':' + log.fatigue + ':' + log.after.join(','));
  const speed = log.after[0] ?? 500;
  const bonus = { great: -0.8, good: -0.3, ok: 0.1, small: 0.6 }[ratingOf(log)];
  const base = (log.kind === 'wood' ? 74 : 62) - speed / 100 + bonus + (random() - 0.5) * 1.2;
  return Math.max(50, Math.min(log.kind === 'wood' ? 70 : 60, base));
}

/** 馬の走りをパラパラ漫画のように動かす（レース中継と同じ素材） */
function GaitHorse({ horse, fps = 11, className = '' }: { horse: Horse; fps?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true;
    let timer = 0;
    const look = appearanceOf(horse);
    void preloadRaceGait([look.photo]).then(() => {
      const canvas = ref.current;
      const ctx = canvas?.getContext('2d');
      if (!alive || !canvas || !ctx) return;
      const frames = Array.from({ length: 8 }, (_, i) => raceHorsePhoto(i, look, look.silks.cap)).filter((c): c is HTMLCanvasElement => !!c);
      if (!frames.length) return;
      let n = 0;
      const draw = () => { ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(frames[n % frames.length], 0, 0); n++; };
      draw();
      timer = window.setInterval(draw, 1000 / fps);
    });
    return () => { alive = false; window.clearInterval(timer); };
  }, [horse, fps]);
  return <canvas ref={ref} width={224} height={156} className={'gait-horse ' + className} aria-hidden="true" />;
}

function Clock({ to, ms }: { to: number; ms: number }) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      setValue(to * (1 - (1 - p) ** 2));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, ms]);
  return <>{value.toFixed(1)}</>;
}

function CountUp({ from, to, delay, ms = 900 }: { from: number; to: number; delay: number; ms?: number }) {
  const [value, setValue] = useState(from);
  useEffect(() => {
    if (from === to) return;
    let frame = 0;
    const timer = window.setTimeout(() => {
      const start = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - start) / ms);
        setValue(Math.round(from + (to - from) * (1 - (1 - p) ** 3)));
        if (p < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, delay);
    return () => { window.clearTimeout(timer); cancelAnimationFrame(frame); };
  }, [from, to, delay, ms]);
  return <>{value}</>;
}

function Stage({ log, horse, runMs }: { log: TrainingLog; horse: Horse; runMs: number }) {
  const kind = log.kind;
  const partner = useMemo<Horse>(() => ({ ...horse, id: horse.id + ':partner', appearance: { ...horse.appearance, coat: (appearanceOf(horse).coatIndex + 3) % 6, silks: undefined } }), [horse]);
  const still = kind === 'rest' || kind === 'adjust';
  const end = verdict(log);
  const showClock = timed.includes(kind) && !log.injury;
  return <div className={'tr-stage tr-' + kind} style={{ '--run': runMs + 'ms' } as React.CSSProperties}>
    <div className="tr-world">
      <div className="tr-far" /><div className="tr-fence" /><div className="tr-ground" />
      {kind === 'gate' && <div className="tr-gate" />}
      {kind === 'pair' && <GaitHorse horse={partner} fps={11} className="tr-partner" />}
      {still
        ? <div className="tr-rest-horse"><HorsePhoto horse={horse} /></div>
        : <GaitHorse horse={horse} fps={kind === 'pool' ? 6 : 12} className="tr-runner" />}
      {kind === 'pool' && <div className="tr-water" />}
    </div>
    {kind === 'abroad' && <div className="tr-plane" aria-hidden="true"><svg viewBox="0 0 80 30"><path d="M4 16 L58 12 Q76 12 78 15 Q76 18 58 18 L36 19 L24 28 L18 28 L24 19 L8 19 Z M30 12 L22 3 L28 3 L40 12 Z" fill="#fff" opacity=".92" /></svg></div>}
    <div className="tr-hud">
      <span className="tr-course">{courseLabel[kind] ?? kindTitle[kind]}</span>
      {showClock && <b className="tr-clock"><Clock to={clockOf(log)} ms={runMs * 0.82} /></b>}
    </div>
    {!still && <div className="tr-dist"><i /></div>}
    <div className={'tr-verdict tone-' + end.tone} style={{ animationDelay: runMs * 0.8 + 'ms' }}>{end.text}</div>
  </div>;
}

function StatRows({ log, horse, delay = 0 }: { log: TrainingLog; horse?: Horse; delay?: number }) {
  const [grown, setGrown] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setGrown(true), 120); return () => window.clearTimeout(t); }, []);
  const big = bigGain(log.weeks);
  return <div className="tr-stats">
    {stats.map((name, i) => {
      const from = log.before[i] ?? 0, to = log.after[i] ?? from, d = to - from;
      const wait = delay + 250 + i * 110;
      return <div key={name} className={'tr-stat' + (statTier(to) > statTier(from) ? ' rank-up' : '') + (d >= big ? ' big' : '') + (d > 0 ? ' up' : d < 0 ? ' down' : '')} style={{ '--wait': wait + 'ms' } as React.CSSProperties}>
        <b>{name}</b>
        <span className="tr-bar">
          <i className="base" style={{ width: Math.min(100, from / STAT_GAUGE * 100) + '%' }} />
          <i className="gain" style={{ left: Math.min(100, from / STAT_GAUGE * 100) + '%', width: grown && d > 0 ? 'max(7px, ' + Math.min(100 - from / STAT_GAUGE * 100, d / STAT_GAUGE * 100) + '%)' : '0px', transitionDelay: wait + 'ms' }} />
          {horse?.potential[i] ? <em style={{ left: Math.min(100, horse.potential[i] / STAT_GAUGE * 100) + '%' }} /> : null}
        </span>
        <StatRank value={to} small />
        <strong><CountUp from={from} to={to} delay={wait} /></strong>
        <u style={{ animationDelay: wait + 'ms' }}>{d > 0 ? '+' + d : d < 0 ? String(d) : '—'}</u>
      </div>;
    })}
  </div>;
}

function GainCard({ log, horse }: { log: TrainingLog; horse: Horse }) {
  const total = totalOf(log);
  const end = verdict(log);
  return <div className="tr-gain-card">
    <div className="tr-who"><div className="tr-thumb"><HorsePhoto horse={horse} /></div>
      <div><strong>{log.name} <RankBadge horse={horse} /></strong><small>{log.session ?? kindTitle[log.kind]} · {end.text}</small></div>
      <div className={'tr-total' + (total > 0 ? ' up' : '')}><small>能力の合計</small><b>{total > 0 ? '+' : ''}<CountUp from={0} to={total} delay={300} ms={1300} /></b></div>
    </div>
    <StatRows log={log} horse={horse} />
    <p className="tr-foot">{log.injury ? '調教中に' + log.injury + 'を発症。しばらく休養します。' : log.kind === 'nursery' ? '育成牧場で成長しています。' : '疲労 ' + log.fatigue + '%'}</p>
  </div>;
}

export function GainChips({ log }: { log: TrainingLog }) {
  const d = gainsOf(log);
  const big = bigGain(log.weeks);
  const changed = d.map((v, i) => ({ v, i })).filter(x => x.v !== 0);
  if (!changed.length) return <div className="tr-chips"><span className="tr-chip flat">能力の変化なし</span></div>;
  return <div className="tr-chips">{changed.map(({ v, i }) => <span key={i} className={'tr-chip ' + (v < 0 ? 'down' : v >= big ? 'big' : 'up')}>{stats[i]} {v > 0 ? '+' : ''}{v}</span>)}</div>;
}

/** 週のレポート：能力の上がり幅を馬ごとに見える形で表示 */
export function TrainingReport({ game }: { game: Game }) {
  const logs = game.lastTraining ?? [];
  const shown = new Set<string>();
  return <section className="card" id="training-report"><h2>トレーニング結果</h2>{game.report.map((line, i) => {
    const log = logs.find(l => line.startsWith(l.name + '｜') && !line.includes('レース後に'));
    if (!log || shown.has(log.id)) return <p key={i}>{line}</p>;
    shown.add(log.id);
    const rest = line.slice(log.name.length + 1).split(' / ').filter(part => !/^(スピード|スタミナ|パワー|瞬発力|根性|賢さ)[ +]/.test(part));
    return <div key={i} className="tr-report-row"><p><strong>{log.name}</strong>{rest.length ? '｜' + rest.join(' / ') : ''}</p><GainChips log={log} /></div>;
  })}</section>;
}

export function TrainingScene({ logs, horses, focusId, onClose }: { logs: TrainingLog[]; horses: Horse[]; focusId?: string; onClose: () => void }) {
  const { featured, others } = useMemo(() => {
    const known = logs.filter(log => horses.some(h => h.id === log.id));
    const score = (log: TrainingLog) => (log.id === focusId ? 1000 : 0) + (log.session ? 500 : 0) + (log.kind === 'nursery' ? -1000 : 0) + totalOf(log);
    const sorted = [...known].sort((a, b) => score(b) - score(a));
    const pick = sorted.filter(log => log.kind !== 'nursery').slice(0, 2);
    return { featured: pick, others: sorted.filter(log => !pick.includes(log)) };
  }, [logs, horses, focusId]);
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState<'run' | 'gain'>('run');
  const since = useRef(Date.now());
  const summary = step >= featured.length;
  const log = featured[step];
  const multi = featured.length > 1;
  const runMs = !log ? 0 : log.kind === 'rest' || log.kind === 'adjust' ? 1700 : multi ? 2000 : 3200;
  const gainMs = multi ? 2200 : 2800;
  const last = step === featured.length - 1;

  function next() {
    since.current = Date.now();
    if (step + 1 < featured.length) { setStep(step + 1); setPhase('run'); }
    else if (others.length) setStep(featured.length);
    else onClose();
  }
  useEffect(() => {
    since.current = Date.now();
    if (summary) return;
    if (phase === 'run') {
      const t = window.setTimeout(() => { since.current = Date.now(); setPhase('gain'); }, runMs);
      return () => window.clearTimeout(t);
    }
    if (last && !others.length) return;
    const t = window.setTimeout(next, gainMs);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, phase]);

  function tap() {
    if (summary || Date.now() - since.current < 350) return;
    if (phase === 'run') { since.current = Date.now(); setPhase('gain'); } else next();
  }
  const horse = log ? horses.find(h => h.id === log.id) : undefined;
  return <div className="tr-overlay" role="dialog" aria-label="調教" onClick={tap}>
    <div className="tr-sheet">
      <div className="tr-top">
        <span>{summary ? '今週の調教' : '調教 ' + (step + 1) + ' / ' + featured.length}</span>
        {!summary && <button type="button" className="tr-skip" onClick={e => { e.stopPropagation(); since.current = Date.now(); if (others.length || featured.length > 1) setStep(featured.length); else onClose(); }}>スキップ<X size={14} /></button>}
      </div>
      {!summary && log && horse && <>
        <div className="tr-name"><strong>{horse.name}</strong><small>{log.session ?? kindTitle[log.kind]}{log.weeks > 1 ? '（' + log.weeks + '週分）' : ''}</small></div>
        {phase === 'run' ? <Stage key={'s' + step} log={log} horse={horse} runMs={runMs} /> : <GainCard key={'g' + step} log={log} horse={horse} />}
        <p className="tr-hint">{phase === 'run' ? 'タップで結果へ' : last && !others.length ? 'タップで閉じる' : 'タップで次へ'}</p>
      </>}
      {summary && <div className="tr-summary" onClick={e => e.stopPropagation()}>
        {[...featured, ...others].map(item => <div key={item.id} className="tr-sum-row"><div><strong>{item.name}</strong><small>{item.session ?? kindTitle[item.kind]}</small></div><GainChips log={item} /></div>)}
        <button className="button primary" onClick={onClose}>閉じる<ArrowRight size={17} /></button>
      </div>}
    </div>
  </div>;
}

/** 有料調教の選択カード */
export function premiumInfo(m: { price: number; fatigue: number; gain: number[]; risk: number }) {
  const main = m.gain.map((g, i) => (g ? stats[i] + ' +' + g : '')).filter(Boolean).join('・');
  const risk = m.risk >= 0.01 ? '高' : m.risk >= 0.003 ? '中' : '低';
  return { price: formatYen(m.price), main, line: '疲労 +' + m.fatigue + ' / ケガのリスク ' + risk };
}
