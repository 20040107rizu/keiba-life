import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advance, canTakeLoan, premiumMenus, setPremium, cardFor, eligible, initialGame, prizeFor, registrationFee, runRace, takeLoan, week, year } from '../lib/game';
import { BOARDING_FEE, START_ALLOWANCE, expansionPrice, formatYen, LOAN_AMOUNT, LOAN_REPAY_RATE, OWNER_ALLOWANCE, RELIEF_COOLDOWN, RELIEF_THRESHOLD } from '../lib/economy';
import { friendPrizes } from '../lib/league';
import { races } from '../lib/races';
import { seeded } from '../lib/random';
import { migrate, serialize } from '../lib/storage';

const debut = races[0];

test('v3 converts nested money exactly once and preserves identity, condition and age', () => {
 const start = initialGame();
 const horse = { ...start.horses[0], age: 6, earnings: 18 };
 const ticket = { type: 0, numbers: [2], stake: 101 };
 const card = { registered: horse.id, entries: [{ horse, owned: true, number: 2, frame: 2, strength: 500 }], tickets: [ticket] };
 const old = { ...start, time: 63, horses: [horse], points: 10000, prize: 18, returned: 172, spent: 101,
  report: ['賞金 18 pt'], cards: { old: card },
  history: [{ key: 'old', race: debut, order: card.entries, tickets: [ticket], payouts: [172], prize: 18 }] };
 const migrated = migrate({ version: 3, game: old });
 assert.equal(migrated.points, 30_000_000);
 assert.equal(migrated.prize, 54_000);
 assert.equal(migrated.spent, 303_000);
 assert.equal(migrated.returned, 516_000);
 assert.equal(migrated.cards.old.tickets[0].stake, 303_000);
 assert.equal(migrated.cards.old.entries[0].horse.earnings, 54_000);
 assert.equal(migrated.history[0].payouts[0], 516_000);
 assert.equal(migrated.history[0].prize, 54_000);
 assert.equal(migrated.horses[0].age, 6);
 assert.equal(migrated.horses[0].ageDue, 167);
 assert.equal(migrated.horses[0].name, horse.name);
 assert.equal(migrated.horses[0].rarity, horse.rarity);
 assert.deepEqual(migrated.report, ['賞金 54,000円']);
 assert.equal(migrated.stableCap, 50);
 assert.equal(migrated.tutorialDone, true);
 assert.deepEqual(migrate(JSON.parse(serialize(migrated))), migrate(JSON.parse(serialize(migrate(JSON.parse(serialize(migrated)))))));
});

test('race prize shares, fees, jockeys and league winnings use the same race', () => {
 const game = initialGame();
 const h = game.horses[0];
 const registered = { ...game,time:debut.week,cards:{ ['1-3-'+debut.title]:{ registered:h.id,jockeyId:'tanabe',entries:[],tickets:[] } } };
 const card = cardFor(registered, debut);
 assert.equal(card.entries.find(e => e.owned)?.jockeyId, 'tanabe');
 assert.equal(new Set(card.entries.map(e => e.jockeyId)).size, card.entries.length);
 const {game: settled,result} = runRace(registered, debut, card, seeded('test'));
 const finish = result.order.findIndex(e => e.owned);
 assert.equal(settled.points, game.points - 300_000 + prizeFor(debut,finish) + START_ALLOWANCE, "出走手当も入る");
 assert.equal(result.prize,prizeFor(debut,finish));
 assert.equal(friendPrizes({...result, order:[{...result.order[0],ownerId:'friend',horse:{...h,id:'friend:friend:'+h.id}}]})[0].prize,7_000_000);
 assert.equal(prizeFor(debut,4),700_000);
 assert.equal(prizeFor(debut,5),0);
 assert.equal(registrationFee(debut),0);
 assert.equal(registrationFee(races.find(r=>r.title==='1勝クラス（東京）')!),82_000);
 assert.equal(prizeFor(races.find(r=>r.title==='有馬記念')!,0),500_000_000);
 assert.equal(formatYen(120_000_000,true),'1.2億円');
 assert.equal(expansionPrice(50),30_000_000);
 assert.equal(expansionPrice(60),50_000_000);
 assert.equal(expansionPrice(90),180_000_000);
});

test('weekly boarding has a zero floor and horses age once per season (real-horse pace)', () => {
 const game=initialGame();
 const id=game.horses[0].id;
 const next = advance(game,1,id,seeded('weekly'));
 assert.equal(next.points,30_350_000);
 assert.equal(next.report[0],'預託料 -150,000円');
 assert.equal(next.report[1],'オーナー手当 +500,000円');
 assert.equal(advance({...game,points:25},2,id).points,700_025);
 let clock={...game, horses:[game.horses[0]],points:0};
 const random=seeded('career');
 const debutSeasons: number[] = [];
 let activeWeeks=0;
 while(!clock.horses[0].retired && activeWeeks<=900) {
  if(week(clock.time)===debut.week&&eligible(clock.horses[0],debut))debutSeasons.push(year(clock.time));
  clock=advance(clock,1,id,random);
  activeWeeks++;
 }
 assert.deepEqual(debutSeasons,[1]);
 assert.equal(clock.horses[0].age,11);
 assert.equal(activeWeeks,416);
 assert.equal(year(clock.time),9);
});

test('v4 roster migration preserves custom names, IDs and existing jockey contracts', () => {
 const game = initialGame();
 const oldDefault = { ...game.horses[0], name: 'アオバストライド' };
 const renamed = { ...game.horses[1], name: '私の愛馬' };
 const matchingCustom = { ...game.horses[2], name: 'ノーブルゲイル', customName: true };
 const old = { ...game, horses: [oldDefault, renamed, matchingCustom],
  cards: { debut: { registered: oldDefault.id, jockeyId: 'yamato', entries: [
   { horse: oldDefault, jockeyId: 'yamato', number: 1, frame: 1, owned: true, strength: 600 },
  ], tickets: [{ type: 0, numbers: [1], stake: 100 }] } } };
 const migrated = migrate({ version: 4, game: old });
 assert.deepEqual(migrated.horses.map(h=>h.name), ['スペシャルウィーク','私の愛馬','ノーブルゲイル']);
 assert.deepEqual(migrated.horses.map(h=>h.id), old.horses.map(h=>h.id));
 assert.equal(migrated.cards.debut.jockeyId, 'tanabe');
 assert.equal(migrated.cards.debut.entries[0].jockeyId, 'tanabe');
 assert.equal(migrated.cards.debut.entries[0].horse.name, 'スペシャルウィーク');
 assert.equal(migrated.cards.debut.tickets[0].stake, 100);
 assert.equal(migrated.tutorialDone, true);
 assert.equal(initialGame().tutorialDone, false);
});

test('the common league requires both three completed races and five elapsed weeks', async () => {
 const {leagueProgress}=await import('../lib/league');
 const game=initialGame();
 const played=runRace({...game,time:debut.week},debut,cardFor(game,debut),seeded('progress')).result;
 const history=[0,1,2].map(i=>({...played,key:'race-'+i}));
 assert.equal(leagueProgress(game).eligible,false);
 assert.equal(leagueProgress({time:5,history}).eligible,false);
 assert.equal(leagueProgress({time:6,history:history.slice(0,2)}).eligible,false);
 assert.equal(leagueProgress({time:6,history}).eligible,true);
});

test('a horse sale credits yen, frees a slot and persists the archived horse', async () => {
 const {saleQuote,sellHorse}=await import('../lib/horse-sale');
 const game=initialGame(), horse={...game.horses[0],rarity:2,purchasePrice:2_700_000};
 const owned={...game,horses:[horse]};
 const {price}=saleQuote(owned,horse);
 assert.ok(price>0&&price<horse.purchasePrice);
 assert.throws(()=>sellHorse({...owned,cards:{demo:{registered:horse.id,entries:[],tickets:[{type:0,numbers:[1],stake:100}]}}},horse.id));
 const sold=sellHorse(owned,horse.id);
 assert.equal(sold.points,game.points+price);
 assert.equal(sold.horses.length,0);
 assert.equal(sold.soldHorses[0].horse.id,horse.id);
 assert.equal(migrate(JSON.parse(serialize(sold))).horses.length,0);
 assert.equal(migrate(JSON.parse(serialize(sold))).soldHorses[0].price,price);
 assert.deepEqual(migrate({version:5,game}).soldHorses,[]);
});

test('scheduled venues use their own loops, home lengths and hill profiles', async () => {
 const {courseOf, courseGrade, courseElevation, courses}=await import('../lib/course-data');
 const {pathFor}=await import('../app/race3d/course');
 const race=(venue:string,distance:number,surface:'芝'|'ダート'='芝')=>({title:'試走',week:1,level:0,venue,distance,surface});
 assert.equal(courseOf(race('東京',1800)).straight,525.9);
 assert.equal(courseOf(race('東京',1600,'ダート')).lap,1899);
 assert.equal(courseOf(race('阪神',2200)).lap,1689);
 assert.equal(courseOf(race('阪神',2400)).lap,2089);
 assert.equal(courseOf(race('新潟',1800)).straight,658.7);
 assert.equal(courseOf(race('京都',3200)).straight,403.7);
 const nakayama=courseOf(race('中山',2000));
 assert.equal(courseElevation(nakayama,70)-courseElevation(nakayama,180),2.2);
 assert.ok(courseGrade(nakayama,125)>2.2 && courseGrade(nakayama,125)<2.24);
 assert.equal(Math.abs(courseGrade(courseOf(race('東京',1800)),100)),0);
 assert.ok(courseGrade(courseOf(race('京都',3200)),550)<0);
 assert.ok(courseGrade(courseOf(race('中京',2000)),295)>1.5);
 for(const r of races){
  assert.ok(courses[r.venue]);
  const course=courseOf(r), track=pathFor(r);
  assert.ok(Math.abs(track.length-course.lap)<1e-6);
  assert.ok(Math.abs(track.grade(r.distance-125)-courseGrade(course,125))<1e-8);
  assert.ok(Math.abs(track.map(r.distance).y-track.side*track.radius)<1e-6);
  const result=runRace({...initialGame(),time:r.week},r,cardFor({...initialGame(),time:r.week},r),seeded('course-'+r.title)).result;
  assert.equal(result.order.length,8);
  assert.ok(result.times.every((t,i)=>Number.isFinite(t)&&t>0&&(!i||t>=result.times[i-1])));
 }
});

test('race playback preserves launch delays, real finish times and late overtakes', async () => {
 const {field,simulateRace}=await import('../lib/game');
 const {raceMotion}=await import('../app/race3d/motion');
 const race=races.find(r=>r.venue==='中山'&&r.distance===1800)!;
 const game={...initialGame(),time:race.week};
 const entries=field(game,race,null);
 let change=false,comeback=false,delayed=false;
 for(let attempt=0;attempt<32;attempt++){
  const seed=seeded('tactics-'+attempt);
  const sim=simulateRace(race,entries,seed);
  const winner=sim.finish[0];
  const byDistance=(d:number[])=>d.map((v,i)=>({v,number:i+1})).sort((a,b)=>b.v-a.v);
  const afterGate=sim.timeline.find(s=>s.t>=.62)!;
  delayed ||= afterGate.d.some(d=>d===0)&&afterGate.d.some(d=>d>.2);
  const early=sim.timeline.filter(s=>s.t>=1&&s.t<=16).map(s=>byDistance(s.d)[0].number);
  change ||= new Set(early).size>1;
  const lastTurn=sim.timeline.find(s=>Math.max(...s.d)>=race.distance-600)!;
  comeback ||= byDistance(lastTurn.d).findIndex(e=>e.number===winner)>=4;
  assert.ok(sim.timeline.every((s,i)=>i===0||s.t>sim.timeline[i-1].t));
 }
 assert.ok(delayed&&change&&comeback);
 const result=runRace(game,race,cardFor(game,race),seeded('tactics-precise')).result;
 const playback=raceMotion(result);
 assert.equal(playback.winner,result.finishTimes?.[0]);
 assert.equal(playback.field(playback.winner)[0].rank,0);
 assert.equal(playback.field(playback.winner)[0].distance,race.distance);
 assert.ok(playback.field(playback.winner-.01).every(h=>h.distance<race.distance));
 assert.deepEqual(migrate(JSON.parse(serialize({...game,history:[result]}))).history[0].finishTimes,result.finishTimes);
});

test('maiden and debut races are free to enter, higher classes are not', () => {
 const maiden = races.find(r => r.title === '3歳未勝利')!;
 const graded = races.find(r => r.title === '皐月賞')!;
 assert.equal(maiden.level, 1);
 assert.equal(registrationFee(maiden), 0);
 assert.ok(registrationFee(graded) > 0);
});

