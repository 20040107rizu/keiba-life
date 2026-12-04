'use client';
import { friendlyError } from '../lib/errors';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowLeft, Bandage, ArrowRight, BarChart3, Bell, ChevronRight, CircleHelp, Dna, Flag, GitBranch, House, MapPin, Pencil, Coins, Gavel, Menu, Plus, Medal, Shirt, SkipForward, Sparkles, Ticket as TicketIcon, Trophy, Users, Warehouse, Zap, Settings } from 'lucide-react';
import { weeksToNextAge, STAT_GAUGE, classCondition, prizeFor, HORSE_AGE_WEEKS, premiumMenus, setPremium, ticketItem, type TrainingLog, initialGame, oddsContext, goingFor, horseName, registrationFee, registrationFeeLabel, canTakeLoan, takeLoan, activeCount, advance, aptitudes, formatTime, isFoal, available, cardFor, defaultPlan, drawHorses, eligible, forms, makeOdds, popularity, marketPrices, menus, nextRace, ordered, picks, raceKey, rarity, runRace, stats, styles, types, week, year, type Card, type Entry, type Game, type Horse, type Result, type Silks } from '../lib/game';
import { breederGachaPrice, expandedCap, expansionPrice, formatYen, gachaPrice, itemGachaPrice, MAX_STABLE_CAP } from '../lib/economy';
import { ITEMS, ROYAL_PER_SEASON, royalUsed, buyFeed, drawBreeders, drawItems, drawPickup, feedBlock, pickupFor, feedHorse, receiveItems, type ItemDef } from '../lib/gacha';
import { saleQuote, sellHorse, sellHorses } from '../lib/horse-sale';
import { applyBulkFeed, applyBulkPremium } from '../lib/bulk';
import { BulkCare } from './bulk-care';
import { FeedShop } from './feed-shop';
import { ResultMoney } from './result-money';
import { BetPlanner, PlanPicks, PurchasedTickets } from './bet-modes';
import { checkPlan, expandPlan, encodePlan, maxAxes, modeLabel, modesFor, oddsText, type BetMode, type BetPlan } from '../lib/multi-bet';
import { jockeys, jockeyLock, jockeyName, jockeyOf } from '../lib/jockeys';
import { EntryInfo, HorseRaceHistory, PrizeList, RunnerButton, RunnerSheet, Sheet, nameProblem } from './stable-updates';
import { registrationPreview } from '../lib/registration-preview';
import { races, type Race } from '../lib/races';
import { gameStorage, setGameStorage, takeRecovery } from '../lib/storage';
import { STABLE_SORTS, isStableSort, powerLabel, sortHorses, type StableSort } from '../lib/stable-sort';
import { ageLabel, retiredLabel } from '../lib/breeding';
import { applyPrizes, leagueProgress, withFriends, type SharedResult, type StableSnapshot } from '../lib/league';
import { claimPrizes, cleanNickname, createSyncedStorage, currentProfile, fetchFeed, fetchStables, issueTransferCode, loadLeague, onlineConfigured, postResult, publishNow, publishStable, restoreTransfer, savedTransferCode, signIn, type OnlineState, type Profile } from '../lib/online';
import { Yen, Grade, OwnBand, StatRank, RankBadge, HorsePhoto, Meter, Silk, amount, grade, marker, runnerName } from './ui';
import dynamic from 'next/dynamic';
import { prepareRaceAudio, type RaceAudioMode } from './race-voice-unlock';
import { ModelCredits } from './race-credits';
import { Gacha } from './gacha';
import { appearanceOf } from './horse-art';
import { phases, ticketHelp, AdvisorPortrait } from './guide';
import { Coach, type Tip } from './coach';
import { readDevice, writeDevice, useInbox, type Alert } from './inbox';
import { HowTo, Welcome, TodoCard, type HowToGo } from './howto';
import { guideSteps, type GuideGo, type GuideStep } from '../lib/guide';
import { BreedPanel, LeagueView, PedigreeView, RankingView } from './screens';
import { TrainingReport, TrainingScene, premiumInfo } from './training-scene';
import { BetTabs, GoingBadge, GachaShop, LoadingScreen, RaceBand, RaceTable, SideTile, Silhouette, type GachaKind } from './chrome';
import { PaddockHero } from './paddock';
import { CupBanner, OwnersCup } from './owners-cup';
import { CUP_TITLE, cupDate, cupEligible, cupRaceAt, cupSnapshot, settleCup, type CupResult } from '../lib/cup';
import { catchUpCups, loadCupWeek, refreshCupEntry, serverNow } from '../lib/cup-online';

const tabs=[['home','ホーム',House],['stable','厩舎',Warehouse],['training','調教',Zap],['gacha','ガチャ',Sparkles],['races','レース',Trophy],['bet','馬券',TicketIcon],['rank','ランキング',BarChart3]] as const;
const RaceThree=dynamic(()=>import('./race3d/player'),{ssr:false,loading:()=> <section className="broadcast three-loading-shell"><LoadingScreen compact/></section>});
type View=typeof tabs[number][0]|'horse'|'training'|'silks'|'watch'|'result'|'pedigree'|'league'|'inbox'|'settings'|'credits'|'gacha'|'cup'|'guide';
type StableTab='own'|'market'|'breed'|'archive';
const colors=['#1F6B3A','#C9A24B','#b62837','#22539e','#f7db52','#ffffff','#0B1F33'];
const colorNames=['グリーン','ゴールド','レッド','ブルー','イエロー','ホワイト','ネイビー'];
const patterns=['縦縞','たすき','山形','一文字','無地','星'];

