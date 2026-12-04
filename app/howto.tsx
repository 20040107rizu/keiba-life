'use client';
// 遊び方（いつでも開ける案内）・はじめての人向けの短い紹介・ホームの「今やること」カード（v16.32）
import { useState } from 'react';
import { ArrowRight, BookOpen, ChevronRight, CircleHelp, Coins, Flag, Sparkles, Ticket, X, Zap } from 'lucide-react';
import type { GuideStep } from '../lib/guide';

export type HowToGo = 'home' | 'stable' | 'market' | 'breed' | 'training' | 'gacha' | 'races' | 'bet' | 'rank' | 'league' | 'cup' | 'inbox' | 'settings';
type Row = { name: string; text: string; go?: HowToGo };

const flow: (Row & { n: number })[] = [
 { n: 1, name: '調教', text: '馬ごとに、曜日ごとの調教メニューを決めます。「次の週へ」で実施されて、能力が伸びます。疲れがたまったら休養も大事です。', go: 'training' },
 { n: 2, name: '出走登録', text: 'レースの開催週になったら、愛馬を出走登録します。馬と騎手を選ぶだけ。登録しなくても、レースは観戦できます。', go: 'races' },
 { n: 3, name: '馬券', text: '予想して馬券を買うと、当たればお金が増えます。買わなくても遊べます。', go: 'bet' },
 { n: 4, name: 'レース観戦', text: 'レースを開始すると中継が流れ、ゴール後に着順・賞金・馬券の払戻が出ます。' },
 { n: 5, name: '次の週へ', text: '画面下の「次の週へ」で1週進みます。ホームの「スキップ」は、次のレース開催週まで一気に進みます。' },
];
const tabsHelp: Row[] = [
 { name: 'ホーム', text: '今週のレースの出馬表と、「今やること」が見られます。', go: 'home' },
 { name: '厩舎', text: '持ち馬の一覧。馬を選ぶと能力や適性が見られて、売却もできます。セリ・ガチャ、配合、引退馬の殿堂もここです。', go: 'stable' },
 { name: '調教', text: '馬ごとの調教メニューを決めます。エサや調教券もここで使います。', go: 'training' },
 { name: 'ガチャ', text: '新しい馬や、エサ・調教券を引けます。ピックアップは4週ごとに入れ替わります。', go: 'gacha' },
 { name: 'レース', text: 'レースの日程と、出走登録、レース開始。', go: 'races' },
 { name: '馬券', text: '今週（または次に開催される週）のレースの馬券を買います。', go: 'bet' },
 { name: 'ランキング', text: '賞金・G1勝利数・最強馬などで、自分や友だちの成績を比べます。', go: 'rank' },
];
const homeHelp: Row[] = [
 { name: '通知', text: 'レース結果やリーグのできごと、お知らせが届きます。赤い印は未読です。', go: 'inbox' },
 { name: '戦績', text: 'ランキングを開きます。自分の成績もここで見られます。', go: 'rank' },
 { name: '厩舎', text: '持ち馬の一覧です。ケガをした馬がいると印が出ます。', go: 'stable' },
 { name: '調教', text: '調教メニューを決める画面です。', go: 'training' },
 { name: '配合', text: '引退した馬から種付けをして、仔馬を誕生させます。時間がかかります。', go: 'breed' },
 { name: 'ガチャ', text: '新しい馬・エサ・調教券を引きます。', go: 'gacha' },
 { name: 'セリ', text: '毎週入れ替わる3頭を、お金で買えます。新しい馬が並ぶと印が出ます。', go: 'market' },
 { name: 'リーグ', text: '友だちと遊ぶ画面。友だちの馬があなたのレースに出走し、オーナーズカップにも出られます。', go: 'league' },
 { name: 'メニュー', text: '設定・名前・引き継ぎコード・遊び方など。', go: 'settings' },
 { name: '所持金・馬券を買う・次の週へ', text: '画面下の3つのボタン。所持金は常に見られ、そのまま馬券や次の週へ進めます。' },
];
const moneyHelp: Row[] = [
 { name: '入るお金', text: 'レースの賞金、馬券の払戻、自分の馬が1回走るごとの出走手当（40万円）、毎週のオーナー手当（50万円）。' },
 { name: '出ていくお金', text: '馬1頭あたり毎週5万円の預託料、騎手の騎乗料、レースの登録料、馬券・ガチャ・セリの購入。' },
 { name: '足りなくなったら', text: '所持金が100万円未満になると、1,000万円を無利子で借りられます（賞金の2割ずつ自動で返済）。馬を売ってお金にもできます。' },
];
const growHelp: Row[] = [
 { name: 'ガチャ', text: '新馬ガチャは1回300万円、10回なら必ずSR以上が1頭出ます。ピックアップは特定の名馬が出やすいガチャです。', go: 'gacha' },
 { name: 'セリ', text: '毎週3頭だけ並びます。ランク（R・SR・SSR）が高いほど高価です。', go: 'market' },
 { name: '配合', text: '引退した馬から種付けをして、仔馬を誕生させます。誕生までと育成に時間がかかります。', go: 'breed' },
 { name: '厩舎の広さ', text: '最初は50頭まで。「厩舎を拡張」で10頭ずつ（最大100頭）増やせます。', go: 'stable' },
];
const friendHelp: Row[] = [
 { name: 'リーグ', text: 'レースを3回走って5週たつと参加できます。友だちの馬が5着以内に入ると、賞金が持ち主に届きます。', go: 'league' },
 { name: 'オーナーズカップ', text: '毎週月曜0:00に発走。登録した馬だけで走ります。コースは毎週変わり、全員同じ結果になります。', go: 'cup' },
 { name: '引き継ぎコード', text: '別のスマホやブラウザーで同じセーブを開きたいときだけ使います。メニューから発行できます。', go: 'settings' },
];
const troubleHelp: Row[] = [
 { name: '馬を出走登録できない', text: 'ケガ・疲労90%以上・クラスの条件が合わないと登録できません。レースの「出走条件」を見て、別の馬か別のレースを選びましょう。', go: 'races' },
 { name: '馬が疲れている', text: '調教メニューを「休養」にするか、エサを与えます。疲れたまま走ると、結果にも影響します。', go: 'training' },
 { name: '強いはずなのに勝てない', text: '距離・芝かダートの適性、馬場状態、調子や疲労で強さが変わります。出馬表の適性の表示を見ましょう。', go: 'races' },
 { name: '馬券で負けが続く', text: '馬券は買わなくても進められます。レース画面の予想勝率とオッズを目安に、少ない金額から。', go: 'bet' },
];

