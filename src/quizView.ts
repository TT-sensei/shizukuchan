import { sound } from './audio';
import { StageCelebrationFx } from './celebrationFx';
import { getNaviForStage, getShizukuSprite, r, STAGE_ORDER } from './ruby';
import { drawSpriteFitted, loadSprite, resizeCanvasToContainer } from './stages/canvasUtils';
import type { GameProgress, StageId } from './types';

export interface QuizCallbacks {
  onBackToMap: () => void;
  onQuizFinish: (firstTryCorrect: number, total: number) => void;
  showToast: (html: string, isGood?: boolean) => void;
}

interface QuizQuestion {
  id: string;
  stageId: StageId;
  stageTagHtml: string;
  questionHtml: string;
  choicesHtml: [string, string, string];
  correctIndex: 0 | 1 | 2;
  hintHtml: string;
  explainHtml: string;
}

const QUESTION_POOL: QuizQuestion[] = [
  // ① 取水口
  {
    id: 'q1a',
    stageId: 1,
    stageTagHtml: `① ${r('取水口', 'しゅすいこう')}`,
    questionHtml: `${r('川', 'かわ')}やダムから${r('取水口', 'しゅすいこう')}でとりいれたばかりの${r('水', 'みず')}を、なんというかな？`,
    choicesHtml: [
      `${r('原水', 'げんすい')}`,
      `${r('配水', 'はいすい')}`,
      `${r('浄水', 'じょうすい')}`,
    ],
    correctIndex: 0,
    hintHtml: `まだきれいにするまえの「もとの${r('水', 'みず')}」だよ！`,
    explainHtml: `せいかい！ ${r('川', 'かわ')}やダムからとりいれたばかりの${r('水', 'みず')}を「<strong>${r('原水', 'げんすい')}</strong>」というよ！`,
  },
  {
    id: 'q1b',
    stageId: 1,
    stageTagHtml: `① ${r('取水口', 'しゅすいこう')}`,
    questionHtml: `${r('浄水場', 'じょうすいじょう')}でいちばんさいしょに${r('川', 'かわ')}やダムから${r('水', 'みず')}をとりいれるところは どこかな？`,
    choicesHtml: [
      `${r('配水池', 'はいすいち')}`,
      `${r('取水口', 'しゅすいこう')}`,
      `${r('ろ過池', 'ろかち')}`,
    ],
    correctIndex: 1,
    hintHtml: `「${r('水', 'みず')}を<strong>${r('取', 'と')}る</strong>${r('口', 'くち')}」と${r('書', 'か')}くよ！`,
    explainHtml: `そのとおり！ 「<strong>${r('取水口', 'しゅすいこう')}</strong>」から${r('原水', 'げんすい')}をとりいれるんだね！`,
  },
  {
    id: 'q1c',
    stageId: 1,
    stageTagHtml: `① ${r('取水口', 'しゅすいこう')}`,
    questionHtml: `${r('取水口', 'しゅすいこう')}のつぎの${r('工程', 'こうてい')}は どこかな？`,
    choicesHtml: [
      `${r('沈砂池', 'ちんさち')}`,
      `${r('配水池', 'はいすいち')}`,
      `${r('ろ過池', 'ろかち')}`,
    ],
    correctIndex: 0,
    hintHtml: `とりいれた${r('原水', 'げんすい')}は、まず${r('大', 'おお')}きな${r('砂', 'すな')}をしずめる${r('池', 'いけ')}へすすむよ！`,
    explainHtml: `せいかい！ ${r('取水口', 'しゅすいこう')}のつぎは「<strong>${r('沈砂池', 'ちんさち')}</strong>」だよ！`,
  },
  {
    id: 'q1d',
    stageId: 1,
    stageTagHtml: `① ${r('取水口', 'しゅすいこう')}`,
    questionHtml: `${r('原水', 'げんすい')}は、どんな${r('水', 'みず')}かな？`,
    choicesHtml: [
      `まだきれいにしていない${r('川', 'かわ')}やダムの${r('水', 'みず')}`,
      `もうそのままのめる${r('水', 'みず')}`,
      `${r('海', 'うみ')}の${r('水', 'みず')}`,
    ],
    correctIndex: 0,
    hintHtml: `とりいれたばかりで、まだなにもしていない${r('水', 'みず')}だよ！`,
    explainHtml: `そのとおり！ ${r('原水', 'げんすい')}は、まだきれいにしていない${r('川', 'かわ')}やダムの${r('水', 'みず')}だよ。これから9つの${r('工程', 'こうてい')}できれいにしていくよ！`,
  },
  // ② 沈砂池
  {
    id: 'q2a',
    stageId: 2,
    stageTagHtml: `② ${r('沈砂池', 'ちんさち')}`,
    questionHtml: `${r('沈砂池', 'ちんさち')}では、${r('水', 'みず')}の${r('中', 'なか')}のなにを${r('自然', 'しぜん')}にしずめてとりのぞくかな？`,
    choicesHtml: [
      `${r('大', 'おお')}きな${r('砂', 'すな')}や${r('土', 'つち')}`,
      `${r('目', 'め')}に${r('見', 'み')}えない${r('病原菌', 'びょうげんきん')}`,
      `あわのつぶ`,
    ],
    correctIndex: 0,
    hintHtml: `「${r('砂', 'すな')}を${r('沈', 'しず')}める${r('池', 'いけ')}」と${r('書', 'か')}くよ！`,
    explainHtml: `ばっちり！ ${r('沈砂池', 'ちんさち')}では、${r('重', 'おも')}くて${r('大', 'おお')}きな${r('砂', 'すな')}や${r('土', 'つち')}を${r('自然', 'しぜん')}に${r('底', 'そこ')}にしずめるよ！`,
  },
  {
    id: 'q2b',
    stageId: 2,
    stageTagHtml: `② ${r('沈砂池', 'ちんさち')}`,
    questionHtml: `${r('沈砂池', 'ちんさち')}で${r('大', 'おお')}きな${r('砂', 'すな')}をしずめやすくするために、${r('水', 'みず')}の${r('流', 'なが')}れはどうするかな？`,
    choicesHtml: [
      `すごくはやくする`,
      `ゆっくりにする`,
      `おゆにする`,
    ],
    correctIndex: 1,
    hintHtml: `${r('流', 'なが')}れがゆっくりになると、${r('重', 'おも')}い${r('砂', 'すな')}が${r('底', 'そこ')}にしずみやすくなるよ！`,
    explainHtml: `だいせいかい！ ${r('流', 'なが')}れをゆっくりにして、${r('大', 'おお')}きな${r('砂', 'すな')}や${r('土', 'つち')}を${r('自然', 'しぜん')}にしずめるんだね！`,
  },
  {
    id: 'q2c',
    stageId: 2,
    stageTagHtml: `② ${r('沈砂池', 'ちんさち')}`,
    questionHtml: `${r('大', 'おお')}きな${r('砂', 'すな')}や${r('土', 'つち')}が${r('水', 'みず')}の${r('底', 'そこ')}にしずむのは なぜかな？`,
    choicesHtml: [
      `${r('水', 'みず')}より${r('重', 'おも')}いから`,
      `${r('水', 'みず')}よりかるいから`,
      `${r('水', 'みず')}にとけるから`,
    ],
    correctIndex: 0,
    hintHtml: `${r('重', 'おも')}いものは したにしずむよ！`,
    explainHtml: `せいかい！ ${r('砂', 'すな')}や${r('土', 'つち')}は${r('水', 'みず')}より${r('重', 'おも')}いから、${r('流', 'なが')}れがゆるやかになると${r('自然', 'しぜん')}に${r('底', 'そこ')}にしずむよ！`,
  },
  {
    id: 'q2d',
    stageId: 2,
    stageTagHtml: `② ${r('沈砂池', 'ちんさち')}`,
    questionHtml: `${r('沈砂池', 'ちんさち')}のあと、${r('水', 'みず')}はどこへすすむかな？`,
    choicesHtml: [
      `${r('着水井', 'ちゃくすいせい')}`,
      `${r('消毒設備', 'しょうどくせつび')}`,
      `${r('配水池', 'はいすいち')}`,
    ],
    correctIndex: 0,
    hintHtml: `つぎは${r('水', 'みず')}の${r('量', 'りょう')}や${r('流', 'なが')}れをととのえる${r('池', 'いけ')}だよ！`,
    explainHtml: `そのとおり！ ${r('沈砂池', 'ちんさち')}のつぎは「<strong>${r('着水井', 'ちゃくすいせい')}</strong>」だよ！`,
  },
  // ③ 着水井
  {
    id: 'q3a',
    stageId: 3,
    stageTagHtml: `③ ${r('着水井', 'ちゃくすいせい')}`,
    questionHtml: `${r('着水井', 'ちゃくすいせい')}には、どんなはたらきがあるかな？`,
    choicesHtml: [
      `${r('水', 'みず')}をうけいれ、${r('水', 'みず')}の${r('量', 'りょう')}や${r('流', 'なが')}れをおちつかせる`,
      `${r('塩素', 'えんそ')}をいれて${r('消毒', 'しょうどく')}する`,
      `${r('水', 'みず')}をこおらせる`,
    ],
    correctIndex: 0,
    hintHtml: `こうてい3で ${r('水門', 'すいもん')}をちょうせいして${r('波', 'なみ')}をおちつかせたよ！`,
    explainHtml: `すごい！ ${r('着水井', 'ちゃくすいせい')}は、${r('浄水場', 'じょうすいじょう')}にとどいた${r('水', 'みず')}の${r('量', 'りょう')}や${r('流', 'なが')}れをおちつかせてちょうせいするよ！`,
  },
  {
    id: 'q3b',
    stageId: 3,
    stageTagHtml: `③ ${r('着水井', 'ちゃくすいせい')}`,
    questionHtml: `${r('浄水場', 'じょうすいじょう')}にとどいた${r('水', 'みず')}をいったんうけいれて、${r('量', 'りょう')}をちょうせいする${r('設備', 'せつび')}は なあに？`,
    choicesHtml: [
      `${r('ろ過池', 'ろかち')}`,
      `${r('着水井', 'ちゃくすいせい')}`,
      `${r('配水池', 'はいすいち')}`,
    ],
    correctIndex: 1,
    hintHtml: `「${r('水', 'みず')}が${r('着', 'つ')}く」と${r('書', 'か')}くことばだよ！`,
    explainHtml: `せいかい！ 「<strong>${r('着水井', 'ちゃくすいせい')}</strong>」で${r('水', 'みず')}の${r('量', 'りょう')}や${r('流', 'なが')}れをととのえるよ！`,
  },
  {
    id: 'q3c',
    stageId: 3,
    stageTagHtml: `③ ${r('着水井', 'ちゃくすいせい')}`,
    questionHtml: `${r('着水井', 'ちゃくすいせい')}で${r('水', 'みず')}の${r('流', 'なが')}れをおちつかせるのは なぜかな？`,
    choicesHtml: [
      `つぎの${r('工程', 'こうてい')}で${r('薬品', 'やくひん')}をまぜやすくするため`,
      `${r('水', 'みず')}をこおらせるため`,
      `${r('水', 'みず')}に${r('色', 'いろ')}をつけるため`,
    ],
    correctIndex: 0,
    hintHtml: `ざぶざぶしたままでは、つぎの${r('薬品', 'やくひん')}がうまくまざらないよ！`,
    explainHtml: `ばっちり！ ${r('流', 'なが')}れをおちつかせておくと、つぎの${r('混和池', 'こんわち')}で${r('凝集剤', 'ぎょうしゅうざい')}をしっかりまぜることができるよ！`,
  },
  {
    id: 'q3d',
    stageId: 3,
    stageTagHtml: `③ ${r('着水井', 'ちゃくすいせい')}`,
    questionHtml: `${r('着水井', 'ちゃくすいせい')}をとおったあと、${r('水', 'みず')}の${r('流', 'なが')}れは どうなるかな？`,
    choicesHtml: [
      `おちつく`,
      `もっとはやくなる`,
      `なくなる`,
    ],
    correctIndex: 0,
    hintHtml: `こうてい3のミッションを おもいだしてみよう！`,
    explainHtml: `せいかい！ ${r('着水井', 'ちゃくすいせい')}をとおると、${r('水', 'みず')}の${r('流', 'なが')}れがおちつくよ！`,
  },
  // ④ 混和池
  {
    id: 'q4a',
    stageId: 4,
    stageTagHtml: `④ ${r('混和池', 'こんわち')}`,
    questionHtml: `${r('混和池', 'こんわち')}で、${r('細', 'こま')}かいどろやよごれをあつめやすくするためにいれる${r('薬品', 'やくひん')}を なんというかな？`,
    choicesHtml: [
      `${r('凝集剤', 'ぎょうしゅうざい')}`,
      `さとう`,
      `しゃぼんだま`,
    ],
    correctIndex: 0,
    hintHtml: `よごれを「あつめる」はたらきをする${r('薬品', 'やくひん')}だよ！`,
    explainHtml: `だいせいかい！ 「<strong>${r('凝集剤', 'ぎょうしゅうざい')}</strong>」をいれてよくまぜることで、${r('細', 'こま')}かいよごれがあつまりやすくなるよ！`,
  },
  {
    id: 'q4b',
    stageId: 4,
    stageTagHtml: `④ ${r('混和池', 'こんわち')}`,
    questionHtml: `${r('混和池', 'こんわち')}で${r('凝集剤', 'ぎょうしゅうざい')}をいれたあと、どうやってまぜるかな？`,
    choicesHtml: [
      `ぜんぜんまぜない`,
      `すばやくよくかきまぜる`,
      `かぜにあてる`,
    ],
    correctIndex: 1,
    hintHtml: `${r('薬品', 'やくひん')}が${r('水', 'みず')}ぜんたいにひろがるようによくまぜるよ！`,
    explainHtml: `ばっちり！ ${r('混和池', 'こんわち')}では${r('薬品', 'やくひん')}がいきわたるように、すばやくよくまぜるんだね！`,
  },
  {
    id: 'q4c',
    stageId: 4,
    stageTagHtml: `④ ${r('混和池', 'こんわち')}`,
    questionHtml: `${r('凝集剤', 'ぎょうしゅうざい')}を${r('入', 'い')}れるのは、なんのためかな？`,
    choicesHtml: [
      `${r('細', 'こま')}かいよごれをあつめやすくするため`,
      `${r('水', 'みず')}をあたためるため`,
      `${r('水', 'みず')}の${r('色', 'いろ')}をぬくため`,
    ],
    correctIndex: 0,
    hintHtml: `「あつめる」という${r('漢字', 'かんじ')}が なまえに${r('入', 'はい')}っているよ！`,
    explainHtml: `そのとおり！ ${r('凝集剤', 'ぎょうしゅうざい')}は、${r('細', 'こま')}かいよごれをあつめやすくする${r('薬品', 'やくひん')}だよ！`,
  },
  {
    id: 'q4d',
    stageId: 4,
    stageTagHtml: `④ ${r('混和池', 'こんわち')}`,
    questionHtml: `${r('混和池', 'こんわち')}のつぎの${r('工程', 'こうてい')}は どこかな？`,
    choicesHtml: [
      `フロック${r('形成池', 'けいせいち')}`,
      `${r('ろ過池', 'ろかち')}`,
      `${r('取水口', 'しゅすいこう')}`,
    ],
    correctIndex: 0,
    hintHtml: `まぜたよごれが かたまりになる${r('池', 'いけ')}だよ！`,
    explainHtml: `せいかい！ ${r('混和池', 'こんわち')}のつぎは「<strong>フロック${r('形成池', 'けいせいち')}</strong>」だよ！`,
  },
  // ⑤ フロック形成池
  {
    id: 'q5a',
    stageId: 5,
    stageTagHtml: `⑤ フロック${r('形成池', 'けいせいち')}`,
    questionHtml: `フロック${r('形成池', 'けいせいち')}では、${r('水', 'みず')}をどうやってかきまぜるかな？`,
    choicesHtml: [
      `ゆっくりかきまぜる`,
      `ものすごくはやくかきまぜる`,
      `うごかさない`,
    ],
    correctIndex: 0,
    hintHtml: `はやすぎると かたまりがばらばらになっちゃうよ！`,
    explainHtml: `せいかい！ <strong>ゆっくり</strong>かきまぜることで、${r('細', 'こま')}かいよごれがくっつきあって「<strong>フロック</strong>」になるよ！`,
  },
  {
    id: 'q5b',
    stageId: 5,
    stageTagHtml: `⑤ フロック${r('形成池', 'けいせいち')}`,
    questionHtml: `${r('細', 'こま')}かいどろやよごれがくっつきあってできた${r('大', 'おお')}きなかたまりを なんというかな？`,
    choicesHtml: [
      `ブロック`,
      `フロック`,
      `クロック`,
    ],
    correctIndex: 1,
    hintHtml: `こうてい5の${r('池', 'いけ')}のなまえを おもいだしてみよう！`,
    explainHtml: `そのとおり！ よごれがくっつきあったかたまりを「<strong>フロック</strong>」というよ！`,
  },
  {
    id: 'q5c',
    stageId: 5,
    stageTagHtml: `⑤ フロック${r('形成池', 'けいせいち')}`,
    questionHtml: `フロック${r('形成池', 'けいせいち')}でゆっくりまぜるのは なぜかな？`,
    choicesHtml: [
      `はやくまぜると かたまりがこわれてしまうから`,
      `はやくまぜたほうが きれいになるから`,
      `まぜなくても かたまりができるから`,
    ],
    correctIndex: 0,
    hintHtml: `せっかくできた かたまりが ばらばらになっちゃうよ！`,
    explainHtml: `だいせいかい！ はやくまぜすぎるとフロックがこわれてしまうから、ゆっくりまぜるんだね！`,
  },
  {
    id: 'q5d',
    stageId: 5,
    stageTagHtml: `⑤ フロック${r('形成池', 'けいせいち')}`,
    questionHtml: `フロックができたら、つぎはどこへすすむかな？`,
    choicesHtml: [
      `${r('沈殿池', 'ちんでんち')}`,
      `${r('消毒設備', 'しょうどくせつび')}`,
      `${r('浄水池', 'じょうすいち')}`,
    ],
    correctIndex: 0,
    hintHtml: `できたフロックを ${r('底', 'そこ')}にしずめる${r('池', 'いけ')}だよ！`,
    explainHtml: `せいかい！ フロックができたら、つぎは「<strong>${r('沈殿池', 'ちんでんち')}</strong>」へすすむよ！`,
  },
  // ⑥ 沈殿池
  {
    id: 'q6a',
    stageId: 6,
    stageTagHtml: `⑥ ${r('沈殿池', 'ちんでんち')}`,
    questionHtml: `${r('沈殿池', 'ちんでんち')}では、${r('大', 'おお')}きくなったフロックをどうするかな？`,
    choicesHtml: [
      `${r('水', 'みず')}の${r('底', 'そこ')}にしずめて、${r('上', 'うえ')}のきれいな${r('水', 'みず')}をのこす`,
      `うちわでふきとばす`,
      `おなべでわかす`,
    ],
    correctIndex: 0,
    hintHtml: `「${r('沈', 'しず')}める」という${r('漢字', 'かんじ')}がヒントだよ！`,
    explainHtml: `かんぺき！ フロックを${r('底', 'そこ')}にしずめて、${r('上', 'うえ')}のほうのよごれがすくない${r('水', 'みず')}をつぎの${r('ろ過池', 'ろかち')}へおくるよ！`,
  },
  {
    id: 'q6b',
    stageId: 6,
    stageTagHtml: `⑥ ${r('沈殿池', 'ちんでんち')}`,
    questionHtml: `${r('沈殿池', 'ちんでんち')}でフロックが${r('底', 'そこ')}にしずんだあと、きれいな${r('水', 'みず')}は どのあたりにあるかな？`,
    choicesHtml: [
      `いちばん${r('底', 'そこ')}`,
      `${r('上', 'うえ')}のほう`,
      `${r('池', 'いけ')}のそと`,
    ],
    correctIndex: 1,
    hintHtml: `${r('重', 'おも')}いフロックはしたにしずむよ！`,
    explainHtml: `だいせいかい！ ${r('上', 'うえ')}のほうに、よごれのすくないきれいな${r('水', 'みず')}がのこるんだね！`,
  },
  {
    id: 'q6c',
    stageId: 6,
    stageTagHtml: `⑥ ${r('沈殿池', 'ちんでんち')}`,
    questionHtml: `${r('沈殿池', 'ちんでんち')}では、なぜ${r('水', 'みず')}をしずかにしておくのかな？`,
    choicesHtml: [
      `フロックがゆっくり${r('底', 'そこ')}にしずむから`,
      `${r('水', 'みず')}をこおらせるため`,
      `さかなをよぶため`,
    ],
    correctIndex: 0,
    hintHtml: `ゆらすとしずみにくくなるよ！`,
    explainHtml: `せいかい！ ${r('水', 'みず')}をしずかにしておくと、フロックがゆっくり${r('底', 'そこ')}にしずんでいくよ！`,
  },
  {
    id: 'q6d',
    stageId: 6,
    stageTagHtml: `⑥ ${r('沈殿池', 'ちんでんち')}`,
    questionHtml: `${r('沈殿池', 'ちんでんち')}のつぎの${r('工程', 'こうてい')}は どこかな？`,
    choicesHtml: [
      `${r('ろ過池', 'ろかち')}`,
      `${r('取水口', 'しゅすいこう')}`,
      `${r('混和池', 'こんわち')}`,
    ],
    correctIndex: 0,
    hintHtml: `${r('砂', 'すな')}の${r('層', 'そう')}で こす${r('池', 'いけ')}だよ！`,
    explainHtml: `そのとおり！ ${r('沈殿池', 'ちんでんち')}のつぎは「<strong>${r('ろ過池', 'ろかち')}</strong>」だよ！`,
  },
  // ⑦ ろ過池
  {
    id: 'q7a',
    stageId: 7,
    stageTagHtml: `⑦ ${r('ろ過池', 'ろかち')}`,
    questionHtml: `${r('ろ過池', 'ろかち')}で、${r('沈殿池', 'ちんでんち')}でとりきれなかった${r('小', 'ちい')}さなよごれをとるためにつかうものは なあに？`,
    choicesHtml: [
      `${r('砂', 'すな')}や${r('砂利', 'じゃり')}の${r('層', 'そう')}`,
      `おりがみの${r('層', 'そう')}`,
      `わたあめ`,
    ],
    correctIndex: 0,
    hintHtml: `こうてい7で ${r('水', 'みず')}がとおりぬけたフィルターをおもいだそう！`,
    explainHtml: `すごい！ ${r('砂', 'すな')}や${r('砂利', 'じゃり')}の${r('層', 'そう')}をとおして、のこった${r('小', 'ちい')}さなよごれをしっかりとり除くよ！`,
  },
  {
    id: 'q7b',
    stageId: 7,
    stageTagHtml: `⑦ ${r('ろ過池', 'ろかち')}`,
    questionHtml: `${r('水', 'みず')}を${r('砂', 'すな')}などの${r('層', 'そう')}にとおして${r('小', 'ちい')}さなよごれをとりのぞく${r('池', 'いけ')}を なんというかな？`,
    choicesHtml: [
      `${r('沈砂池', 'ちんさち')}`,
      `${r('ろ過池', 'ろかち')}`,
      `${r('混和池', 'こんわち')}`,
    ],
    correctIndex: 1,
    hintHtml: `こうてい7のなまえだよ！`,
    explainHtml: `せいかい！ 「<strong>${r('ろ過池', 'ろかち')}</strong>」で${r('水', 'みず')}をこしてピカピカにするよ！`,
  },
  {
    id: 'q7c',
    stageId: 7,
    stageTagHtml: `⑦ ${r('ろ過池', 'ろかち')}`,
    questionHtml: `${r('ろ過池', 'ろかち')}で${r('水', 'みず')}をゆっくり${r('流', 'なが')}すと、どうしてよごれがよくとれるのかな？`,
    choicesHtml: [
      `${r('砂', 'すな')}の${r('層', 'そう')}にゆっくりとおるので よごれがつかまりやすいから`,
      `はやく${r('流', 'なが')}すほど よごれがよくとれるから`,
      `${r('水', 'みず')}があたたかくなるから`,
    ],
    correctIndex: 0,
    hintHtml: `ゆっくりとおると、すなとよごれが ふれあう時間が ながくなるよ！`,
    explainHtml: `ばっちり！ ゆっくり${r('流', 'なが')}すと、${r('小', 'ちい')}さなよごれが${r('砂', 'すな')}の${r('層', 'そう')}にしっかりつかまるよ！`,
  },
  {
    id: 'q7d',
    stageId: 7,
    stageTagHtml: `⑦ ${r('ろ過池', 'ろかち')}`,
    questionHtml: `${r('ろ過池', 'ろかち')}をとおったあと、${r('水', 'みず')}はどうなるかな？`,
    choicesHtml: [
      `${r('小', 'ちい')}さなよごれがとれて すきとおる`,
      `にごりがふえる`,
      `${r('色', 'いろ')}がつく`,
    ],
    correctIndex: 0,
    hintHtml: `${r('砂', 'すな')}の${r('層', 'そう')}をとおった${r('水', 'みず')}を おもいだしてみよう！`,
    explainHtml: `せいかい！ ${r('ろ過池', 'ろかち')}をとおると、のこっていた${r('小', 'ちい')}さなよごれがとれて すきとおった${r('水', 'みず')}になるよ！`,
  },
  // ⑧ 消毒設備
  {
    id: 'q8a',
    stageId: 8,
    stageTagHtml: `⑧ ${r('消毒設備', 'しょうどくせつび')}`,
    questionHtml: `${r('消毒設備', 'しょうどくせつび')}で、${r('目', 'め')}に${r('見', 'み')}えない${r('病原菌', 'びょうげんきん')}などが${r('病気', 'びょうき')}を${r('起', 'お')}こす${r('働', 'はたら')}きをおさえて${r('安全', 'あんぜん')}な${r('水', 'みず')}にするためにつかうものは なあに？`,
    choicesHtml: [
      `${r('砂利', 'じゃり')}`,
      `${r('塩素', 'えんそ')}`,
      `どろ`,
    ],
    correctIndex: 1,
    hintHtml: `こうてい8で しゅわしゅわのあわをだしたよ！`,
    explainHtml: `ばっちり！ <strong>${r('塩素', 'えんそ')}</strong>で${r('消毒', 'しょうどく')}すると、${r('病原菌', 'びょうげんきん')}などが${r('病気', 'びょうき')}を${r('起', 'お')}こす${r('働', 'はたら')}きをおさえられて、${r('安全', 'あんぜん')}にのめる${r('水', 'みず')}になるんだよ！`,
  },
  {
    id: 'q8b',
    stageId: 8,
    stageTagHtml: `⑧ ${r('消毒設備', 'しょうどくせつび')}`,
    questionHtml: `${r('見', 'み')}た${r('目', 'め')}がきれいになった${r('水', 'みず')}を さいごに${r('消毒', 'しょうどく')}するのは なぜかな？`,
    choicesHtml: [
      `${r('目', 'め')}に${r('見', 'み')}えない${r('病原菌', 'びょうげんきん')}などが${r('病気', 'びょうき')}を${r('起', 'お')}こす${r('働', 'はたら')}きをおさえ ${r('安全', 'あんぜん')}にするため`,
      `${r('水', 'みず')}に${r('色', 'いろ')}をつけるため`,
      `サイダーにするため`,
    ],
    correctIndex: 0,
    hintHtml: `けんびきょうでのぞいたとき、なにがいたかな？`,
    explainHtml: `だいせいかい！ ${r('消毒', 'しょうどく')}することで、あんしんしてゴクゴクのめる${r('水道水', 'すいどうすい')}になるんだね！`,
  },
  {
    id: 'q8c',
    stageId: 8,
    stageTagHtml: `⑧ ${r('消毒設備', 'しょうどくせつび')}`,
    questionHtml: `${r('塩素', 'えんそ')}で${r('消毒', 'しょうどく')}したあと、しばらく時間をかけるのは なぜかな？`,
    choicesHtml: [
      `${r('塩素', 'えんそ')}が${r('水', 'みず')}ぜんたいに広がって はたらく時間が必要だから`,
      `${r('水', 'みず')}を冷やすため`,
      `${r('水', 'みず')}の${r('色', 'いろ')}を変えるため`,
    ],
    correctIndex: 0,
    hintHtml: `${r('塩素', 'えんそ')}は、入れたしゅんかんに ぜんぶはたらくわけじゃないよ！`,
    explainHtml: `そのとおり！ ${r('塩素', 'えんそ')}が${r('水', 'みず')}ぜんたいに広がって、${r('病原菌', 'びょうげんきん')}などが${r('病気', 'びょうき')}を${r('起', 'お')}こす${r('働', 'はたら')}きをおさえるには 時間がいるんだね！`,
  },
  {
    id: 'q8d',
    stageId: 8,
    stageTagHtml: `⑧ ${r('消毒設備', 'しょうどくせつび')}`,
    questionHtml: `${r('消毒', 'しょうどく')}をすると、${r('病原菌', 'びょうげんきん')}はどうなるかな？`,
    choicesHtml: [
      `${r('病気', 'びょうき')}を${r('起', 'お')}こす${r('働', 'はたら')}きがおさえられる`,
      `${r('大', 'おお')}きくなる`,
      `ふえる`,
    ],
    correctIndex: 0,
    hintHtml: `${r('塩素', 'えんそ')}のあわで よわくなっていくよ！`,
    explainHtml: `せいかい！ ${r('塩素', 'えんそ')}で${r('消毒', 'しょうどく')}すると、${r('病原菌', 'びょうげんきん')}などが${r('病気', 'びょうき')}を${r('起', 'お')}こす${r('働', 'はたら')}きがおさえられて、${r('安全', 'あんぜん')}にのめる${r('水', 'みず')}になるよ！`,
  },
  // ⑨ 浄水池・配水池
  {
    id: 'q9a',
    stageId: 9,
    stageTagHtml: `⑨ ${r('浄水池', 'じょうすいち')}・${r('配水池', 'はいすいち')}`,
    questionHtml: `きれいになった${r('水', 'みず')}をためたあと、${r('配水池', 'はいすいち')}などからどこへ${r('水', 'みず')}をとどけるかな？`,
    choicesHtml: [
      `${r('家庭', 'かてい')}や${r('学校', 'がっこう')}、${r('工場', 'こうじょう')}など`,
      `${r('川', 'かわ')}のなかだけ`,
      `うちゅうステーション`,
    ],
    correctIndex: 0,
    hintHtml: `こうてい9で ${r('水道管', 'すいどうかん')}をつないだ3つのばしょをおもいだそう！`,
    explainHtml: `そのとおり！ ${r('浄水池', 'じょうすいち')}にためたあと、${r('配水池', 'はいすいち')}などから${r('家庭', 'かてい')}・${r('学校', 'がっこう')}・${r('工場', 'こうじょう')}へ${r('届', 'とど')}けるよ！`,
  },
  {
    id: 'q9b',
    stageId: 9,
    stageTagHtml: `⑨ ${r('浄水池', 'じょうすいち')}・${r('配水池', 'はいすいち')}`,
    questionHtml: `${r('浄水場', 'じょうすいじょう')}でできた${r('安全', 'あんぜん')}な${r('水', 'みず')}は、なにをとおってみんなのじゃぐちまでとどくかな？`,
    choicesHtml: [
      `そらをとぶふうせん`,
      `${r('地面', 'じめん')}のしたの${r('水道管', 'すいどうかん')}`,
      `ゆうびんポスト`,
    ],
    correctIndex: 1,
    hintHtml: `こうてい9で くるくるまわしてつないだパイプだよ！`,
    explainHtml: `かんぺき！ ${r('水道管', 'すいどうかん')}をとおって、まいにちいつでもきれいな${r('水', 'みず')}がとどくんだね！`,
  },
  {
    id: 'q9c',
    stageId: 9,
    stageTagHtml: `⑨ ${r('浄水池', 'じょうすいち')}・${r('配水池', 'はいすいち')}`,
    questionHtml: `${r('浄水池', 'じょうすいち')}のつぎは どこかな？`,
    choicesHtml: [
      `${r('配水池', 'はいすいち')}`,
      `${r('沈砂池', 'ちんさち')}`,
      `${r('混和池', 'こんわち')}`,
    ],
    correctIndex: 0,
    hintHtml: `ためた${r('水', 'みず')}を みんなへおくるための${r('池', 'いけ')}だよ！`,
    explainHtml: `せいかい！ ${r('浄水池', 'じょうすいち')}のつぎは「<strong>${r('配水池', 'はいすいち')}</strong>」だよ！`,
  },
  {
    id: 'q9d',
    stageId: 9,
    stageTagHtml: `⑨ ${r('浄水池', 'じょうすいち')}・${r('配水池', 'はいすいち')}`,
    questionHtml: `${r('配水池', 'はいすいち')}のはたらきは なあに？`,
    choicesHtml: [
      `きれいな${r('水', 'みず')}をためて、ひつようなときにみんなへおくりだす`,
      `${r('川', 'かわ')}の${r('水', 'みず')}をとりいれる`,
      `${r('大', 'おお')}きな${r('砂', 'すな')}をしずめる`,
    ],
    correctIndex: 0,
    hintHtml: `こうてい9で ${r('水', 'みず')}をためておく ばしょだよ！`,
    explainHtml: `そのとおり！ ${r('配水池', 'はいすいち')}は、きれいな${r('水', 'みず')}をためておいて、みんながつかうときに${r('水道管', 'すいどうかん')}へおくりだすよ！`,
  },
];