test('a broke stable with no racing horses receives a relief horse and can take a loan', () => {
 const game = { ...initialGame(), points: 0, horses: [] as ReturnType<typeof initialGame>['horses'] };
 const next = advance(game, 1, '', seeded('relief'));
 assert.equal(next.points, OWNER_ALLOWANCE);
 assert.equal(next.horses.length, 1);
 assert.equal(next.horses[0].rarity, 0);
 assert.equal(next.horses[0].purchasePrice, 0);
 assert.ok(next.report.some(line => line.includes('知り合いの牧場から預かった')));
 assert.equal(next.giftReadyAt, next.time + RELIEF_COOLDOWN);

 const skipped = advance(game, 3, '', seeded('skip'));
 assert.equal(skipped.horses.length, 1);
 assert.equal(skipped.points, OWNER_ALLOWANCE * 3 - BOARDING_FEE * 2);

 const soldOut = { ...next, points: 200_000, horses: [] as typeof next.horses, giftReadyAt: next.giftReadyAt };
 const tooSoon = advance(soldOut, 1, '', seeded('soon'));
 assert.equal(tooSoon.horses.length, 0);

 const ready = { ...soldOut, points: 200_000, giftReadyAt: soldOut.time };
 const again = advance(ready, 1, '', seeded('again'));
 assert.equal(again.horses.length, 1);

 const broke = { ...initialGame(), points: 400_000 };
 assert.equal(canTakeLoan(broke), true);
 const borrowed = takeLoan(broke);
 assert.equal(borrowed.points, 400_000 + LOAN_AMOUNT);
 assert.equal(borrowed.debt, LOAN_AMOUNT);
 assert.equal(canTakeLoan(borrowed), false);
 assert.equal(takeLoan(borrowed).points, borrowed.points);

 const inDebt = { ...borrowed, time: debut.week, cards: { ['1-3-'+debut.title]: { registered: borrowed.horses[0].id, jockeyId: 'apprentice', entries: [], tickets: [] } } };
 const card = cardFor(inDebt, debut);
 const { game: settled, result } = runRace(inDebt, debut, card, seeded('repay'));
 const expected = Math.min(LOAN_AMOUNT, Math.floor(result.prize * LOAN_REPAY_RATE));
 assert.equal(settled.debt, LOAN_AMOUNT - expected);
 if (result.prize) assert.ok(settled.report[0].startsWith('借入返済 -'));
 assert.equal(settled.points, inDebt.points + result.prize - expected + START_ALLOWANCE);

 const cooled = { ...borrowed, debt: 0, points: RELIEF_THRESHOLD - 1, time: borrowed.loanReadyAt ?? 0 };
 assert.equal(canTakeLoan(cooled), true);
 const early = { ...borrowed, debt: 0, points: RELIEF_THRESHOLD - 1, time: (borrowed.loanReadyAt ?? 1) - 1 };
 assert.equal(canTakeLoan(early), false);

 const loaded = migrate(JSON.parse(serialize(settled)));
 assert.equal(loaded.debt, settled.debt);
 assert.equal(migrate({ version: 6, game: initialGame() }).debt, undefined);
});

test('paid training is charged when chosen, refundable, and raises abilities more than a normal week', async () => {
 const base = initialGame();
 const id = base.horses[0].id;
 const game = { ...base, points: 10_000_000 };
 const picked = setPremium(game, id, 0)!;
 assert.equal(picked.points, 10_000_000 - premiumMenus[0].price);
 assert.equal(setPremium(picked, id, null)!.points, 10_000_000);
 assert.equal(setPremium(picked, id, 3)!.points, 10_000_000 - premiumMenus[3].price);
 assert.equal(setPremium({ ...game, points: 100_000 }, id, 0), null);
 assert.equal(setPremium({ ...game, points: 1_000_000 }, id, 0, 500_000), null);

 let normal = 0, paid = 0;
 for (let s = 0; s < 40; s++) {
  const a = advance(game, 1, id, seeded('n' + s)).lastTraining!.find(l => l.id === id)!;
  const b = advance(picked, 1, id, seeded('n' + s)).lastTraining!.find(l => l.id === id)!;
  normal += a.after.reduce((x, v, i) => x + v - a.before[i], 0);
  paid += b.after.reduce((x, v, i) => x + v - b.before[i], 0);
  assert.equal(b.kind, 'hill');
  assert.equal(b.session, premiumMenus[0].name);
 }
 assert.ok(paid > normal * 1.3, 'paid ' + paid + ' normal ' + normal);
 const after = advance(picked, 1, id, seeded('once'));
 assert.equal(after.premium, undefined);
 assert.ok(after.report.some(line => line.includes('有料調教：' + premiumMenus[0].name)));
 assert.ok(after.report.some(line => /（計 \+\d+）/.test(line)));

 const hurt = { ...picked, horses: picked.horses.map(h => h.id === id ? { ...h, injury: 2 } : h) };
 const refunded = advance(hurt, 1, id, seeded('hurt'));
 assert.equal(refunded.points, hurt.points + premiumMenus[0].price + 500_000 - 150_000);
 assert.ok(refunded.report[0].includes('返金'));

 const loaded = migrate(JSON.parse(serialize(advance(game, 1, id, seeded('save')))));
 assert.equal(loaded.lastTraining!.length, 3);
 assert.equal(migrate(JSON.parse(serialize(picked))).premium![id], 0);
 assert.equal(migrate({ version: 6, game: initialGame() }).lastTraining, undefined);
});

test('gacha shop: pickup rotates with real stats, breeders join breeding, items work and survive saves', async () => {
 const { pickupFor, drawPickup, drawBreeders, drawItems, receiveItems, feedHorse, feedBlock, ITEMS, PICKUP_WEEKS, pickupRates } = await import('../lib/gacha');
 const { broodmares, ownStallions } = await import('../lib/breeding');
 const { sellHorse } = await import('../lib/horse-sale');
 // ピックアップ：同じ期間は同じ馬・同じ能力、期間が変わると入れ替わる。当たりは表示どおりの能力
 const a = pickupFor(1), b = pickupFor(PICKUP_WEEKS), c = pickupFor(PICKUP_WEEKS + 1);
 assert.equal(a.horses.length, 3);
 assert.equal(new Set(a.horses.map(h => h.name)).size, 3);
 assert.deepEqual(a.horses.map(h => h.name), b.horses.map(h => h.name));
 assert.deepEqual(a.horses.map(h => h.values), b.horses.map(h => h.values));
 assert.ok(c.horses.every(h => !a.horses.some(x => x.name === h.name)), '4週ごとに3頭とも入れ替わる');
 assert.equal(a.weeksLeft, PICKUP_WEEKS);
 // ピックアップは1頭ごとに別のガチャ：その馬が0.6%（ディープ0.4%）、ほかのSSRに今期のピックアップ馬は出ない
 a.horses.forEach((p, k) => {
  const hit = drawPickup(1, 1, k, () => pickupRates(p.name).pick - 0.001)[0];
  assert.equal(hit.name, p.name);
  assert.deepEqual(hit.values, p.values);
  assert.notEqual(hit.id, p.id);
  const other = drawPickup(1, 1, k, () => 0.025)[0];
  assert.equal(other.rarity, 2);
  assert.ok(!a.horses.some(h => h.name === other.name));
  assert.equal(drawPickup(1, 1, k, () => 0.03)[0].rarity, 1);
  assert.ok(drawPickup(10, 1, k, () => 0.9).some(h => h.rarity >= 1), '10連はSR以上が1頭');
 });
 // 保証枠も同じ比率：SR以上を引き直す中でピックアップ馬が出る
 const guard = drawPickup(10, 1, 2, (() => { let i = 0; return () => (i++ < 10 ? 0.9 : 0.001); })());
 assert.equal(guard[9].name, a.horses[2].name);
 // 繁殖馬：引退馬として入り、頭数に数えず、配合の父母に出てくる
 const base = initialGame();
 const breeders = drawBreeders(base, 10, seeded('breed'));
 assert.ok(breeders.every(h => h.retired && h.age >= 5));
 assert.ok(breeders.some(h => h.rarity >= 1));
 const withBreeders = { ...base, horses: [...base.horses, ...breeders] };
 assert.equal(withBreeders.horses.filter(h => !h.retired).length, 3);
 const mares = breeders.filter(h => h.sex === '牝').length;
 assert.equal(broodmares(withBreeders).length - broodmares(base).length, mares);
 assert.equal(ownStallions(withBreeders).length, breeders.length - mares);
 // アイテム：10連の保証、エサの効果、調教券で有料調教が無料・取り消すと券が戻る
 assert.ok(drawItems(10, () => 0.99).some(i => i.rarity >= 1));
 const id = base.horses[0].id;
 let game = receiveItems({ ...base, points: 0 }, ITEMS);
 assert.equal(game.items!.carrot, 1);
 const tired = game.horses[0].fatigue;
 game = feedHorse(game, 'carrot', id);
 assert.equal(game.horses[0].fatigue, Math.max(0, tired - 25));
 assert.equal(game.items!.carrot, undefined);
 assert.ok(feedBlock(game, 'carrot', game.horses[0]));
 const before = game.horses[0].values;
 game = feedHorse(game, 'royal', id);
 assert.ok(game.horses[0].values.every((v, i) => v === Math.min(game.horses[0].potential[i], before[i] + 5) || v === before[i]));
 // 秘伝の配合飼料：1頭につき1シーズン2回まで（次のシーズンにまた与えられる）
 {
  const { ROYAL_PER_SEASON } = await import('../lib/gacha');
  const low = { ...game.horses[0], values: game.horses[0].potential.map(p => p - 100), royal: undefined };
  let g2: typeof game = { ...game, horses: [low, ...game.horses.slice(1)], items: { royal: 5 } };
  for (let n = 0; n < ROYAL_PER_SEASON; n++) { assert.equal(feedBlock(g2, 'royal', g2.horses[0]), ''); g2 = feedHorse(g2, 'royal', id); }
  assert.deepEqual(g2.horses[0].values, low.values.map(v => v + 5 * ROYAL_PER_SEASON));
  assert.match(feedBlock(g2, 'royal', g2.horses[0])!, /今シーズンもう/);
  assert.throws(() => feedHorse(g2, 'royal', id));
  assert.deepEqual(migrate(JSON.parse(serialize(g2))).horses[0].royal, g2.horses[0].royal, 'survives save/load');
  const next = { ...g2, time: Math.floor((g2.time - 1) / 52) * 52 + 53 };
  assert.equal(feedBlock(next, 'royal', next.horses[0]), '', 'new season resets the limit');
 }
 assert.equal(setPremium(game, id, 3), null, '所持金0では買えない');
 const booked = setPremium(game, id, 3, 0, true)!;
 assert.equal(booked.points, 0);
 assert.equal(booked.items!['ticket-3'], undefined);
 assert.deepEqual(booked.premiumTicket, [id]);
 const back = setPremium(booked, id, null)!;
 assert.equal(back.points, 0);
 assert.equal(back.items!['ticket-3'], 1);
 assert.equal(back.premiumTicket, undefined);
 const sold = sellHorse(booked, id);
 assert.equal(sold.items!['ticket-3'], 1);
 const hurt = { ...booked, horses: booked.horses.map(h => h.id === id ? { ...h, injury: 3 } : h) };
 const after = advance(hurt, 1, id, seeded('t'));
 assert.equal(after.items!['ticket-3'], 1);
 assert.ok(after.report.some(l => l.includes('調教券を返却')));
 const done = advance(booked, 1, id, seeded('t'));
 assert.equal(done.lastTraining!.find(l => l.id === id)!.session, premiumMenus[3].name);
 assert.equal(done.premiumTicket, undefined);
 // セーブ互換：新しい項目は保存・復元され、古いセーブには無くても動く
 const loaded = migrate(JSON.parse(serialize(booked)));
 assert.deepEqual(loaded.items, booked.items);
 assert.deepEqual(loaded.premiumTicket, [id]);
 assert.equal(migrate({ version: 6, game: initialGame() }).items, undefined);
 assert.equal(migrate({ version: 6, game: { ...initialGame(), items: { carrot: 2, fake: 5, oats: -1 } } }).items!.carrot, 2);
 assert.equal(Object.keys(migrate({ version: 6, game: { ...initialGame(), items: { carrot: 2, fake: 5, oats: -1 } } }).items!).length, 1);
 const savedBreeders = migrate(JSON.parse(serialize(withBreeders)));
 assert.equal(savedBreeders.horses.filter(h => h.retired).length, breeders.length);
});

