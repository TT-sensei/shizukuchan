import { sound } from './audio';
import { ModalCelebrationOverlay } from './celebrationFx';
import { GoalView } from './goalView';
import { MapView } from './mapView';
import { loadSavedState, saveGameProgress } from './platform';
import { QuizView } from './quizView';
import { getNaviForStage, getShizukuSprite, r, STAGE_ORDER, STAGES } from './ruby';
import { preloadAllSprites } from './stages/canvasUtils';
import { createStage1Intake } from './stages/stage1Intake';
import { createStage2GritChamber } from './stages/stage2GritChamber';
import { createStage3ReceivingWell } from './stages/stage3ReceivingWell';
import { createStage4RapidMixing } from './stages/stage4RapidMixing';
import { createStage5Flocculation } from './stages/stage5Flocculation';
import { createStage6Sedimentation } from './stages/stage6Sedimentation';
import { createStage7Filtration } from './stages/stage7Filtration';
import { createStage8Disinfection } from './stages/stage8Disinfection';
import { createStage9Distribution } from './stages/stage9Distribution';
import type { GameProgress, ScreenMode, StageCallbacks, StageController, StageId } from './types';

const hudBar = document.getElementById('hud-bar') as HTMLElement;
const mainStage = document.getElementById('main-stage') as HTMLElement;
const mudVignette = document.getElementById('mud-vignette') as HTMLElement;

let mode: ScreenMode = 'title';
let paused = false;
let toastTimer: number | null = null;
let toastEl: HTMLElement | null = null;
let stageElapsedSec = 0;

function makeInitialCleared(): Record<StageId, boolean> {
  return { 1: false, 2: false, 3: false, 4: false, 5: false, 6: false, 7: false, 8: false, 9: false };
}

function makeInitialRecords(): GameProgress['records'] {
  return {
    1: { clearCount: 0, bestTimeSec: null },
    2: { clearCount: 0, bestTimeSec: null },
    3: { clearCount: 0, bestTimeSec: null },
    4: { clearCount: 0, bestTimeSec: null },
    5: { clearCount: 0, bestTimeSec: null },
    6: { clearCount: 0, bestTimeSec: null },
    7: { clearCount: 0, bestTimeSec: null },
    8: { clearCount: 0, bestTimeSec: null },
    9: { clearCount: 0, bestTimeSec: null },
  };
}

const progress: GameProgress = {
  cleared: makeInitialCleared(),
  records: makeInitialRecords(),
  quizRecord: {
    plays: 0,
    bestFirstTry: 0,
    totalQuestions: 9,
  },
  currentStage: null,
  shizukuLevel: 0,
  muted: false,
};

let activeMapView: MapView | null = null;
let activeGoalView: GoalView | null = null;
let activeQuizView: QuizView | null = null;
let activeStageCtrl: StageController | null = null;
let activeModalFx: ModalCelebrationOverlay | null = null;
let activeModalBackdrop: HTMLElement | null = null;

function countStamps(): number {
  return STAGE_ORDER.filter((id) => progress.cleared[id]).length;
}

function updateVignette(): void {
  // Soft brownish vignette clears smoothly across all 9 stages!
  const cleared = countStamps();
  const opacity = Math.max(0, 0.72 * (1 - cleared / 8));
  mudVignette.style.opacity = opacity.toFixed(2);
}

function renderHud(): void {
  const earnedCount = countStamps();
  const stampsHtml = STAGE_ORDER.map((id) => {
    const earned = progress.cleared[id];
    const meta = STAGES[id];
    return `
      <div class="stamp-slot stamp-slot-compact ${earned ? 'earned' : ''}" title="${id}. ${meta.plainName}">
        <span class="stamp-dot">${earned ? '★' : id}</span>
      </div>
    `;
  }).join('');

  const isQuiz = mode === 'quiz';
  hudBar.innerHTML = `
    <div class="hud-brand">
      <img class="hud-shizuku-mini" src="${getShizukuSprite(progress.shizukuLevel)}" alt="しずくちゃん">
      <span class="hud-brand-text">${r('浄水場', 'じょうすいじょう')}たんけん</span>
    </div>
    <div class="stamp-rack stamp-rack-9" aria-label="探検スタンプ">
      <span class="stamp-counter-pill">★ ${earnedCount}/9</span>
      ${stampsHtml}
    </div>
    <div class="hud-actions">
      <button class="btn ${isQuiz ? 'btn-gold' : 'btn-soft'} btn-hud-quiz" data-quiz-btn aria-label="クイズコーナー">
        <span class="quiz-q-badge">?</span> <span class="hud-quiz-label">クイズ</span>
      </button>
      <button class="btn btn-soft btn-icon" data-mute-btn aria-label="おとのきりかえ">
        ${sound.isMuted() ? '🔇' : '🔊'}
      </button>
    </div>
  `;

  hudBar.querySelector('[data-quiz-btn]')?.addEventListener('click', () => {
    sound.unlock();
    sound.playPlop();
    if (mode === 'quiz') {
      openMap(false);
    } else {
      openQuiz();
    }
  });

  hudBar.querySelector('[data-mute-btn]')?.addEventListener('click', () => {
    sound.unlock();
    progress.muted = sound.toggleMute();
    renderHud();
  });

  updateVignette();
  syncWindowGameState();
}