export default function Page(){
 const [game,setGame]=useState<Game>();
 const [view,setView]=useState<View>('home');
 const viewRef=useRef<View>('home');
 const [horseId,setHorseId]=useState('');
 const [raceChoice,setRaceChoice]=useState<Race>();
 const [ticketType,setTicketType]=useState(0);
 const [selected,setSelectedRaw]=useState<number[]>([]);
 // 馬券の買い方（v16.29）：通常は selected、ボックス・ながし・フォーメーションは cols（列ごとの馬）
 const [betMode,setBetMode]=useState<BetMode>('normal');
 const [cols,setCols]=useState<number[][]>([[],[],[]]);
 const [col,setCol]=useState(0);
 const [multi,setMulti]=useState(false);
 const [axisPos,setAxisPos]=useState<number[]|undefined>();
 const setSelected=(v:number[])=>{setSelectedRaw(v);if(!v.length){setCols([[],[],[]]);setCol(0);}};
 const [stakeText,setStakeText]=useState('100');
 const stake=Number(stakeText||0);
 const [stableSort,setStableSortState]=useState<StableSort>('total');
 const setStableSort=(v:string)=>{if(isStableSort(v)){setStableSortState(v);writeDevice('stableSort',v);}};
 const [rename,setRename]=useState<string>();
 const [registration,setRegistration]=useState<{race:Race; horseId:string; jockeyId:string}>();
 /** 自分の馬が出るレースを、馬券を買わずに発走／素通りしようとしたときの確認 */
 const [betPrompt,setBetPrompt]=useState<{race:Race; mode:'start'|'advance'}>();
 const [runner,setRunner]=useState<Entry>();
 const [sale,setSale]=useState<Horse>();
 const [historyHorse,setHistoryHorse]=useState<Horse>();
 const [resultBack,setResultBack]=useState<View>('races');
 const [bulkPlan,setBulkPlan]=useState<number[]>();
 const [notice,setNotice]=useState('');
 const [gacha,setGacha]=useState<{horses:Horse[];kind:GachaKind;title?:string}>();
 const [itemResult,setItemResult]=useState<ItemDef[]>();
 const gachaPending=useRef(false);
 const [result,setResult]=useState<Result>();
 const [raceBalance,setRaceBalance]=useState(0);
 const [cupResults,setCupResults]=useState<CupResult[]>([]);
 const [cupLatest,setCupLatest]=useState<CupResult|null>(null);
 const [cupEntered,setCupEntered]=useState<Record<string,string>>({});
 const lastCup=useRef(0);
 const [raceAudioDefault,setRaceAudioDefault]=useState(false);
 const [raceAudioMode,setRaceAudioMode]=useState<RaceAudioMode>('both');
 const [coach,setCoach]=useState(-1);
 const [nickname,setNickname]=useState('');
 const [nameDraft,setNameDraft]=useState('');
 const [transfer,setTransfer]=useState('');
 const [transferDraft,setTransferDraft]=useState('');
 const [restoring,setRestoring]=useState(false);
 const [accountError,setAccountError]=useState('');
 const [advisor,setAdvisor]=useState(true);
 const [welcome,setWelcome]=useState(false);
 const [guideNotice,setGuideNotice]=useState(false);
 const [trainingFx,setTrainingFx]=useState(true);
 const [paddockFx,setPaddockFx]=useState(true);
 const [scene,setScene]=useState<{logs:TrainingLog[];focusId:string}>();
 const [showNumbers,setShowNumbers]=useState(true);
 const [trainingReviewed,setTrainingReviewed]=useState(0);
 const [marketSeen,setMarketSeen]=useState(0);
 const [bootDone,setBootDone]=useState(false);
 const inbox=useInbox();
 const [silk,setSilk]=useState<Silks>();
 const [stableTab,setStableTab]=useState<StableTab>('own');
 const [online,setOnline]=useState<OnlineState>();
 const [friends,setFriends]=useState<StableSnapshot[]>([]);
 const [feed,setFeed]=useState<SharedResult[]>([]);
 const [busy,setBusy]=useState(false);
 const noticeTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const lastSync=useRef(0);
 const gameRef=useRef<Game|undefined>(undefined);
 gameRef.current=game;
 useEffect(()=>{
  if(game&&view==='stable'&&stableTab==='market'&&marketSeen!==game.time){setMarketSeen(game.time);writeDevice('marketSeen',game.time);}
  if(game&&view==='gacha'&&marketSeen!==game.time){setMarketSeen(game.time);writeDevice('marketSeen',game.time);}
 },[game,view,stableTab,marketSeen]);
 // 起動：Firebase の設定があり、ログイン済みならクラウド同期つきで読み込む。なければ今までどおり端末に保存
 useEffect(()=>{void (async()=>{
  setAdvisor(readDevice('advisor', true));
  setTrainingFx(readDevice('trainingFx', true));
  {const saved=readDevice<string>('stableSort','total');if(isStableSort(saved))setStableSortState(saved);}
  setPaddockFx(readDevice('paddockFx', true));
  setShowNumbers(readDevice('raceHorseNumbers', true));
  setRaceAudioDefault(readDevice('raceAudioDefault',false));
  setRaceAudioMode(readDevice<RaceAudioMode>('raceAudioMode','both'));
  setTrainingReviewed(readDevice('training', 0));
  setMarketSeen(readDevice('marketSeen', 0));
  // ブラウザーに「このサイトのデータは消さないで」と頼む（対応していない・断られても遊べる。画面には何も出さない）
  try{void navigator.storage?.persist?.().catch(()=>false);}catch{/* なし */}
  let profile:Profile|null=null;
  if(onlineConfigured){
   try{profile=await currentProfile();}catch{profile=null;}
   if(profile)setGameStorage(createSyncedStorage(profile.userId));
  }
  const loaded=await gameStorage.load();
  setGame(loaded);
  const recovered=takeRecovery();
  if(recovered){
   const message=recovered==='cloud'?'クラウドのバックアップからセーブを復元しました。':'端末内の予備のコピーからセーブを復元しました。';
   inbox.add([{id:'save-restored:'+Date.now(),title:'セーブを復元しました',detail:message,target:'home'}]);
   setTimeout(()=>notify(message),1800);
  }
  const name=profile?.nickname??readDevice<string>('nickname','');
  setNickname(name);setNameDraft(name);
  // v16.32 案内：はじめての人には短い紹介→チュートリアル。前から遊んでいる人には「遊び方ができました」を一度だけ（端末の設定に別保存。セーブは変えない）
  if(name&&!loaded.tutorialDone){if(readDevice('welcomeSeen',false))setCoach(0);else setWelcome(true);}
  else if(name&&!readDevice('welcomeSeen',false)&&!readDevice('guideNoticeSeen',false)){setGuideNotice(true);writeDevice('welcomeSeen',true);}
  if(profile){
   setTransfer(savedTransferCode(profile.userId));
   await publishStable(loaded).catch(()=>undefined);
   await syncLeague(profile,loaded);
  }
 })();},[]);
 useEffect(()=>{const t=setTimeout(()=>setBootDone(true),1700);return ()=>clearTimeout(t);},[]);
 // 「戻る」：積んだ履歴の画面へ。中継中は戻らない（結果を見てから）
 useEffect(()=>{
  // 最初の履歴は Next.js のもの（__NA）なので書き換えない。keibaView がなければホーム
  const onPop=(e:PopStateEvent)=>{
   // シート（出走登録・馬の成績など）やガチャの演出が開いていれば、画面は変えずにそれを閉じる
   const sheet=Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).pop();
   if(sheet){
    sheet.dispatchEvent(new Event('cancel',{cancelable:true}));
    try{window.history.pushState({keibaView:viewRef.current},'');}catch{/* なし */}
    return;
   }
   const target=(e.state?.keibaView as View|undefined)??'home';
   if(viewRef.current==='watch'){try{window.history.pushState({keibaView:'watch'},'');}catch{/* なし */}return;}
   viewRef.current=target;setView(target);setBulkPlan(undefined);setSelected([]);window.scrollTo(0,0);
  };
  window.addEventListener('popstate',onPop);
  return ()=>window.removeEventListener('popstate',onPop);
 },[]);
 useEffect(()=>{
  if(process.env.NODE_ENV!=='production')return;
  // 新しい版の確認：/version.json（no-store）が自分の版と違えば、SW更新＋古いキャッシュ削除＋再読み込み。
  // セーブ（localStorage）には触らない。同じ版への再読み込みは1回だけ（ループ防止）
  const mine=process.env.NEXT_PUBLIC_BUILD_ID;
  let reg:ServiceWorkerRegistration|undefined;
  let checking=false;
  const check=async()=>{
   if(checking||!mine||mine==='dev'||document.visibilityState!=='visible')return;
   checking=true;
   try{
    const res=await fetch('/version.json?t='+Date.now(),{cache:'no-store'});
    const latest=res.ok?(await res.json() as {build?:string}).build:undefined;
    if(!latest||latest===mine)return;
    const key='keiba-reload:'+latest;
    if(sessionStorage.getItem(key))return;
    sessionStorage.setItem(key,'1');
    if(gameRef.current)await gameStorage.save(gameRef.current).catch(()=>{});
    await reg?.update().catch(()=>{});
    reg?.waiting?.postMessage('skip-waiting');
    if('caches' in window){const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith('keiba-life-')).map(k=>caches.delete(k)));}
    location.reload();
   }catch{/* オフラインなどは次の機会に */}finally{checking=false;}
  };
  const onVisible=()=>{if(document.visibilityState==='visible'){void reg?.update().catch(()=>{});void check();}};
  if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').then(r=>{reg=r;}).catch(()=>{}).finally(()=>void check());
  else void check();
  document.addEventListener('visibilitychange',onVisible);
  window.addEventListener('pageshow',onVisible);
  return ()=>{document.removeEventListener('visibilitychange',onVisible);window.removeEventListener('pageshow',onVisible);};
 },[]);
 const others=friends.filter(f=>f.userId!==online?.profile.userId);
 const buildCard=(g:Game,r:Race):Card=>withFriends(g,r,cardFor(g,r),online?.league&&leagueProgress(g).eligible?others:[]);
 // 同じ週に複数のレースがあるときは、自分の馬を登録したレースを優先して出す
 const preferRace=(g:Game)=>{const list=available(g);const first=list[0];if(!first)return undefined;return list.filter(r=>r.week===first.week).find(r=>g.cards[raceKey(g.time,r)]?.registered)??first;};
 const race=game?(raceChoice&&available(game).includes(raceChoice)?raceChoice:preferRace(game)):undefined;
 // eslint-disable-next-line react-hooks/exhaustive-deps
 const card=useMemo(()=>game&&race?buildCard(game,race):undefined,[game,race,friends,online?.league?.id]);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 const odds=useMemo(()=>card&&race&&game?makeOdds(card.entries,card.tickets,oddsContext(game.time,race)):undefined,[card]);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 const forecast=useMemo(()=>{
  if(!game||!registration)return undefined;
  const {race,horseId,jockeyId}=registration;
  if(!game.horses.some(h=>h.id===horseId&&eligible(h,race)))return undefined;
  const key=raceKey(game.time,race);
  if(game.cards[key]?.tickets.length)return undefined;
  const draft={...game,cards:{...game.cards,[key]:{registered:horseId,jockeyId,entries:[],tickets:[]}}};
  return registrationPreview(race,buildCard(draft,race),key,oddsContext(draft.time,race));
 },[game,registration,friends,online?.league?.id,online?.profile.userId]);

 function notify(message:string){
  setNotice(message);
  clearTimeout(noticeTimer.current);
  noticeTimer.current=setTimeout(()=>setNotice(''),4200);
 }
 /** リーグ情報・友だちの厩舎・結果・届いた賞金を取りに行く */
 async function syncLeague(profile:Profile,base?:Game){
  lastSync.current=Date.now();
  try{
   const state=await loadLeague(profile);
   setOnline(state);
   if(!state.league){setFriends([]);setFeed([]);return;}
   const [stables,results]=await Promise.all([fetchStables(state.league.id),fetchFeed(state.league.id)]);
   const prizes=await claimPrizes();
   setFriends(stables);setFeed(results);
   const leagueId=state.league.id;
   const baselineKey='league:'+profile.userId+':'+leagueId;
   const baseline=readDevice<{members:string[];results:string[];latest:number}|null>(baselineKey,null);
   const members=stables.map(member=>member.userId);
   const alerts: Omit<Alert,'createdAt'>[]=[];
   if(baseline){
    for(const member of stables){
     if(member.userId!==profile.userId&&!baseline.members.includes(member.userId)){
      alerts.push({id:leagueId+':member:'+member.userId+':'+Date.now(),title:'リーグに新しいメンバー',detail:member.nickname+'さんが参加しました。',target:'league',anchor:'league-members'});
     }
    }
    for(const item of results){
     if(item.userId!==profile.userId&&!baseline.results.includes(item.id)&&item.createdAt>=baseline.latest){
      alerts.push({id:leagueId+':result:'+item.id,title:item.title+'の結果',detail:item.nickname+'さんがレースを開催しました。',target:'league',anchor:'league-result-'+item.id});
     }
    }
   }
   writeDevice(baselineKey,{members,results:results.map(item=>item.id),latest:Math.max(baseline?.latest??0,...results.map(item=>item.createdAt))});
   const current=gameRef.current??base;
   if(current&&prizes.length){
    commit(applyPrizes(current,prizes));
    alerts.unshift({id:leagueId+':prize:'+Date.now(),title:'リーグの賞金が届きました',detail:amount(prizes.reduce((sum,prize)=>sum+prize.prize,0))+'円 · '+prizes.map(prize=>prize.horseName).join('、'),target:'training',anchor:'training-report'});
   }
   if(inbox.add(alerts))notify(alerts[0].title+(alerts.length>1?' ほか '+(alerts.length-1)+'件':''));
  }catch{notify('オンラインの情報を取得できませんでした。');}
  void syncCup(profile,base);
 }
 /** オーナーズカップ：締切後の結果を用意して賞金を精算（cupPaid で1回だけ）。締切前は登録した馬の最新の状態を反映 */
 async function syncCup(profile:Profile,base?:Game,force=false){
  if(!force&&Date.now()-lastCup.current<120_000)return;
  lastCup.current=Date.now();
  try{
   const key='cup-entered:'+profile.userId;
   const entered=readDevice<Record<string,string>>(key,{});
   setCupEntered(entered);
   const {mine,latest}=await catchUpCups(Object.keys(entered).map(Number));
   setCupResults(mine);setCupLatest(latest);
   const raceAt=cupRaceAt(serverNow());
   const week=await loadCupWeek(raceAt);
   const own=week?.entries.find(e=>e.userId===profile.userId);
   const next={...Object.fromEntries(Object.entries(entered).filter(([t])=>Number(t)>raceAt-8*604_800_000))};
   if(own)next[raceAt]=own.horse.name;else delete next[raceAt];
   writeDevice(key,next);setCupEntered(next);
   const current=gameRef.current??base;
   if(!current)return;
   const horse=own&&current.horses.find(h=>h.id===own.horse.id);
   if(own&&horse&&cupEligible(horse))void refreshCupEntry(raceAt,cupSnapshot(horse,current.silks),own).catch(()=>undefined);
   const {game:paid,settled}=settleCup(current,mine,profile.userId);
   if(!settled.length)return;
   commit(paid);
   const alerts=settled.map(s=>({id:'cup:'+s.raceAt,title:CUP_TITLE+'の結果',detail:cupDate(s.raceAt)+' · '+s.name+' '+s.rank+'着'+(s.prize?'（賞金 '+amount(s.prize)+'円）':''),target:'cup' as const,anchor:'cup-results'}));
   inbox.add(alerts);
   const last=settled[settled.length-1];
   notify(CUP_TITLE+'：'+last.name+'は'+last.rank+'着'+(last.prize?'。賞金 '+amount(settled.reduce((sum,s)=>sum+s.prize,0))+'円が入りました。':'でした。'));
  }catch{/* 次の同期でやり直す */}
 }
 useEffect(()=>{
  if(!online?.league||busy)return;
  // 読み取り回数（Firestore の無料枠：1日5万回）を抑える：リーグ・ランキング・出馬表では45秒、ほかの画面では3分ごと
  const gap=view==='league'||view==='rank'||view==='bet'||view==='races'||view==='cup'?45000:180000;
  const refresh=()=>{
   if(document.visibilityState==='visible'&&Date.now()-lastSync.current>=gap)void syncLeague(online.profile);
  };
  refresh();
  const interval=window.setInterval(refresh,15000);
  document.addEventListener('visibilitychange',refresh);
  return ()=>{
   window.clearInterval(interval);
   document.removeEventListener('visibilitychange',refresh);
  };
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[view,online?.profile.userId,online?.league?.id,busy]);
 async function act(task:()=>Promise<void>,done?:string){
  setBusy(true);
  try{await task();if(done)notify(done);}catch(e){notify(friendlyError(e,'うまくいきませんでした。'));}
  finally{setBusy(false);}
 }
 function commit(updated:Game){
  gameRef.current=updated;
  setGame(updated);
  void gameStorage.save(updated).catch(()=>notify('端末に保存できませんでした。'));
 }
 function go(target:View){
  if(target!=='training')setBulkPlan(undefined);
  // 端末の「戻る」（Androidの戻るボタン・iPhoneのスワイプ）で前の画面へ戻れるよう、画面ごとに履歴を1つ積む
  if(target!==viewRef.current){try{if(viewRef.current==='watch')window.history.replaceState({keibaView:target},'');else window.history.pushState({keibaView:target},'');}catch{/* 履歴が使えなくても遊べる */}}
  viewRef.current=target;
  setView(target);
  if(coach===0&&target==='stable')setCoach(1);

  if(coach===8&&target==='bet')setCoach(9);
  if(coach===14&&target==='league')closeTutorial();
  setSelected([]);
  window.scrollTo(0,0);
 }
 async function saveNickname(){
  const name=cleanNickname(nameDraft);
  if(!name){setAccountError('名前を入力してください（空白や見えない文字だけの名前は使えません）。');return;}
  if(!gameRef.current)return;
  setAccountError('');
  setBusy(true);
  try{
   if(onlineConfigured){
    const profile=await signIn(name);
    setGameStorage(createSyncedStorage(profile.userId,()=>notify('クラウドに同期できませんでした。')));
    const loaded=await gameStorage.load();
    commit(loaded);
    setTransfer(savedTransferCode(profile.userId));
    await publishNow(loaded);
    await syncLeague(profile,loaded);
   }
   writeDevice('nickname',name);setNickname(name);
   if(!gameRef.current?.tutorialDone){if(readDevice('welcomeSeen',false))setCoach(0);else setWelcome(true);}
  }catch{setAccountError('名前を登録できませんでした。通信状態を確認してもう一度お試しください。');}
  finally{setBusy(false);}
 }
 function restoreAccount(){
  setBusy(true);setAccountError('');
  void (async()=>{
   try{
    const {profile,game:loaded}=await restoreTransfer(transferDraft);
    setGameStorage(createSyncedStorage(profile.userId,()=>notify('クラウドに同期できませんでした。')));
    setNickname(profile.nickname);setNameDraft(profile.nickname);writeDevice('nickname',profile.nickname);
    setTransfer(savedTransferCode(profile.userId));setTransferDraft('');setRestoring(false);
    setCoach(-1);setGame(loaded);gameRef.current=loaded;
    setFriends([]);setFeed([]);go('home');await syncLeague(profile,loaded);
   }catch(e){setAccountError(friendlyError(e,'引き継げませんでした。コードと通信状態を確認してください。'));}
   finally{setBusy(false);}
  })();
 }
 function startCoach(){go('home');setCoach(0);}
 function finishWelcome(){writeDevice('welcomeSeen',true);setWelcome(false);if(gameRef.current&&!gameRef.current.tutorialDone)setCoach(0);}
 function closeGuideNotice(){writeDevice('guideNoticeSeen',true);setGuideNotice(false);}
 function openHowTo(target:HowToGo){
  if(target==='stable'||target==='market'||target==='breed'){setStableTab(target==='stable'?'own':target);go('stable');}
  else if(target==='training')openHorse(state.horses.find(h=>!h.retired&&!isFoal(h))??horse,'training');
  else go(target);
 }
 if(!game||!bootDone)return <LoadingScreen/>;
 const accountForm=<form className="account-form" onSubmit={e=>{e.preventDefault();void saveNickname();}}>
  <label className="field">あなたの名前（ニックネーム）<input autoComplete="nickname" maxLength={20} value={nameDraft} onChange={e=>setNameDraft(e.target.value)}/></label>
  <button className="button primary" disabled={busy||!cleanNickname(nameDraft)}>{nickname?'名前を保存':'この名前ではじめる'}</button>
 </form>;
 const restoreForm=<form className="account-form" onSubmit={e=>{e.preventDefault();restoreAccount();}}>
  <label className="field">引き継ぎコード<input autoCapitalize="none" autoComplete="off" spellCheck={false} value={transferDraft} onChange={e=>setTransferDraft(e.target.value)}/></label>
  <button className="button primary" disabled={busy||!transferDraft.trim()}>セーブを引き継ぐ</button>
  <button type="button" className="text-button" onClick={()=>{setRestoring(false);setAccountError('');}}>戻る</button>
 </form>;
 if(!nickname)return <main className="first-run"><h1>競馬ライフ</h1><p>リーグで使う名前を登録しましょう。</p>{restoring?restoreForm:accountForm}
  {onlineConfigured&&!restoring&&<><button className="button outline" onClick={()=>setRestoring(true)}>引き継ぎコードを使う</button></>}
  {accountError&&<p className="danger" role="alert">{accountError}</p>}
 </main>;
 const state=game;
 const horse=state.horses.find(h=>h.id===horseId)??state.horses[0]??state.soldHorses.at(-1)?.horse??initialGame().horses[0];
 const upcoming=nextRace(state);
 const individualPlan=state.plans[horse.id]??defaultPlan;
 const plan=bulkPlan??individualPlan;
 const trainingHorses=state.horses.filter(h=>!h.retired&&!isFoal(h));
 function applyBulkPlan(){
  const current=gameRef.current??state;
  if(!bulkPlan)return;
  const targets=current.horses.filter(h=>!h.retired&&!isFoal(h));
  if(!targets.length)return;
  commit({...current,plans:{...current.plans,...Object.fromEntries(targets.map(h=>[h.id,[...bulkPlan]]))}});
  setBulkPlan(undefined);
  notify(targets.length+'頭に週間メニューを適用しました。');
 }
 const fatigue=plan.reduce((v,i)=>Math.min(100,Math.max(0,v+menus[i].fatigue)),horse.fatigue);
 const targetRace=race;
 const ridingFees=Object.values(state.cards).reduce((total,c)=>total+(c.registered?jockeyOf(c.jockeyId).fee:0),0);
 const betFunds=Math.max(0,state.points-ridingFees);
 const stakeError=!Number.isSafeInteger(stake)||stake>betFunds
  ? (ridingFees?'騎乗料を差し引いた購入可能額を超えています。':'所持金を超えています。')
  : stake<100?'100円以上を入力してください。':stake%100?'100円単位で入力してください。':'';
 const setStake=(value:number)=>setStakeText(String(value));
 const mode:BetMode=modesFor(ticketType).includes(betMode)?betMode:'normal';
 const betPlan:BetPlan=mode==='normal'?{type:ticketType,mode,cols:[selected]}
  :{type:ticketType,mode,cols:mode==='box'?[cols[0]]:mode==='nagashi'?[cols[0].slice(0,maxAxes(ticketType)),cols[1]]:cols.slice(0,picks[ticketType]),
   ...(mode==='nagashi'&&ordered(ticketType)?(multi?{multi:true}:{pos:axisPos}):{})};
 const combos=expandPlan(betPlan);
 const betCheck=checkPlan(betPlan,stake,betFunds,card?.tickets.length??0);
 const sortedHorses=sortHorses(state.horses,stableSort);
 function currentName(e:Entry){
  if(e.owned)return runnerName({...e,horse:{...e.horse,name:horseName(state,e.horse.id,e.horse.name)}});
  if(!e.ownerId)return runnerName(e);
  const name=friends.find(f=>f.userId===e.ownerId)?.horses.find(h=>h.id===e.horse.id.split(':').slice(2).join(':'))?.name;
  return name?runnerName({...e,horse:{...e.horse,name}}):runnerName(e);
 }
 const activeTab=view==='guide'?'home':view==='training'?'training':view==='horse'||view==='silks'||view==='pedigree'?'stable':view==='watch'||view==='result'?'races':view==='league'||view==='cup'?'rank':view;
 const headers:Record<View,string>={gacha:'ガチャショップ',home:'競馬ライフ',stable:'厩舎',horse:'馬の詳細',training:'トレーニング',races:'レース',bet:'馬券購入',watch:'レース観戦',result:'レース結果',silks:'勝負服デザイン',rank:'ランキング',pedigree:'血統表',league:'リーグ',inbox:'通知',settings:'設定',credits:'クレジット',cup:'オーナーズカップ',guide:'遊び方'};
 const back:Partial<Record<View,View>>={gacha:'home',horse:'stable',training:'horse',silks:'stable',result:resultBack,pedigree:'horse',league:'rank',cup:'league',inbox:'home',credits:'settings',settings:'home',guide:'home'};
 const count=activeCount(state);
 const schedule=available(state);
 const today=schedule.filter(item=>item.week===week(state.time));
 const locked=today.find(item=>state.cards[raceKey(state.time,item)]?.tickets.length);
 const currentRace=locked??today.find(item=>state.cards[raceKey(state.time,item)]?.registered)??today[0];
 const currentCard=currentRace?state.cards[raceKey(state.time,currentRace)]:undefined;
 const recentlyRan=state.history[0]?.key.startsWith(year(state.time)+'-'+week(state.time)+'-');
 const trainingHorse=state.horses.find(h=>!h.retired&&!isFoal(h))??horse;
 const readyToAdvance=trainingReviewed===state.time||recentlyRan;
 const phase=currentRace?(currentCard?.tickets.length?3:currentCard?.registered||!state.horses.some(h=>eligible(h,currentRace))?2:1):readyToAdvance?4:0;
 const advice=[
  {title:'トレーニングを確認しよう', detail:'曜日ごとのメニューを決めましょう。調教は週を進めると実施されます。', label:'トレーニングへ', action:()=>openHorse(trainingHorse,'training')},
  {title:'出走する馬を決めよう', detail:(currentRace?.title??'')+'に愛馬を登録できます。CPUだけのレースも観戦できます。', label:'出走登録へ', action:()=>go('races')},
  {title:'馬券を買ってみよう', detail:(currentRace?.title??'')+'の馬券を発売中です。馬券を買わずに観戦することもできます。', label:'出馬表・馬券へ', action:()=>currentRace&&openBet(currentRace)},
  {title:'レースを観戦しよう', detail:(currentRace?.title??'')+'の購入済み馬券は、ゴール後に精算されます。', label:'レースを開始', action:()=>currentRace&&start(currentRace)},
  {title:'次の週へ進もう', detail:'設定したトレーニングを実施して、開催日程を1週進めます。', label:'次の週へ進む', action:()=>moveTime(false)},
 ][phase];
 const guide=guideSteps({phase,raceTitle:currentRace?.title??'',activeHorses:state.horses.filter(h=>!h.retired&&!isFoal(h)).length,funds:state.points-ridingFees,canLoan:canTakeLoan(state),stableRoom:count<state.stableCap,
  injured:state.horses.filter(h=>!h.retired&&h.injury>0).map(h=>({name:h.name,weeks:h.injury}))[0],
  tired:state.horses.filter(h=>!h.retired&&!isFoal(h)&&!h.injury&&h.fatigue>=70).map(h=>({name:h.name,fatigue:Math.round(h.fatigue)}))[0],
  marketNew:state.market.length>0&&marketSeen!==state.time,cupTodo:!!online?.profile&&!cupEntered[cupRaceAt(serverNow())]&&state.horses.some(cupEligible)});
 function runGuide(g:GuideGo){
  if(g==='gacha')go('gacha');
  else if(g==='market'||g==='stable'){setStableTab(g==='market'?'market':'own');go('stable');}
  else if(g==='training')openHorse(trainingHorse,'training');
  else if(g==='races')go('races');
  else if(g==='bet'){if(currentRace)openBet(currentRace);}
  else if(g==='watch'){if(currentRace)start(currentRace);}
  else if(g==='week')moveTime(false);
  else if(g==='cup')go('cup');
  else if(g==='loan')borrow();
 }
 const advisorVisible=advisor&&['training','races','bet'].includes(view);
 const advisorAction=view==='training'
  ?{title:'メニューを決めたら、今週の計画を確認しましょう。',label:'計画へ',action:()=>document.getElementById('training-plan')?.scrollIntoView()}
  :view==='bet'
   ?{title:targetRace?.week===week(state.time)?'馬券を選んだら、購入内容を確認しましょう。':'開催週に馬券を買えます。今は出馬表を確認しましょう。',label:'出馬表へ',action:()=>document.querySelector('.runners')?.scrollIntoView()}
   :view==='races'&&phase===1
     ?{...advice,label:'登録欄へ',action:()=>document.getElementById('race-registration')?.focus()}
     :advice;
 const unread=inbox.items.filter(item=>!item.read).length;

 const weeksLeft=targetRace?(targetRace.week-week(state.time)+52)%52:0;
 const registerTodo=!!currentRace&&!currentCard?.registered&&state.horses.some(h=>eligible(h,currentRace));
 const marketNew=state.market.length>0&&marketSeen!==state.time;
 const cupTodo=!!online?.profile&&!cupEntered[cupRaceAt(serverNow())]&&state.horses.some(cupEligible);
 const leagueNew=inbox.items.some(item=>!item.read&&(item.target==='league'||item.target==='cup'))||cupTodo;
 const stableAlert=state.horses.some(h=>!h.retired&&h.injury>0);
 const registeredHorse=currentCard?.registered?state.horses.find(h=>h.id===currentCard.registered):undefined;
 const showTitle=!['home','gacha'].includes(view);
 function closeTutorial(){if(gameRef.current&&!gameRef.current.tutorialDone)commit({...gameRef.current,tutorialDone:true});setCoach(-1);}
 function openAlert(item:Alert){
  inbox.markRead(item.id);
  const historical=state.history.find(r=>r.key===item.anchor);
  if(item.target==='result'){if(historical)showResult(historical);else go('races');return;}
  go(item.target);
  if(item.anchor)requestAnimationFrame(()=>document.getElementById(item.anchor!)?.scrollIntoView({block:'start'}));
 }
 function openHorse(h:Horse,target:View='horse'){setHorseId(h.id);go(target);}
 function openBet(r:Race){setRaceChoice(r);setTicketType(0);setStakeText('100');go('bet');}
 /** 自分の馬が出るレースの出馬表・馬券へ（単勝で自分の馬を選んだ状態にする） */
 function openOwnBet(r:Race){
  const own=buildCard(state,r).entries.find(e=>e.owned);
  openBet(r);
  setSelected(own?[own.number]:[]);
 }
 /** 今週、自分の馬を登録していて、まだ馬券を買っていないレース */
 const ownRaceUnbet=(g:Game)=>available(g).find(r=>r.week===week(g.time)&&!!g.cards[raceKey(g.time,r)]?.registered&&!g.cards[raceKey(g.time,r)]?.tickets.length);
 function moveTime(skip:boolean,force=false){
  const current=week(state.time);
  const today=available(state).filter(r=>r.week===current);
  if(today.some(r=>state.cards[raceKey(state.time,r)]?.tickets.length)){
   notify('購入済みの馬券があるため、レースを先に開催してください。');
   return;
  }
  const own=ownRaceUnbet(state);
  if(own&&skip&&coach<0){openOwnBet(own);notify(horseName(state,state.cards[raceKey(state.time,own)].registered!,'自分の馬')+'が出走する'+own.title+'の馬券を発売中です。');return;}
  if(skip&&today.length){go('races');return;}
  if(own&&!force&&coach<0){setBetPrompt({race:own,mode:'advance'});return;}
  const next=races.find(r=>r.week>current);
  const count=skip?(next?next.week-current:52-current+races[0].week):1;
  const updated=advance(state,count,horse.id);
  commit(updated);
  if(trainingFx&&updated.lastTraining?.length)setScene({logs:updated.lastTraining,focusId:horse.id});
  if(online?.profile&&leagueProgress(updated).eligible&&!leagueProgress(state).eligible){
   void publishStable(updated).then(()=>syncLeague(online.profile,updated)).catch(()=>notify('リーグに公開できませんでした。'));
  }
  if(coach===4){
   const nextRace=available(updated).find(r=>r.week===week(updated.time));
   if(nextRace){setCoach(updated.horses.some(h=>eligible(h,nextRace))?5:8);go('races');}
  }
  if(coach===13){setCoach(14);go('home');}
  setRaceChoice(undefined);
  const ownNext=coach<0?ownRaceUnbet(updated):undefined;
  if(ownNext){
   // 週送りで自分の馬のレース週に入ったら、発走前に馬券を買えるよう出馬表を開く
   const own=buildCard(updated,ownNext).entries.find(e=>e.owned);
   setRaceChoice(ownNext);setTicketType(0);setStakeText('100');go('bet');setSelected(own?[own.number]:[]);
   notify(count+'週進めました。'+horseName(updated,updated.cards[raceKey(updated.time,ownNext)].registered!,'自分の馬')+'が出走する'+ownNext.title+'の馬券を発売中です。');
   return;
  }
  notify(count+'週進めました。'+updated.report[0]);
 }
 function borrow(){
  if(!canTakeLoan(state))return;
  if(!window.confirm('1,000万円を無利子で借りますか？返済は、レースの獲得賞金の2割ずつです。'))return;
  commit(takeLoan(state));
  notify('1,000万円を借り入れました。');
 }
 function choosePremium(index:number,ticket=false){
  const current=state.premium?.[horse.id];
  const byTicket=current!==undefined&&!!state.premiumTicket?.includes(horse.id);
  const updated=setPremium(state,horse.id,current===index?null:index,ridingFees,current!==index&&ticket);
  if(!updated){notify(ticket?'調教券がありません。':'所持金が足りません。');return;}
  commit(updated);
  notify(current===index?(byTicket?'有料調教を取り消しました（調教券を返却）。':'有料調教を取り消しました（全額返金）。'):premiumMenus[index].name+'を'+(ticket?'調教券で':'')+'予約しました。週を進めると実施されます。');
 }
 function bulkPremium(ids:string[],index:number,useTickets:boolean){
  const current=gameRef.current??state;
  const {game:updated,plan}=applyBulkPremium(current,ids,index,useTickets,ridingFees);
  if(!plan.targets.length){notify('予約できる馬がいません。');return;}
  commit(updated);
  notify(plan.targets.length+'頭に'+premiumMenus[index].name+'を予約しました'+(plan.cost?'（'+formatYen(plan.cost)+(plan.ticketsUsed?'・調教券'+plan.ticketsUsed+'枚':'')+'）':plan.ticketsUsed?'（調教券'+plan.ticketsUsed+'枚）':'')+'。'+(plan.skipped.length?plan.skipped.length+'頭は除外。':'')+'週を進めると実施されます。');
 }
 function bulkFeed(ids:string[],itemId:string){
  const current=gameRef.current??state;
  try{
   const {game:updated,plan}=applyBulkFeed(current,ids,itemId);
   if(!plan.targets.length){notify('与えられる馬がいません。');return;}
   commit(updated);
   const item=ITEMS.find(i=>i.id===itemId);
   notify(plan.targets.length+'頭に'+(item?.name??'エサ')+'を与えました。'+(plan.skipped.length?plan.skipped.length+'頭は除外。':''));
  }catch(error){notify(friendlyError(error,'与えられませんでした。'));}
 }
 function purchaseFeed(itemId:string,count:number){
  const item=ITEMS.find(i=>i.id===itemId);
  try{commit(buyFeed(state,itemId,count,ridingFees));}catch(error){notify(friendlyError(error,'買えませんでした。'));return;}
  notify((item?.name??'エサ')+'を'+count+'個買いました。');
 }
 function giveFeed(itemId:string){
  try{commit(feedHorse(state,itemId,horse.id));}catch(error){notify(friendlyError(error,'与えられませんでした。'));return;}
  const item=ITEMS.find(i=>i.id===itemId);
  notify(horse.name+'に'+(item?.name??'エサ')+'を与えました。'+(item?.effect??''));
 }
 function acquire(candidate:Horse,price:number){
  if(count+(state.pregnancies??[]).length>=state.stableCap){notify('厩舎の上限は'+state.stableCap+'頭です（引退馬・繁殖馬は数えません）。');return;}
  if(state.points-ridingFees<price){notify('所持金が足りません。');return;}
  commit({...state,points:state.points-price,horses:[...state.horses,{...candidate,purchasePrice:price,ageDue:state.time+HORSE_AGE_WEEKS}],market:state.market.filter(h=>h.id!==candidate.id)});
  notify(candidate.name+'（'+rarity[candidate.rarity]+'）が入厩しました。');
 }
 function draw(kind:GachaKind,countToDraw:number,pick=0){
  if(gachaPending.current)return;
  const current=gameRef.current??state;
  const price=kind==='breeder'?breederGachaPrice(countToDraw):kind==='item'?itemGachaPrice(countToDraw):gachaPrice(countToDraw);
  if(kind==='horse'||kind==='pickup'){
   const room=current.stableCap-activeCount(current)-(current.pregnancies??[]).length;
   if(room<countToDraw&&!window.confirm('厩舎の空きは'+Math.max(0,room)+'頭です。'+countToDraw+'頭引くと上限を超えますが、結果画面でそのまま売却できます。引きますか？'))return;
  }
  if(current.points-ridingFees<price){notify('所持金が足りません。');return;}
  if(kind==='item'){
   const got=drawItems(countToDraw);
   commit({...receiveItems(current,got),points:current.points-price});
   setItemResult(got);
   return;
  }
  const drawn=kind==='breeder'?drawBreeders(current,countToDraw):kind==='pickup'?drawPickup(countToDraw,current.time,pick):drawHorses(countToDraw,current.time);
  const horses=drawn.map(h=>({...h,purchasePrice:price/countToDraw,ageDue:current.time+HORSE_AGE_WEEKS}));
  gachaPending.current=true;
  commit({...current,points:current.points-price,horses:[...current.horses,...horses]});
  setGacha({horses,kind,title:kind==='pickup'?(pickupFor(current.time).horses[pick]?.name??'')+' ピックアップ':undefined});
 }
 function register(r:Race,value:string,jockeyId='apprentice'){
  const key=raceKey(state.time,r);
  const old=state.cards[key];
  if(old?.tickets.length)return;
  if(value&&(!state.horses.some(h=>h.id===value&&eligible(h,r))||jockeyLock(state,jockeyId)))return;
  const fee=value&&!old?.registrationFee?registrationFee(r):0;
  const otherFees=ridingFees-(old?.registered?jockeyOf(old.jockeyId).fee:0);
  if(value&&state.points<fee+otherFees+jockeyOf(jockeyId).fee){notify('登録料と騎乗料に必要な所持金が足りません。');return;}
  const cards={...state.cards};
  if(value)cards[key]={registered:value,jockeyId,registrationFee:old?.registrationFee||fee,entries:[],tickets:[]};
  else delete cards[key];
  commit({...state,points:state.points-fee,cards});
  setRegistration(undefined);
  if((coach===6||coach===7)&&value)setCoach(8);
  if(value&&coach<0&&r.week===week(state.time)){
   // 登録したら、そのまま出馬表へ（自分の馬を含む馬券も買える）
   const own=buildCard({...state,points:state.points-fee,cards},r).entries.find(e=>e.owned);
   setRaceChoice(r);setTicketType(0);setStakeText('100');go('bet');setSelected(own?[own.number]:[]);
   notify('出走登録しました。'+(fee?' 登録料 '+formatYen(fee)+'。':'')+'自分の馬を含む馬券も買えます。');
   return;
  }
  notify(value?'出走登録しました。'+(fee?' 登録料 '+formatYen(fee):''):'出走登録を解除しました。');
 }
 function buy(){
  if(!targetRace||!card||!combos.length||stakeError||betCheck.error)return;
  if(targetRace.week!==week(state.time)&&targetRace.week!==available(state).find(r=>r.week>week(state.time))?.week)return;
  const registered=state.horses.find(h=>h.id===card.registered);
  if(registered&&!card.tickets.length&&!eligible(registered,targetRace)){
   notify('登録馬の状態が変わりました。レース一覧で出走登録を変更してください。');
   return;
  }
  const key=raceKey(state.time,targetRace);
  const g=mode==='normal'?undefined:encodePlan(betPlan,Date.now().toString(36));
  const bought=combos.map(numbers=>g?{type:ticketType,numbers,stake,g}:{type:ticketType,numbers,stake});
  const total=stake*bought.length;
  commit({...state,points:state.points-total,spent:state.spent+total,cards:{...state.cards,[key]:{...card,tickets:[...card.tickets,...bought]}}});
  setSelected([]);
  if(coach===9||coach===10)setCoach(11);
  notify((bought.length>1?bought.length+'点 合計 ':'')+formatYen(total)+' の馬券を購入しました。'+(targetRace.week!==week(state.time)?'（前売り・第'+targetRace.week+'週に精算）':''));
 }
 function start(r:Race,skipPrompt=false){
  if(week(state.time)!==r.week)return;
  const entry=buildCard(state,r);
  if(!skipPrompt&&coach<0&&!entry.tickets.length&&entry.entries.some(e=>e.owned)){setBetPrompt({race:r,mode:'start'});return;}
  const registered=state.horses.find(h=>h.id===entry.registered);
  if(registered&&!entry.tickets.length&&!eligible(registered,r)){
   notify('登録馬の状態が変わりました。出走登録を変更してください。');
   return;
  }
  if(state.points<entry.entries.filter(e=>e.owned).reduce((total,e)=>total+jockeyOf(e.jockeyId).fee,0)){
   notify('騎乗料に必要な所持金が足りません。出走登録で騎手を変更してください。');return;
  }
  prepareRaceAudio(raceAudioMode,raceAudioDefault);
  setRaceBalance(state.points);
  const settled=runRace(state,r,entry);
  commit(settled.game);
  if(coach>=9&&coach<=11)setCoach(12);
  if(online?.league&&leagueProgress(settled.game).eligible){
   // 結果・馬券・友だちの馬の賞金をリーグに共有し、自分の馬の最新状態もすぐ公開
   void publishNow(settled.game).then(()=>postResult(settled.result)).then(()=>syncLeague(online.profile,settled.game)).catch(()=>notify('レース結果をリーグに共有できませんでした。'));
  }
  setResult(settled.result);
  const alerts: Omit<Alert,'createdAt'>[]=[{id:'result:'+settled.result.key,title:r.title+'の結果が出ました',detail:'着順・タイム・払戻を確認できます。',target:'result',anchor:settled.result.key}];
  if(entry.tickets.length&&!today.some(other=>other!==r&&state.cards[raceKey(state.time,other)]?.tickets.length)){
   alerts.push({id:'week:'+state.time,title:'次の週へ進めるようになりました',detail:'購入済みの馬券をすべて精算しました。',target:'home'});
  }
  inbox.add(alerts);
  clearTimeout(noticeTimer.current);
  setNotice('');
  go('watch');
 }
 function showResult(value:Result,origin:View='races'){setResultBack(origin);setResult(value);go('result');}
 function horseRow(h:Horse){
  return <button className="horse-row" key={h.id} onClick={()=>{openHorse(h);if(coach===1)setCoach(2);}}>
   <HorsePhoto horse={h}/><span className="horse-info"><strong>{h.name} <RankBadge horse={h}/></strong><small>{ageLabel(h)} {h.sex} <span className="sep">·</span> {h.retired?retiredLabel(h):isFoal(h)?'育成中':grade(h.level)}</small><span className="horse-tags"><span className="chip">{styles[h.style]}</span>{!isFoal(h)&&(()=>{const p=powerLabel(h,stableSort);return <span className="horse-power">{p.label} <b>{p.value.toLocaleString('ja-JP')}</b></span>;})()}</span></span>
   <span className="condition"><span className={!h.retired&&!isFoal(h)&&h.injury?'danger':h.form>=3?'green':h.form<=1?'danger':'amber'}>{!isFoal(h)&&!h.retired&&h.injury?<Bandage size={14} aria-label="ケガ"/>:<Activity size={14}/>}{isFoal(h)?'育成牧場':h.retired?'引退':h.injury?'休養中':forms[h.form]}</span><span className="fatigue"><span>疲労</span><Meter value={h.fatigue}/><b>{h.fatigue}%</b></span></span><ChevronRight size={16} className="row-chevron"/>
  </button>;
 }
 function raceCard(r:Race){
  const saved=state.cards[raceKey(state.time,r)];
  const today=r.week===week(state.time);
  const candidates=state.horses.filter(h=>eligible(h,r));
  const mine=saved?.registered?buildCard(state,r).entries.find(e=>e.owned):undefined;
  return <article className={'card schedule'+(mine?' mine':'')} key={r.title}>
   {mine&&<OwnBand entry={mine} name={horseName(state,mine.horse.id,mine.horse.name)} jockey={jockeyOf(saved?.jockeyId).name}/>}
   <div className="schedule-title"><div><small>第{r.week}週{today?' ・ 開催中':''}</small><h3>{r.title}</h3></div><Grade level={r.level}/></div>
   <p className="race-meta"><MapPin size={15}/>{r.venue} <span>·</span> {r.surface}{r.distance}m {r.age?' · '+r.age+'歳限定':''} <GoingBadge going={goingFor(state.time,r)}/></p>
   <p className="race-cond">出走条件：{classCondition(r)} · 1着 <Yen value={prizeFor(r,0)}/></p>
   <PrizeList race={r}/>
   <div className="actions"><button className="button outline" data-coach={today&&r===currentRace?'register':undefined} disabled={!!saved?.tickets.length||!candidates.length} onClick={()=>{setRegistration({race:r,horseId:saved?.registered??candidates[0]?.id??'',jockeyId:saved?.jockeyId??'apprentice'});if(coach===5)setCoach(7);}}>{saved?.registered?'出走登録を変更':'出走登録'}</button>
   {saved?.registered&&!saved.tickets.length&&<button className="text-button" onClick={()=>register(r,'')}>登録解除</button>}</div>
   {!mine&&<small>{saved?.registered?horseName(state,saved.registered,'登録馬')+' · '+jockeyOf(saved.jockeyId).name:'登録料 '+registrationFeeLabel(r)}</small>}
   {online?.league&&(()=>{const n=buildCard(state,r).entries.filter(e=>e.ownerId).length;return n?<small className="muted"><Users size={13}/> 友だちの馬 {n}頭が出走予定</small>:null;})()}
   {saved?.tickets.length?<small className="muted">馬券購入済み・出走表確定</small>:!candidates.length?<small className="muted">現在登録できる持ち馬はいません</small>:null}
   <div className="actions"><button className="button outline" data-coach={today&&r===currentRace?'card':undefined} onClick={()=>{openBet(r);if(coach===8)setCoach(9);}}><TicketIcon size={16}/>{today?'出馬表・馬券':'出馬表を見る'}</button>{today&&<button className="button primary" onClick={()=>start(r)}><Flag size={16}/>レース開始</button>}</div>
  </article>;
 }

 const tips: Record<number,Tip>={
  0:!state.history.length&&upcoming?{target:'[data-coach=first-race]',text:'最初のレースを見てみましょう。愛馬を見るなら厩舎を開きます。'}:{target:'[data-coach-nav=stable]',text:'厩舎を開いて、持ち馬を見てみましょう。'},
  1:{target:'.horse-list .horse-row',text:'馬のカードを押すと能力や適性を確認できます。馬詳細から売却もできます。'},
  2:{target:'[data-coach=train]',text:'トレーニングを開き、曜日ごとの調教を確認しましょう。'},
  3:{target:'[data-coach=review]',text:'調教を確認してホームに戻りましょう。'},
  4:{target:'[data-coach=week]',text:'開催週まで週を進めます。調教が実施され、能力の伸びを確認できます。預託料が引かれ、オーナー手当が入ります。'},
  5:{target:'[data-coach=register]',text:'開催中のレースに愛馬を出走登録しましょう。'},
  6:{target:'[data-coach=confirm]',text:'騎手を選んだら、登録を確定します。'},
  7:{target:'[data-coach=jockey]',text:'騎手を選んでください。菅原明良は最初から選べます。'},
  8:{target:'[data-coach=card]',text:'出馬表で馬と騎手を見てみましょう。'},
  9:{target:'.runner-identity',text:'馬名を長押しすると、状態や過去成績が開きます。'},
  10:{target:runner?'dialog[open] header button':selected.length?'#ticket-order input':'.runner-identity',text:runner?'成績を見たら閉じましょう。':selected.length?'購入額を100円単位で入力し、馬券を買いましょう。':'今回は単勝。1着を予想して馬をタップしましょう。'},
  11:{target:'[data-coach=start-race]',text:'レース開始を押して中継を見ましょう。'},
  12:{target:'.broadcast-controls,.broadcast-actions',text:'中継を見届けましょう。「結果へ」で着順に進めます。'},
  13:{target:'[data-coach=week]',text:'結果と賞金を確認したら、次の週へ進みましょう。'},
  14:{target:'[data-coach=league]',text:'共通リーグを開くと、参加までの条件を確認できます。'},
 };
 const tip=tips[coach];
 const showTicketDock=view==='bet'&&!!targetRace&&!!card&&!!odds;
 const canRace=targetRace?.week===week(state.time);
 // 前売り：開催週の前でも、次に開催するレース（出馬表が出ている週）の馬券は買える。払戻はレース当日の確定オッズ
 const presaleWeek=schedule.find(r=>r.week>week(state.time))?.week;
 const presale=!!targetRace&&!canRace&&targetRace.week===presaleWeek;
 const canSell=canRace||presale;
 const completePick=combos.length>0;
 const canBuy=canSell&&completePick&&!stakeError&&!betCheck.error;
 const rates=canBuy&&odds&&combos.length<=300?combos.map(c=>odds(ticketType,c,stake)):[];
 const estimate=rates.length?Math.min(...rates):0;
 const estimateMax=rates.length?Math.max(...rates):0;
 const pickHint=mode==='normal'?'あと'+(picks[ticketType]-selected.length)+(ticketType===2?'枠':'頭')+'選んでください。'
  :mode==='box'?(cols[0].length<picks[ticketType]?'ボックスにする'+(ticketType===2?'枠':'馬')+'を'+picks[ticketType]+'つ以上選んでください。':'')
  :mode==='nagashi'?(!cols[0].length?'まず軸を選んでください（'+maxAxes(ticketType)+'頭まで）。':'相手を選んでください（上の「相手」を押してから選択）。')
  :'各列に馬を選んでください（列を切り替えて選択）。同じ馬を2つの列に入れてもOK。';
 const tagFor=(n:number)=>{
  if(mode==='nagashi')return cols[0].includes(n)?'軸':cols[1].includes(n)?'相手':undefined;
  if(mode==='formation'){const at=cols.slice(0,picks[ticketType]).map((c,i)=>c.includes(n)?i+1:0).filter(Boolean);return at.length?at.join('・')+(ordered(ticketType)?'着':'頭目'):undefined;}
  return undefined;
 };
 const tapRunner=(n:number)=>{
  if(mode==='normal'){setSelectedRaw(selected.includes(n)?selected.filter(x=>x!==n):selected.length<picks[ticketType]?[...selected,n]:picks[ticketType]===1?[n]:selected);return;}
  const c=mode==='box'?0:col;
  const next=cols.map(x=>[...x]);
  if(next[c].includes(n))next[c]=next[c].filter(x=>x!==n);
  else{
   if(mode==='nagashi'&&c===0&&next[0].length>=maxAxes(ticketType)){notify('軸は'+maxAxes(ticketType)+'頭までです。');return;}
   next[c].push(n);
   if(mode==='nagashi')next[1-c]=next[1-c].filter(x=>x!==n);
  }
  setCols(next);
 };
 const showFirstRace=view==='home'&&!state.history.length&&!!upcoming&&coach<=0;
 function openFirstRace(){
  if(!upcoming)return;
  const weeks=upcoming.week-week(state.time);
  if(weeks>0){
   if(locked||!window.confirm('第'+upcoming.week+'週まで進み、調教と預託料を反映しますか？'))return;
   commit(advance(state,weeks,horse.id));
  }
  openBet(upcoming);
  if(coach===0)setCoach(9);
 }

 return <div className={'shell antialiased'+(advisorVisible?' guided':'')+(view==='watch'?' watching':'')+(view==='result'?' results-layout':'')+(showTicketDock?' betting-layout':'')}>
  <header className="top">
   <RaceBand race={targetRace} weeksLeft={weeksLeft}/>
   {showTitle&&<div className="view-title">
    {back[view]?<button className="icon-button" aria-label="戻る" onClick={()=>go(back[view]!)}><ArrowLeft size={22}/></button>:<span className="view-crest" aria-hidden="true"><Flag size={18}/></span>}
    <div className="brand"><div>{headers[view]}</div><small>シーズン{year(state.time)} · 第{week(state.time)}週</small></div>
    <div className="header-tools">
     {view!=='guide'&&<button className="header-icon" aria-label="遊び方" onClick={()=>go('guide')}><CircleHelp size={19}/></button>}
     <button className="header-icon" aria-label={unread?'通知（未読'+unread+'件）':'通知'} onClick={()=>go('inbox')}><Bell size={19}/>{unread>0&&<b>{unread>99?'99+':unread}</b>}</button>
     <button className="header-icon" aria-label="設定" onClick={()=>go('settings')}><Settings size={18}/></button>
    </div>
   </div>}
  </header>
  <main className={'content '+(view==='watch'?'watch-content':view==='result'?'result-content':'')}>
   {view==='home'&&<>
    <section className="rd-hero" aria-label="パドック">
     {card&&odds&&targetRace?<PaddockHero entries={card.entries} title={targetRace.title} winOdds={n=>odds(0,[n])} pop={popularity(card.entries,odds)} name={currentName} motion={paddockFx}/>:<div className="rd-hero-pic" aria-hidden="true"/>}
     <span className="rd-season">シーズン{year(state.time)} · 第{week(state.time)}週</span>
     <button className="rd-skip" onClick={()=>moveTime(true)}><SkipForward size={15}/>スキップ</button>
     <div className="side-col left">
      <SideTile label="通知" color="#e8890c" icon={<Bell size={25}/>} badge={unread>0} onClick={()=>go('inbox')} ariaLabel={unread?'通知（未読'+unread+'件）':'通知'}/>
      <SideTile label="戦績" color="#1f6fd0" icon={<Medal size={25}/>} onClick={()=>go('rank')}/>
      <SideTile label="厩舎" color="#2a9a4a" icon={<Warehouse size={25}/>} badge={stableAlert} badgeIcon={<Bandage size={14} strokeWidth={2.6}/>} badgeLabel="ケガをしている馬がいます" onClick={()=>{setStableTab('own');go('stable');}}/>
      <SideTile label="調教" color="#d9382f" icon={<Zap size={25}/>} onClick={()=>openHorse(state.horses.find(h=>!h.retired&&!isFoal(h))??horse,'training')}/>
      <SideTile label="配合" color="#d6477f" icon={<Dna size={25}/>} onClick={()=>{setStableTab('breed');go('stable');}}/>
     </div>
     <div className="side-col right">
      <SideTile label="ガチャ" color="#8a43c9" icon={<Sparkles size={25}/>} onClick={()=>go('gacha')}/>
      <SideTile label="セリ" color="#c98a10" icon={<Gavel size={25}/>} badge={marketNew} onClick={()=>{setStableTab('market');go('stable');}}/>
      <SideTile label="リーグ" color="#14958c" icon={<Users size={25}/>} badge={leagueNew} coach="league" onClick={()=>go('league')}/>
      <SideTile label="メニュー" color="#4b5d78" icon={<Menu size={25}/>} onClick={()=>go('settings')}/>
     </div>
     <div className="rd-hero-foot">
      <button className="rd-chip entry" onClick={()=>go('races')}>{registeredHorse?<><small>出走登録済み</small><b>{registeredHorse.name}</b></>:<><small>{currentRace?'今週のレース':'次の開催'}</small><b>{currentRace?'出走登録':'レース日程'}</b></>}{registerTodo&&<i className="tile-badge" aria-hidden="true">!</i>}</button>
      {(showFirstRace||!advisor)&&<button className="rd-chip hint" data-coach={showFirstRace?'first-race':undefined} onClick={showFirstRace?openFirstRace:advice.action}>{showFirstRace?'最初のレースへ':advice.label}</button>}
     </div>
    </section>
    {advisor&&<TodoCard main={guide.main} more={guide.more} onMain={()=>runGuide(guide.main.go)} onMore={(step:GuideStep)=>runGuide(step.go)} onHelp={()=>go('guide')} notice={guideNotice} closeNotice={closeGuideNotice}/>}
    {card&&odds&&targetRace?<RaceTable entries={card.entries} game={state} odds={odds} pop={popularity(card.entries,odds)} name={currentName} sub={e=>jockeyName(e)+' '+styles[e.horse.style]} race={targetRace} going={goingFor(state.time,targetRace)} active="info"
      tabs={<BetTabs active="info" onInfo={()=>undefined} onType={i=>{openBet(targetRace);setTicketType(i);setSelected([]);}}/>}
      caption={<p className="rt-note">{targetRace.venue} · 第{targetRace.week}週 · {targetRace.surface}{targetRace.distance}m <GoingBadge going={goingFor(state.time,targetRace)}/>　<b>単勝〜三連単のタブから馬券へ</b></p>}/>:<section className="card"><p>今シーズンの開催は終了しました。</p></section>}
    {canTakeLoan(state)&&<section className="card loan-offer"><p>手元の資金が少なくなっています。1,000万円を無利子で借りられます。返済は獲得賞金の2割ずつです。</p><button className="button outline" onClick={borrow}>1,000万円を借りる（無利子）</button></section>}
    <section className="owned">
     <div className="section-head"><div><Warehouse size={22} className="shrink-0"/><h2>所有馬</h2><span className="count">{count} / {state.stableCap}頭</span></div><button onClick={()=>go('stable')}>厩舎を見る <ChevronRight size={15}/></button></div>
     <div className="horse-list">{state.horses.slice(0,4).map(horseRow)}</div>
    </section>
   </>}
   {view==='guide'&&<HowTo open={openHowTo} replay={startCoach}/>}
   {view==='gacha'&&<GachaShop game={state} activeCount={count} onDraw={draw} onClose={()=>go('home')}/>}
   {view==='stable'&&<>
    <div className="section-head"><div><Warehouse size={22}/><h1>厩舎</h1><span className={'count'+(count+(state.pregnancies??[]).length>state.stableCap?' over':'')}>{count} / {state.stableCap}頭</span></div><button onClick={()=>{setSilk(state.silks);go('silks');}}><Shirt size={16}/> 勝負服</button></div>
    <div className="segmented stable-tabs"><button className={stableTab==='own'?'active':''} onClick={()=>setStableTab('own')}>所有馬</button><button className={stableTab==='market'?'active':''} onClick={()=>setStableTab('market')}>セリ・ガチャ</button><button className={stableTab==='breed'?'active':''} onClick={()=>setStableTab('breed')}>配合</button><button className={stableTab==='archive'?'active':''} onClick={()=>setStableTab('archive')}>殿堂</button></div>
    {stableTab==='own'&&<div className="stable-tools"><label>並び替え <select value={stableSort} onChange={e=>setStableSort(e.target.value)}>{STABLE_SORTS.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label><button className="button outline stable-expand" disabled={state.stableCap>=MAX_STABLE_CAP} onClick={()=>{
     const cost=expansionPrice(state.stableCap);const next=expandedCap(state.stableCap);
     if(state.points-ridingFees<cost){notify('厩舎拡張に必要な所持金（'+formatYen(cost)+'）が足りません。');return;}
     if(window.confirm(formatYen(cost)+'で、厩舎を'+state.stableCap+'頭から'+next+'頭に拡張しますか？')){commit({...state,stableCap:next,points:state.points-cost});notify('厩舎を'+next+'頭に拡張しました。');}
    }}>{state.stableCap>=MAX_STABLE_CAP?'厩舎は最大（'+MAX_STABLE_CAP+'頭）':<>厩舎を拡張<small>{state.stableCap}→{expandedCap(state.stableCap)}頭 · {formatYen(expansionPrice(state.stableCap),true)}</small></>}</button></div>}
    {stableTab==='own'&&count+(state.pregnancies??[]).length>state.stableCap&&<p className="danger over-cap">厩舎の上限（{state.stableCap}頭）を超えています。売却するか厩舎を拡張するまで、新しい馬は迎えられません。</p>}
    {stableTab==='archive'?<section className="card"><h2>殿堂・過去の所属馬</h2>
     {state.horses.filter(h=>h.retired).map(h=><button key={h.id} className="market-row archive-row" onClick={()=>setHistoryHorse(h)}><strong>{h.name} <RankBadge horse={h}/></strong><small>{h.wins}勝 · 引退</small></button>)}
     {state.soldHorses.map(({horse:h,price,time})=><button key={h.id} className="market-row archive-row" onClick={()=>setHistoryHorse(h)}><strong>{h.name} <RankBadge horse={h}/></strong><small>売却 {formatYen(price)} · 第{year(time)}年</small></button>)}
     {!state.horses.some(h=>h.retired)&&!state.soldHorses.length&&<p className="muted">引退・売却した馬の成績をここで確認できます。</p>}
    </section>:stableTab==='breed'?<BreedPanel game={state} reserved={ridingFees} commit={commit} notify={notify}/>:stableTab==='market'?<><button className="shop-link" onClick={()=>go('gacha')}><Sparkles size={18}/>ガチャショップを開く（絵で選ぶ）<ChevronRight size={16}/></button><section className="card"><h2>セリ市場</h2><p className="muted">スピードと脚質を公開。出品馬は毎週入れ替わります。SSRはまれにしか出品されません。</p>{state.market.map(h=><div className="market-row" key={h.id}><div><strong>{h.name} <RankBadge horse={h}/></strong><small>{h.age}歳 {h.sex} · スピード {h.values[0]} · {styles[h.style]}</small></div><button className="button outline" onClick={()=>acquire(h,marketPrices[h.rarity])}>{amount(marketPrices[h.rarity])}円</button></div>)}{!state.market.length&&<p>今週のセリは完売しました。</p>}</section><section className="card"><h2>新馬ガチャ</h2><p className="muted">R 75% · SR 22% · SSR 3% · 10連はSR以上1頭確定。ガチャ産は同ランクのセリ馬より強め</p><div className="actions"><button className="button primary" onClick={()=>draw('horse',1)}><Sparkles size={17}/>1頭引く · 300万円</button><button className="button gold-button" onClick={()=>draw('horse',10)}>10連 · 2,700万円</button></div><button className="text-button" onClick={()=>go('gacha')}>ピックアップ・繁殖馬・アイテムのガチャはガチャショップへ <ChevronRight size={14}/></button></section></>:<div className="horse-list">{sortedHorses.map(horseRow)}{!sortedHorses.length&&<p className="muted">所有馬はいません。セリ・ガチャから新しい馬を迎えられます。</p>}</div>}
   </>}
   {view==='horse'&&<>
    <section className="horse-detail"><HorsePhoto horse={horse} detail/><div><Grade level={horse.level}/> <RankBadge horse={horse}/><h1>{horse.name}</h1><p>{ageLabel(horse)} {horse.sex} · {appearanceOf(horse).coat[0]} · {horse.wins}勝 {horse.retired?'· '+retiredLabel(horse):''}</p></div></section>
    <p className="muted">シーズン{year(state.time)}（{year(state.time)}年目） · 毎シーズン第1週に1歳{!isFoal(horse)&&!horse.retired?' · 次の加齢はあと'+weeksToNextAge(state.time)+'週':''}</p>
    <div className="actions"><button className="button outline" onClick={()=>setRename(horse.name)}><Pencil size={16}/>名前を変更</button><button className="button outline" onClick={()=>setHistoryHorse(horse)}><Trophy size={16}/>出走履歴・結果</button></div>
    {isFoal(horse)&&<section className="card"><h2><Sparkles size={19}/> 育成牧場で成長中</h2><p>デビューまであと <strong>{Math.max(0,(horse.foalUntil??0)-state.time)}週</strong>（{'第'+year(horse.foalUntil??0)+'年 第'+week(horse.foalUntil??0)+'週'}に入厩）。育成中は疲労・ケガなしで少しずつ能力が伸びます。</p></section>}
    <section className="card"><h2><Activity size={19}/> 能力値</h2><div className="stat stat-head" aria-hidden="true"><span/><span/><span>今</span><span>成長予想</span></div>{stats.map((s,i)=><div className="stat ranked" key={s}><b>{s}</b><Meter value={horse.values[i]} max={STAT_GAUGE}/><strong><StatRank value={horse.values[i]}/><span>{horse.values[i]}</span></strong><small className="stat-goal" title={'成長予想 '+horse.potential[i]}><StatRank value={horse.potential[i]} small/>{horse.potential[i]}</small></div>)}</section>
    <section className="card"><h2>適性</h2><div className="apt">{aptitudes.map((a,i)=><div key={a}>{a}<b>{'GFEDCBAS'[horse.apt[i]]}</b></div>)}</div></section>
    <section className="card"><h2>脚質とコンディション</h2><div className="apt"><div>脚質<b>{styles[horse.style]}</b></div><div>調子<b>{forms[horse.form]}</b></div><div>疲労<b>{horse.fatigue}%</b></div><div>ケガ<b>{horse.injury?'残り'+horse.injury+'週':horse.recovery?'ケガ明け':'異常なし'}</b></div></div></section>
    <div className="actions"><button className="button outline" onClick={()=>go('pedigree')}><GitBranch size={18}/>血統表</button><button className="button primary" disabled={horse.retired||isFoal(horse)} data-coach="train" onClick={()=>{go('training');if(coach===2)setCoach(3);}}><Zap size={18}/>トレーニング</button>{!horse.retired&&!isFoal(horse)&&<button className="button outline" disabled={Object.values(state.cards).some(c=>c.registered===horse.id&&c.tickets.length)} onClick={()=>{if(window.confirm(horse.name+'を引退させますか？'+(horse.sex==='牝'?'（繁殖牝馬になります）':horse.sex==='牡'?'（種牡馬になります）':''))){const cards=Object.fromEntries(Object.entries(state.cards).filter(([,c])=>c.registered!==horse.id));commit({...state,cards,horses:state.horses.map(h=>h.id===horse.id?{...h,retired:true}:h)});}}}>引退する</button>}{!horse.retired&&<button className="button outline" onClick={()=>setSale(horse)}>売却する</button>}</div>
   </>}
   {view==='training'&&<>
    <section className="card" id="training-plan"><h1>週のトレーニング計画</h1><label className="registration">対象馬 <RankBadge horse={horse}/><select value={horse.id} disabled={!!bulkPlan} onChange={e=>setHorseId(e.target.value)}>{state.horses.map(h=><option key={h.id} value={h.id}>{h.name} [{rarity[h.rarity]}]{h.retired?'（引退）':isFoal(h)?'（育成中）':''}</option>)}</select></label>
     {bulkPlan?<div className="card"><strong>全現役馬の週間メニュー</strong>
      <p>同じメニューを{trainingHorses.length}頭に上書きします。休養中の馬は回復後にこのメニューで調教します。</p>
      <div className="actions"><button className="button gold-button" disabled={!trainingHorses.length} onClick={applyBulkPlan}>全現役馬に適用</button><button className="button outline" onClick={()=>setBulkPlan(undefined)}>キャンセル</button></div>
     </div>:<button className="button outline" disabled={!trainingHorses.length} onClick={()=>setBulkPlan([...individualPlan])}>全現役馬のメニューを一括変更</button>}
     {!bulkPlan&&isFoal(horse)&&<p className="muted">育成牧場にいるため、メニューは組めません（週を進めると自動で成長します）。</p>}
     {!bulkPlan&&horse.injury>0&&<p className="danger">ケガのためあと{horse.injury}週間は休養します。</p>}
     <div className="days">{['月','火','水','木','金','土','日'].map((d,i)=><label key={d}>{d}<select aria-label={d+'曜日のメニュー'} disabled={!bulkPlan&&(!!horse.injury||horse.retired||isFoal(horse))} value={plan[i]} onChange={e=>{const updated=[...plan];updated[i]=Number(e.target.value);if(bulkPlan){setBulkPlan(updated);return;}commit({...state,plans:{...state.plans,[horse.id]:updated}});}}>{menus.map((m,n)=><option key={m.name} value={n}>{m.name}</option>)}</select></label>)}</div>
    </section>
    <BulkCare game={state} reserved={ridingFees} onPremium={bulkPremium} onFeed={bulkFeed}/>
    <section className="card" id="premium-training"><h2>有料調教</h2>
     <p className="muted">お金を払って、今週の調教に1回分を加えます。通常メニューより能力が大きく伸びますが、疲労とケガのリスクも増えます。週を進めると実施され、実施前なら取り消して全額返金できます。</p>
     {horse.retired||isFoal(horse)||horse.injury>0?<p className="muted">この馬は今週、有料調教を受けられません。</p>:<div className="premium-list">{premiumMenus.map((m,i)=>{
      const info=premiumInfo(m);const chosen=state.premium?.[horse.id]===i;
      const owned=state.premium?.[horse.id];const ownedByTicket=owned!==undefined&&!!state.premiumTicket?.includes(horse.id);
      const refund=owned===undefined||ownedByTicket?0:premiumMenus[owned].price;
      const tickets=state.items?.[ticketItem(i)]??0;
      const useTicket=!chosen&&tickets>0;
      const short=state.points+refund-ridingFees<m.price&&!chosen&&!useTicket;
      return <button key={m.name} className={'premium-option'+(useTicket||(chosen&&ownedByTicket)?' with-ticket':'')} aria-pressed={chosen} disabled={short} data-premium={i} onClick={()=>choosePremium(i,useTicket)}>
       <span className="row"><strong>{m.name}</strong><span className="price">{useTicket||(chosen&&ownedByTicket)?'調教券':info.price}</span></span>
       <span className="gains">{info.main}</span><small>{m.note}</small><small>{info.line}{chosen?(ownedByTicket?' · 調教券で予約済み（タップで取り消し・券は戻る）':' · 予約済み（タップで取り消し）'):useTicket?' · 調教券を使う（残り'+tickets+'枚・代金なし）':short?' · 所持金が足りません':''}</small></button>;
     })}</div>}
    </section>
    {!horse.retired&&!isFoal(horse)&&<section className="card" id="feed-items"><h2>エサ</h2>
     <p className="muted">与えるとすぐに効きます。エサはここで買えるほか、アイテムガチャでも出ます。</p>
     {!ITEMS.some(i=>i.kind==='feed'&&state.items?.[i.id])&&<p className="muted">いま持っているエサはありません。</p>}
     <div className="feed-list">{ITEMS.filter(i=>i.kind==='feed'&&state.items?.[i.id]).map(item=>{const block=feedBlock(state,item.id,horse);return <button key={item.id} className={'feed-option r'+item.rarity} disabled={!!block} onClick={()=>giveFeed(item.id)}>
      <span className="row"><strong>{item.name}を与える</strong><span className="price">×{state.items?.[item.id]}</span></span><small>{block||item.effect}{!block&&item.id==='royal'?' · 今シーズンあと'+(ROYAL_PER_SEASON-royalUsed(horse,state.time))+'回':''}</small></button>;})}</div>
     <FeedShop game={state} reserved={ridingFees} onBuy={purchaseFeed}/>
    </section>}
    <section className="card"><h2>メニューと能力変動</h2><div className="menu-grid">{menus.map(m=><div key={m.name}><strong>{m.name}</strong><small>{m.gain.map((v,i)=>v?stats[i]+' +'+v:'').filter(Boolean).join('、')||'疲労とケガの回復'}</small><small>疲労 {m.fatigue>0?'+':''}{m.fatigue} / 負傷リスク {m.risk===0?'なし':m.risk>.01?'中':'低'}</small></div>)}</div></section>
    {!bulkPlan&&<div className="board fatigue-board">週末の予想疲労 <strong>{horse.retired||isFoal(horse)?horse.fatigue:horse.injury?Math.max(0,horse.fatigue-40):fatigue}%</strong></div>}
    <div className="actions"><button className="button primary" data-coach="review" disabled={!!bulkPlan} onClick={()=>{setTrainingReviewed(state.time);writeDevice('training',state.time);go('home');if(coach===3)setCoach(4);}}>計画を確認した<ArrowRight size={17}/></button><button className="button outline" disabled={!!bulkPlan} onClick={()=>moveTime(true)}><SkipForward size={19}/>次のレースまでスキップ</button></div>
    <p className="muted">スキップ中は選択馬の計画を繰り返します。他の馬は2週目以降休養します。</p>
    {state.report.length>0&&<TrainingReport game={state}/>}
   </>}
   {view==='races'&&<>
    <div className="section-head"><div><Trophy size={22}/><h1>レース日程</h1></div><span className="count">シーズン{year(state.time)}（{year(state.time)}年目）</span></div>
    <div className="schedule-grid">{available(state).map(raceCard)}</div>
    {!available(state).length&&<section className="card"><p>今シーズンの開催は終了しました。</p><button className="button primary" onClick={()=>go('training')}>トレーニングへ</button></section>}
    {state.history.length>0&&<section className="card"><h2>レース結果履歴</h2>{state.history.map(r=><button className="history-row" key={r.key} onClick={()=>showResult(r)}><span>{r.race.title} <small>第{r.key.split('-')[0]}年 第{r.race.week}週</small></span><ChevronRight size={16}/></button>)}</section>}
   </>}
   {view==='bet'&&(targetRace&&card&&odds?<>
    <section className="card"><div className="schedule-title"><h1>{targetRace.title}</h1><Grade level={targetRace.level}/></div><p className="race-meta"><MapPin size={15}/>{targetRace.venue} · {targetRace.surface}{targetRace.distance}m · 第{targetRace.week}週 <GoingBadge going={goingFor(state.time,targetRace)}/></p><label className="registration">レース<select value={targetRace.title} onChange={e=>{setRaceChoice(available(state).find(r=>r.title===e.target.value));setSelected([]);}}>{available(state).map(r=><option key={r.title} value={r.title}>{r.title}{state.cards[raceKey(state.time,r)]?.registered?'　★自分の馬 出走':''}</option>)}</select></label>{(()=>{const mine=card?.entries.find(e=>e.owned);return mine?<OwnBand entry={mine} name={horseName(state,mine.horse.id,mine.horse.name)} jockey={jockeyOf(state.cards[raceKey(state.time,targetRace)]?.jockeyId).name} inline/>:null;})()}<PrizeList race={targetRace}/></section>
    <details className="card ticket-help" key={ticketType}><summary><CircleHelp size={17}/>{types[ticketType]}とは？</summary><p>{ticketHelp[ticketType]}</p></details>
    <RaceTable entries={card.entries} game={state} odds={odds} pop={popularity(card.entries,odds)} name={currentName} sub={e=>jockeyName(e)+' '+styles[e.horse.style]} race={targetRace} going={goingFor(state.time,targetRace)} picked={selected} active={ticketType}
     tabs={<BetTabs active={ticketType} onInfo={()=>go('home')} onType={i=>{setTicketType(i);setSelected([]);}}/>}
     caption={<><BetPlanner type={ticketType} mode={mode} setMode={m=>{setBetMode(m);setSelected([]);}} cols={cols} col={col} setCol={setCol} multi={multi} setMulti={setMulti} axisPos={axisPos} setAxisPos={setAxisPos} points={combos.length}/><p className="rt-note runners-note">{picks[ticketType]>=2?'':(ticketType===2?'枠を':ordered(ticketType)?'着順どおりに馬を':'馬を')+picks[ticketType]+'つ選択　'}<b>名前を長押しで詳細</b>{card.entries.some(e=>e.owned)&&<span className="own-note">「自分の馬」を含む馬券も買えます</span>}</p></>}
     wrap={(e,row)=><RunnerButton key={e.number} picked={mode==='normal'?selected.includes(e.number):cols[mode==='box'?0:col].includes(e.number)} details={()=>{setRunner(e);if(coach===9)setCoach(10);}} tag={mode==='normal'?undefined:tagFor(e.number)} select={()=>tapRunner(e.number)}>{row}</RunnerButton>}/>
    {card.tickets.length>0&&<PurchasedTickets tickets={card.tickets} title={presale?'購入済み馬券（前売り）':'購入済み馬券'}/>}
   </>:<section className="card"><h2>購入できるレースがありません</h2><button className="button primary" onClick={()=>go('training')}>次の週へ</button></section>)}
   {view==='watch'&&result&&<RaceThree key={result.key} result={result} showNumbers={showNumbers} balance={raceBalance} settledBalance={state.points} audioMode={raceAudioMode} initialSound={raceAudioDefault} onFinish={()=>{if(result.key.startsWith('cup:')){go('cup');return;}showResult(result);if(coach===12)setCoach(13);notify(locked?'レース結果が出ました。':'レース結果が出ました。次の週へ進めます。');}}/>}
   {view==='settings'&&<section className="card"><h1>設定</h1><button className="button outline" onClick={()=>go('guide')}><CircleHelp size={17}/>遊び方を見る</button><label className="setting-row"><span><strong>調教師のアドバイス</strong><small>ホームの「今やること」と、画面下の案内を表示します。</small></span><input type="checkbox" checked={advisor} onChange={event=>{setAdvisor(event.target.checked);writeDevice('advisor',event.target.checked);}}/></label><label className="setting-row"><span><strong>ホームのパドック映像</strong><small>次のレースのパドックを動画で流します。オフにすると静止画になります。</small></span><input type="checkbox" checked={paddockFx} onChange={event=>{setPaddockFx(event.target.checked);writeDevice('paddockFx',event.target.checked);}}/></label><label className="setting-row"><span><strong>調教の演出を表示</strong><small>週を進めたとき、調教の様子と能力の伸びを見せます。</small></span><input type="checkbox" checked={trainingFx} onChange={event=>{setTrainingFx(event.target.checked);writeDevice('trainingFx',event.target.checked);}}/></label><label className="setting-row"><span><strong>馬の頭上に馬番を表示</strong><small>3Dレース中継の表示設定です。</small></span><input type="checkbox" checked={showNumbers} onChange={event=>{setShowNumbers(event.target.checked);writeDevice('raceHorseNumbers',event.target.checked);}}/></label><label className="setting-row"><span><strong>観戦開始時にレース音声をオン</strong><small>初期設定はオフです。</small></span>
    <input type="checkbox" checked={raceAudioDefault} onChange={event=>{setRaceAudioDefault(event.target.checked);writeDevice('raceAudioDefault',event.target.checked);}}/></label>
   <label className="setting-row"><span><strong>レース音声の種類</strong><small>観戦画面で音声をオンにしたときの内容</small></span>
    <select value={raceAudioMode} onChange={event=>{const mode=event.target.value as RaceAudioMode;setRaceAudioMode(mode);writeDevice('raceAudioMode',mode);}}>
     <option value="both">実況と場内音</option><option value="voice">実況だけ</option><option value="ambient">場内音だけ</option>
    </select></label><button className="button outline" onClick={startCoach}>チュートリアルをもう一度見る</button><button className="button outline" onClick={()=>go('credits')}>クレジット</button></section>}
   {view==='settings'&&<section className="card"><h2>アカウント</h2>{accountForm}
    {onlineConfigured&&<><h3>セーブ</h3><p className="muted">遊ぶたびに自動で、この端末とクラウドに保存されます。</p><h3>引き継ぎコード（使わなくても大丈夫）</h3><p className="muted">別のブラウザーやスマホで同じセーブを開きたいときだけ使います。コードは自分だけで保管してください。</p>
     {transfer?<><textarea className="transfer-code" aria-label="発行済みの引き継ぎコード" readOnly value={transfer} onFocus={e=>e.target.select()}/><button className="button outline" onClick={()=>void navigator.clipboard?.writeText(transfer).then(()=>notify('コピーしました。'),()=>notify('コードを選択してコピーしてください。'))}>コピー</button></>:<button className="button outline" disabled={busy||!online} onClick={()=>void act(async()=>{setTransfer(await issueTransferCode(state));})}>引き継ぎコードを発行</button>}
     {restoring?restoreForm:<button className="button outline" onClick={()=>setRestoring(true)}>別のセーブを引き継ぐ</button>}</>}
    {accountError&&<p className="danger" role="alert">{accountError}</p>}</section>}
   {view==='credits'&&<ModelCredits/>}
   {view==='inbox'&&<section className="card"><div className="schedule-title"><h1>通知</h1>{unread>0&&<button className="text-button" onClick={()=>inbox.markRead()}>すべて既読にする</button>}</div>
    {inbox.items.length===0&&<p className="muted">まだ通知はありません。</p>}
    {inbox.items.map(item=><button className={'inbox-item'+(item.read?'':' unread')} key={item.id} onClick={()=>openAlert(item)}><span><strong>{item.title}</strong><small>{item.detail}</small></span><ChevronRight size={17}/></button>)}
   </section>}
   {view==='result'&&result&&<>
    <section className="card"><div className="schedule-title"><h1>{result.race.title}</h1><Grade level={result.race.level}/></div>{result.model===2&&<p className="race-meta">{result.race.venue} · {result.race.surface}{result.race.distance}m <GoingBadge going={result.going??0}/></p>}<PrizeList race={result.race}/><h2>着順</h2><div className="finish-columns"><span>タイム</span><span>着差</span></div>{result.order.map((e,i)=><div key={e.number} className="result-row finish-row"><b>{i+1}着</b>{marker(e.number)}<strong>{currentName(e)}<small className="finish-jockey">{jockeyName(e)}</small></strong><time>{formatTime(result.times[i]??0)}</time><small aria-label={result.margins[i]?'着差 '+result.margins[i]:undefined}>{result.margins[i]||'—'}</small></div>)}</section>
    <ResultMoney result={result}/>
    <div className="actions"><button className="button primary" onClick={()=>go('training')}>トレーニングへ</button><button className="button outline" onClick={()=>go('races')}>レース一覧</button></div>
   </>}
   {view==='silks'&&silk&&<>
    <div className="silk-preview"><Silk silk={silk}/></div>
    <section className="card"><h2>胴の柄</h2><div className="pattern-grid">{patterns.map((p,i)=><button key={p} className={silk.pattern===i?'active':''} aria-pressed={silk.pattern===i} onClick={()=>setSilk({...silk,pattern:i})}><Silk silk={{...silk,pattern:i}}/>{p}</button>)}</div></section>
    {([['body','胴の色'],['sleeve','袖の色'],['cap','帽子の色']] as const).map(([key,label])=><section className="card" key={key}><h2>{label}</h2><div className="swatches">{colors.map((color,i)=><button key={color} aria-pressed={silk[key]===color} onClick={()=>setSilk({...silk,[key]:color})}><span className={silk[key]===color?'chosen':''} style={{backgroundColor:color}}/>{colorNames[i]}</button>)}</div></section>)}
    <button className="button primary" onClick={()=>{commit({...state,silks:silk});notify('勝負服を保存しました。');}}><Shirt size={17}/>保存する</button>
   </>}
   {view==='rank'&&<>
    <div className="section-head"><div><BarChart3 size={22}/><h1>ランキング</h1></div><button onClick={()=>go('league')}><Users size={16}/> {online?.league?'リーグ':'友だちと対戦'}</button></div>
    <RankingView game={state} online={online} friends={friends} openLeague={()=>go('league')}/>
   </>}
   {view==='pedigree'&&<PedigreeView horse={horse} game={state}/>}
   {view==='league'&&onlineConfigured&&<CupBanner entered={online?.profile?cupEntered[cupRaceAt(serverNow())]??null:null} open={()=>go('cup')}/>}
   {view==='cup'&&<OwnersCup game={state} configured={onlineConfigured} userId={online?.profile.userId} results={cupResults} latest={cupLatest} notify={notify} openSettings={()=>go('settings')}
    onEntered={(raceAt,name)=>{if(!online?.profile)return;const key='cup-entered:'+online.profile.userId;const next={...readDevice<Record<string,string>>(key,{})};if(name)next[raceAt]=name;else delete next[raceAt];writeDevice(key,next);setCupEntered(next);}}
    onDeadline={()=>{if(online?.profile)window.setTimeout(()=>void syncCup(online.profile,undefined,true),6000);}}
    onWatch={replay=>{setRaceBalance(state.points);setResult(replay);go('watch');}}/>}
   {view==='league'&&<LeagueView game={state} configured={onlineConfigured} online={online} friends={friends} feed={feed} busy={busy}
    onRefresh={()=>{if(online)void act(()=>syncLeague(online.profile));}}/>}
  </main>
  {gacha&&<Gacha horses={gacha.horses} title={gacha.title??(gacha.kind==='breeder'?'繁殖馬ガチャ':'新馬ガチャ')} breeder={gacha.kind==='breeder'} sale={gacha.kind==='breeder'?undefined:{price:h=>{const own=state.horses.find(v=>v.id===h.id);return own?saleQuote(state,own).price:null;},sell:ids=>{const current=gameRef.current??state;const {game:updated,total,sold}=sellHorses(current,ids);if(!sold.length)return;commit(updated);notify(sold.length+'頭を'+formatYen(total)+'で売却しました。');},over:Math.max(0,activeCount(state)+(state.pregnancies??[]).length-state.stableCap)}} onClose={()=>{gachaPending.current=false;const kind=gacha.kind;setGacha(undefined);setStableTab(kind==='breeder'?'breed':'own');if(kind==='breeder')go('stable');window.scrollTo(0,0);}}/>}
  {betPrompt&&(()=>{const r=betPrompt.race;const name=horseName(state,state.cards[raceKey(state.time,r)]?.registered??'','自分の馬');return <Sheet title={betPrompt.mode==='start'?'発走前に馬券を買いますか？':'今週は自分の馬が出走します'} close={()=>setBetPrompt(undefined)}>
   <p>{name}が{r.title}に出走します。{betPrompt.mode==='advance'?'このまま次の週へ進むと、このレースには出走しません。':''}自分の馬を含む馬券も、全券種で買えます。</p>
   <div className="actions"><button className="button gold-button" onClick={()=>{setBetPrompt(undefined);openOwnBet(r);}}><TicketIcon size={17}/>出馬表・馬券へ</button>
    {betPrompt.mode==='start'?<button className="button outline" onClick={()=>{setBetPrompt(undefined);start(r,true);}}><Flag size={17}/>馬券を買わずに発走</button>
     :<button className="button outline" onClick={()=>{setBetPrompt(undefined);moveTime(false,true);}}>出走せずに次の週へ</button>}</div>
  </Sheet>;})()}
  {itemResult&&<Sheet title={'アイテムガチャ：'+itemResult.length+'個'} close={()=>setItemResult(undefined)}>
   <ul className="item-result">{itemResult.map((item,i)=><li key={i} className={'r'+item.rarity}><b>{rarity[item.rarity]}</b><span><strong>{item.name}</strong><small>{item.effect}</small></span></li>)}</ul>
   <p className="muted">エサは厩舎の馬の「調教」画面で与えられます（お金でも買えます）。調教券は有料調教を選ぶときに使えます。</p>
  </Sheet>}
  {historyHorse&&<HorseRaceHistory horse={historyHorse} game={state} close={()=>setHistoryHorse(undefined)} open={r=>{
   setHistoryHorse(undefined);showResult(r,view==='horse'?'horse':'stable');
  }}/>}
  {sale&&(()=>{const quote=saleQuote(state,sale);return <Sheet title={sale.name+'の売却'} close={()=>setSale(undefined)}>
   <p>売却額 <strong>{formatYen(quote.price)}</strong></p><ul>{quote.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul>
   <p>売却後は厩舎から外れ、成績は殿堂から確認できます。</p>
   <button className="button primary" onClick={()=>{
    try{commit(sellHorse(gameRef.current??state,sale.id));setSale(undefined);setStableTab('own');go('stable');notify(formatYen(quote.price)+'で売却しました。');}
    catch(e){setSale(undefined);notify(friendlyError(e,'売却できませんでした。'));}
   }}>売却を確定</button>
  </Sheet>;})()}
  {rename!==undefined&&<Sheet title="名前を変更" close={()=>setRename(undefined)}>
   <form onSubmit={e=>{e.preventDefault();if(nameProblem(rename,horse,state))return;
    const updated={...state,horses:state.horses.map(h=>h.id===horse.id?{...h,name:rename.trim(), customName:true}:h),cards:Object.fromEntries(Object.entries(state.cards).map(([k,c])=>[k,{...c,entries:c.entries.map(e=>e.owned&&e.horse.id===horse.id?{...e,horse:{...e.horse,name:rename.trim(), customName:true}}:e)}]))};
    commit(updated);if(online?.league)void publishNow(updated).catch(()=>notify('リーグに名前を同期できませんでした。'));setRename(undefined);
   }}><label className="registration">馬名<input value={rename} onChange={e=>setRename(e.target.value)} autoFocus/></label>
    <p role="status" className="danger">{nameProblem(rename,horse,state)}</p><button className="button primary" disabled={!!nameProblem(rename,horse,state)}>保存する</button></form>
  </Sheet>}
  {registration&&<Sheet title={registration.race.title+'の出走登録'} close={()=>setRegistration(undefined)}>
   <EntryInfo race={registration.race}/>
   <h3>出走馬</h3><div className="choice-grid">{state.horses.filter(h=>eligible(h,registration.race)).map(h=><button key={h.id} className="button outline" aria-pressed={h.id===registration.horseId} onClick={()=>setRegistration({...registration,horseId:h.id})}>{h.name} <RankBadge horse={h}/></button>)}</div>
   <section className="registration-forecast" aria-label="登録前の予想" aria-live="polite">
    <dl><div><dt>予想勝率</dt><dd>{forecast?forecast.winPct.toFixed(1)+'%':'—'}</dd></div>
    <div><dt>単勝の参考オッズ</dt><dd>{forecast?forecast.odds.toFixed(1)+'倍':'—'}</dd></div></dl>
    <p>{forecast?'能力・適性・馬場・調子・騎手から計算した目安です（オッズと同じ計算）。':'出走馬を選ぶと予想を表示します。'} 出走馬や投票でオッズは変わります。</p>
   </section>
   <h3>ジョッキー</h3><div className="choice-grid">{jockeys.map(j=>{const locked=jockeyLock(state,j.id);return <button key={j.id} data-coach={j.id==='sugawara'?'jockey':undefined} className="jockey-card" disabled={!!locked} aria-pressed={registration.jockeyId===j.id} onClick={()=>{setRegistration({...registration,jockeyId:j.id});if(coach===7)setCoach(6);}}>
    <strong>{j.name}</strong><small>{j.style===null?'補正なし':styles[j.style]+' · 出足+'+j.start+' 位置+'+j.position+' 末脚+'+j.spurt}</small><small>騎乗料 {formatYen(j.fee)}{locked?' · 🔒 '+locked:''}</small></button>;})}</div>
   <p className="muted">登録料 {registrationFee(registration.race)?formatYen(registrationFee(registration.race))+'（登録時）':'無料'} · 騎乗料 {formatYen(jockeyOf(registration.jockeyId).fee)}（出走時）</p>
   <button className="button primary" data-coach="confirm" onClick={()=>register(registration.race,registration.horseId,registration.jockeyId)}>登録を確定</button>
  </Sheet>}
  {runner&&targetRace&&<RunnerSheet entry={runner} race={targetRace} game={state} close={()=>setRunner(undefined)}/>}
  {tip&&!scene&&<Coach tip={tip} skip={closeTutorial}/>}
  {welcome&&<Welcome done={finishWelcome}/>}
  {scene&&<TrainingScene logs={scene.logs} horses={state.horses} focusId={scene.focusId} onClose={()=>setScene(undefined)}/>}
  {notice&&<div className="toast" role="status">{notice}</div>}
  <div className="dock">
   {advisorVisible&&!showTicketDock&&<aside className="advisor">
    <AdvisorPortrait/><div><small>調教師アドバイザー</small><p>{advisorAction.title}</p></div>
    <button className="advisor-link" onClick={advisorAction.action}>{advisorAction.label}<ArrowRight size={13}/></button>
   </aside>}
   {showTicketDock&&targetRace?<section id="ticket-order" className="ticket-dock" aria-label="馬券の購入内容">
    <div className="ticket-summary"><strong>{types[ticketType]}{mode!=='normal'&&<small className="ticket-mode">{modeLabel[mode]}{betPlan.multi?' マルチ':''}</small>}</strong><span className="ticket-picks">
     <PlanPicks type={ticketType} mode={mode} cols={cols} selected={selected}/>
    </span>{estimate>0&&<span className={'ticket-estimate'+(estimateMax>estimate+0.05?' range':'')}>参考 {oddsText(estimate)}{estimateMax>estimate+0.05?'〜'+oddsText(estimateMax):''}倍</span>}</div>
    {canSell?<>{presale&&<p className="presale-note"><b>前売り</b>第{targetRace.week}週の発走時に精算します。払戻は確定オッズで計算します（今の倍率は参考）。</p>}<label className="stake-label">{mode==='normal'?'購入金額':'1点あたり'} <span><input inputMode="numeric" value={stakeText?amount(stake):''} onChange={e=>{
     const value=e.target.value.normalize('NFKC').replaceAll(',','');if(/^\d{0,16}$/.test(value))setStakeText(value);
    }}/><span>円</span></span></label>
    <div className="stake-chips">{[1000,10000,100000].map(n=><button type="button" className="chip" key={n} onClick={()=>setStake(stake+n)}>+{amount(n)}</button>)}
     <button type="button" className="chip" onClick={()=>setStake(Math.floor(betFunds/100)*100)}>全額</button><button type="button" className="chip" onClick={()=>setStakeText('')}>クリア</button>
    </div>
    <p className={stakeError?'danger ticket-status':'ticket-status'} role="status">{stakeError||betCheck.error||(!completePick?pickHint:mode==='normal'?'購入後も買い足せます。':<><b>{combos.length}点</b> × {amount(stake)}円 = <b><Yen value={betCheck.total}/></b></>)}</p>
    <div className="ticket-actions"><button className={'button '+(completePick?'gold-button':'outline')} disabled={!canBuy} onClick={buy}><TicketIcon size={17}/>馬券を買う</button>
     {canRace?<button className={'button '+(completePick?'outline':'gold-button')} data-coach="start-race" onClick={()=>start(targetRace,true)}><Flag size={17}/>レースを見る</button>
      :<button className="button outline" data-coach="week" onClick={()=>moveTime(false)}>次の週へ進む</button>}</div></>:<div className="ticket-actions"><span>第{targetRace.week}週に発売</span><button className="button gold-button" data-coach="week" onClick={()=>moveTime(false)}>次の週へ進む</button></div>}
   </section>:<>
   <div className="bar">
    <Silhouette tone={{r:40,g:120,b:66,a:0.2}} className="bar-sil"/>
    <div className="points"><small>所持金</small><strong title={formatYen(state.points)}>{formatYen(state.points,true)}</strong>{(state.debt??0)>0&&<small className="debt">借入 {formatYen(state.debt!,true)}</small>}</div>
    <button className="bar-buy" disabled={view==='watch'} onClick={()=>{if(view==='bet'&&targetRace&&(!currentRace||canSell)){document.getElementById('ticket-order')?.scrollIntoView({block:'start'});return;}if(currentRace)openBet(currentRace);else{setRaceChoice(undefined);go('bet');}}}><span className="coin" aria-hidden="true"><Coins size={22}/></span><span className="bar-text"><strong>馬券を買う</strong><small>{view==='watch'?'現在レース中':view==='bet'&&canSell?'購入額を入力':currentRace?'今週発売中':presaleWeek?'前売り発売中':'開催週に発売'}</small></span><Plus size={18} strokeWidth={3}/></button>
    <button className="bar-next" data-coach="week" disabled={view==='watch'} onClick={()=>{if(locked){setRaceChoice(locked);go('races');notify('購入済みの馬券があります。先にレースを開催しましょう。');return;}moveTime(false);}}><Silhouette tone={{r:255,g:255,b:255,a:0.22}} className="next-sil"/><span className="bar-text"><strong>次の週へ</strong><small>{view==='watch'?'結果を確認してから':locked?'先に馬券を精算':'調教して1週進む'}</small></span><ArrowRight size={20} strokeWidth={3}/></button>
   </div>
   </>}
   <nav className="bottom" aria-label="メインナビゲーション"><div>{tabs.map(([key,label,Icon])=><button key={key} data-coach-nav={key} className={activeTab===key?'current':''} aria-current={activeTab===key?'page':undefined} onClick={()=>{if(key==='training'){const first=state.horses.find(h=>!h.retired&&!isFoal(h));if(first)openHorse(first,'training');else{setStableTab('own');go('stable');notify('調教できる現役馬がいません。');}return;}if(key==='stable')setStableTab('own');if(key==='bet')setRaceChoice(currentRace);go(key);}}><Icon size={20} strokeWidth={2}/><span>{label}</span></button>)}</div></nav>
  </div>
 </div>;
}