test('tickets on a race with your own horse, including tickets on that horse, pay out with the tote odds', async () => {
 const { makeOdds, winningCombos, combo, oddsContext } = await import('../lib/game');
 const base = initialGame();
 const h = base.horses[0];
 const key = '1-3-' + debut.title;
 let hits = 0;
 for (let s = 0; s < 30; s++) {
  const registered = { ...base, time: debut.week, cards: { [key]: { registered: h.id, entries: [], tickets: [] } } };
  const fresh = cardFor(registered, debut);
  const own = fresh.entries.find(e => e.owned)!.number;
  const other = fresh.entries.find(e => !e.owned)!.number;
  const third = fresh.entries.filter(e => !e.owned)[1].number;
  const tickets = [
   { type: 0, numbers: [own], stake: 1000 }, { type: 1, numbers: [own], stake: 1000 },
   { type: 4, numbers: [own, other], stake: 500 }, { type: 5, numbers: [own, third], stake: 500 },
   { type: 7, numbers: [own, other, third], stake: 100 }, { type: 0, numbers: [other], stake: 300 },
  ];
  const card = { ...fresh, tickets };
  const bettor = { ...registered, points: registered.points - 3400, cards: { [key]: card } };
  const { game, result } = runRace(bettor, debut, card, seeded('own-' + s));
  const finish = [...result.order].map(e => e.number);
  const odds = makeOdds(card.entries, tickets, oddsContext(registered.time, debut));
  tickets.forEach((t, i) => {
   const hit = winningCombos(t.type, finish, card.entries.length).some(ns => combo(t.type, ns) === combo(t.type, t.numbers));
   assert.equal(result.payouts[i], hit ? Math.round(t.stake * odds(t.type, t.numbers, 0, finish)) : 0);
   if (hit && t.numbers.includes(own)) hits++;
  });
  assert.equal(game.points, bettor.points + result.prize + result.payouts.reduce((a, b) => a + b, 0) + START_ALLOWANCE);
 }
 assert.ok(hits > 0, 'some tickets on the own horse hit');
});

test('presale tickets: bought the week before, settled once in the race week with the latest horse; scratches and missed races refund', async () => {
 const { jockeyOf } = await import('../lib/jockeys');
 const base = { ...initialGame(), time: debut.week - 1 };
 const key = '1-' + debut.week + '-' + debut.title;
 const registered = { ...base, cards: { [key]: { registered: base.horses[0].id, entries: [], tickets: [] } } };
 const fresh = cardFor(registered, debut);
 const own = fresh.entries.find(e => e.owned)!.number;
 const other = fresh.entries.find(e => !e.owned)!.number;
 const tickets = [{ type: 0, numbers: [own], stake: 1000 }, { type: 4, numbers: [own, other], stake: 500 }, { type: 2, numbers: [own, other], stake: 300 }, { type: 0, numbers: [other], stake: 200 }];
 const presold = { ...registered, points: registered.points - 2000, cards: { [key]: { ...fresh, tickets } } };
 // 週送りで消えず、開催週に自分の馬が最新の状態になる
 const advanced = advance(presold, 1, base.horses[0].id, seeded('presale'));
 const plain = advance({ ...base, cards: {} }, 1, base.horses[0].id, seeded('presale'));
 assert.equal(week(advanced.time), debut.week);
 const card = advanced.cards[key];
 assert.equal(card.tickets.length, 4);
 const ownNow = advanced.horses.find(h => h.id === base.horses[0].id)!;
 assert.ok(eligible(ownNow, debut));
 assert.deepEqual(card.entries.find(e => e.owned)!.horse.values, ownNow.values);
 assert.equal(advanced.points - plain.points, -2000, '前売りの代金以外は同じ');
 assert.ok(advanced.report.some(line => line.includes('前売り')));
 const { game: settled, result } = runRace(advanced, debut, cardFor(advanced, debut), seeded('presale-race'));
 const fee = jockeyOf(card.jockeyId).fee;
 assert.equal(settled.points, advanced.points + result.prize + result.payouts.reduce((a, b) => a + b, 0) - fee + START_ALLOWANCE);
 assert.equal(settled.cards[key], undefined);
 assert.equal(runRace(settled, debut, card).game, settled, '二重精算しない');
 // 出走取消：開催週に出られなければ、その馬（枠連はその枠）を含む馬券を返還し、ほかの馬券は残す
 const hurt = { ...presold, horses: presold.horses.map((h, i) => (i === 0 ? { ...h, injury: 3, injuryName: '捻挫' } : h)) };
 const hurtPlain = { ...base, cards: {}, horses: hurt.horses };
 const scratched = advance(hurt, 1, base.horses[1].id, seeded('s'));
 const scratchPlain = advance(hurtPlain, 1, base.horses[1].id, seeded('s'));
 const sc = scratched.cards[key];
 assert.equal(sc.registered, null);
 assert.ok(!sc.entries.some(e => e.owned));
 assert.equal(sc.entries.length, 8);
 assert.equal(new Set(sc.entries.map(e => e.horse.name)).size, 8);
 assert.deepEqual(sc.tickets, [{ type: 0, numbers: [other], stake: 200 }]);
 assert.equal(scratched.points - scratchPlain.points, -200, '自分の馬を含む1,800円は返還');
 assert.ok(scratched.report.some(line => line.includes('出走取消')));
 // 開催されずに週が過ぎた馬券は全額返還（取り残さない）
 const skipped = advance(presold, 2, base.horses[0].id, seeded('skip'));
 const skippedPlain = advance({ ...base, cards: {} }, 2, base.horses[0].id, seeded('skip'));
 assert.equal(skipped.cards[key], undefined);
 assert.equal(skipped.points - skippedPlain.points, 0);
});

test('stable capacity starts at 50, expands by 10 up to 100, and old saves keep every horse', async () => {
 const { DEFAULT_STABLE_CAP, MAX_STABLE_CAP, expandedCap, EXPANSION_PRICES } = await import('../lib/economy');
 assert.equal(initialGame().stableCap, DEFAULT_STABLE_CAP);
 assert.equal(DEFAULT_STABLE_CAP, 50);
 assert.deepEqual([50, 60, 70, 80, 90].map(expandedCap), [60, 70, 80, 90, 100]);
 assert.equal(expandedCap(100), MAX_STABLE_CAP);
 assert.deepEqual(EXPANSION_PRICES, [30_000_000, 50_000_000, 80_000_000, 120_000_000, 180_000_000]);
 const base = initialGame();
 // 上限10・30の古いセーブは50へ、拡張済み（70）はそのまま、範囲外は100まで
 assert.equal(migrate({ version: 6, game: { ...base, stableCap: 10 } }).stableCap, 50);
 assert.equal(migrate({ version: 6, game: { ...base, stableCap: 30 } }).stableCap, 50);
 assert.equal(migrate({ version: 6, game: { ...base, stableCap: 70 } }).stableCap, 70);
 assert.equal(migrate({ version: 6, game: { ...base, stableCap: 999 } }).stableCap, 100);
 // 上限を超えて持っている馬は消さない
 const many = Array.from({ length: 55 }, (_, i) => ({ ...base.horses[0], id: 'h' + i }));
 assert.equal(migrate({ version: 6, game: { ...base, horses: many } }).horses.length, 55);
});

test('bulk premium training uses tickets first, skips tired / injured / unaffordable horses, and bulk feed stops at the stock', async () => {
 const { planBulkPremium, applyBulkPremium, planBulkFeed, applyBulkFeed, PREMIUM_FATIGUE_LIMIT } = await import('../lib/bulk');
 const base = initialGame();
 const horses = Array.from({ length: 6 }, (_, i) => ({ ...base.horses[0], id: 'b' + i, name: '馬' + i, fatigue: 10, injury: 0 }));
 horses[1] = { ...horses[1], injury: 3 };
 horses[2] = { ...horses[2], fatigue: PREMIUM_FATIGUE_LIMIT };
 const price = premiumMenus[0].price;
 const game = { ...base, horses, points: price * 2 + 1, items: { [ 'ticket-0' ]: 1 } };
 const ids = horses.map(h => h.id);
 const plan = planBulkPremium(game, ids, 0, true, 0);
 // 6頭中：ケガ1・疲労1を除外、券1枚＋お金2頭分、残り1頭は所持金不足
 assert.deepEqual(plan.targets.map(t => t.ticket), [true, false, false]);
 assert.equal(plan.ticketsUsed, 1);
 assert.equal(plan.cost, price * 2);
 assert.deepEqual(plan.skipped.map(s => s.reason), ['ケガで休養中', '疲労' + PREMIUM_FATIGUE_LIMIT + '%（' + PREMIUM_FATIGUE_LIMIT + '%以上は除外）', '所持金不足']);
 const { game: booked } = applyBulkPremium(game, ids, 0, true, 0);
 assert.equal(booked.points, 1);
 assert.equal(booked.items?.['ticket-0'] ?? 0, 0);
 assert.equal(Object.keys(booked.premium ?? {}).length, 3);
 assert.equal(migrate(JSON.parse(serialize(booked))).premium!['b0'], 0);
 // 券を使わないときはお金だけ（2頭）
 assert.equal(planBulkPremium(game, ids, 0, false, 0).targets.length, 2);
 // 乗り役の手当（reserved）は使わない
 assert.equal(planBulkPremium(game, ids, 0, false, price).targets.length, 1);

 // エサ：にんじんは疲れていない馬に効かない・持っている数まで
 const tired = horses.map((h, i) => ({ ...h, fatigue: i === 0 ? 0 : 30 }));
 const fg = { ...base, horses: tired, items: { carrot: 3 } };
 const feed = planBulkFeed(fg, tired.map(h => h.id), 'carrot');
 assert.equal(feed.targets.length, 3);
 assert.equal(feed.left, 0);
 assert.ok(feed.skipped.some(s => s.id === 'b0' && s.reason.includes('疲れていません')));
 assert.ok(feed.skipped.some(s => s.reason.includes('足りません')));
 const fed = applyBulkFeed(fg, tired.map(h => h.id), 'carrot').game;
 assert.equal(fed.items?.carrot ?? 0, 0);
 assert.equal(fed.horses.filter(h => h.fatigue === 5).length, 3);
});

test('gacha results can be sold one by one or together at the normal sale price', async () => {
 const { saleQuote, sellHorses } = await import('../lib/horse-sale');
 const base = initialGame();
 const fresh = [0, 0, 1].map((r, i) => ({ ...base.horses[0], id: 'g' + i, rarity: r, purchasePrice: 3_000_000 }));
 const game = { ...base, horses: [...base.horses, ...fresh] };
 const quotes = fresh.map(h => saleQuote(game, h).price);
 quotes.forEach(q => assert.ok(q > 0 && q <= 3_000_000 * 0.78 + 1));
 const rs = fresh.filter(h => h.rarity === 0).map(h => h.id);
 const { game: after, total, sold } = sellHorses(game, [...rs, 'missing']);
 assert.deepEqual(sold, rs);
 assert.equal(total, quotes[0] + quotes[1]);
 assert.equal(after.points, game.points + total);
 assert.equal(after.horses.length, game.horses.length - 2);
 assert.equal(after.soldHorses.length, 2);
});

test('stat ranks D〜SSS: thresholds, new horses start D〜A, SSS needs a 1150+ ceiling and real training', async () => {
 const { statRank, statTier, toNextRank } = await import('../lib/stat-rank');
 const { makeHorse, gachaBase, GACHA_CEILING_BONUS } = await import('../lib/game');
 assert.deepEqual([0, 499, 500, 600, 700, 849, 850, 1000, 1149, 1150, 1200].map(statRank), ['D', 'D', 'C', 'B', 'A', 'A', 'S', 'SS', 'SS', 'SSS', 'SSS']);
 assert.equal(statTier(1200), 6);
 assert.equal(toNextRank(1100), 50);
 assert.equal(toNextRank(1180), 0);
 const random = seeded('ranks');
 for (let i = 0; i < 300; i++) {
  const q = i % 3;
  const h = makeHorse('r' + i, 'テスト', q, gachaBase(q), random, GACHA_CEILING_BONUS);
  // 入厩時はどのランクの馬も A まで（SSRでも790以下）
  assert.ok(h.values.every(v => statTier(v) <= 3), 'start ' + h.values);
  // R の成長限界は SS まで（SSS にはならない）
  if (q === 0) assert.ok(h.potential.every(v => statRank(v) !== 'SSS'));
 }
 // 鍛えないと届かない：SSR でも1年（52週）毎週調教して、限界の約8割
 const top = makeHorse('top', 'テスト', 2, gachaBase(2), seeded('top'), GACHA_CEILING_BONUS);
 let g: ReturnType<typeof initialGame> = { ...initialGame(), horses: [{ ...top, ageDue: 105 }], points: 1e12 };
 for (let w = 0; w < 52; w++) g = advance(g, 1, top.id, seeded('t' + w));
 assert.ok(g.horses[0].values.every(v => v < 1150), 'one season is not enough: ' + g.horses[0].values);
});

