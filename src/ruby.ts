import type { StageId } from './types';

export function r(kanji: string, yomi: string): string {
  return `<ruby>${kanji}<rt>${yomi}</rt></ruby>`;
}

export interface StageMeta {
  id: StageId;
  circleNum: string;
  shortLabelHtml: string;
  nameHtml: string;
  plainName: string;
  missionTitleHtml: string;
  mapSubtitleHtml: string;
  mapIcon: string;
  stampLabelHtml: string;
  learnWordHtml: string;
  learnSummaryHtml: string;
  shizukuClearLineHtml: string;
  evolveToLevel: 0 | 1 | 2 | 3 | 4;
  waterTint: string;
}

export const STAGES: Record<StageId, StageMeta> = {
  1: {
    id: 1,
    circleNum: '①',
    shortLabelHtml: `${r('取水口', 'しゅすいこう')}`,
    nameHtml: `${r('取水口', 'しゅすいこう')}`,
    plainName: '取水口',
    missionTitleHtml: `${r('川', 'かわ')}の${r('水', 'みず')}を${r('取', 'と')}り${r('入', 'い')}れよう`,
    mapSubtitleHtml: `${r('川', 'かわ')}やダムから ${r('原水', 'げんすい')}を${r('取', 'と')}り${r('入', 'い')}れる`,
    mapIcon: '🏞️',
    stampLabelHtml: `${r('取水口', 'しゅすいこう')}スタンプ`,
    learnWordHtml: `${r('取水口', 'しゅすいこう')}・${r('原水', 'げんすい')}`,
    learnSummaryHtml: `${r('川', 'かわ')}やダムなどから${r('水', 'みず')}を${r('取', 'と')}り${r('入', 'い')}れるところを「<strong>${r('取水口', 'しゅすいこう')}</strong>」、とりいれたばかりの${r('水', 'みず')}を「<strong>${r('原水', 'げんすい')}</strong>」というよ！`,
    shizukuClearLineHtml: `やった！ ${r('原水', 'げんすい')}として${r('浄水場', 'じょうすいじょう')}に${r('入', 'はい')}ったよ！ つぎは${r('沈砂池', 'ちんさち')}で${r('大', 'おお')}きな${r('砂', 'すな')}をしずめよう！`,
    evolveToLevel: 0,
    waterTint: '#8d7b68',
  },
  2: {
    id: 2,
    circleNum: '②',
    shortLabelHtml: `${r('沈砂池', 'ちんさち')}`,
    nameHtml: `${r('沈砂池', 'ちんさち')}`,
    plainName: '沈砂池',
    missionTitleHtml: `${r('大', 'おお')}きな${r('砂', 'すな')}や${r('土', 'つち')}をしずめよう`,
    mapSubtitleHtml: `${r('大', 'おお')}きな${r('砂', 'すな')}や${r('土', 'つち')}を ${r('自然', 'しぜん')}にしずめる`,
    mapIcon: '🪨',
    stampLabelHtml: `${r('沈砂池', 'ちんさち')}スタンプ`,
    learnWordHtml: `${r('沈砂池', 'ちんさち')}`,
    learnSummaryHtml: `${r('水', 'みず')}の${r('中', 'なか')}にふくまれている${r('大', 'おお')}きな${r('砂', 'すな')}や${r('土', 'つち')}を、${r('自然', 'しぜん')}に${r('底', 'そこ')}へしずめて${r('取', 'と')}りのぞくのが「<strong>${r('沈砂池', 'ちんさち')}</strong>」だよ！`,
    shizukuClearLineHtml: `ごろごろした${r('大', 'おお')}きな${r('砂', 'すな')}がとれて かるくなったよ！ つぎは${r('着水井', 'ちゃくすいせい')}へいこう！`,
    evolveToLevel: 1,
    waterTint: '#9b8a74',
  },
  3: {
    id: 3,
    circleNum: '③',
    shortLabelHtml: `${r('着水井', 'ちゃくすいせい')}`,
    nameHtml: `${r('着水井', 'ちゃくすいせい')}`,
    plainName: '着水井',
    missionTitleHtml: `${r('水', 'みず')}の${r('量', 'りょう')}や${r('流', 'なが')}れをおちつかせよう`,
    mapSubtitleHtml: `${r('水', 'みず')}をうけいれ ${r('量', 'りょう')}と${r('流', 'なが')}れをちょうせい`,
    mapIcon: '🌊',
    stampLabelHtml: `${r('着水井', 'ちゃくすいせい')}スタンプ`,
    learnWordHtml: `${r('着水井', 'ちゃくすいせい')}`,
    learnSummaryHtml: `${r('浄水場', 'じょうすいじょう')}にとどいた${r('水', 'みず')}をいったんうけいれ、${r('水', 'みず')}の${r('量', 'りょう')}や${r('流', 'なが')}れをおちつかせてちょうせいするのが「<strong>${r('着水井', 'ちゃくすいせい')}</strong>」だよ！`,
    shizukuClearLineHtml: `ざぶざぶしていた${r('波', 'なみ')}がおちついたよ！ つぎは${r('混和池', 'こんわち')}で${r('薬品', 'やくひん')}をまぜよう！`,
    evolveToLevel: 1,
    waterTint: '#8fa5a8',
  },
  4: {
    id: 4,
    circleNum: '④',
    shortLabelHtml: `${r('混和池', 'こんわち')}`,
    nameHtml: `${r('混和池', 'こんわち')}`,
    plainName: '混和池',
    missionTitleHtml: `${r('凝集剤', 'ぎょうしゅうざい')}をいれてよくまぜよう`,
    mapSubtitleHtml: `${r('凝集剤', 'ぎょうしゅうざい')}をいれて すばやくまぜる`,
    mapIcon: '🧪',
    stampLabelHtml: `${r('混和池', 'こんわち')}スタンプ`,
    learnWordHtml: `${r('混和池', 'こんわち')}・${r('凝集剤', 'ぎょうしゅうざい')}`,
    learnSummaryHtml: `${r('細', 'こま')}かいどろやよごれをあつめやすくするため、「<strong>${r('凝集剤', 'ぎょうしゅうざい')}</strong>」という${r('薬品', 'やくひん')}をいれてよくまぜるのが「<strong>${r('混和池', 'こんわち')}</strong>」だよ！`,
    shizukuClearLineHtml: `${r('凝集剤', 'ぎょうしゅうざい')}がしっかりまざったよ！ つぎは${r('フロック形成池', 'ふろっくけいせいち')}でかたまりをつくろう！`,
    evolveToLevel: 2,
    waterTint: '#7daec2',
  },
  5: {
    id: 5,
    circleNum: '⑤',
    shortLabelHtml: `フロック${r('形成', 'けいせい')}`,
    nameHtml: `フロック${r('形成池', 'けいせいち')}`,
    plainName: 'フロック形成池',
    missionTitleHtml: `ゆっくりまぜてフロックをつくろう`,
    mapSubtitleHtml: `ゆっくりまぜて よごれのかたまりを作る`,
    mapIcon: '🫧',
    stampLabelHtml: `フロックスタンプ`,
    learnWordHtml: `フロック${r('形成池', 'けいせいち')}`,
    learnSummaryHtml: `${r('水', 'みず')}を<strong>ゆっくり</strong>かきまぜると、${r('細', 'こま')}かいよごれがくっつきあって「<strong>フロック</strong>」という${r('大', 'おお')}きなかたまりになるよ！`,
    shizukuClearLineHtml: `わあ！ こまかいよごれが${r('大', 'おお')}きなフロックになったよ！ つぎは${r('沈殿池', 'ちんでんち')}でしずめよう！`,
    evolveToLevel: 2,
    waterTint: '#6db8d9',
  },
  6: {
    id: 6,
    circleNum: '⑥',
    shortLabelHtml: `${r('沈殿池', 'ちんでんち')}`,
    nameHtml: `${r('沈殿池', 'ちんでんち')}`,
    plainName: '沈殿池',
    missionTitleHtml: `フロックを${r('底', 'そこ')}にしずめよう`,
    mapSubtitleHtml: `フロックをしずめ ${r('上', 'うえ')}のきれいな${r('水', 'みず')}をのこす`,
    mapIcon: '⬇️',
    stampLabelHtml: `${r('沈殿池', 'ちんでんち')}スタンプ`,
    learnWordHtml: `${r('沈殿池', 'ちんでんち')}`,
    learnSummaryHtml: `${r('大', 'おお')}きくなったフロックを${r('水', 'みず')}の${r('底', 'そこ')}にゆっくりしずめて、${r('上', 'うえ')}のほうによごれのすくない${r('水', 'みず')}をのこすのが「<strong>${r('沈殿池', 'ちんでんち')}</strong>」だよ！`,
    shizukuClearLineHtml: `フロックがしずんで すごくすきとおってきたよ！ つぎは${r('ろ過池', 'ろかち')}にいこう！`,
    evolveToLevel: 3,
    waterTint: '#4fc3f7',
  },
  7: {
    id: 7,
    circleNum: '⑦',
    shortLabelHtml: `${r('ろ過池', 'ろかち')}`,
    nameHtml: `${r('ろ過池', 'ろかち')}`,
    plainName: 'ろ過池',
    missionTitleHtml: `${r('砂', 'すな')}の${r('層', 'そう')}でこしてきれいにしよう`,
    mapSubtitleHtml: `${r('砂', 'すな')}などの${r('層', 'そう')}で ${r('小', 'ちい')}さなよごれをとる`,
    mapIcon: '⏳',
    stampLabelHtml: `${r('ろ過池', 'ろかち')}スタンプ`,
    learnWordHtml: `${r('ろ過池', 'ろかち')}`,
    learnSummaryHtml: `${r('水', 'みず')}を${r('砂', 'すな')}や${r('砂利', 'じゃり')}の${r('層', 'そう')}にとおして、${r('沈殿池', 'ちんでんち')}でとりきれなかった${r('小', 'ちい')}さなよごれを${r('取', 'と')}りのぞくのが「<strong>${r('ろ過池', 'ろかち')}</strong>」だよ！`,
    shizukuClearLineHtml: `みてみて！ とってもきれいな${r('水色', 'みずいろ')}になったよ！ あとすこし、${r('消毒設備', 'しょうどくせつび')}へいこう！`,
    evolveToLevel: 3,
    waterTint: '#29b6f6',
  },
  8: {
    id: 8,
    circleNum: '⑧',
    shortLabelHtml: `${r('消毒設備', 'しょうどくせつび')}`,
    nameHtml: `${r('消毒設備', 'しょうどくせつび')}`,
    plainName: '消毒設備',
    missionTitleHtml: `${r('塩素', 'えんそ')}で${r('消毒', 'しょうどく')}して${r('安全', 'あんぜん')}にしよう`,
    mapSubtitleHtml: `${r('塩素', 'えんそ')}で${r('消毒', 'しょうどく')}して ${r('安全', 'あんぜん')}な${r('水', 'みず')}にする`,
    mapIcon: '✨',
    stampLabelHtml: `${r('消毒', 'しょうどく')}スタンプ`,
    learnWordHtml: `${r('消毒設備', 'しょうどくせつび')}・${r('塩素', 'えんそ')}`,
    learnSummaryHtml: `${r('塩素', 'えんそ')}をつかって${r('消毒', 'しょうどく')}し、${r('水', 'みず')}の${r('中', 'なか')}にいる${r('目', 'め')}に${r('見', 'み')}えない${r('病原菌', 'びょうげんきん')}などが${r('病気', 'びょうき')}を${r('起', 'お')}こす${r('働', 'はたら')}きをおさえて、${r('安全', 'あんぜん')}にのめる${r('水', 'みず')}にするよ！すがたは のこっているけれど、はたらきは おやすみしているよ！`,
    shizukuClearLineHtml: `ピカピカの${r('安全', 'あんぜん')}な${r('水', 'みず')}になったよ！ さいごは${r('浄水池', 'じょうすいち')}・${r('配水池', 'はいすいち')}からみんなにとどけよう！`,
    evolveToLevel: 4,
    waterTint: '#03a9f4',
  },
  9: {
    id: 9,
    circleNum: '⑨',
    shortLabelHtml: `${r('浄水', 'じょうすい')}・${r('配水', 'はいすい')}`,
    nameHtml: `${r('浄水池', 'じょうすいち')}・${r('配水池', 'はいすいち')}`,
    plainName: '浄水池・配水池',
    missionTitleHtml: `${r('水', 'みず')}をためてみんなに${r('届', 'とど')}けよう！`,
    mapSubtitleHtml: `${r('水', 'みず')}をためて ${r('家庭', 'かてい')}・${r('学校', 'がっこう')}・${r('工場', 'こうじょう')}へ`,
    mapIcon: '🏘️',
    stampLabelHtml: `${r('配水', 'はいすい')}スタンプ`,
    learnWordHtml: `${r('浄水池', 'じょうすいち')}・${r('配水池', 'はいすいち')}`,
    learnSummaryHtml: `きれいになった${r('水', 'みず')}を「<strong>${r('浄水池', 'じょうすいち')}</strong>」にため、そのあと「<strong>${r('配水池', 'はいすいち')}</strong>」などをとおって${r('家庭', 'かてい')}や${r('学校', 'がっこう')}、${r('工場', 'こうじょう')}などに${r('届', 'とど')}けるよ！`,
    shizukuClearLineHtml: `やったね！ 9つの${r('工程', 'こうてい')}をクリアして、みんなに${r('安全', 'あんぜん')}な${r('水道水', 'すいどうすい')}を${r('届', 'とど')}けられたよ！`,
    evolveToLevel: 4,
    waterTint: '#00b0ff',
  },
};