function showToast(html: string, isGood = false): void {
  if (toastEl) {
    toastEl.remove();
    toastEl = null;
  }
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
    toastTimer = null;
  }
  const el = document.createElement('div');
  el.className = `feedback-toast ${isGood ? 'is-good' : ''}`;
  el.innerHTML = html;
  mainStage.appendChild(el);
  toastEl = el;
  toastTimer = window.setTimeout(() => {
    if (toastEl === el) {
      el.remove();
      toastEl = null;
    }
  }, 3400);
}

function clearModalFx(): void {
  if (activeModalFx) {
    activeModalFx.destroy();
    activeModalFx = null;
  }
  if (activeModalBackdrop) {
    activeModalBackdrop.remove();
    activeModalBackdrop = null;
  }
}

function clearActiveViews(): void {
  clearModalFx();
  if (activeMapView) {
    activeMapView.destroy();
    activeMapView = null;
  }
  if (activeGoalView) {
    activeGoalView.destroy();
    activeGoalView = null;
  }
  if (activeQuizView) {
    activeQuizView.destroy();
    activeQuizView = null;
  }
  if (activeStageCtrl) {
    activeStageCtrl.destroy();
    activeStageCtrl = null;
  }
  if (toastEl) {
    toastEl.remove();
    toastEl = null;
  }
}

function syncWindowGameState(): void {
  if (!window.game) return;
  const stamps = countStamps();
  window.game.state = {
    screen: mode === 'title' ? 'title' : mode === 'goal' ? 'gameover' : 'playing',
    mode,
    score: stamps * 100 + progress.quizRecord.bestFirstTry * 20,
    lives: 3,
    player: {
      shizukuLevel: progress.shizukuLevel,
      stamps,
      currentStage: progress.currentStage,
    },
    cleared: { ...progress.cleared },
    quizBest: progress.quizRecord.bestFirstTry,
  };
}

function openMap(showTitle = false): void {
  clearActiveViews();
  mode = showTitle ? 'title' : 'map';
  progress.currentStage = null;
  renderHud();
  sound.setAmbience(showTitle ? 'none' : 'map', 0.5, progress.shizukuLevel);

  activeMapView = new MapView(progress);
  activeMapView.mount(mainStage, progress, showTitle, {
    onStartFromTitle: () => {
      openMap(false);
    },
    onSelectStage: (stageId) => {
      openStage(stageId);
    },
    onOpenGoal: () => {
      openGoal();
    },
    onOpenQuiz: () => {
      openQuiz();
    },
    showToast,
  });
  syncWindowGameState();
}

function openQuiz(): void {
  clearActiveViews();
  mode = 'quiz';
  progress.currentStage = null;
  renderHud();
  sound.setAmbience('map', 0.45, Math.max(2, progress.shizukuLevel));

  activeQuizView = new QuizView(progress, {
    onBackToMap: () => {
      openMap(false);
    },
    onQuizFinish: (firstTryCorrect, total) => {
      progress.quizRecord.plays += 1;
      progress.quizRecord.totalQuestions = total;
      if (firstTryCorrect > progress.quizRecord.bestFirstTry) {
        progress.quizRecord.bestFirstTry = firstTryCorrect;
      }
      saveGameProgress(progress);
      syncWindowGameState();
    },
    showToast,
  });
  activeQuizView.mount(mainStage);
  syncWindowGameState();
}

function openGoal(): void {
  clearActiveViews();
  mode = 'goal';
  progress.currentStage = null;
  progress.shizukuLevel = 4;
  renderHud();
  sound.setAmbience('goal', 0.85, 4);
  sound.playGoalFanfare();

  activeGoalView = new GoalView();
  activeGoalView.mount(mainStage, {
    onReplayAll: () => {
      for (const id of STAGE_ORDER) {
        progress.cleared[id] = false;
      }
      progress.shizukuLevel = 0;
      saveGameProgress(progress);
      openMap(false);
    },
    onBackToMap: () => {
      openMap(false);
    },
    onOpenQuiz: () => {
      openQuiz();
    },
  });
  syncWindowGameState();
}