function Rows({ rows, open }: { rows: Row[]; open: (go: HowToGo) => void }) {
 return <div className="howto-rows">{rows.map(r => r.go
  ? <button key={r.name} className="howto-row" onClick={() => open(r.go!)}><b>{r.name}</b><span>{r.text}</span><ChevronRight size={16} aria-hidden="true"/></button>
  : <div key={r.name} className="howto-row plain"><b>{r.name}</b><span>{r.text}</span></div>)}</div>;
}

/** 遊び方ページ。各行を押すと、その画面を開く */
export function HowTo({ open, replay }: { open: (go: HowToGo) => void; replay: () => void }) {
 return <>
  <section className="card howto-top">
   <p className="howto-lead"><BookOpen size={20} aria-hidden="true"/><span>馬を育てて、レースに出して、馬券も楽しむゲームです。迷ったらホームの「今やること」を見てください。</span></p>
   <h2>1週間の流れ</h2>
   <ol className="howto-flow">{flow.map(s => <li key={s.n}>
    {s.go ? <button className="howto-row" onClick={() => open(s.go!)}><i>{s.n}</i><b>{s.name}</b><span>{s.text}</span><ChevronRight size={16} aria-hidden="true"/></button>
     : <div className="howto-row plain"><i>{s.n}</i><b>{s.name}</b><span>{s.text}</span></div>}</li>)}</ol>
  </section>
  {([['画面下のタブ', tabsHelp, true], ['ホームのボタン', homeHelp, false], ['お金のこと', moneyHelp, false], ['馬を増やす', growHelp, false], ['友だちと遊ぶ', friendHelp, false], ['困ったとき', troubleHelp, false]] as [string, Row[], boolean][]).map(([title, rows, on]) =>
   <details key={title} className="card howto-section" open={on}><summary>{title}</summary><Rows rows={rows} open={open}/></details>)}
  <section className="card howto-end"><button className="button outline" onClick={replay}><CircleHelp size={17}/>はじめの案内をもう一度見る</button></section>
 </>;
}

