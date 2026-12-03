'use client';
import { friendlyError } from '../lib/errors';
// オーナーズカップ：毎週月曜 0:00（日本時間）発走の友だち対抗戦（計算は lib/cup.ts、通信は lib/cup-online.ts）
import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, ChevronRight, MapPin, PlayCircle, RefreshCw, Trophy } from 'lucide-react';
import { CUP_RACE, CUP_TITLE, cupCountdown, cupDate, cupEligible, cupCourseLabel, cupGoing, cupGoingLabel, cupRace, cupRaceAt, cupReplay, cupSnapshot, WEEK_MS, type CupResult } from '../lib/cup';
import { loadCupWeek, saveCupEntry, serverNow, syncServerClock, withdrawCupEntry, type CupWeek } from '../lib/cup-online';
import { formatTime, prizeFor, rarity, styles, type Game, type Result } from '../lib/game';
import { formatYen, formatYenJa } from '../lib/economy';
import { apprentice, jockeyLock, jockeyName, jockeyOf, jockeys } from '../lib/jockeys';
import { frameOf } from '../lib/odds';
import { displayName } from '../lib/names';
import { Sheet } from './stable-updates';
import { Grade, RankBadge, Yen, rail } from './ui';

const gate = (number: number, size: number) => {
 const f = frameOf(number, size);
 return <span className="gate" style={{ background: rail[f - 1], color: f === 1 || f === 5 ? '#141f2a' : 'white' }}>{number}</span>;
};
const runnerJockey = (r: CupResult['runners'][number]) => r.userId ? jockeyOf(r.jockeyId).name : jockeyName({ number: r.number, frame: r.number, horse: {} as never, strength: 0, owned: false, jockeyId: r.jockeyId });

/** リーグ画面の先頭に出す入口 */
export function CupBanner({ entered, open }: { entered: string | null; open: () => void }) {
 const [now, setNow] = useState(() => serverNow());
 useEffect(() => { const t = window.setInterval(() => setNow(serverNow()), 1000); return () => window.clearInterval(t); }, []);
 const raceAt = cupRaceAt(now);
 return <button className="card cup-banner" onClick={open}>
  <span className="cup-banner-head"><Trophy size={19}/><strong>{CUP_TITLE}</strong><Grade level={CUP_RACE.level}/></span>
  <small>今週 {cupCourseLabel(raceAt)}（コースは毎週かわる） · 毎週月曜 0:00 発走 · 1着 <Yen value={prizeFor(CUP_RACE, 0)}/></small>
  <span className="cup-banner-foot"><span>{entered ? '登録済み：' + entered : '締切まで ' + cupCountdown(raceAt - now)}</span><ChevronRight size={17}/></span>
 </button>;
}

type Props = {
 game: Game; configured: boolean; userId?: string;
 results: CupResult[]; latest: CupResult | null;
 onEntered: (raceAt: number, horseName: string | null) => void;
 onDeadline: () => void;
 onWatch: (replay: Result) => void;
 notify: (message: string) => void;
 openSettings: () => void;
};