function showStageClearModal(stageId: StageId): void {
  clearModalFx();
  const meta = STAGES[stageId];
  const prevLevel = progress.shizukuLevel;
  const wasAlreadyCleared = progress.cleared[stageId];
  progress.cleared[stageId] = true;
  if (meta.evolveToLevel > progress.shizukuLevel) {
    progress.shizukuLevel = meta.evolveToLevel;
  }

  const rec = progress.records[stageId];
  const clearTime = Math.max(1, Math.round(stageElapsedSec * 10) / 10);
  const isNewBest = rec.bestTimeSec === null || clearTime < rec.bestTimeSec;
  rec.clearCount += 1;
  if (isNewBest) {
    rec.bestTimeSec = clearTime;
  }
  saveGameProgress(progress);

  renderHud();
  sound.updateAmbienceParams(0.65, progress.shizukuLevel);
  sound.playStageClear();

  const evolved = progress.shizukuLevel > prevLevel;
  const isFinal = stageId === 9 && countStamps() === STAGE_ORDER.length;
  const bestLabel = rec.bestTimeSec !== null ? `${rec.bestTimeSec.toFixed(1)}びょう` : '-';

  const backdrop = document.createElement('div');
  backdrop.className = 'clear-modal-backdrop';
  backdrop.innerHTML = `
    <div class="clear-modal">
      <div class="clear-stamp-banner">
        ${wasAlreadyCleared ? `✨ ${meta.stampLabelHtml} リプレイクリア！` : `★ ${meta.stampLabelHtml} ゲット！（${countStamps()}/9）`}
      </div>
      <h2 style="margin:0;color:#01579b;font-size:clamp(20px,2.5vw,27px);">
        ${meta.circleNum} ${meta.nameHtml} クリア！
      </h2>
      <div class="clear-record-pill">
        <span>⏱ タイム：<strong>${clearTime.toFixed(1)}びょう</strong></span>
        <span>🏆 ベスト：<strong>${bestLabel}</strong>${isNewBest && rec.clearCount > 1 ? ' 🎉NEW!' : ''}</span>
        <span>⭐ クリア：<strong>${rec.clearCount}${r('回', 'かい')}め</strong></span>
      </div>
      <div class="clear-evolve-row">
        ${evolved ? `<img class="clear-shizuku clear-shizuku-prev" src="${getShizukuSprite(prevLevel)}" alt="まえのしずくちゃん"><span class="clear-evolve-arrow">➡</span>` : ''}
        <div class="clear-shizuku-stage" data-celebrate-target>
          <div class="clear-shizuku-rays" aria-hidden="true"></div>
          <div class="clear-shizuku-halo" aria-hidden="true"></div>
          <span class="clear-sparkle-orb orb-1" aria-hidden="true">✦</span>
          <span class="clear-sparkle-orb orb-2" aria-hidden="true">✧</span>
          <span class="clear-sparkle-orb orb-3" aria-hidden="true">✦</span>
          <img class="clear-shizuku is-celebrating" src="${getShizukuSprite(progress.shizukuLevel)}" alt="よろこぶしずくちゃん">
        </div>
      </div>
      <div style="font-weight:800;color:#0277bd;font-size:clamp(14px,1.55vw,17px);line-height:1.6;">
        「${meta.shizukuClearLineHtml}」
      </div>
      <div class="clear-navi-row">
        <img src="${getNaviForStage(stageId).file}" alt="${getNaviForStage(stageId).name}">
        <span>${getNaviForStage(stageId).name}（${getNaviForStage(stageId).role}）「${getNaviForStage(stageId).clearLine}」</span>
      </div>
      <div class="clear-learn-box">
        <div class="clear-learn-tag">おぼえよう！ ${meta.learnWordHtml}</div>
        <div>${meta.learnSummaryHtml}</div>
      </div>
      <div class="clear-modal-actions">
        <button class="btn btn-soft" data-replay-stage-btn>↻ もういちどあそぶ</button>
        <button class="btn ${isFinal ? 'btn-gold' : 'btn-primary'}" data-next-btn>
          ${isFinal ? `🏆 ゴール${r('画面', 'がめん')}へすすむ！` : `マップにもどって つぎへすすむ！`}
        </button>
      </div>
    </div>
  `;

  backdrop.querySelector('[data-replay-stage-btn]')?.addEventListener('click', () => {
    sound.playPlop();
    clearModalFx();
    openStage(stageId);
  });

  backdrop.querySelector('[data-next-btn]')?.addEventListener('click', () => {
    sound.playPlop();
    clearModalFx();
    if (isFinal) {
      openGoal();
    } else {
      openMap(false);
    }
  });

  mainStage.appendChild(backdrop);
  activeModalBackdrop = backdrop;
  const targetEl = backdrop.querySelector<HTMLElement>('[data-celebrate-target]');
  activeModalFx = new ModalCelebrationOverlay(backdrop, targetEl);
}

