export type StageId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export type ScreenMode = 'title' | 'map' | 'stage' | 'goal' | 'quiz';

export interface StageRecord {
  clearCount: number;
  bestTimeSec: number | null;
}

export interface QuizRecord {
  plays: number;
  // ノーミス正解数（ヒントも まちがいも なしで正解した問題数）。
  // 旧セーブの値も同じフィールド名のままノーミス基準として引き継ぐ。
  bestFirstTry: number;
  totalQuestions: number;
}

export interface GameProgress {
  cleared: Record<StageId, boolean>;
  records: Record<StageId, StageRecord>;
  quizRecord: QuizRecord;
  currentStage: StageId | null;
  shizukuLevel: 0 | 1 | 2 | 3 | 4;
  muted: boolean;
}

export interface StageController {
  mount(container: HTMLElement): void;
  update(dt: number): void;
  destroy(): void;
}

export interface StageCallbacks {
  onComplete: (stageId: StageId) => void;
  onRestart?: (stageId: StageId) => void;
  onBackToMap: () => void;
  showToast: (html: string, isGood?: boolean) => void;
}

export interface GameHandle {
  state: {
    screen: 'title' | 'playing' | 'gameover';
    mode: ScreenMode;
    score: number;
    lives: number;
    player: {
      shizukuLevel: number;
      stamps: number;
      currentStage: StageId | null;
    };
    cleared: Record<StageId, boolean>;
    quizBest: number;
  };
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  openStage(stageId: StageId): void;
  openQuiz(): void;
  quizCorrectIndex(): number | null;
  completeCurrentStage(): void;
  goToGoal(): void;
}

declare global {
  interface Window {
    game?: GameHandle;
    pillowfort?: {
      storage?: {
        get<T = unknown>(key: string, defaultValue?: T): Promise<T | null>;
        set<T>(key: string, value: T): Promise<T>;
        delete?(key: string): Promise<void>;
      };
      gamepad?: unknown;
      multiplayer?: unknown;
    };
  }
}