test('ディープインパクト is 別格 in its pickup (fixed stats, 0.4%), and featured horses only come from their own pickup', async () => {
 const { pickupFor, drawPickup, pickupRates, pickupNames, PICKUP_WEEKS } = await import('../lib/gacha');
 const { drawHorses, makeMarket } = await import('../lib/game');
 // ディープが出る期間を探す
 let t = 1; while (!pickupNames(t).includes('ディープインパクト')) t += PICKUP_WEEKS;
 const k = pickupNames(t).indexOf('ディープインパクト');
 const deep = pickupFor(t).horses[k];
 assert.deepEqual(deep.values, [820, 780, 740, 880, 760, 760]);
 assert.deepEqual(deep.potential, [1250, 1230, 1210, 1250, 1220, 1210]);
 assert.equal(deep.apt[4] > deep.apt[5], true, '芝向き');
 assert.ok(deep.apt[2] >= 6 && deep.apt[3] >= 6, '中・長距離');
 assert.ok(deep.style >= 2, '差し・追込');
 // 別の期間に来てもまた同じ能力（ディープは12頭を4期ごとに一巡）
 const later = t + PICKUP_WEEKS * 4;
 assert.ok(pickupNames(later).includes('ディープインパクト'));
 assert.deepEqual(pickupFor(later).horses[pickupNames(later).indexOf('ディープインパクト')].values, deep.values);
 // 排出率（v16.20）：ディープ 0.4%・ほかのSSR 2.6%、ほかのピックアップは 0.6%・2.4%。SSR合計はどれも3%
 const dr = pickupRates('ディープインパクト'), or = pickupRates(pickupNames(t)[(k + 1) % 3]);
 assert.deepEqual([dr.pick, dr.ssr, dr.sr, dr.r].map(x => Math.round(x * 1000)), [4, 26, 220, 750]);
 assert.deepEqual([or.pick, or.ssr].map(x => Math.round(x * 1000)), [6, 24]);
 assert.equal(drawPickup(1, t, k, () => 0.0039)[0].name, 'ディープインパクト');
 assert.notEqual(drawPickup(1, t, k, () => 0.0041)[0].name, 'ディープインパクト');
 const otherSsr = drawPickup(1, t, k, () => 0.015)[0];
 assert.equal(otherSsr.rarity, 2);
 assert.ok(!pickupNames(t).includes(otherSsr.name));
 // 新馬ガチャ・セリには、その週のピックアップ馬が出ない（ほかの週には出る）
 const featured = new Set(pickupNames(t));
 const rnd = Math.random;
 try {
  Math.random = () => 0.001; // すべてSSR
  for (let i = 0; i < 200; i++) assert.ok(!featured.has(drawHorses(1, t)[0].name));
 } finally { Math.random = rnd; }
 for (let w = 1; w <= 52 * 2; w++) {
  const names = new Set(pickupNames(w));
  assert.ok(makeMarket(w).every(h => !names.has(h.name)), 'week ' + w);
 }
});

test('feed can be bought with money (not the riding-fee reserve) and then fed', async () => {
 const { buyFeed, FEED_PRICES, feedHorse } = await import('../lib/gacha');
 const base = { ...initialGame(), points: 2_000_000 };
 assert.deepEqual(FEED_PRICES, { carrot: 200_000, oats: 600_000, royal: 8_000_000 });
 const bought = buyFeed(base, 'carrot', 3);
 assert.equal(bought.points, 2_000_000 - 600_000);
 assert.equal(bought.items?.carrot, 3);
 assert.equal(buyFeed(bought, 'carrot', 2).items?.carrot, 5);
 assert.throws(() => buyFeed(base, 'royal', 1), /所持金/);
 assert.throws(() => buyFeed(base, 'oats', 3, 500_000), /所持金/);
 assert.throws(() => buyFeed(base, 'ticket-0', 1));
 assert.throws(() => buyFeed(base, 'carrot', 0));
 const tired = base.horses.find(h => h.fatigue > 0)!;
 const fed = feedHorse(bought, 'carrot', tired.id);
 assert.equal(fed.items?.carrot, 2);
 assert.equal(fed.horses.find(h => h.id === tired.id)!.fatigue, Math.max(0, tired.fatigue - 25));
 assert.equal(migrate(JSON.parse(serialize(bought))).items?.carrot, 3);
});

test('result screen money: official payouts match what runRace actually paid, totals and no-bet races', async () => {
 const { officialPayouts, ticketSummary } = await import('../lib/payouts');
 const game = initialGame();
 const h = game.horses[0];
 const key = '1-3-' + debut.title;
 const tickets = [0, 1, 2, 3, 4, 5, 6, 7].flatMap(type => [type === 2 ? [1, 2] : [1, 2, 3].slice(0, [1, 1, 2, 2, 2, 2, 3, 3][type])].map(numbers => ({ type, numbers, stake: 1000 })));
 const registered = { ...game, time: debut.week, points: 1e9, cards: { [key]: { registered: h.id, jockeyId: 'tanabe', entries: [], tickets: [] } } };
 const card = { ...cardFor(registered, debut), tickets };
 const { result } = runRace(registered, debut, card, seeded('pay'));
 const official = officialPayouts(result);
 assert.equal(official.length, 8);
 assert.ok(official.every(o => o.combos.length >= 1 && o.combos.every(c => c.odds >= 1)));
 assert.deepEqual(official[0].combos[0].numbers, [result.order[0].number]);
 // 当たった券は、確定倍率 × 賭け金 が実際の払戻と一致
 result.tickets.forEach((t, i) => {
  if (!result.payouts[i]) return;
  const o = official[t.type].combos.find(c => [...c.numbers].sort().join() === [...t.numbers].sort().join() || c.numbers.join() === t.numbers.join());
  assert.ok(o, 'winning combo listed');
  assert.equal(result.payouts[i], Math.round(t.stake * o!.odds));
 });
 const sum = ticketSummary(result);
 assert.equal(sum.stake, 8000);
 assert.equal(sum.paid, result.payouts.reduce((a, b) => a + b, 0));
 assert.equal(sum.net, sum.paid - 8000);
 // 馬券なしのレースでも払戻金は出る
 const { result: none } = runRace({ ...registered, history: [] }, debut, { ...card, tickets: [] }, seeded('pay'));
 assert.equal(ticketSummary(none).stake, 0);
 assert.equal(officialPayouts(none).length, 8);
});

test('pickup horses other than ディープインパクト have at most 4 SSS (1150+) growth ceilings; Deep keeps all 6', async () => {
 const { pickupFor, drawPickup, capPickupCeiling, PICKUP_SSS_MAX, PICKUP_WEEKS, SPECIAL_PICKUPS } = await import('../lib/gacha');
 assert.equal(PICKUP_SSS_MAX, 4);
 let capped = 0;
 for (let period = 0; period < 600; period++) {
  const time = period * PICKUP_WEEKS + 1;
  const { horses } = pickupFor(time);
  assert.deepEqual(pickupFor(time).horses.map(h => h.potential), horses.map(h => h.potential), 'deterministic per period');
  horses.forEach((h, k) => {
   if (h.name === 'ディープインパクト') { assert.deepEqual(h.potential, SPECIAL_PICKUPS['ディープインパクト'].potential); return; }
   const high = h.potential.filter(p => p >= 1150).length;
   assert.ok(high <= 4, h.name + ' period ' + period + ': ' + h.potential.join(','));
   h.potential.forEach((p, i) => assert.ok(p >= h.values[i], 'ceiling below current value'));
   const lowered = h.potential.filter(p => p >= 1100 && p < 1150);
   if (high === 4 && lowered.length >= 2) capped++;
   // 引いた馬も表示と同じ成長限界
   if (k === 0 && period % 50 === 0) assert.deepEqual(drawPickup(1, time, 0, () => 0)[0].potential, h.potential);
  });
 }
 assert.ok(capped > 0, 'some pickups were actually capped');
 // 高い順に4つを残し、残りは 1100〜1145 の別々の値
 const out = capPickupCeiling([1200, 1190, 1180, 1170, 1160, 1155], [700, 700, 700, 700, 700, 700], 'pickup-x');
 assert.deepEqual(out.slice(0, 4), [1200, 1190, 1180, 1170]);
 assert.ok(out.slice(4).every(p => p >= 1100 && p <= 1145));
 assert.notEqual(out[4], out[5]);
 assert.deepEqual(capPickupCeiling([1200, 1100, 1180, 1170, 1160, 900], [700, 700, 700, 700, 700, 700], 'pickup-y'), [1200, 1100, 1180, 1170, 1160, 900]);
});

test('normal SSR gacha horses (新馬ガチャ and the other-SSR slot of pickups) have at most 4 SSS ceilings, lowered ones vary', async () => {
 const { gachaHorse, drawHorses } = await import('../lib/game');
 const { drawPickup, PICKUP_WEEKS } = await import('../lib/gacha');
 let five = 0, lowered = 0;
 const check = (h: { potential: number[]; values: number[]; rarity: number }) => {
  if (h.rarity !== 2) return;
  const high = h.potential.filter(p => p >= 1150).length;
  assert.ok(high <= 4, h.potential.join(','));
  h.potential.forEach((p, i) => assert.ok(p >= h.values[i]));
  const ss = h.potential.filter(p => p >= 1100 && p < 1150);
  if (high === 4 && ss.length >= 2) { lowered++; if (new Set(ss).size === ss.length) five++; }
 };
 for (let i = 0; i < 4000; i++) check(gachaHorse(2));
 for (let i = 0; i < 400; i++) drawHorses(10, 1 + (i % 40) * PICKUP_WEEKS).forEach(check);
 // ピックアップガチャの「ほかのSSR」枠（r が排出率の直後＝SSR）
 for (let i = 0; i < 2000; i++) { let first = true; check(drawPickup(1, 1 + (i % 40) * PICKUP_WEEKS, i % 3, () => { if (first) { first = false; return 0.025; } return Math.random(); })[0]); }
 assert.ok(lowered > 100 && five > 0, 'caps were applied with distinct SS values');
});

test('gacha details: per-horse / per-item drop rates sum to 100% for every gacha and match the draw code', async () => {
 const { horseGachaOdds, pickupGachaOdds, breederGachaOdds, itemGachaOdds, fmtRate } = await import('../lib/gacha-odds');
 const { pickupNames, gachaHorse, drawHorses } = await import('../lib/game');
 const { drawPickup, drawItems, breederNames, PICKUP_WEEKS } = await import('../lib/gacha');
 const sum = (o: { groups: { total: number; entries: { rate: number }[] }[] }) => {
  o.groups.forEach(g => assert.ok(Math.abs(g.entries.reduce((a, e) => a + e.rate, 0) - g.total) < 1e-9));
  return o.groups.reduce((a, g) => a + g.entries.reduce((b, e) => b + e.rate, 0), 0);
 };
 for (let period = 0; period < 8; period++) {
  const time = period * PICKUP_WEEKS + 1, names = pickupNames(time);
  const h = horseGachaOdds(time);
  assert.ok(Math.abs(sum(h) - 1) < 1e-9);
  assert.ok(names.every(n => !h.groups.some(g => g.entries.some(e => e.name === n))), 'pickup names are not in 新馬ガチャ');
  for (let k = 0; k < 3; k++) {
   const p = pickupGachaOdds(time, k);
   assert.ok(Math.abs(sum(p) - 1) < 1e-9);
   assert.equal(p.groups[0].entries[0].name, names[k]);
   assert.equal(p.groups[0].total, names[k] === 'ディープインパクト' ? 0.004 : 0.006);
   assert.equal(p.groups[1].entries.length, 18, 'other SSR = the 18 normal SSR names');
  }
 }
 assert.ok(Math.abs(sum(breederGachaOdds([])) - 1) < 1e-9);
 const owned = breederGachaOdds([breederNames.mare[0], breederNames.mare[1], 'ほかの馬']);
 assert.ok(Math.abs(sum(owned) - 1) < 1e-9);
 assert.equal(owned.groups[0].entries[0].rate, 0);
 assert.ok(Math.abs(owned.groups[0].entries[2].rate - 0.5 / 8) < 1e-12);
 assert.ok(Math.abs(sum(breederGachaOdds([...breederNames.mare, ...breederNames.sire])) - 1) < 1e-9, 'all owned: falls back to everyone');
 assert.ok(Math.abs(sum(itemGachaOdds()) - 1) < 1e-9);
 assert.equal(fmtRate(0.03 / 9), '0.33%'); assert.equal(fmtRate(0.75), '75%'); assert.equal(fmtRate(0.22 / 20), '1.1%');
 // 実際に引いた割合と一致（新馬ガチャの1頭・ピックアップ馬・アイテム）
 const time = 1, N = 60000;
 const h = horseGachaOdds(time), count: Record<string, number> = {};
 drawHorses(N, time).forEach(x => { count[x.name] = (count[x.name] ?? 0) + 1; });
 // 10連保証が入らない N（N 頭を1回で引くと保証は最後の1頭だけ）
 h.groups.forEach(g => g.entries.forEach(e => assert.ok(Math.abs((count[e.name] ?? 0) / N - e.rate) < 0.006, e.name)));
 assert.equal(Object.keys(count).filter(n => !h.groups.some(g => g.entries.some(e => e.name === n))).length, 0);
 const deepK = pickupNames(time).indexOf('ディープインパクト');
 if (deepK >= 0) { const got = Array.from({ length: 200 }, () => drawPickup(10, time, deepK)).flat().filter(x => x.name === 'ディープインパクト').length / 2000; assert.ok(got < 0.025); }
 const items = drawItems(N), it = itemGachaOdds();
 it.groups.forEach(g => g.entries.forEach(e => assert.ok(Math.abs(items.filter(i => i.name === e.name).length / N - e.rate) < 0.008, e.name)));
 void gachaHorse;
});

