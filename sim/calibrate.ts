// model 2 の勝率の温度を、実際のレース計算（simulateRace）に合わせて決める（開発用）
import { field, initialGame, simulateRace } from '../lib/game';
import { jockeyRating, rating, goingFrom, type Going } from '../lib/race-engine';
import { races } from '../lib/races';
import { seeded } from '../lib/random';
const N = Number(process.env.N || 1500);
const base = initialGame();
const rnd = seeded('calib');
const rows: { scores: number[]; win: number }[] = [];
const pool = races.filter(r => r.level >= 2);
for (let i = 0; i < N; i++) {
  const race = pool[Math.floor(rnd() * pool.length)];
  const going = goingFrom(rnd) as Going;
  const lv = Math.floor(rnd() * 4);
  const v = [700 + race.level * 40, 950, 1150, 1150][lv];
  const h = { ...base.horses[0], id: 'x', values: Array.from({ length: 6 }, () => Math.round(v + (rnd() - 0.5) * 120)), apt: Array.from({ length: 6 }, () => Math.floor(rnd() * 8)), form: Math.floor(rnd() * 5), fatigue: Math.floor(rnd() * 70), level: 8, age: 4 };
  const game = { ...base, time: race.week + 52 * (1 + (i % 50)), horses: [h] };
  const entries = field(game, race, rnd() < 0.8 ? 'x' : null);
  const sim = simulateRace(race, entries, seeded('c' + i), { model: 2, going });
  const scores = entries.map(e => rating(e.horse, race, going) + jockeyRating(e.jockeyId));
  rows.push({ scores, win: entries.findIndex(e => e.number === sim.finish[0]) });
}
const ll = (T: number) => rows.reduce((a, r) => { const m = Math.max(...r.scores); const w = r.scores.map(x => Math.exp((x - m) / T)); return a + Math.log(w[r.win] / w.reduce((x, y) => x + y, 0)); }, 0);
let best = 0, bestT = 0;
for (let T = 6; T <= 400; T += 2) { const v = ll(T); if (!bestT || v > best) { best = v; bestT = T; } }
console.log('best T', bestT, 'avg ll', (best / rows.length).toFixed(4));
// 較正：予測勝率の帯ごとの実際の勝率
const buckets = [0, 0.05, 0.1, 0.2, 0.3, 0.45, 0.6, 0.75, 0.85, 0.95, 1.01].map((x, i, a) => ({ lo: x, hi: a[i + 1] ?? 1.01, n: 0, w: 0, p: 0 })).slice(0, -1);
for (const r of rows) { const m = Math.max(...r.scores); const w = r.scores.map(x => Math.exp((x - m) / bestT)); const t = w.reduce((a, b) => a + b, 0); w.forEach((x, i) => { const p = x / t; const b = buckets.find(b => p >= b.lo && p < b.hi)!; b.n++; b.p += p; if (i === r.win) b.w++; }); }
console.table(buckets.map(b => ({ band: b.lo + '-' + b.hi, n: b.n, predicted: b.n ? (b.p / b.n * 100).toFixed(1) + '%' : '-', actual: b.n ? (b.w / b.n * 100).toFixed(1) + '%' : '-' })));
// 正規分布（サーストン）モデル：P(i が最速) = ∫φ(z)Π_j Φ((μi-μj)/σ+z)dz
const Phi = (x: number) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
const thurstone = (mu: number[], sigma: number) => { const K = 48; const out = mu.map(() => 0); for (let k = 0; k < K; k++) { const z = -5 + (10 * (k + 0.5)) / K; const w = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * (10 / K); mu.forEach((m, i) => { let prod = 1; mu.forEach((n, j) => { if (j !== i) prod *= Phi((m - n) / sigma + z); }); out[i] += w * prod; }); } const t = out.reduce((a, b) => a + b, 0); return out.map(x => x / t); };
let bestS = 0, bestL = -1e18;
for (let sg = 40; sg <= 200; sg += 4) { const v = rows.reduce((a, r) => a + Math.log(Math.max(1e-12, thurstone(r.scores, sg)[r.win])), 0); if (v > bestL) { bestL = v; bestS = sg; } }
console.log('best sigma', bestS, 'avg ll', (bestL / rows.length).toFixed(4));
const b2 = [0, 0.05, 0.1, 0.2, 0.3, 0.45, 0.6, 0.75, 0.85, 0.95, 1.01].map((x, i, a) => ({ lo: x, hi: a[i + 1] ?? 1.01, n: 0, w: 0, p: 0 })).slice(0, -1);
for (const r of rows) thurstone(r.scores, bestS).forEach((p, i) => { const b = b2.find(b => p >= b.lo && p < b.hi)!; b.n++; b.p += p; if (i === r.win) b.w++; });
console.table(b2.map(b => ({ band: b.lo + '-' + b.hi, n: b.n, predicted: b.n ? (b.p / b.n * 100).toFixed(1) + '%' : '-', actual: b.n ? (b.w / b.n * 100).toFixed(1) + '%' : '-' })));