function pickQuizSet(): QuizQuestion[] {
  return STAGE_ORDER.map((sid) => {
    const candidates = QUESTION_POOL.filter((q) => q.stageId === sid);
    return candidates[Math.floor(Math.random() * candidates.length)];
  });
}

export class QuizView {
  private parent: HTMLElement | null = null;
  private progress: GameProgress;
  private callbacks: QuizCallbacks;

  private questions: QuizQuestion[] = [];
  private qIndex = 0;
  private answered = false;
  private hadWrongOnCurrent = false;
  private wrongTried = new Set<number>();
  private hintShown = false;
  private hintUsedCount = 0;
  private firstTryScore = 0;
  private finished = false;

  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private stageBox: HTMLElement | null = null;
  private width = 220;
  private height = 200;
  private time = 0;
  private celebration = new StageCelebrationFx();
  private resizeHandler: (() => void) | null = null;

  constructor(progress: GameProgress, callbacks: QuizCallbacks) {
    this.progress = progress;
    this.callbacks = callbacks;
  }

  public mount(parent: HTMLElement): void {
    this.parent = parent;
    this.startNewQuiz();
  }

  /** テスト用のぞき見：いまの問題の正解インデックス（0/1/2）。学習アプリの
   * 運転テストで「ヒントなし・まちがいなし」の正解を確かめるためのもの。 */
  public getCurrentCorrectIndex(): number | null {
    if (this.finished || this.questions.length === 0) return null;
    return this.questions[this.qIndex].correctIndex;
  }