export const STAGE_ORDER: StageId[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];

// ---- ナビキャラ（6人）----
// りく＝忍者、そら＝剣士、かい＝魔法使い、さく＝聖職者ヒーラー、
// つき＝弓使い、なみ＝守護騎士。顔画像は全員「07-encouraging」表情を
// assets/navi/ に自前配置（出どころ：TT-sensei のナビキャラクター素材集
// navi-character-、https://tt-sensei.github.io/navi-character-/）。
// 担当は工程の内容に合うように割り当て、9工程で全員が必ず出る。
// 3人は2工程担当：なみ②⑥、かい④⑤、さく⑦⑧。
export type NaviId = 'riku' | 'sora' | 'kai' | 'saku' | 'tsuki' | 'nami';

export interface NaviGuide {
  id: NaviId;
  name: string;
  role: string;
  file: string;
  clearLine: string;
}

export const NAVI_GUIDES: Record<NaviId, NaviGuide> = {
  riku: {
    id: 'riku',
    name: 'りく',
    role: '忍者',
    file: 'assets/navi/riku-07-encouraging.webp',
    clearLine: 'すばやかったね！ つぎは なにする？',
  },
  sora: {
    id: 'sora',
    name: 'そら',
    role: '剣士',
    file: 'assets/navi/sora-07-encouraging.webp',
    clearLine: 'まもりとどけたね！ つぎは なにする？',
  },
  kai: {
    id: 'kai',
    name: 'かい',
    role: '魔法使い',
    file: 'assets/navi/kai-07-encouraging.webp',
    clearLine: 'まほうみたいだね！ つぎは なにする？',
  },
  saku: {
    id: 'saku',
    name: 'さく',
    role: '聖職者ヒーラー',
    file: 'assets/navi/saku-07-encouraging.webp',
    clearLine: 'きれいになったね！ つぎは なにする？',
  },
  tsuki: {
    id: 'tsuki',
    name: 'つき',
    role: '弓使い',
    file: 'assets/navi/tsuki-07-encouraging.webp',
    clearLine: 'ねらいどおり！ つぎは なにする？',
  },
  nami: {
    id: 'nami',
    name: 'なみ',
    role: '守護騎士',
    file: 'assets/navi/nami-07-encouraging.webp',
    clearLine: 'まもれたね！ つぎは なにする？',
  },
};