/** はじめて遊ぶ人への短い紹介（4枚・スキップできる・一度だけ） */
const pages = [
 { icon: <Flag size={30}/>, title: '競走馬のオーナーになろう', lines: ['馬を育てて、レースに出して、馬券も楽しむゲームです。', '難しいことは覚えなくて大丈夫。画面が次にやることを教えます。'] },
 { icon: <Zap size={30}/>, title: '1週間の流れ', lines: ['①調教して馬を育てる', '②レースに出走登録する', '③馬券を買う（買わなくてもOK）', '④レースを観戦する', '⑤「次の週へ」で1週進める'] },
 { icon: <Coins size={30}/>, title: 'お金と馬', lines: ['賞金や馬券の払戻、毎週のオーナー手当でお金が増えます。', 'お金でガチャやセリから、新しい馬を迎えられます。', 'お金が足りなくなっても、無利子で借りられるので安心です。'] },
 { icon: <Sparkles size={30}/>, title: '迷ったら', lines: ['ホームの「今やること」に、次の一手が出ます。', 'わからないボタンは、いつでも「遊び方」で調べられます。', 'まずは、愛馬を見に行きましょう！'] },
];
export function Welcome({ done }: { done: () => void }) {
 const [i, setI] = useState(0);
 const p = pages[i], last = i === pages.length - 1;
 return <div className="welcome" role="dialog" aria-modal="true" aria-label="はじめての案内">
  <div className="welcome-card">
   <button className="welcome-skip" onClick={done}>スキップ</button>
   <div className="welcome-icon" aria-hidden="true">{p.icon}</div>
   <h2>{p.title}</h2>
   <ul>{p.lines.map(l => <li key={l}>{l}</li>)}</ul>
   <div className="welcome-dots" aria-hidden="true">{pages.map((_, k) => <i key={k} className={k === i ? 'on' : ''}/>)}</div>
   <div className="welcome-actions">
    {i > 0 && <button className="button outline" onClick={() => setI(i - 1)}>戻る</button>}
    <button className="button primary" onClick={() => (last ? done() : setI(i + 1))}>{last ? 'はじめる' : '次へ'}{!last && <ArrowRight size={16}/>}</button>
   </div>
  </div>
 </div>;
}

/** ホームの「今やること」カード */
export function TodoCard({ main, more, onMain, onMore, onHelp, notice, closeNotice }: {
 main: GuideStep; more: GuideStep[]; onMain: () => void; onMore: (s: GuideStep) => void; onHelp: () => void;
 /** 既存プレイヤーに一度だけ出す「遊び方ができました」 */
 notice: boolean; closeNotice: () => void;
}) {
 return <section className="card todo-card" aria-label="今やること">
  {notice && <div className="todo-notice" role="status"><span>「遊び方」ページができました。ボタンの意味もここでわかります。</span><button onClick={onHelp}>見る</button><button className="todo-x" aria-label="閉じる" onClick={closeNotice}><X size={15}/></button></div>}
  <div className="todo-head"><small><Ticket size={13} aria-hidden="true"/>今やること</small><button className="todo-help" onClick={onHelp}><CircleHelp size={15}/>遊び方</button></div>
  <p className="todo-title">{main.title}</p>
  <p className="todo-detail">{main.detail}</p>
  <button className="button primary todo-go" onClick={onMain}>{main.label}<ArrowRight size={16}/></button>
  {more.length > 0 && <div className="todo-more"><small>ほかにできること</small>{more.map(s => <button key={s.id} className="todo-chip" onClick={() => onMore(s)}><span>{s.title}</span><b>{s.label}<ChevronRight size={13} aria-hidden="true"/></b></button>)}</div>}
 </section>;
}