test('the 12 pickup horses only come from their own pickup gacha; normal SSR is a separate roster with no name clashes', async () => {
 const roster = await import('../lib/roster');
 const { drawHorses, gachaHorse, makeMarket, pickupNames } = await import('../lib/game');
 const { drawPickup, breederNames, PICKUP_WEEKS } = await import('../lib/gacha');
 const { horseGachaOdds, pickupGachaOdds } = await import('../lib/gacha-odds');
 const { legacyHorseName } = await import('../lib/legacy-roster');
 const pick = new Set(roster.pickupHorseNames);
 assert.equal(pick.size, 12);
 assert.ok(roster.horseNames[2].length >= 15);
 const others = [...roster.horseNames[0], ...roster.horseNames[1], ...roster.starterNames, ...roster.cpuNames, ...roster.studNames, ...roster.damNames, ...breederNames.mare, ...breederNames.sire];
 for (const n of roster.horseNames[2]) { assert.ok(!pick.has(n), n); assert.ok(!others.includes(n), n + ' clashes'); }
 assert.equal(new Set(roster.horseNames[2]).size, roster.horseNames[2].length);
 // 新馬ガチャ・セリ・ほかのピックアップから、ピックアップの12頭は（期間外でも）出ない
 for (let i = 0; i < 3000; i++) assert.ok(!pick.has(gachaHorse(2).name));
 for (let t = 1; t < 400; t++) makeMarket(t).forEach(h => assert.ok(!pick.has(h.name)));
 for (let period = 0; period < 8; period++) {
  const time = period * PICKUP_WEEKS + 1, names = pickupNames(time);
  drawHorses(200, time).forEach(h => assert.ok(!pick.has(h.name)));
  assert.ok(horseGachaOdds(time).groups.every(g => g.entries.every(e => !pick.has(e.name))));
  for (let k = 0; k < 3; k++) {
   const got = Array.from({ length: 60 }, () => drawPickup(10, time, k)).flat();
   got.forEach(h => assert.ok(!pick.has(h.name) || h.name === names[k], 'pickup ' + names[k] + ' gave ' + h.name));
   const odds = pickupGachaOdds(time, k);
   assert.ok(odds.groups.slice(1).every(g => g.entries.every(e => !pick.has(e.name))));
  }
 }
 // 実在の牝馬は牝で出る
 for (let i = 0; i < 2000; i++) { const h = gachaHorse(2); if (roster.ssrSex[h.name]) assert.equal(h.sex, '牝'); else assert.equal(h.sex, '牡'); }
 // 古いセーブの馬名の読み替えは以前の表のまま（SSR は旧ピックアップ12頭）
 assert.equal(legacyHorseName('00000000-0000-0000-0000-000000000000', 'ブルームフィールド', 2), roster.pickupHorseNames[0]);
});

test('non-Deep pickups are stronger than normal SSR but below ディープインパクト', async () => {
 const { pickupFor, PICKUP_WEEKS, SPECIAL_PICKUPS } = await import('../lib/gacha');
 const { gachaHorse } = await import('../lib/game');
 const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
 const deep = SPECIAL_PICKUPS['ディープインパクト'];
 const pv: number[] = [], pp: number[] = [];
 for (let period = 0; period < 600; period++) pickupFor(period * PICKUP_WEEKS + 1).horses.forEach(h => {
  if (h.name === 'ディープインパクト') return;
  assert.ok(sum(h.values) <= sum(deep.values) - 100, h.name + ' values');
  assert.ok(sum(h.potential) <= sum(deep.potential) - 40, h.name + ' ceilings');
  assert.equal(h.potential.filter(p => p >= 1150).length, 4, h.name + ' period ' + period + ' ' + h.potential.join(','));
  h.potential.forEach((p, i) => assert.ok(p >= h.values[i]));
  pv.push(sum(h.values)); pp.push(sum(h.potential));
 });
 const normal = Array.from({ length: 5000 }, () => gachaHorse(2));
 const avg = (a: number[]) => sum(a) / a.length;
 assert.ok(avg(pv) > avg(normal.map(h => sum(h.values))) + 180, 'pickup values clearly higher');
 assert.ok(avg(pp) > avg(normal.map(h => sum(h.potential))) + 40, 'pickup ceilings higher');
});

test('real horses: every roster name has a researched coat; markings use the documented format', async () => {
 const { realLook, realLookNames } = await import('../lib/real-looks');
 const roster = await import('../lib/roster');
 const { breederNames } = await import('../lib/gacha');
 const all = [...roster.pickupHorseNames, ...roster.horseNames.flat(), ...roster.starterNames, ...roster.cpuNames, ...roster.studNames, ...roster.damNames, ...breederNames.mare, ...breederNames.sire];
 for (const n of all) assert.ok(realLook(n), n + ' has no real look');
 assert.equal(new Set(all).size, realLookNames().length);
 for (const n of realLookNames()) {
  const r = realLook(n)!;
  assert.ok(r.coat >= 0 && r.coat <= 5);
  if (r.face !== undefined) assert.ok([0, 1, 2, 3].includes(r.face));
  if (r.legs) { assert.equal(r.legs.length, 4); r.legs.forEach(l => assert.ok(l === undefined || [0, 1, 2, 3].includes(l))); }
 }
 const deep = realLook('ディープインパクト')!;
 assert.equal(deep.coatName, '鹿毛'); assert.equal(deep.face, 1); assert.equal(deep.legs![2], 2);
 assert.equal(realLook('ゴールドシップ')!.coatName, '芦毛');
 assert.equal(realLook('ソダシ')!.coatName, '白毛');
 assert.equal(realLook('エルコンドルパサー')!.coatName, '黒鹿毛');
 assert.deepEqual(realLook('マヤノトップガン')!.legs, [3, 2, 3, 0]);
 assert.equal(realLook('架空の馬'), undefined);
 assert.equal(realLook('constructor'), undefined);
});

test('real horses: photo-checked markings, grey shade and flaxen mane are derived by name', async () => {
 const { realLook, realLookNames } = await import('../lib/real-looks');
 const fs = await import('node:fs');
 // 写真で確かめた分（v16.18）
 assert.deepEqual(realLook('モーリス')!.legs, [2, 2, 2, 2]);
 assert.deepEqual(realLook('シンボリルドルフ')!.legs, [0, 0, 2, 0]);
 assert.deepEqual(realLook('ロードカナロア')!.legs, [0, 0, 0, 0]);
 assert.equal(realLook('ロードカナロア')!.face, 0);
 assert.equal(realLook('ウインドインハーヘア')!.face, 3);
 // 前からの資料（Wikipedia の斑）は写真で上書きしない
 assert.equal(realLook('テイエムオペラオー')!.face, 2);
 assert.deepEqual(realLook('サイレンススズカ')!.legs, [2, 2, 0, 2]);
 // 芦毛の濃さ・尾花栗毛
 assert.equal(realLook('クロノジェネシス')!.shade, 'dark');
 assert.equal(realLook('オグリキャップ')!.shade, 'white');
 assert.equal(realLook('ゴールドシップ')!.shade, undefined);
 assert.equal(realLook('タイキシャトル')!.flaxen, true);
 assert.equal(realLook('ディープインパクト')!.shade, undefined);
 assert.equal(realLook('ディープインパクト')!.flaxen, undefined);
 for (const n of realLookNames()) { const r = realLook(n)!; if (r.shade) assert.equal(r.coat, 4, n); if (r.flaxen) assert.equal(r.coat, 3, n); }
 // 濃さ別・尾花の写真がそろっている
 for (const v of ['portrait', 'charge', 'side', 'side2', 'front', 'rear', 'gait']) for (const s of ['4d', '4w']) assert.ok(fs.existsSync('public/horses/' + v + '-' + s + '.webp'), v + s);
 assert.ok(fs.existsSync('public/horses/portrait-3f.webp'));
 const counts = realLookNames().map(n => realLook(n)!);
 assert.ok(counts.filter(r => r.face !== undefined).length >= 41);
 assert.ok(counts.filter(r => r.legs).length >= 61);
});

test('big money is shown in full: 億・万 grouping keeps every digit', async () => {
 const { yenParts, formatYenJa } = await import('../lib/economy');
 assert.deepEqual(yenParts(10_000_000), ['1,000万円']);
 assert.deepEqual(yenParts(49_000_000), ['4,900万円']);
 assert.deepEqual(yenParts(-39_000_000), ['-3,900万円']);
 assert.deepEqual(yenParts(1_234_567_890), ['12億', '3,456万', '7,890円']);
 assert.deepEqual(yenParts(1_000_000_000), ['10億円']);
 assert.deepEqual(yenParts(12_300_000_000), ['123億円']);
 assert.deepEqual(yenParts(1_500_000_000_000), ['1兆', '5,000億円']);
 assert.deepEqual(yenParts(999_999), ['999,999円']);
 assert.deepEqual(yenParts(0), ['0円']);
 assert.equal(formatYenJa(1_000_000_100), '10億100円');
 // 端数も落とさない：区切りを数字に戻すと元の値
 const back = (s: string) => { let n = 0; for (const m of s.replace(/円|,/g, '').matchAll(/(\d+)(兆|億|万)?/g)) n += Number(m[1]) * (m[2] === '兆' ? 1e12 : m[2] === '億' ? 1e8 : m[2] === '万' ? 1e4 : 1); return n; };
 for (const v of [1_000_000, 10_203_040, 987_654_321, 1_000_000_001, 45_678_900_000]) assert.equal(back(formatYenJa(v)), v);
});

test('race entry shows its conditions (same rules as eligible) and prize money', async () => {
 const { entryConditions, classCondition, eligible, prizeFor, makeHorse } = await import('../lib/game');
 const { races } = await import('../lib/races');
 for (const r of races) {
  const c = entryConditions(r);
  assert.deepEqual(c.map(x => x.label), ['格', 'クラス', '年齢・性別', 'コース', '状態']);
  assert.ok(c[3].value.includes(r.surface + r.distance + 'm'));
  assert.ok(prizeFor(r, 0) > prizeFor(r, 1) && prizeFor(r, 4) > 0 && prizeFor(r, 5) === 0);
 }
 const derby = races.find(r => r.title === '日本ダービー')!;
 assert.match(classCondition(derby), /1勝以上/);
 assert.match(entryConditions(derby)[2].value, /3歳限定/);
 const open = races.find(r => r.level === 6)!;
 assert.match(classCondition(open), /G3以上/);
 // 説明どおりに出られる：G3 の条件に G1 クラスの馬は入り、2勝クラスの馬は入らない
 const h = { ...makeHorse('x', 'x', 1, 600, () => 0.5), age: 4 };
 assert.equal(eligible({ ...h, level: 8 }, open), true);
 assert.equal(eligible({ ...h, level: 3 }, open), false);
});

test('no fixed 1200 stat cap: ceilings and stats can pass 1200 with diminishing returns; Deep stays 別格', async () => {
 const { softCeiling, gachaHorse, initialGame, advance } = await import('../lib/game');
 const { pickupFor, SPECIAL_PICKUPS, PICKUP_WEEKS } = await import('../lib/gacha');
 const { makeFoal } = await import('../lib/breeding');
 // 逓減：1150 まではそのまま、超えた分は縮むが上限はない
 assert.equal(softCeiling(1100), 1100);
 for (const raw of [1200, 1300, 1500, 3000]) assert.ok(softCeiling(raw) < raw && softCeiling(raw) > softCeiling(raw - 50));
 assert.ok(softCeiling(1e5) > 1500, 'unbounded');
 const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
 const ssr = Array.from({ length: 600 }, () => gachaHorse(2));
 assert.ok(ssr.some(h => h.potential.some(p => p > 1200)), 'some SSR ceilings pass 1200');
 const deep = sum(SPECIAL_PICKUPS['ディープインパクト'].potential);
 const pickups = Array.from({ length: 40 }, (_, k) => pickupFor(1 + k * PICKUP_WEEKS).horses).flat().filter(h => h.name !== 'ディープインパクト');
 assert.ok(pickups.every(h => sum(h.potential) < deep), 'pickups below Deep');
 assert.ok(ssr.every(h => sum(h.potential) < deep), 'normal SSR below Deep');
 assert.ok(sum(pickups.map(h => sum(h.potential))) / pickups.length > sum(ssr.map(h => sum(h.potential))) / ssr.length, 'pickup > normal SSR');
 // 何シーズン鍛えても爆発しない（限界を超えるのは数%まで）
 let g: any = { ...initialGame(), points: 1e12, horses: [{ ...ssr[0], id: 'a' }] };
 for (let w = 0; w < 52 * 6; w++) g = advance(g, 1, 'a', () => 0.5);
 const a = g.horses.find((h: any) => h.id === 'a');
 a.values.forEach((v: number, i: number) => assert.ok(v <= a.potential[i] * 1.08, 'value ' + v + ' vs ceiling ' + a.potential[i]));
 // 配合を何代重ねても成長限界は 1300 前後に収まる
 let sire = { ...pickups[0], sex: '牡', values: [...pickups[0].potential] } as any, dam = { ...pickups[1], sex: '牝', values: [...pickups[1].potential] } as any;
 let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
 for (let gen = 0; gen < 30; gen++) {
  const foals = Array.from({ length: 30 }, () => makeFoal(initialGame(), sire, dam, rnd)).sort((x, y) => sum(y.potential) - sum(x.potential));
  sire = { ...foals[0], id: 's' + gen, sex: '牡', values: [...foals[0].potential], pedigree: undefined }; dam = { ...foals[1], id: 'd' + gen, sex: '牝', values: [...foals[1].potential], pedigree: undefined };
 }
 assert.ok(Math.max(...sire.potential, ...dam.potential) < 1320, 'breeding stays bounded in practice: ' + sire.potential);
});

