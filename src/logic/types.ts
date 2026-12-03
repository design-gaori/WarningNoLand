/** 칸 좌표 (G-3). 게임 상태·판정은 이 좌표로만 다룬다. */
export interface Cell {
  readonly col: number;
  readonly row: number;
}

/** 안전콘 정의 (G-9) */
export interface ConeDef {
  readonly id: string;
  /** 기준 칸 (0,0)에 대한 상대 칸 좌표. 회전 없음(2-4). */
  readonly pattern: readonly Cell[];
  readonly asset: { readonly piece: string; readonly icon: string };
}

/** 스테이지에서 쓸 콘 종류와 처음 수량 */
export interface StageConeSupply {
  readonly coneId: string;
  readonly count: number;
}

export interface PlacementSpec {
  readonly coneId: string;
  readonly anchor: Cell;
}

/** 스테이지 정의 (G-10 + Q21: 격자는 배치 가능한 칸 목록으로 정의) */
export interface StageDef {
  readonly id: string;
  readonly name: string;
  /** 콘을 놓을 수 있는 빈 칸 (땅 칸은 포함하지 않음) */
  readonly cells: readonly Cell[];
  readonly start: readonly Cell[];
  readonly end: readonly Cell[];
  /** 중간 섬. 섬마다 칸 목록 하나. */
  readonly islands: readonly (readonly Cell[])[];
  readonly cones: readonly StageConeSupply[];
  /**
   * 처음부터 격자에 놓여 있고 옮길 수 없는 콘 (stage5 똥 콘, 2026-12-03 사용자 답변).
   * 그 칸에는 다른 콘을 놓을 수 없고, 시작~도착 연결에는 치지 않는다(장애물). 보관함 수량과 무관.
   */
  readonly fixed?: readonly PlacementSpec[];
  /** 들어올 때 띄우는 안내 팝업 (Figma stage5 info 89:7498). 팝업 밖을 누르면 닫힘 */
  readonly info?: { readonly title: string; readonly lines: readonly string[] };
  /** 하단 안내 띠 문구를 이 스테이지만 바꿀 때 (Figma stage5, 2026-12-03). 없으면 공통 문구(layout.ts) */
  readonly ticker?: readonly { readonly text: string; readonly lang: 'ko' | 'en' }[];
  /** 풀 수 있는지 확인용 예시 해답 (10-4-1) */
  readonly exampleSolution?: readonly PlacementSpec[];
  /** 하늘 배경 그라디언트(위 → 아래). 없으면 기본 파란 하늘(tokens.css) */
  readonly sky?: StageSky;
  /** 화면 배치(보드 위치·구름·점). 그리기 전용 값(디자인 px). 없으면 stage1 배치(view/layout.ts) */
  readonly scene?: StageScene;
}

/**
 * 스테이지 화면 배치 — Figma 스테이지 프레임 기준 디자인 px(1920 기준).
 * 렌더링에만 쓰고, 게임 규칙·판정에는 쓰지 않는다.
 */
export interface StageScene {
  /** 시작 땅 (0,0) 칸 중심의 화면 위치 */
  readonly board: { readonly x: number; readonly y: number };
  /** 격자 한 칸의 가로(디자인 px). 없으면 Figma stage1 칸(236.121). 격자가 넓은 스테이지는 칸을 작게 그린다 */
  readonly cellW?: number;
  /**
   * 스크롤 면의 가로(디자인 px). 없으면 1920(화면 폭). 더 넓으면 옆으로도 넘길 수 있고,
   * 들어올 때 시작 땅이 BACK과 보관 카드 사이 가운데에 오도록 넘겨 둔다(stage5, 2026-12-03)
   */
  readonly width?: number;
  /** 구름: 바운딩 박스 + 뒤집기("y" = 위아래, "xy" = 180° 회전) */
  readonly clouds: readonly { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly flip: 'y' | 'xy' }[];
  /** 흐린 점: 왼쪽 위 + 지름 */
  readonly dots: readonly { readonly x: number; readonly y: number; readonly d: number }[];
}

/** 스테이지 하늘 배경 색 (Figma 스테이지 프레임의 세로 그라디언트) */
export interface StageSky {
  readonly top: string;
  readonly bottom: string;
}

/** 보드에 놓인 콘 하나 */
export interface PlacedCone {
  readonly instanceId: string;
  readonly coneId: string;
  /** 기준 칸 (0,0)이 놓인 칸 */
  readonly anchor: Cell;
  /** 스테이지의 고정 콘(StageDef.fixed): 옮기기·회수 불가, 연결에 안 침 */
  readonly fixed?: boolean;
}

/** 게임 상태. 화면 좌표(px)는 넣지 않는다. */
export interface GameState {
  readonly placed: readonly PlacedCone[];
  /** 콘 종류별 보관함 남은 수 */
  readonly storage: Readonly<Record<string, number>>;
  readonly nextInstance: number;
}

export type PlacementFailure = 'out-of-grid' | 'land' | 'occupied';
export type ActionFailure = PlacementFailure | 'no-stock' | 'unknown-cone' | 'unknown-instance' | 'fixed';
