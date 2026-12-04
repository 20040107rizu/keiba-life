// lib/guide.ts
// 「今やること」の案内（v16.32）。いまのゲームの状態から、次にやるとよいことを1つ（main）と、ほかにできること（more）を選ぶ。
// 画面から独立した純粋な関数。セーブには何も書かない（案内の進み具合は端末の設定 keiba-ui:* に別保存）。
import { gachaPrice } from './economy';

/** 案内のボタンが開く先（画面側で実際の動きに対応づける） */
export type GuideGo = 'gacha' | 'market' | 'stable' | 'training' | 'races' | 'bet' | 'watch' | 'week' | 'cup' | 'loan';
export type GuideStep = { id: string; title: string; detail: string; label: string; go: GuideGo };
export type GuideInput = {
  /** 今週の流れ：0=調教の確認 1=出走登録 2=馬券（登録済み・未購入） 3=観戦（馬券購入済み） 4=次の週へ */
  phase: 0 | 1 | 2 | 3 | 4;
  raceTitle: string;
  /** レースに出せる状態の現役馬の頭数（引退・仔馬は除く） */
  activeHorses: number;
  funds: number;
  canLoan: boolean;
  stableRoom: boolean;
  injured?: { name: string; weeks: number };
  tired?: { name: string; fatigue: number };
  marketNew: boolean;
  cupTodo: boolean;
};

export function guideSteps(i: GuideInput): { main: GuideStep; more: GuideStep[] } {
  const race = i.raceTitle || '今週のレース';
  let main: GuideStep;
  if (i.activeHorses === 0) {
    main = i.funds >= gachaPrice(1)
      ? { id: 'no-horse', title: '馬を迎えよう', detail: '走れる馬がいません。ガチャかセリで、愛馬を迎えましょう。', label: 'ガチャへ', go: 'gacha' }
      : i.canLoan
        ? { id: 'loan', title: 'まずは資金を借りよう', detail: 'お金が足りません。1,000万円を無利子で借りて、馬を迎えられます（返済は賞金の2割ずつ）。', label: '借りる', go: 'loan' }
        : { id: 'wait', title: '次の週へ進もう', detail: '週ごとにオーナー手当が入ります。お金が少ないと、預かり馬が来ることもあります。', label: '次の週へ進む', go: 'week' };
  } else {
    main = [
      { id: 'train', title: 'トレーニングを確認しよう', detail: '馬ごとに曜日ごとの調教を決めます。調教は「次の週へ」で実施されて、能力が伸びます。', label: 'トレーニングへ', go: 'training' as GuideGo },
      { id: 'register', title: '出走する馬を決めよう', detail: race + 'に愛馬を登録できます。登録しなくても、レースは観戦できます。', label: '出走登録へ', go: 'races' as GuideGo },
      { id: 'bet', title: '馬券を買ってみよう', detail: race + 'の馬券を発売中です。買わずにレースを見るのもOK。', label: '出馬表・馬券へ', go: 'bet' as GuideGo },
      { id: 'watch', title: 'レースを観戦しよう', detail: race + 'の馬券は、ゴール後に精算されます。', label: 'レースを開始', go: 'watch' as GuideGo },
      { id: 'week', title: '次の週へ進もう', detail: '設定した調教を実施して、1週進めます。', label: '次の週へ進む', go: 'week' as GuideGo },
    ][i.phase];
  }
  const more: GuideStep[] = [];
  if (i.injured) more.push({ id: 'injured', title: i.injured.name + 'がケガ（全治' + i.injured.weeks + '週）', detail: '', label: '厩舎で見る', go: 'stable' });
  else if (i.tired) more.push({ id: 'tired', title: i.tired.name + 'の疲れが大きい（疲労' + i.tired.fatigue + '%）', detail: '', label: '調教で休ませる', go: 'training' });
  if (i.cupTodo) more.push({ id: 'cup', title: 'オーナーズカップに登録できる', detail: '', label: 'カップへ', go: 'cup' });
  if (i.marketNew) more.push({ id: 'market', title: 'セリに新しい馬が並んだ', detail: '', label: 'セリを見る', go: 'market' });
  if (i.stableRoom && i.funds >= 10_000_000 && i.activeHorses > 0) more.push({ id: 'gacha', title: 'お金に余裕あり。馬を増やせる', detail: '', label: 'ガチャへ', go: 'gacha' });
  return { main, more: more.slice(0, 3) };
}