  private startNewQuiz(): void {
    this.questions = pickQuizSet();
    this.qIndex = 0;
    this.answered = false;
    this.hadWrongOnCurrent = false;
    this.wrongTried.clear();
    this.hintShown = false;
    this.hintUsedCount = 0;
    this.firstTryScore = 0;
    this.finished = false;
    this.celebration.reset();
    this.renderView();
  }

  private getShizukuLevelForQuiz(): number {
    if (this.finished) return 4;
    const progressRatio = (this.qIndex + (this.answered ? 1 : 0)) / Math.max(1, this.questions.length);
    return Math.max(this.progress.shizukuLevel, Math.min(4, Math.floor(progressRatio * 4.2)));
  }

  private renderView(): void {
    if (!this.parent) return;
    this.detachCanvasListeners();

    if (this.finished) {
      this.renderResultScreen();
      return;
    }

    const q = this.questions[this.qIndex];
    const letters = ['A', 'B', 'C'];
    const choicesHtml = q.choicesHtml
      .map((choice, idx) => {
        const isCorrect = this.answered && idx === q.correctIndex;
        const isTriedWrong = this.wrongTried.has(idx);
        const cls = isCorrect ? 'is-correct' : isTriedWrong ? 'is-wrong' : '';
        return `
          <button class="quiz-choice-btn ${cls}" data-choice="${idx}" ${this.answered ? 'disabled' : ''}>
            <span class="quiz-choice-letter">${letters[idx]}</span>
            <span class="quiz-choice-text">${choice}</span>
            ${isCorrect ? '<span class="quiz-choice-mark">⭕</span>' : isTriedWrong ? '<span class="quiz-choice-mark">💭</span>' : ''}
          </button>
        `;
      })
      .join('');

    const bestText =
      this.progress.quizRecord.plays > 0
        ? `ベスト（ノーミス）：${this.progress.quizRecord.bestFirstTry} / ${this.progress.quizRecord.totalQuestions}`
        : `はじめてのチャレンジ！`;

    this.parent.innerHTML = `
      <div class="quiz-shell">
        <div class="stage-header">
          <div class="stage-title-group">
            <span class="stage-pill" style="background:#ff9800;">クイズコーナー</span>
            <h2 class="stage-heading">${r('浄水場', 'じょうすいじょう')}9${r('工程', 'こうてい')}クイズ（${this.qIndex + 1} / ${this.questions.length}${r('問', 'もん')}）</h2>
          </div>
          <div class="stage-header-actions">
            <span class="quiz-best-pill">🏆 ${bestText}</span>
            <button class="btn btn-soft" data-back-map>マップにもどる</button>
          </div>
        </div>

        <div class="quiz-body">
          <div class="quiz-mascot-panel" data-quiz-canvas-wrap>
            <canvas class="quiz-mascot-canvas"></canvas>
            <img class="quiz-navi-img" src="${getNaviForStage(q.stageId).file}" alt="${getNaviForStage(q.stageId).name}">
            <div class="quiz-mascot-caption">
              ${this.answered ? '✨ だいせいかい！' : 'しずくちゃんと いっしょに かんがえよう！'}
            </div>
          </div>

          <div class="quiz-card">
            <div class="quiz-meta-row">
              <span class="quiz-stage-tag">${q.stageTagHtml}</span>
              <span class="quiz-progress-dots">
                ${this.questions
                  .map(
                    (_, i) =>
                      `<span class="quiz-dot ${i < this.qIndex || (i === this.qIndex && this.answered) ? 'done' : i === this.qIndex ? 'now' : ''}"></span>`
                  )
                  .join('')}
              </span>
            </div>

            <div class="quiz-question">${q.questionHtml}</div>

            <div class="quiz-choices">${choicesHtml}</div>

            ${
              this.hintShown && !this.answered
                ? `<div class="quiz-hint-box">💡 <strong>ヒント：</strong> ${q.hintHtml}</div>`
                : ''
            }

            ${
              this.answered
                ? `
                  <div class="quiz-explain-box">
                    <div class="clear-learn-tag">なるほど！</div>
                    <div>${q.explainHtml}</div>
                  </div>
                `
                : ''
            }

            <div class="quiz-actions-row">
              ${
                !this.answered
                  ? `<button class="btn btn-soft" data-hint-btn ${this.hintShown ? 'disabled' : ''}>💡 ヒントをみる</button>`
                  : `<button class="btn btn-gold" data-next-q>${
                      this.qIndex + 1 < this.questions.length
                        ? `つぎの${r('問題', 'もんだい')}へ ▶`
                        : `けっかをみる！ 🏆`
                    }</button>`
              }
            </div>
          </div>
        </div>
      </div>
    `;

    this.attachCanvas();

    this.parent.querySelector('[data-back-map]')?.addEventListener('click', () => {
      sound.playPlop();
      this.callbacks.onBackToMap();
    });

    this.parent.querySelector('[data-hint-btn]')?.addEventListener('click', () => {
      sound.playPlop();
      this.hintShown = true;
      this.hintUsedCount++;
      this.renderView();
    });

    this.parent.querySelector('[data-next-q]')?.addEventListener('click', () => {
      sound.playPlop();
      this.qIndex++;
      if (this.qIndex >= this.questions.length) {
        this.finished = true;
        this.callbacks.onQuizFinish(this.firstTryScore, this.questions.length);
        sound.playStageClear();
        this.renderView();
      } else {
        this.answered = false;
        this.hadWrongOnCurrent = false;
        this.wrongTried.clear();
        this.hintShown = false;
        this.celebration.reset();
        this.renderView();
      }
    });

    this.parent.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.answered) return;
        const idx = Number(btn.dataset.choice);
        if (idx === q.correctIndex) {
          this.answered = true;
          // ノーミス正解：ヒントも まちがいも なしで正解した問題だけ数える。
          // ヒントを見てからの正解は「せいかい」だがノーミスには入らない。
          if (!this.hadWrongOnCurrent && !this.hintShown) {
            this.firstTryScore++;
          }
          this.renderView();
          this.celebration.trigger(this.width * 0.5, this.height * 0.52, [], {
            label: 'せいかい！',
            intensity: 0.95,
          });
        } else {
          this.hadWrongOnCurrent = true;
          this.wrongTried.add(idx);
          sound.playWrong();
          this.callbacks.showToast(
            `おしい！ ヒントもさんこうにして、もういちどえらんでみよう！（まちがえてもだいじょうぶだよ）`
          );
          this.renderView();
        }
      });
    });
  }

  private renderResultScreen(): void {
    if (!this.parent) return;
    const total = this.questions.length;
    const isPerfect = this.firstTryScore === total;
    const rankTitle = isPerfect
      ? `${r('浄水場', 'じょうすいじょう')}クイズはかせ！`
      : this.firstTryScore >= 6
        ? `ピカピカ${r('水', 'みず')}めいじん！`
        : `${r('元気', 'げんき')}な${r('水', 'みず')}たんけんか！`;

    this.parent.innerHTML = `
      <div class="quiz-shell">
        <div class="stage-header">
          <div class="stage-title-group">
            <span class="stage-pill" style="background:#ff9800;">クイズけっか</span>
            <h2 class="stage-heading">${r('浄水場', 'じょうすいじょう')}9${r('工程', 'こうてい')}クイズ クリア！</h2>
          </div>
          <div class="stage-header-actions">
            <button class="btn btn-soft" data-back-map>マップにもどる</button>
          </div>
        </div>

        <div class="quiz-result-wrap">
          <div class="quiz-result-card">
            <div class="clear-stamp-banner">🏆 ${rankTitle}</div>
            <div class="quiz-result-canvas-wrap" data-quiz-canvas-wrap>
              <canvas class="quiz-mascot-canvas"></canvas>
            </div>
            <div class="quiz-score-big">
              ノーミス${r('正解', 'せいかい')}：<strong>${this.firstTryScore} / ${total}</strong> ${r('問', 'もん')}！
            </div>
            <div class="quiz-score-sub">
              ベストきろく（ノーミス）：<strong>${this.progress.quizRecord.bestFirstTry} / ${total}</strong> ${r('問', 'もん')}（チャレンジ ${this.progress.quizRecord.plays}${r('回', 'かい')}め）
              ${this.hintUsedCount > 0 ? `<br>ヒントをつかった${r('問題', 'もんだい')}：${this.hintUsedCount}${r('問', 'もん')}（ヒントをつかうと ノーミスには入らないよ）` : ''}
            </div>
            <div class="quiz-result-msg">
              ${
                isPerfect
                  ? `すごい！ 9つの${r('工程', 'こうてい')}すべてノーミス${r('正解', 'せいかい')}だよ！ きみはもう${r('浄水場', 'じょうすいじょう')}のマスターだね！`
                  : `さいごまでがんばったね！ もういちどチャレンジして ぜんもんノーミス${r('正解', 'せいかい')}をめざそう！`
              }
            </div>
            <div class="quiz-actions-row">
              <button class="btn btn-gold" data-retry-quiz>↻ もういちどクイズにチャレンジ！</button>
              <button class="btn btn-primary" data-back-map-end>マップにもどる</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.attachCanvas();
    this.celebration.trigger(
      this.width * 0.5,
      this.height * 0.54,
      [
        { x: this.width * 0.22, y: this.height * 0.55 },
        { x: this.width * 0.78, y: this.height * 0.55 },
      ],
      { label: isPerfect ? 'パーフェクト！' : 'やったね！', intensity: 1.05 }
    );

    this.parent.querySelector('[data-back-map]')?.addEventListener('click', () => {
      sound.playPlop();
      this.callbacks.onBackToMap();
    });
    this.parent.querySelector('[data-back-map-end]')?.addEventListener('click', () => {
      sound.playPlop();
      this.callbacks.onBackToMap();
    });
    this.parent.querySelector('[data-retry-quiz]')?.addEventListener('click', () => {
      sound.playPlop();
      this.startNewQuiz();
    });
  }

  private attachCanvas(): void {
    if (!this.parent) return;
    this.stageBox = this.parent.querySelector('[data-quiz-canvas-wrap]');
    this.canvas = this.parent.querySelector('.quiz-mascot-canvas');
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    if (this.canvas && this.stageBox) {
      const res = resizeCanvasToContainer(this.canvas, this.stageBox);
      this.width = res.width;
      this.height = res.height;
    }
    this.resizeHandler = () => {
      if (this.canvas && this.stageBox) {
        const res = resizeCanvasToContainer(this.canvas, this.stageBox);
        this.width = res.width;
        this.height = res.height;
      }
    };
    window.addEventListener('resize', this.resizeHandler);
    this.renderCanvas();
  }

  private detachCanvasListeners(): void {
    if (this.resizeHandler) {
      window.removeEventListener('resize', this.resizeHandler);
      this.resizeHandler = null;
    }
  }

  public update(dt: number): void {
    this.time += dt;
    if (this.celebration.isActive()) {
      this.celebration.update(dt, this.width * 0.5, this.height * 0.54);
    }
    this.renderCanvas();
  }

  private renderCanvas(): void {
    if (!this.ctx) return;
    const c = this.ctx;
    c.clearRect(0, 0, this.width, this.height);

    const cx = this.width * 0.5;
    const cy = this.height * 0.54;
    const spriteSize = Math.min(118, this.width * 0.62, this.height * 0.66);
    const img = loadSprite(getShizukuSprite(this.getShizukuLevelForQuiz()));

    if (this.celebration.isActive()) {
      this.celebration.drawShizukuCelebrating(c, img, cx, cy, spriteSize, spriteSize);
    } else {
      drawSpriteFitted(c, img, cx, cy + Math.sin(this.time * 3) * 6, spriteSize, spriteSize);
    }
    this.celebration.drawFront(c);
  }

  public destroy(): void {
    this.detachCanvasListeners();
  }
}
