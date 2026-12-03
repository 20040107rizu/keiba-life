// 単勝オッズと実際の勝率の一致・1.0倍の出やすさ（開発用）。MODEL=1 で v16.30 までの計算
import { field, initialGame, makeOdds, simulateRace } from '../lib/game';
import { goingFrom } from '../lib/race-engine';
import { races } from '../lib/races';
import { seeded } from '../lib/random';
const N = Number(process.env.N || 3000);
const MODEL = Number(process.env.MODEL || 2) as 1 | 2;
const base = initialGame();
const rnd = seeded('oddscheck');
const pool = races.filter(r => r.level >= 5);
const bands = [[1, 1.05], [1.05, 1.25], [1.25, 1.45], [1.45, 1.75], [1.75, 2.5], [2.5, 4], [4, 8], [8, 20], [20, 1e9]].map(([lo, hi]) => ({ lo, hi, n: 0, w: 0, inv: 0 }));
let races1 = 0, ownRaces = 0, own1 = 0;
for (let i = 0; i < N; i++) {
  const race = pool[Math.floor(rnd() * pool.length)];
  const going = MODEL === 2 ? goingFrom(rnd) : 0;
  // プレイヤーの馬：能力は G1 級〜カンスト、適性・調子はばらばら（実際の厩舎に近い）
  const top = 1000 + rnd() * 180;
  const h = { ...base.horses[0], id: 'x', values: Array.from({ length: 6 }, () => Math.round(top - rnd() * 120)), apt: Array.from({ length: 6 }, () => 3 + Math.floor(rnd() * 5)), form: 1 + Math.floor(rnd() * 4), fatigue: Math.floor(rnd() * 50), level: 8, age: 4 };
  const game = { ...base, time: race.week + 52 * (1 + (i % 50)), horses: [h] };
  const entries = field(game, race, 'x');
  const odds = makeOdds(entries, [], MODEL === 2 ? { race, going, model: 2 } : undefined);
  const sim = simulateRace(race, entries, seeded('oc' + i), { model: MODEL, going });
  const os = entries.map(e => odds(0, [e.number]));
  if (Math.min(...os) <= 1.0) races1++;
  ownRaces++; const own = entries.find(e => e.owned)!; if (odds(0, [own.number]) <= 1.0) own1++;
  entries.forEach((e, k) => { const b = bands.find(b => os[k] >= b.lo && os[k] < b.hi)!; b.n++; b.inv += 1 / os[k]; if (sim.finish[0] === e.number) b.w++; });
}
console.log('MODEL', MODEL, '1.0倍の馬がいたレース', (races1 / N * 100).toFixed(1) + '%', '自分の馬が1.0倍', (own1 / ownRaces * 100).toFixed(1) + '%');
console.table(bands.map(b => ({ 単勝: b.lo + '〜' + (b.hi > 1e8 ? '' : b.hi), 頭数: b.n, 実際の勝率: b.n ? (b.w / b.n * 100).toFixed(1) + '%' : '-', 'オッズの逆数(控除前)': b.n ? (b.inv / b.n * 100).toFixed(1) + '%' : '-', '控除20%込みの理論勝率': b.n ? (b.inv / b.n * 80).toFixed(1) + '%' : '-' })));