function openStage(stageId: StageId): void {
  clearActiveViews();
  mode = 'stage';
  progress.currentStage = stageId;
  stageElapsedSec = 0;
  renderHud();

  const stageAmbience = {
    1: { scene: 'intake' as const, intensity: 0.55 },
    2: { scene: 'intake' as const, intensity: 0.5 },
    3: { scene: 'sedimentation' as const, intensity: 0.52 },
    4: { scene: 'sedimentation' as const, intensity: 0.6 },
    5: { scene: 'sedimentation' as const, intensity: 0.45 },
    6: { scene: 'sedimentation' as const, intensity: 0.5 },
    7: { scene: 'filtration' as const, intensity: 0.44 },
    8: { scene: 'disinfection' as const, intensity: 0.46 },
    9: { scene: 'distribution' as const, intensity: 0.5 },
  }[stageId];
  sound.setAmbience(stageAmbience.scene, stageAmbience.intensity, progress.shizukuLevel);

  const callbacks: StageCallbacks = {
    onComplete: (id) => {
      showStageClearModal(id);
    },
    onRestart: (id) => {
      openStage(id);
    },
    onBackToMap: () => {
      openMap(false);
    },
    showToast,
  };

  if (stageId === 1) activeStageCtrl = createStage1Intake(callbacks);
  else if (stageId === 2) activeStageCtrl = createStage2GritChamber(callbacks);
  else if (stageId === 3) activeStageCtrl = createStage3ReceivingWell(callbacks);
  else if (stageId === 4) activeStageCtrl = createStage4RapidMixing(callbacks);
  else if (stageId === 5) activeStageCtrl = createStage5Flocculation(callbacks);
  else if (stageId === 6) activeStageCtrl = createStage6Sedimentation(callbacks);
  else if (stageId === 7) activeStageCtrl = createStage7Filtration(callbacks);
  else if (stageId === 8) activeStageCtrl = createStage8Disinfection(callbacks);
  else activeStageCtrl = createStage9Distribution(callbacks);

  activeStageCtrl.mount(mainStage);
  syncWindowGameState();
}

function step(dt: number): void {
  if (paused) return;
  const clamped = Math.min(0.05, Math.max(0, dt));
  if (mode === 'stage' && !activeModalBackdrop) {
    stageElapsedSec += clamped;
  }
  activeMapView?.update(clamped);
  activeGoalView?.update(clamped);
  activeQuizView?.update(clamped);
  activeStageCtrl?.update(clamped);
  activeModalFx?.update(clamped);
}

let lastTs = performance.now();
function loop(ts: number): void {
  const dt = (ts - lastTs) / 1000;
  lastTs = ts;
  step(dt);
  requestAnimationFrame(loop);
}

window.game = {
  state: {
    screen: 'title',
    mode: 'title',
    score: 0,
    lives: 3,
    player: { shizukuLevel: 0, stamps: 0, currentStage: null },
    cleared: makeInitialCleared(),
    quizBest: 0,
  },
  sim(seconds: number) {
    const steps = Math.max(1, Math.ceil(seconds / 0.016));
    const dt = seconds / steps;
    for (let i = 0; i < steps; i++) step(dt);
    syncWindowGameState();
  },
  pause() {
    paused = true;
  },
  resume() {
    paused = false;
  },
  openStage(stageId: StageId) {
    openStage(stageId);
  },
  openQuiz() {
    openQuiz();
  },
  quizCorrectIndex() {
    return activeQuizView?.getCurrentCorrectIndex() ?? null;
  },
  completeCurrentStage() {
    if (progress.currentStage) {
      showStageClearModal(progress.currentStage);
    }
  },
  goToGoal() {
    for (const id of STAGE_ORDER) progress.cleared[id] = true;
    progress.shizukuLevel = 4;
    openGoal();
  },
};

preloadAllSprites();
openMap(true);
requestAnimationFrame(loop);

// Hydrate saved records asynchronously without blocking title screen boot
void loadSavedState().then((saved) => {
  if (!saved) return;
  for (const id of STAGE_ORDER) {
    if (saved.cleared?.[id]) progress.cleared[id] = true;
    if (saved.records?.[id]) {
      progress.records[id] = {
        clearCount: saved.records[id].clearCount ?? 0,
        bestTimeSec: saved.records[id].bestTimeSec ?? null,
      };
    }
  }
  if (saved.quizRecord) {
    progress.quizRecord = {
      plays: saved.quizRecord.plays ?? 0,
      bestFirstTry: saved.quizRecord.bestFirstTry ?? 0,
      totalQuestions: saved.quizRecord.totalQuestions ?? 9,
    };
  }
  if (typeof saved.shizukuLevel === 'number') {
    progress.shizukuLevel = Math.max(0, Math.min(4, saved.shizukuLevel)) as 0 | 1 | 2 | 3 | 4;
  }
  renderHud();
  if (mode === 'map') {
    openMap(false);
  }
});