// 工程ごとの担当ナビ：①りく ②なみ ③つき ④かい ⑤かい ⑥なみ ⑦さく ⑧さく ⑨そら
export const STAGE_NAVI: Record<StageId, NaviId> = {
  1: 'riku',
  2: 'nami',
  3: 'tsuki',
  4: 'kai',
  5: 'kai',
  6: 'nami',
  7: 'saku',
  8: 'saku',
  9: 'sora',
};

export function getNaviForStage(stageId: StageId): NaviGuide {
  return NAVI_GUIDES[STAGE_NAVI[stageId]];
}

export function getShizukuSprite(level: number): string {
  const clamped = Math.max(0, Math.min(4, Math.floor(level)));
  return `assets/sprites/shizuku_stage${clamped}.png`;
}

export function getMapDialogueHtml(clearedCount: number): string {
  const lines: string[] = [
    `「ぼく、きれいな${r('水', 'みず')}になってみんなの${r('家', 'いえ')}に${r('行', 'い')}きたいな！」<br><span style="font-size:0.86em;color:#0277bd;">まずは <strong>① ${r('取水口', 'しゅすいこう')}</strong> をタップしてみよう！</span>`,
    `「${r('川', 'かわ')}から${r('原水', 'げんすい')}として${r('入', 'はい')}れたよ！ つぎは <strong>② ${r('沈砂池', 'ちんさち')}</strong> で${r('大', 'おお')}きな${r('砂', 'すな')}をしずめよう！」`,
    `「${r('大', 'おお')}きな${r('砂', 'すな')}がとれたよ！ つぎは <strong>③ ${r('着水井', 'ちゃくすいせい')}</strong> で${r('水', 'みず')}の${r('流', 'なが')}れをおちつかせよう！」`,
    `「${r('流', 'なが')}れがおちついたね！ つぎは <strong>④ ${r('混和池', 'こんわち')}</strong> で${r('凝集剤', 'ぎょうしゅうざい')}をよくまぜよう！」`,
    `「${r('薬品', 'やくひん')}がまざったよ！ つぎは <strong>⑤ フロック${r('形成池', 'けいせいち')}</strong> でゆっくりまぜてかたまりをつくろう！」`,
    `「${r('大', 'おお')}きなフロックができたよ！ つぎは <strong>⑥ ${r('沈殿池', 'ちんでんち')}</strong> でフロックを${r('底', 'そこ')}にしずめよう！」`,
    `「すごくすきとおってきたよ！ つぎは <strong>⑦ ${r('ろ過池', 'ろかち')}</strong> で${r('砂', 'すな')}の${r('層', 'そう')}をとおろう！」`,
    `「きれいな${r('水色', 'みずいろ')}になったね！ つぎは <strong>⑧ ${r('消毒設備', 'しょうどくせつび')}</strong> で${r('塩素', 'えんそ')}をつかって${r('安全', 'あんぜん')}にしよう！」`,
    `「ピカピカで${r('安全', 'あんぜん')}な${r('水', 'みず')}になったよ！ さいごの <strong>⑨ ${r('浄水池', 'じょうすいち')}・${r('配水池', 'はいすいち')}</strong> からみんなにとどけよう！」`,
    `「やったね！ 9つのスタンプがぜんぶそろったよ！ ${r('横', 'よこ')}にスライドして、すきな${r('工程', 'こうてい')}をもういちど${r('探検', 'たんけん')}できるよ！」`,
  ];
  return lines[Math.max(0, Math.min(lines.length - 1, clearedCount))];
}