export function OwnersCup(p: Props) {
 const [now, setNow] = useState(() => serverNow());
 const raceAt = cupRaceAt(now);
 const [week, setWeek] = useState<CupWeek | null>(null);
 const [loading, setLoading] = useState(false);
 const [busy, setBusy] = useState(false);
 const [horseId, setHorseId] = useState<string>();
 const [jockeyId, setJockeyId] = useState<string>();
 const [detail, setDetail] = useState<CupResult>();
 const online = p.configured && !!p.userId;
 const race = cupRace(raceAt);

 const reload = useCallback(async () => {
  if (!online) return;
  setLoading(true);
  try { setWeek(await loadCupWeek(raceAt)); } catch { p.notify('オーナーズカップの情報を取得できませんでした。'); } finally { setLoading(false); }
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [online, raceAt]);
 useEffect(() => { void syncServerClock().then(() => setNow(serverNow())); }, []);
 useEffect(() => { const t = window.setInterval(() => setNow(serverNow()), 1000); return () => window.clearInterval(t); }, []);
 useEffect(() => { void reload(); const t = window.setInterval(() => { if (document.visibilityState === 'visible') void reload(); }, 30_000); return () => window.clearInterval(t); }, [reload]);
 const [deadline, setDeadline] = useState(raceAt);
 useEffect(() => { if (raceAt !== deadline) { setDeadline(raceAt); setWeek(null); p.onDeadline(); } }, [raceAt, deadline, p]);

 const current = week?.raceAt === raceAt ? week : null;
 const mine = current?.entries.find(e => e.userId === p.userId);
 const horses = p.game.horses.filter(cupEligible);
 const pickHorse = horseId ?? mine?.horse.id ?? horses[0]?.id;
 const pickJockey = jockeyId ?? mine?.jockeyId ?? apprentice.id;
 const chosen = p.game.horses.find(h => h.id === pickHorse && cupEligible(h));
 const owned = mine ? p.game.horses.find(h => h.id === mine.horse.id) : undefined;
 const takenBy = (id: string) => {
  const uid = current?.jockeys[id];
  return uid && uid !== p.userId ? (() => { const e = current?.entries.find(v => v.userId === uid); return e ? displayName(e.userId, e.nickname) : 'ほかの人'; })() : '';
 };
 const changed = !mine || mine.horse.id !== pickHorse || mine.jockeyId !== pickJockey;

 async function enter() {
  if (!chosen) return;
  setBusy(true);
  try {
   await saveCupEntry(raceAt, cupSnapshot(chosen, p.game.silks), pickJockey);
   p.onEntered(raceAt, chosen.name);
   p.notify(mine ? '出走登録を変更しました。' : chosen.name + 'を' + CUP_TITLE + 'に登録しました。');
   setHorseId(undefined); setJockeyId(undefined);
   await reload();
  } catch (e) { p.notify(friendlyError(e,'登録できませんでした。')); await reload(); } finally { setBusy(false); }
 }
 async function withdraw() {
  setBusy(true);
  try { await withdrawCupEntry(raceAt); p.onEntered(raceAt, null); p.notify('出走登録を取り消しました。'); await reload(); }
  catch (e) { p.notify(friendlyError(e,'取り消せませんでした。')); } finally { setBusy(false); }
 }
 async function watch(result: CupResult) {
  setBusy(true);
  try {
   const data = await loadCupWeek(result.raceAt);
   const replay = data && cupReplay(result, data.entries, p.userId);
   if (replay) { setDetail(undefined); p.onWatch(replay); } else p.notify('この端末では中継を用意できませんでした。着順の表をご覧ください。');
  } catch { p.notify('中継を読み込めませんでした。'); } finally { setBusy(false); }
 }

 const past = [...new Map([...(p.latest ? [p.latest] : []), ...p.results].map(r => [r.raceAt, r])).values()].sort((a, b) => b.raceAt - a.raceAt);
 const entrants = [...(current?.entries ?? [])].sort((a, b) => a.updatedAt - b.updatedAt);

 return <>
  <section className="card cup-head">
   <div className="schedule-title"><h1>{CUP_TITLE}</h1><Grade level={CUP_RACE.level}/></div>
   <p className="race-meta"><MapPin size={15}/>{cupCourseLabel(raceAt)} · {race.model}の舞台{cupGoingLabel(raceAt)&&<span className="going-badge">{cupGoingLabel(raceAt)}</span>}</p>
   <p className="cup-next muted">コースは毎週かわります（来週は {cupCourseLabel(raceAt + WEEK_MS)}）</p>
   <div className="cup-clock" aria-live="off">
    <CalendarClock size={20}/>
    <div><small>締切・発走 {cupDate(raceAt)} 0:00</small><b>あと {cupCountdown(raceAt - now)}</b></div>
   </div>
   <section className="entry-info" aria-label="出走条件と賞金">
    <h3>出走条件</h3>
    <dl className="entry-rules">
     <div><dt>出走</dt><dd>リーグのメンバーが1人1頭（騎手も選ぶ）</dd></div>
     <div><dt>馬</dt><dd>現役でケガをしていない馬（クラス・年齢は問わない）</dd></div>
     <div><dt>コース</dt><dd>今週 {cupCourseLabel(raceAt)} · 来週 {cupCourseLabel(raceAt + WEEK_MS)}</dd></div>
     <div><dt>頭数</dt><dd>最大16頭。登録した馬だけで走ります（1頭でも開催）</dd></div>
    </dl>
    <h3>賞金</h3>
    <ol className="entry-prizes">{[0, 1, 2, 3, 4].map(i => <li key={i} className={i === 0 ? 'first' : ''}><small>{i + 1}着</small><b><Yen value={prizeFor(CUP_RACE, i)}/></b></li>)}</ol>
    <p className="muted">6着以下は賞金なし（出走が5頭より少ないときは、その頭数の着まで） · 登録料 無料 · 騎乗料はレース後に精算</p>
   </section>
  </section>

  <section className="card" id="cup-entry">
   <div className="schedule-title"><h2>あなたの出走馬</h2>{online && <button className="icon-text" disabled={loading || busy} onClick={() => void reload()}><RefreshCw size={15}/>更新</button>}</div>
   {!p.configured ? <p className="muted">オンラインの設定がないため、この端末では参加できません。</p>
    : !online ? <><p className="muted">設定から名前を登録すると参加できます。</p><button className="button outline" onClick={p.openSettings}>名前を登録する</button></>
    : !current && loading ? <p className="muted">読み込み中…</p>
    : <>
     {mine ? <p className="cup-status">登録済み：<strong>{mine.horse.name}</strong> · {jockeyOf(mine.jockeyId).name}</p> : <p className="cup-status">まだ登録していません。締切までは何度でも変更できます。</p>}
     {mine && (!owned ? <p className="cup-warn">{mine.horse.name}は厩舎にいないため、最後に登録した状態で出走します。</p>
      : !cupEligible(owned) ? <p className="cup-warn">{mine.horse.name}は{owned.injury ? 'ケガで休養中' : '引退'}のため、最後に登録した状態で出走します。別の馬に変えることもできます。</p> : null)}
     <h3>出走馬</h3>
     <p className="muted">今週は {cupCourseLabel(raceAt)}{cupGoingLabel(raceAt)?'（'+cupGoingLabel(raceAt)+'）':''}。距離と{race.surface}の適性が合う馬が有利です{cupGoingLabel(raceAt)&&cupGoing(raceAt)>0?'。道悪はパワー型が有利':''}。</p>
     {horses.length ? <div className="choice-grid">{horses.map(h => <button key={h.id} className="button outline" aria-pressed={h.id === pickHorse} onClick={() => setHorseId(h.id)}>{h.name} <RankBadge horse={h}/></button>)}</div>
      : <p className="muted">出られる馬がいません（現役でケガをしていない馬が必要です）。</p>}
     <h3>ジョッキー</h3>
     <div className="choice-grid">{jockeys.map(j => {
      const locked = jockeyLock(p.game, j.id);
      const other = j.id === apprentice.id ? '' : takenBy(j.id);
      return <button key={j.id} className="jockey-card" disabled={!!locked || !!other} aria-pressed={pickJockey === j.id} onClick={() => setJockeyId(j.id)}>
       <strong>{j.name}</strong><small>{j.style === null ? '補正なし' : styles[j.style] + ' · 出足+' + j.start + ' 位置+' + j.position + ' 末脚+' + j.spurt}</small>
       <small>騎乗料 {formatYen(j.fee)}{other ? ' · ' + other + 'さんの馬に騎乗' : locked ? ' · 🔒 ' + locked : ''}</small>
      </button>;
     })}</div>
     <p className="muted">騎乗料 {formatYen(jockeyOf(pickJockey).fee)}（レース後に精算）。締切までは、登録した馬の最新の状態が反映されます。</p>
     <div className="actions">
      <button className="button primary" disabled={busy || !chosen || !changed} onClick={() => void enter()}>{mine ? '登録を変更' : 'この馬で出走登録'}</button>
      {mine && <button className="button outline" disabled={busy} onClick={() => void withdraw()}>取り消す</button>}
     </div>
    </>}
  </section>

  {online && <section className="card" id="cup-entrants">
   <h2>出走予定（{entrants.length}頭）</h2>
   {entrants.map(e => <div className={'market-row' + (e.userId === p.userId ? ' cup-mine' : '')} key={e.userId}>
    <div><strong>{e.horse.name}</strong><small>{displayName(e.userId, e.nickname)}さん · {jockeyOf(e.jockeyId).name} · [{rarity[e.horse.rarity]}] {e.horse.age}歳 {e.horse.sex} · {styles[e.horse.style]}</small></div>
    <RankBadge horse={e.horse}/>
   </div>)}
   {!entrants.length && <p className="muted">まだ登録がありません。</p>}
  </section>}

  {online && <section className="card" id="cup-results">
   <h2>これまでの結果</h2>
   {past.map(r => {
    const rank = r.runners.findIndex(x => x.userId === p.userId);
    const win = r.runners[0];
    return <button className="market-row cup-past" key={r.raceAt} onClick={() => setDetail(r)}>
     <div><strong>{cupDate(r.raceAt)}</strong><small>{cupCourseLabel(r.raceAt)} · 1着 {win.name}{win.nickname ? '（' + displayName(win.userId, win.nickname) + 'さん）' : ''} · {r.size}頭</small></div>
     <span className="cup-past-mine">{rank >= 0 ? <><b>{rank + 1}着</b>{prizeFor(CUP_RACE, rank) > 0 && <small><Yen value={prizeFor(CUP_RACE, rank)}/></small>}</> : <small>出走なし</small>}</span>
    </button>;
   })}
   {!past.length && <p className="muted">まだ結果がありません。最初のレースは{cupDate(raceAt)} 0:00 発走です。</p>}
  </section>}

  {detail && <Sheet title={CUP_TITLE + ' ' + cupDate(detail.raceAt)} close={() => setDetail(undefined)}>
   <p className="race-meta">{cupCourseLabel(detail.raceAt)} · {detail.size}頭</p>
   <div className="finish-columns"><span>タイム</span><span>着差</span></div>
   {detail.runners.map((r, i) => <div key={r.number} className={'result-row finish-row' + (r.userId && r.userId === p.userId ? ' cup-mine' : '')}>
    <b>{i + 1}着</b>{gate(r.number, detail.size)}
    <strong>{r.name}<small className="finish-jockey">{r.nickname ? displayName(r.userId, r.nickname) + 'さん · ' : ''}{runnerJockey(r)}{r.userId && i < 5 ? ' · ' + formatYenJa(prizeFor(CUP_RACE, i)) : ''}</small></strong>
    <time>{formatTime(detail.times[i] ?? 0)}</time><small>{detail.margins[i] || '—'}</small>
   </div>)}
   <div className="actions"><button className="button primary" disabled={busy} onClick={() => void watch(detail)}><PlayCircle size={16}/>レースを見る</button></div>
  </Sheet>}
 </>;
}
