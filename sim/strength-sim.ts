// 能力・適性・馬場・調子と勝率・単勝オッズの関係を調べるシミュレーション（開発用）
// MODEL=1 で v16.30 までの計算、MODEL=2（既定）で v16.31 の計算
import { field, initialGame, makeOdds, simulateRace } from '../lib/game';
import { mudMark, type Going } from '../lib/race-engine';
import { races } from '../lib/races';
import { seeded } from '../lib/random';
const N = Number(process.env.N || 300);
const MODEL = Number(process.env.MODEL || 2) as 1 | 2;
const base = initialGame();
const maxed = { ...base.horses[0], id: 'maxed', name: 'テスト最強', values: [1180, 1150, 1160, 1150, 1140, 1130], potential: [1200, 1200, 1200, 1200, 1200, 1200], level: 8, age: 4, form: 2, fatigue: 0 };
const speedy = [1200, 1100, 1000, 1180, 1050, 1100];
const pick = (t: string) => races.find(r => r.title === t)!;
const list = ['日本ダービー', 'チャンピオンズカップ', '天皇賞（春）', 'オープン（東京）'].map(pick);
const band = (d: number) => (d <= 1400 ? 0 : d <= 1800 ? 1 : d <= 2400 ? 2 : 3);
type Case = { label: string; ad: number; as: number; form: number; fatigue: number; going: Going; values?: number[] };
const cases: Case[] = [
  { label: '適性S/S 普通 良', ad: 7, as: 7, form: 2, fatigue: 0, going: 0 },
  { label: '適性C/C 普通 良', ad: 4, as: 4, form: 2, fatigue: 0, going: 0 },
  { label: '距離E 芝ダS 良', ad: 2, as: 7, form: 2, fatigue: 0, going: 0 },
  { label: '距離S 芝ダE 良', ad: 7, as: 2, form: 2, fatigue: 0, going: 0 },
  { label: '適性G/G 普通 良', ad: 0, as: 0, form: 2, fatigue: 0, going: 0 },
  { label: 'S/S 絶不調 疲労60', ad: 7, as: 7, form: 0, fatigue: 60, going: 0 },
  { label: 'S/S 絶好調', ad: 7, as: 7, form: 4, fatigue: 0, going: 0 },
  { label: 'S/S 不良(道悪×のスピード型)', ad: 7, as: 7, form: 2, fatigue: 0, going: 3, values: speedy },
  { label: 'S/S 良(同じスピード型)', ad: 7, as: 7, form: 2, fatigue: 0, going: 0, values: speedy },
];
const out: Record<string, unknown>[] = [];
for (const race of list) for (const c of cases) {
  const apt = [3, 3, 3, 3, 3, 3]; apt[band(race.distance)] = c.ad; apt[race.surface === '芝' ? 4 : 5] = c.as;
  const h = { ...maxed, apt, form: c.form, fatigue: c.fatigue, values: c.values ?? maxed.values };
  let wins = 0, top3 = 0, oddsSum = 0, ones = 0; const os: number[] = [];
  for (let i = 0; i < N; i++) {
    const game = { ...base, time: race.week + 52 * (1 + (i % 40)), horses: [h] };
    const entries = field(game, race, h.id);
    const own = entries.find(e => e.owned)!;
    const odds = makeOdds(entries, [], MODEL === 2 ? { race, going: c.going, model: 2 } : undefined)(0, [own.number]);
    oddsSum += odds; os.push(odds); if (odds <= 1.0) ones++;
    const sim = simulateRace(race, entries, seeded('sim' + i + c.label + race.title), { model: MODEL, going: c.going });
    const at = sim.finish.indexOf(own.number);
    if (at === 0) wins++; if (at < 3) top3++;
  }
  os.sort((a, b) => a - b);
  out.push({ race: race.title + ' ' + race.surface + race.distance, case: c.label + (c.values ? ' 道悪' + mudMark(h) : ''), win: (wins / N * 100).toFixed(0) + '%', top3: (top3 / N * 100).toFixed(0) + '%', medianOdds: os[Math.floor(N / 2)].toFixed(1), odds1_0: (ones / N * 100).toFixed(0) + '%' });
}
console.table(out);