test('saves: stats over 1200 survive a reload; the old capped Deep ceiling is upgraded', async () => {
 const { initialGame } = await import('../lib/game');
 const { SPECIAL_PICKUPS, OLD_DEEP_POTENTIAL } = await import('../lib/gacha');
 const base = initialGame();
 const big = { ...base.horses[0], id: 'big', values: [1260, 1210, 1180, 1250, 1100, 1190], potential: [1270, 1230, 1200, 1260, 1150, 1200] };
 const deep = { ...base.horses[1], id: 'deep', name: 'ディープインパクト', potential: [...OLD_DEEP_POTENTIAL] };
 const loaded = migrate(JSON.parse(serialize({ ...base, horses: [big, deep] })));
 assert.deepEqual(loaded.horses.find(h => h.id === 'big')!.values, big.values);
 assert.deepEqual(loaded.horses.find(h => h.id === 'big')!.potential, big.potential);
 assert.deepEqual(loaded.horses.find(h => h.id === 'deep')!.potential, SPECIAL_PICKUPS['ディープインパクト'].potential);
});

test('art variants exist: paddock grey shades and flaxen, flaxen race/gait photos, gait leg lines for 8 frames', async () => {
 const fs = await import('node:fs');
 for (const v of ['portrait', 'charge', 'side', 'side2', 'front', 'rear', 'gait']) assert.ok(fs.existsSync('public/horses/' + v + '-3f.webp'), v);
 for (const s of ['4d', '4w', '3f']) assert.ok(fs.existsSync('public/paddock/v2/walk-' + s + '.webp'), s);
 const src = fs.readFileSync('app/race-gait-regions.ts', 'utf8');
 assert.equal((src.match(/^ \[\[/gm) ?? []).length, 8);
});

// ───────── オーナーズカップ（毎週月曜の友だち対抗戦） ─────────
import { CUP_MIN_FIELD, CUP_RACE, computeCup, cupField, cupRaceAt, cupReplay, cupResultDoc, cupSnapshot, isCupRaceAt, parseCupEntry, parseCupResult, settleCup, type CupEntry } from '../lib/cup';

const cupEntry = (userId: string, horse: ReturnType<typeof initialGame>['horses'][number], jockeyId = 'take', nickname = userId): CupEntry =>
 parseCupEntry(userId, { nickname, horse: JSON.stringify(cupSnapshot(horse, initialGame().silks)), jockeyId, updatedAt: 1 })!;

test('owners cup runs every Monday 0:00 JST and the deadline is the start', () => {
 const monday = Date.UTC(2026, 10, 29, 15); // 2026-11-30 0:00 JST
 assert.equal(cupRaceAt(Date.UTC(2026, 10, 29, 13, 59)), monday); // 日曜 22:59 JST
 assert.equal(cupRaceAt(monday - 1), monday);
 assert.equal(cupRaceAt(monday), monday + 604_800_000);
 assert.ok(isCupRaceAt(monday));
 assert.ok(!isCupRaceAt(monday + 3_600_000));
 assert.ok(prizeFor(CUP_RACE, 0) > prizeFor(races.find(r => r.title === '有馬記念')!, 0));
});

test('owners cup result is deterministic from the week and the stored entries', () => {
 const raceAt = Date.UTC(2026, 10, 29, 15);
 const a = initialGame().horses[0], b = { ...initialGame().horses[0], id: 'b1', name: 'ベータ' };
 const entries = [cupEntry('uid-a', a, 'take'), cupEntry('uid-b', b, 'take')];
 const first = computeCup(raceAt, entries)!;
 const again = computeCup(raceAt, [...entries].reverse())!;
 assert.deepEqual(again, first);
 assert.equal(first.size, CUP_MIN_FIELD);
 assert.equal(first.runners.length, CUP_MIN_FIELD);
 assert.deepEqual(first.uids, ['uid-a', 'uid-b']);
 // 同じ騎手は1頭だけ（userId 順で先の人）
 const field = cupField(raceAt, entries);
 assert.equal(field.filter(e => e.jockeyId === 'take').length, 1);
 // 保存して読んでも同じ
 assert.deepEqual(parseCupResult(cupResultDoc(first)), first);
 // 中継は同じ着順で作り直せる
 const replay = cupReplay(first, entries, 'uid-a')!;
 assert.deepEqual(replay.order.map(e => e.number), first.runners.map(r => r.number));
 assert.ok(replay.order.some(e => e.owned));
 assert.equal(computeCup(raceAt, []), null);
});

test('owners cup prize is paid exactly once, also after reload and for a sold horse', () => {
 const raceAt = Date.UTC(2026, 10, 29, 15);
 const game = initialGame();
 const horse = game.horses[0];
 const result = computeCup(raceAt, [cupEntry('me', horse, 'sugawara')])!;
 const rank = result.runners.findIndex(r => r.userId === 'me');
 const once = settleCup(game, [result], 'me');
 assert.equal(once.settled.length, 1);
 assert.equal(once.game.points, game.points - 300_000 + prizeFor(CUP_RACE, rank));
 assert.deepEqual(once.game.cupPaid, [raceAt]);
 const twice = settleCup(once.game, [result, result], 'me');
 assert.equal(twice.settled.length, 0);
 assert.equal(twice.game.points, once.game.points);
 const reloaded = migrate(JSON.parse(serialize(once.game)));
 assert.equal(settleCup(reloaded, [result], 'me').game.points, reloaded.points);
 // 売った後でも持ち主に入る。何週分たまっていてもまとめて1回ずつ
 const next = computeCup(raceAt + 604_800_000, [cupEntry('me', horse, 'apprentice')])!;
 const sold = { ...game, horses: game.horses.slice(1) };
 const both = settleCup(sold, [next, result], 'me');
 assert.equal(both.settled.length, 2);
 assert.deepEqual(both.game.cupPaid, [raceAt + 604_800_000, raceAt]);
 // 出ていない人には入らない
 assert.equal(settleCup(game, [result], 'someone').settled.length, 0);
});

test('nicknames: invisible characters and extra spaces are removed, 20 characters max', async () => {
 const { cleanNickname } = await import('../lib/online');
 assert.equal(cleanNickname('  たろう  '), 'たろう');
 assert.equal(cleanNickname('た\u200bろ\u200dう'), 'たろう');
 assert.equal(cleanNickname('\u200b\u200b'), '', 'a name of only invisible characters is empty (cannot register)');
 assert.equal(cleanNickname('山田   太郎'), '山田 太郎');
 assert.equal(cleanNickname('あ'.repeat(30)).length, 20);
});

test('save quota fallback keeps results but drops old race replays; local storage retries with it', async () => {
 const { compactForQuota, createLocalStorage } = await import('../lib/storage');
 const base = initialGame();
 let g = base;
 for (const race of races.slice(0, 8)) { g = { ...g, time: race.week }; g = runRace(g, race, cardFor(g, race), seeded('q' + race.title)).game; }
 const small = compactForQuota(g);
 assert.equal(g.history.length, 8);
 assert.equal(small.history.length, g.history.length);
 assert.ok(small.history.slice(0, 5).every((r, i) => r.timeline.length === g.history[i].timeline.length));
 assert.ok(small.history.slice(5).every(r => r.timeline.length === 0));
 assert.deepEqual(small.history.map(r => r.order.map(e => e.horse.id)), g.history.map(r => r.order.map(e => e.horse.id)));
 // 容量不足を真似る：大きいときだけ失敗する localStorage
 const full = serialize(g).length, mem: Record<string, string> = {};
 (globalThis as any).window = { localStorage: { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { if (v.length >= full) throw new Error('QuotaExceededError'); mem[k] = v; } } };
 try {
  await createLocalStorage('q').save(g);
  assert.ok(mem.q && mem.q.length < full);
  assert.equal(migrate(JSON.parse(mem.q)).history.length, g.history.length);
 } finally { delete (globalThis as any).window; }
});


// ───────── v16.23 ─────────
test('save is mirrored to IndexedDB and silently restored when localStorage is lost or broken', async () => {
 const { createLocalStorage, setBackupStore, takeRecovery } = await import('../lib/storage');
 const spare: Record<string, string> = {}, mem: Record<string, string> = {};
 setBackupStore({ async get(k) { return spare[k] ?? null; }, async put(k, v) { spare[k] = v; } });
 (globalThis as any).window = { localStorage: { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } } };
 try {
  const store = createLocalStorage('s');
  const g = { ...initialGame(), points: 123_456_789 };
  await store.save(g);
  assert.ok(mem.s && spare.s);
  // localStorage が消えた（ブラウザーの容量整理など）→ IndexedDB から戻し、localStorage も書き直す
  delete mem.s;
  assert.equal((await store.load()).points, 123_456_789);
  assert.equal(takeRecovery(), 'backup');
  assert.ok(mem.s);
  assert.equal(takeRecovery(), null);
  // 壊れた → 退避して IndexedDB から
  mem.s = '{broken';
  assert.equal((await store.load()).points, 123_456_789);
  assert.equal(mem['s-broken'], '{broken');
  takeRecovery();
  // IndexedDB だけ消えた → localStorage から読んで予備を作り直す（知らせない）
  delete spare.s;
  assert.equal((await store.load()).points, 123_456_789);
  await new Promise(r => setTimeout(r, 0));
  assert.ok(spare.s);
  assert.equal(takeRecovery(), null);
  // 両方消えた → 新規
  delete spare.s; delete mem.s;
  assert.equal((await store.load()).points, initialGame().points);
 } finally { delete (globalThis as any).window; setBackupStore(null); }
});

test('newest save wins; the cloud copy only beats the device when it is clearly newer', async () => {
 const { newestSave, CLOUD_MARGIN } = await import('../lib/storage');
 const at = (iso: string, points: number) => JSON.stringify({ version: 3, savedAt: iso, game: { points } });
 const device = at('2026-11-29T10:00:00.000Z', 1);
 assert.equal(newestSave([{ source: 'device', text: device }, { source: 'cloud', text: at('2026-11-29T10:00:03.000Z', 2) }])!.source, 'device');
 assert.equal(newestSave([{ source: 'device', text: device }, { source: 'cloud', text: at(new Date(Date.parse('2026-11-29T10:00:00Z') + CLOUD_MARGIN + 1000).toISOString(), 2) }])!.source, 'cloud');
 assert.equal(newestSave([{ source: 'device', text: null }, { source: 'backup', text: 'garbage' }, { source: 'cloud', text: at('2020-01-01T00:00:00Z', 3) }])!.source, 'cloud');
 assert.equal(newestSave([{ source: 'device', text: device }, { source: 'backup', text: at('2026-11-29T10:05:00Z', 4) }])!.source, 'backup');
 assert.equal(newestSave([{ source: 'device', text: '' }, { source: 'cloud', text: null }]), null);
});

test('owners cup course rotates weekly over real JRA courses, the same for everyone', async () => {
 const { cupRace, cupCourseLabel, CUP_COURSES, WEEK_MS } = await import('../lib/cup');
 const { courses } = await import('../lib/course-data');
 const first = Date.UTC(2026, 10, 29, 15); // 2026-11-30 0:00 JST
 assert.equal(cupCourseLabel(first), '東京 芝2400m'); // 以前と同じ（すでに登録した人の結果が変わらない）
 assert.equal(cupCourseLabel(first + WEEK_MS), '中山 芝2500m');
 assert.equal(cupCourseLabel(first - WEEK_MS), cupCourseLabel(first + (CUP_COURSES.length - 1) * WEEK_MS));
 assert.equal(cupCourseLabel(first + CUP_COURSES.length * WEEK_MS), cupCourseLabel(first));
 const seen = new Set<string>();
 for (let w = 0; w < CUP_COURSES.length; w++) {
  const r = cupRace(first + w * WEEK_MS);
  assert.ok(courses[r.venue], r.venue);
  assert.equal(r.prize, CUP_RACE.prize);
  assert.equal(r.level, 8);
  seen.add(cupCourseLabel(first + w * WEEK_MS));
 }
 assert.equal(seen.size, CUP_COURSES.length);
 // ダートの週（12/7 以降なのでCPU馬はいない）：結果は何度計算しても同じ
 const dirtWeek = first + CUP_COURSES.findIndex(c => c.surface === 'ダート') * WEEK_MS;
 const h = initialGame().horses[0];
 const field = cupField(dirtWeek, [cupEntry('uid-a', h)]);
 assert.ok(field.length === 1 && field.every(e => e.ownerId));
 assert.deepEqual(computeCup(dirtWeek, [cupEntry('uid-a', h)]), computeCup(dirtWeek, [cupEntry('uid-a', h)]));
 assert.equal(cupReplay(computeCup(dirtWeek, [cupEntry('uid-a', h)])!, [cupEntry('uid-a', h)])!.race.surface, 'ダート');
});

test('duplicate friend names get a short id tag; unique names stay as they are', async () => {
 const { clearNames, displayName, nameTag, noteNames } = await import('../lib/names');
 clearNames();
 noteNames([{ userId: 'abcd1234', nickname: 'たろう' }, { userId: 'zz-99xy', nickname: 'たろう ' }, { userId: 'q1', nickname: 'はなこ' }]);
 assert.equal(displayName('abcd1234', 'たろう'), 'たろう #ABCD');
 assert.equal(displayName('zz-99xy', 'たろう'), 'たろう #ZZ99');
 assert.equal(nameTag('zz-99xy'), 'ZZ99');
 assert.equal(displayName('q1', 'はなこ'), 'はなこ');
 noteNames([{ userId: 'w2', nickname: 'ＨＡＮＡ' }, { userId: 'w3', nickname: 'hana' }]);
 assert.notEqual(displayName('w2', 'ＨＡＮＡ'), 'ＨＡＮＡ');
 clearNames();
});

test('impossible values from other players are capped, legit ones pass unchanged', async () => {
 const { plausibleHorse, plausibleSummary, plausibleMoney, PEER_STAT_MAX } = await import('../lib/sanity');
 const legit = initialGame().horses[0];
 const ok = plausibleHorse(JSON.parse(JSON.stringify(legit)), 0, 100)!;
 assert.deepEqual(ok.values, legit.values);
 assert.deepEqual(ok.potential, legit.potential);
 const cheat = plausibleHorse({ ...legit, potential: 99999, values: legit.values.map(() => 99999), wins: 900, starts: 3, earnings: 1e20 }, 0, 100)!;
 assert.ok([cheat.potential].flat().every(v => v <= PEER_STAT_MAX));
 assert.ok(cheat.values.every(v => v <= PEER_STAT_MAX));
 assert.ok(cheat.wins <= cheat.starts);
 assert.ok((cheat.earnings ?? 0) < 1e15);
 const s = plausibleSummary({ prize: 1e20, g1: 1e6 }, 100);
 assert.ok(s.prize < 1e15 && s.g1 <= 100);
 const m = plausibleMoney(5e12, [{ type: 0, numbers: [1], stake: 100, payout: 1e15 }]);
 assert.ok(m.prize <= 2e9);
});

test('stable sort: total power and each stat, highest first', async () => {
 const { sortHorses, totalPower, powerLabel, isStableSort, STABLE_SORTS } = await import('../lib/stable-sort');
 const base = initialGame().horses[0];
 const a = { ...base, id: 'a', name: 'あ', values: [900, 500, 500, 500, 500, 500] };
 const b = { ...base, id: 'b', name: 'い', values: [600, 700, 700, 700, 700, 700] };
 const c = { ...base, id: 'c', name: 'う', values: [700, 400, 400, 400, 400, 1200] };
 assert.deepEqual(sortHorses([a, b, c], 'total').map(h => h.id), ['b', 'c', 'a']);
 assert.deepEqual(sortHorses([a, b, c], 'stat0').map(h => h.id), ['a', 'c', 'b']);
 assert.deepEqual(sortHorses([a, b, c], 'stat5').map(h => h.id), ['c', 'b', 'a']);
 assert.equal(totalPower(b), 4100);
 assert.deepEqual(powerLabel(a, 'stat0'), { label: 'スピード', value: 900 });
 assert.deepEqual(powerLabel(a, 'name'), { label: '総合', value: 3400 });
 assert.equal(STABLE_SORTS.length, 10);
 assert.ok(isStableSort('stat3') && !isStableSort('stat9') && !isStableSort(null));
});

test('owners cup from 12/7: only entered horses run (even 1), past weeks keep the CPU fill', async () => {
 const { CUP_ENTRANTS_ONLY_FROM, cupFillsCpu, WEEK_MS } = await import('../lib/cup');
 const nov30 = Date.UTC(2026, 10, 29, 15), dec7 = Date.UTC(2026, 11, 6, 15);
 assert.equal(CUP_ENTRANTS_ONLY_FROM, dec7);
 assert.ok(cupFillsCpu(nov30) && !cupFillsCpu(dec7) && !cupFillsCpu(dec7 + WEEK_MS));
 const g = initialGame();
 const h = (i: number) => ({ ...g.horses[i % g.horses.length], id: 'h' + i, name: 'テスト' + i });
 // 11/30 はそれまでどおり12頭
 assert.equal(computeCup(nov30, [cupEntry('a', h(0))])!.size, CUP_MIN_FIELD);
 for (const n of [1, 2, 3, 7]) {
  const entries = Array.from({ length: n }, (_, i) => cupEntry('u' + i, h(i), i === 0 ? 'take' : 'apprentice'));
  const r = computeCup(dec7, entries)!;
  assert.equal(r.size, n);
  assert.equal(r.runners.length, n);
  assert.ok(r.runners.every(x => x.userId));
  assert.equal(r.times.length, n);
  assert.deepEqual(r.uids.length, n);
  const doc = cupResultDoc(r) as Record<string, unknown>;
  assert.equal(doc.v, 2);
  assert.equal(doc.size, (doc.uids as string[]).length);
  assert.deepEqual(parseCupResult(doc), r);
  const replay = cupReplay(r, entries, 'u0')!;
  assert.ok(replay, 'replay works for ' + n);
  assert.equal(replay.order.length, n);
  assert.ok(replay.order.every(e => e.frame >= 1 && e.frame <= 8));
  // 賞金は実際の着順の分だけ（1頭なら1着だけ）
  const settled = settleCup(g, [r], 'u' + (n - 1)).settled[0];
  assert.equal(settled.prize, prizeFor(CUP_RACE, settled.rank - 1));
  assert.ok(settled.rank <= n);
 }
 // 12/7 以降の回で CPU 入りの結果（古い版が計算したもの）は読まない。11/30 の CPU 入りは読める
 const old = computeCup(nov30, [cupEntry('a', h(0))])!;
 assert.equal(parseCupResult({ ...cupResultDoc(old), raceAt: dec7 }), null);
 assert.ok(parseCupResult(cupResultDoc(old)));
 assert.equal(Object.keys(cupResultDoc(old)).includes('v'), false);
});

test('raw Firebase errors become friendly Japanese messages; our own messages pass through', async () => {
 const { friendlyError } = await import('../lib/errors');
 const fb = (code: string) => Object.assign(new Error('Firebase: Error (' + code + ').'), { code });
 assert.equal(friendlyError(fb('auth/operation-not-allowed')), 'いまは使えません。しばらくしてからもう一度お試しください。');
 assert.match(friendlyError(fb('auth/network-request-failed')), /通信できませんでした/);
 assert.match(friendlyError(fb('auth/invalid-credential')), /コードが違います/);
 assert.match(friendlyError(new Error('Firebase: Error (auth/something-new).'), 'できませんでした。'), /できませんでした/);
 assert.equal(friendlyError(new Error('先に名前を登録してください。')), '先に名前を登録してください。');
 assert.equal(friendlyError(new Error('Unexpected token'), 'だめでした。'), 'だめでした。');
 assert.ok(!/Firebase|auth\//.test(friendlyError(fb('permission-denied'))));
});

test('v16.29 multi bets: box / formation / ながし counts, dedupe and limits', async () => {
 const { expandPlan, checkPlan, MAX_POINTS, planLabel, encodePlan, decodePlan, groupTickets } = await import('../lib/multi-bet');
 const n = (type: number, mode: 'normal' | 'box' | 'nagashi' | 'formation', cols: number[][], extra: object = {}) => expandPlan({ type, mode, cols, ...extra }).length;
 // ボックス
 assert.equal(n(6, 'box', [[1, 3, 5, 7, 9]]), 10); // 三連複 5頭 = 5C3
 assert.equal(n(7, 'box', [[1, 3, 5, 7, 9]]), 60); // 三連単 5頭 = 5P3
 assert.equal(n(3, 'box', [[1, 2, 3, 4]]), 6);
 assert.equal(n(5, 'box', [[1, 2, 3, 4]]), 12);
 assert.equal(n(4, 'box', [[1, 2, 2, 3]]), 3, 'same horse twice is ignored');
 assert.equal(n(6, 'box', [[1, 2]]), 0, 'too few horses = 0点');
 assert.equal(n(7, 'box', [[1, 2, 3, 4, 5, 6, 7]]), 210);
 // フォーメーション：同じ馬2回なし・三連複は並べ替えの重複をまとめる
 const f6 = expandPlan({ type: 6, mode: 'formation', cols: [[1, 2], [1, 2, 3], [1, 2, 3, 4]] });
 assert.deepEqual(f6.map(c => c.join('-')), ['1-2-3', '1-2-4', '1-3-4', '2-3-4']);
 assert.ok(f6.every(c => new Set(c).size === 3));
 assert.equal(n(7, 'formation', [[1, 2], [1, 2, 3], [1, 2, 3, 4]]), 8, '三連単 formation skips repeats'); // 1→2→{3,4},1→3→{2,4},2→1→{3,4},2→3→{1,4} = 8
 assert.equal(n(7, 'formation', [[1], [2], [2]]), 0);
 assert.equal(n(5, 'formation', [[1, 2], [1, 2, 3]]), 4); // 1→2,1→3,2→1,2→3
 assert.equal(n(3, 'formation', [[1, 2], [1, 2, 3]]), 3); // 1-2,1-3,2-3（2-1 は 1-2 と同じ）
 // ながし
 assert.equal(n(3, 'nagashi', [[3], [1, 5, 7]]), 3);
 assert.equal(n(6, 'nagashi', [[3], [1, 5, 7, 9]]), 6); // 軸1頭：相手4頭から2頭 = 6
 assert.equal(n(6, 'nagashi', [[3, 5], [1, 7, 9]]), 3); // 軸2頭：相手3頭
 assert.equal(n(7, 'nagashi', [[3], [1, 5, 7]]), 6); // 1着固定：3P2
 assert.equal(n(7, 'nagashi', [[3], [1, 5, 7]], { multi: true }), 18); // マルチ：3C2×3! = 18
 assert.equal(n(7, 'nagashi', [[3, 5], [1, 7, 9]], { multi: true }), 18); // 軸2頭マルチ：3×3! = 18
 assert.equal(n(5, 'nagashi', [[3], [1, 5]], { multi: true }), 4);
 assert.deepEqual(expandPlan({ type: 7, mode: 'nagashi', cols: [[3], [1, 5]], pos: [1] }).map(c => c.join('-')), ['1-3-5', '5-3-1'], '2着固定');
 assert.deepEqual(expandPlan({ type: 7, mode: 'nagashi', cols: [[3, 5], [1]], pos: [0, 2] }), [[3, 1, 5]], '1着・3着固定');
 assert.equal(n(6, 'nagashi', [[3], [3, 5, 7]]), 1, 'partner equal to the axis is ignored');
 // 上限・所持金
 assert.equal(checkPlan({ type: 7, mode: 'box', cols: [[1, 2, 3, 4, 5, 6, 7, 8]] }, 100, 1e9).points, 336);
 assert.match(checkPlan({ type: 7, mode: 'box', cols: [[1, 2, 3, 4, 5, 6, 7, 8]] }, 100, 1e9).error, new RegExp(MAX_POINTS + '点まで'));
 assert.equal(checkPlan({ type: 6, mode: 'box', cols: [[1, 3, 5, 7, 9]] }, 300, 3000).error, '');
 assert.match(checkPlan({ type: 6, mode: 'box', cols: [[1, 3, 5, 7, 9]] }, 300, 2999).error, /足りません/);
 assert.match(checkPlan({ type: 6, mode: 'box', cols: [[1, 3, 5, 7, 9]] }, 100, 1e9, 495).error, /500点まで/);
 // 記録と表示
 const plan = { type: 6, mode: 'box' as const, cols: [[1, 3, 5, 7]] };
 assert.equal(planLabel(plan), '三連複 ボックス 1-3-5-7');
 const g = encodePlan(plan, 'abc');
 assert.deepEqual(decodePlan(6, g), plan);
 assert.equal(planLabel(decodePlan(7, encodePlan({ type: 7, mode: 'nagashi', cols: [[3], [1, 5]], pos: [1] }, 'x'))!), '三連単 ながし 2着固定 軸3 → 1,5');
 const tickets = [{ type: 0, numbers: [2], stake: 100 }, ...expandPlan(plan).map(numbers => ({ type: 6, numbers, stake: 200, g }))];
 const groups = groupTickets(tickets);
 assert.equal(groups.length, 2);
 assert.deepEqual(groups[1].indexes, [1, 2, 3, 4]);
});

test('v16.29 multi bets pay out per point like single tickets and survive saves', async () => {
 const { expandPlan, encodePlan, groupTickets } = await import('../lib/multi-bet');
 const { ticketSummary } = await import('../lib/payouts');
 const { winningCombos, combo, makeOdds, oddsContext } = await import('../lib/game');
 const game = initialGame();
 const h = game.horses[0];
 const key = '1-3-' + debut.title;
 const registered = { ...game, time: debut.week, points: 1e9, cards: { [key]: { registered: h.id, jockeyId: 'tanabe', entries: [], tickets: [] } } };
 const fresh = cardFor(registered, debut);
 const all = fresh.entries.map(e => e.number);
 const box6 = { type: 6, mode: 'box' as const, cols: [all.slice(0, 5)] };
 const box7 = { type: 7, mode: 'box' as const, cols: [all] }; // 全頭ボックス＝必ずどれかが当たる
 const tickets = [
  ...expandPlan(box6).map(numbers => ({ type: 6, numbers, stake: 100, g: encodePlan(box6, 'p1') })),
  ...expandPlan(box7).map(numbers => ({ type: 7, numbers, stake: 100, g: encodePlan(box7, 'p2') })),
 ];
 const card = { ...fresh, tickets };
 const { result } = runRace({ ...registered, cards: { [key]: card } }, debut, card, seeded('multi'));
 const finish = result.order.map(e => e.number);
 const odds = makeOdds(card.entries, tickets, oddsContext(registered.time, debut));
 result.tickets.forEach((t, i) => {
  const hit = winningCombos(t.type, finish, card.entries.length).some(ns => combo(t.type, ns) === combo(t.type, t.numbers));
  assert.equal(result.payouts[i], hit ? Math.round(t.stake * odds(t.type, t.numbers, 0, finish)) : 0);
 });
 const g7 = groupTickets(result.tickets).find(g => g.plan?.type === 7)!;
 assert.equal(g7.indexes.filter(i => result.payouts[i] > 0).length, 1, 'exactly one 三連単 hits in a full box');
 assert.equal(ticketSummary(result).stake, tickets.length * 100);
 // セーブ→ロードで g が残り、古い券（g なし）もそのまま
 const saved = migrate(JSON.parse(serialize({ ...registered, history: [result], cards: { [key]: { ...card, tickets: [...tickets, { type: 0, numbers: [1], stake: 100 }] } } })));
 assert.equal(saved.history[0].tickets[0].g, tickets[0].g);
 assert.equal(saved.cards[key].tickets.at(-1)!.g, undefined);
 assert.equal(saved.cards[key].tickets.length, tickets.length + 1);
});

test('v16.30 dock odds text stays short: decimals below 1000倍, commas above', async () => {
 const { oddsText } = await import('../lib/multi-bet');
 assert.equal(oddsText(41.13), '41.1');
 assert.equal(oddsText(999.94), '999.9');
 assert.equal(oddsText(3623.3), '3,623');
 assert.equal(oddsText(123456.7), '123,457');
});

test('v16.31 model 1 (old owners cup weeks) replays exactly as v16.30 did', async () => {
 const { field, simulateRace } = await import('../lib/game');
 const base = initialGame();
 // v16.30 のコードで同じ馬・同じ乱数で計算した着順とタイム（そのまま変わらないこと）
 const golden: Record<string, [string, string]> = {
  '日本ダービー': ['7,2,8,1,5,4,3,6', '140.9,141,141.9,142.6,143.4,143.9,144.7,146.2'],
  'チャンピオンズカップ': ['7,1,2,3,6,8,5,4', '105.3,108,108.2,108.5,109.5,109.6,110.9,113.3'],
  'メイクデビュー東京': ['1,5,6,3,2,4,8,7', '95,95.9,96.9,97.9,98.2,98.4,99.2,99.8'],
 };
 for (const [t, [finish, times]] of Object.entries(golden)) {
  const race = races.find(r => r.title === t)!;
  const h = { ...base.horses[0], level: race.level, age: race.age ?? 4, wins: 1 };
  const game = { ...base, time: race.week + 52, horses: [h] };
  const sim = simulateRace(race, field(game, race, h.id), seeded('golden:' + t), { model: 1 });
  assert.equal(sim.finish.join(','), finish, t);
  assert.equal(sim.times.join(','), times, t);
 }
});

test('v16.31 aptitude, track and condition drive both the result and the odds; 1.0倍 only when overwhelming', async () => {
 const { field, simulateRace, makeOdds, winProbabilities, oddsContext } = await import('../lib/game');
 const { mudMark } = await import('../lib/race-engine');
 const base = initialGame();
 const derby = races.find(r => r.title === '日本ダービー')!;
 const maxed = { ...base.horses[0], id: 'mx', values: [1180, 1150, 1160, 1150, 1140, 1130], level: 8, age: 4, wins: 3, form: 2, fatigue: 0 };
 const run = (apt: number[], extra: object, going: 0 | 1 | 2 | 3 = 0, n = 120) => {
  const h = { ...maxed, apt, ...extra };
  let wins = 0, oddsSum = 0, ones = 0, prob = 0;
  for (let i = 0; i < n; i++) {
   const game = { ...base, time: derby.week + 52 * (1 + i), horses: [h] };
   const entries = field(game, derby, h.id);
   const own = entries.findIndex(e => e.owned);
   const o = makeOdds(entries, [], { race: derby, going, model: 2 })(0, [entries[own].number]);
   oddsSum += o; if (o <= 1) ones++;
   prob += winProbabilities(derby, entries, going)[own];
   if (simulateRace(derby, entries, seeded('apt' + i), { model: 2, going }).finish[0] === entries[own].number) wins++;
  }
  return { win: wins / n, odds: oddsSum / n, ones: ones / n, prob: prob / n };
 };
 const good = run([3, 3, 7, 3, 7, 3], {});
 const badDist = run([3, 3, 2, 3, 7, 3], {});
 const tired = run([3, 3, 7, 3, 7, 3], { form: 0, fatigue: 60 });
 // 適性が合えば本命（1.0倍ではない）、合わなければ普通に負ける
 assert.ok(good.win > 0.4 && good.win < 0.8, 'S/S maxed horse wins often but not always: ' + good.win);
 assert.ok(good.odds >= 1.2, 'S/S favourite is not 1.0: ' + good.odds);
 assert.ok(good.ones < 0.1);
 assert.ok(badDist.win < 0.35 && badDist.odds > 3, 'distance E is beatable and priced so: ' + JSON.stringify(badDist));
 assert.ok(tired.win < good.win - 0.2 && tired.odds > good.odds * 2, 'bad form + fatigue hurts');
 // 予想勝率（オッズの元）と実際の勝率が近い
 for (const r of [good, badDist, tired]) assert.ok(Math.abs(r.prob - r.win) < 0.13, JSON.stringify(r));
 // 道悪：スピード型（道悪×）は不良で弱くなる
 const speedy = { values: [1200, 1100, 1000, 1180, 1050, 1100] };
 assert.equal(mudMark({ ...maxed, ...speedy }), '×');
 const dry = run([3, 3, 7, 3, 7, 3], speedy, 0, 1);
 const wet = run([3, 3, 7, 3, 7, 3], speedy, 3, 1);
 assert.ok(wet.prob < dry.prob - 0.05, 'heavy track lowers a speed horse: ' + dry.prob + ' → ' + wet.prob);
 // 馬場状態は週・競馬場ごとに決まり、オッズの前提にも入る
 const ctx = oddsContext(derby.week + 52, derby);
 assert.equal(ctx.model, 2);
 assert.ok([0, 1, 2, 3].includes(ctx.going!));
});

test('v16.31 results remember the model and track; old results keep their old odds', async () => {
 const { runRace, cardFor, makeOdds } = await import('../lib/game');
 const { officialPayouts } = await import('../lib/payouts');
 const game = initialGame();
 const h = game.horses[0];
 const key = '1-3-' + debut.title;
 const registered = { ...game, time: debut.week, points: 1e9, cards: { [key]: { registered: h.id, jockeyId: 'tanabe', entries: [], tickets: [] } } };
 const card = { ...cardFor(registered, debut), tickets: [{ type: 0, numbers: [1], stake: 100 }] };
 const { result, game: after } = runRace(registered, debut, card, seeded('m2'));
 assert.equal(result.model, 2);
 assert.ok([0, 1, 2, 3].includes(result.going!));
 const saved = migrate(JSON.parse(serialize(after)));
 assert.equal(saved.history[0].model, 2);
 assert.equal(saved.history[0].going, result.going);
 // 確定単勝オッズ＝払戻表の単勝
 assert.equal(officialPayouts(saved.history[0])[0].combos[0].odds, result.winOdds[result.order[0].number - 1]);
 // model のない古い結果は、v16.30 までのオッズ計算のまま
 const old = { ...result, model: undefined, going: undefined };
 const field = [...old.order].sort((a, b) => a.number - b.number);
 assert.equal(officialPayouts(old)[0].combos[0].odds, makeOdds(field, old.tickets)(0, [old.order[0].number], 0, old.order.map(e => e.number)));
});

test('v16.31 owners cup: weeks from 12/14 use model 2 and v3 results; earlier weeks stay model 1', async () => {
 const { cupModel, cupGoing, CUP_MODEL2_FROM, computeCup, cupResultDoc, parseCupResult } = await import('../lib/cup');
 const WEEK = 604800000;
 assert.equal(cupModel(CUP_MODEL2_FROM - WEEK), 1);
 assert.equal(cupModel(CUP_MODEL2_FROM), 2);
 assert.equal(cupGoing(CUP_MODEL2_FROM - WEEK), 0);
 assert.equal(cupGoing(CUP_MODEL2_FROM), cupGoing(CUP_MODEL2_FROM), 'same for everyone');
 const horse = { ...initialGame().horses[0] };
 const entries = [{ userId: 'u1', nickname: 'a', horse, jockeyId: 'apprentice', updatedAt: 0 }, { userId: 'u2', nickname: 'b', horse: { ...horse, id: 'h2', name: 'ベツノウマ' }, jockeyId: 'apprentice', updatedAt: 0 }];
 const r2 = computeCup(CUP_MODEL2_FROM, entries)!;
 const doc2 = cupResultDoc(r2);
 assert.equal(doc2.v, 3);
 assert.ok(parseCupResult(doc2 as unknown as Record<string, unknown>));
 assert.equal(parseCupResult({ ...doc2, v: 2 } as unknown as Record<string, unknown>), null, 'old-engine result for a new week is ignored');
 assert.deepEqual(computeCup(CUP_MODEL2_FROM, entries)!.runners.map(r => r.number), r2.runners.map(r => r.number), 'deterministic');
 const r1 = computeCup(CUP_MODEL2_FROM - WEEK, entries)!;
 assert.equal(cupResultDoc(r1).v, 2);
});

test('v16.32 今やること guide: picks the right next step and extras from the game state', async () => {
 const { guideSteps } = await import('../lib/guide');
 const base = { phase: 0 as const, raceTitle: 'メイクデビュー東京', activeHorses: 3, funds: 5_000_000, canLoan: false, stableRoom: true, marketNew: false, cupTodo: false };
 assert.equal(guideSteps(base).main.id, 'train');
 assert.equal(guideSteps({ ...base, phase: 1 }).main.go, 'races');
 assert.match(guideSteps({ ...base, phase: 1 }).main.detail, /メイクデビュー東京/);
 assert.equal(guideSteps({ ...base, phase: 2 }).main.go, 'bet');
 assert.equal(guideSteps({ ...base, phase: 3 }).main.go, 'watch');
 assert.equal(guideSteps({ ...base, phase: 4 }).main.go, 'week');
 // 馬がいないとき：お金があればガチャ、なければ借入、借りられなければ週を進める
 assert.equal(guideSteps({ ...base, activeHorses: 0, funds: 3_000_000 }).main.go, 'gacha');
 assert.equal(guideSteps({ ...base, activeHorses: 0, funds: 100_000, canLoan: true }).main.go, 'loan');
 assert.equal(guideSteps({ ...base, activeHorses: 0, funds: 100_000 }).main.go, 'week');
 // ほかにできること：多くても3つ、ケガ＞疲労の順、通常は空
 assert.deepEqual(guideSteps(base).more, []);
 const busy = guideSteps({ ...base, funds: 50_000_000, injured: { name: 'ライフチャンプ', weeks: 4 }, tired: { name: 'x', fatigue: 80 }, marketNew: true, cupTodo: true });
 assert.deepEqual(busy.more.map(s => s.id), ['injured', 'cup', 'market']);
 assert.match(busy.more[0].title, /ライフチャンプがケガ（全治4週）/);
 assert.equal(guideSteps({ ...base, tired: { name: 'x', fatigue: 80 } }).more[0].id, 'tired');
 assert.equal(guideSteps({ ...base, funds: 20_000_000 }).more[0].id, 'gacha');
 assert.equal(guideSteps({ ...base, funds: 20_000_000, stableRoom: false }).more.length, 0);
});
