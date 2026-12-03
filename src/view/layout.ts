import type { StageScene } from '../logic/types';

/**
 * Figma stage1(1:252) 배치 값 — 디자인 px (1920 기준).
 * 렌더링 전용 상수. 게임 규칙·상태와 무관하다.
 */
export const STAGE1_LAYOUT = {
  /** Figma 수정(7:194, 1:648): BACK이 왼쪽 위, RESTART는 그 아래 */
  back: { x: 70, y: 47 },
  restart: { x: 70, y: 225.019, w: 236.121, h: 147.019 },
  /**
   * 격자 화면 확대·축소 버튼 (Figma Frame 36 = +, Frame 35 = −; 2026-12-03 추가). 90 × 57 흰 마름모.
   * levels: 누를 때마다 한 칸씩 바뀌는 배율 (1 = Figma 크기). 최소·최대는 가정값
   * - 0.6: stage2~4처럼 긴 격자도 노트북 화면에 거의 다 들어오는 정도
   * - 1.6: 칸 하나가 화면 가로의 약 1/5. 그 이상은 콘이 화면을 덮어 옮기기 어려움
   */
  zoom: { x: 1450, inY: 62, outY: 137, w: 90, h: 57, levels: [0.6, 0.75, 0.9, 1, 1.15, 1.35, 1.6] },
  /** 보관 영역: 오른쪽 끝 x = 1850 고정. 카드 원래 크기 263×320, 간격 8(Q36) */
  storage: { x: 1587, y: 48, w: 263, right: 1850, cardW: 263, cardH: 320, gap: 8 },
  /** 안내 띠: 높이 48, 글자 20 (위아래 여백 14씩). minFontPx = 화면에서의 최소 글자 크기(가정 G1) */
  ticker: { h: 48, fontSize: 20, minFontPx: 12, texts: [
    // Figma 수정본(2026-11-26, 1:645): 한글 18px(YES Gothic ExtraBold) / 영문 20px(Outfit Bold)
    { text: '안전콘과 안전콘을 연결하자!', lang: 'ko' },
    { text: 'Let’s connect the safety cones!', lang: 'en' },
    { text: '여러 콘들을 옮겨보세요 :)', lang: 'ko' },
    { text: 'Try moving the cones :)', lang: 'en' },
  ] },
  /**
   * 보드: Figma 격자 한 칸 236.121 × 147.019 → 기준 칸(198.63)의 1.18875배.
   * origin = 칸 (0,0)(시작 땅) 중심. Frame 22(70,48) + 칸 (825.82, 179.51)
   */
  board: { originX: 895.818, originY: 227.509, figmaCellW: 236.121 },
  /** 구름 (Union) — 위치·크기·뒤집기. 이미지 여백(inset)은 Figma 내보내기 값 */
  clouds: [
    { file: 'cloud-1', x: 142, y: 279, w: 381, h: 243.109, insetX: 0.063, insetY: 0.0987, transform: 'scaleY(-1)' },
    { file: 'cloud-2', x: 1920 - 178.9 - 255.1, y: 779, w: 255.1, h: 162.774, insetX: 0.0941, insetY: 0.1474, transform: 'rotate(180deg)' },
    { file: 'cloud-3', x: 1920 - 1097 - 369, y: 1844, w: 369, h: 235.452, insetX: 0.065, insetY: 0.1019, transform: 'rotate(180deg)' },
  ],
  /** 흐린 점 (Ellipse) — x, y, 지름, 이미지 여백 비율 */
  dots: [
    { file: 'dot-29', x: 425, y: 669, d: 29, inset: 0.2759 },
    { file: 'dot-21', x: 101, y: 282, d: 21, inset: 0.381 },
    { file: 'dot-21', x: 1920 - 488 - 21, y: 177, d: 21, inset: 0.381 },
    { file: 'dot-44', x: 224, y: 772, d: 44, inset: 0.2273 },
    { file: 'dot-51', x: 380, y: 1685, d: 51, inset: 0.2353 },
    { file: 'dot-51', x: 1536, y: 1524, d: 51, inset: 0.2353 },
    { file: 'dot-27', x: 1920 - 131 - 27, y: 1623, d: 27, inset: 0.2963 },
    { file: 'dot-46', x: 1920 - 552 - 46, y: 129, d: 46, inset: 0.2174 },
    // Frame 22 안의 Ellipse 12 (1:359): Frame(70,48) + (1284,1121)
    { file: 'dot-27', x: 70 + 1284, y: 48 + 1121, d: 27, inset: 0.2963 },
  ],
} as const;

/** 구름 그림(3장 모두 같은 모양, 크기만 다름). 이미지 여백(inset) = Figma 흐림 24px ÷ 크기 */
const CLOUD_ASSETS = [
  { file: 'cloud-1', w: 381, insetX: 0.063, insetY: 0.0987 },
  { file: 'cloud-2', w: 255.1, insetX: 0.0941, insetY: 0.1474 },
  { file: 'cloud-3', w: 369, insetX: 0.065, insetY: 0.1019 },
] as const;

/** 흐린 점 그림: 지름 → 흐림 여백(px). 그림 파일 = dot-{지름}.svg */
const DOT_PAD: Readonly<Record<number, number>> = { 16: 8, 21: 8, 24: 10, 27: 8, 29: 8, 30: 10, 41: 12, 44: 10, 46: 10, 51: 12 };

export interface CloudPlacement { readonly file: string; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly insetX: number; readonly insetY: number; readonly transform: string }
export interface DotPlacement { readonly file: string; readonly x: number; readonly y: number; readonly d: number; readonly inset: number }
export interface SceneLayout {
  readonly board: { readonly originX: number; readonly originY: number };
  readonly clouds: readonly CloudPlacement[];
  readonly dots: readonly DotPlacement[];
}

/**
 * 스테이지 화면 배치. 데이터의 scene이 있으면 그 값을, 없으면 stage1 배치를 쓴다.
 * 구름은 크기가 가장 가까운 그림을 늘려 쓴다(모양이 같으므로). 흐림 폭은 크기에 비례해 조금 달라질 수 있다(가정).
 */
export function sceneLayout(stage: { readonly scene?: StageScene }): SceneLayout {
  const s = stage.scene;
  if (!s) return { board: STAGE1_LAYOUT.board, clouds: STAGE1_LAYOUT.clouds, dots: STAGE1_LAYOUT.dots };
  return {
    board: { originX: s.board.x, originY: s.board.y },
    clouds: s.clouds.map((c) => {
      const a = CLOUD_ASSETS.reduce((best, x) => (Math.abs(x.w - c.w) < Math.abs(best.w - c.w) ? x : best));
      return { file: a.file, x: c.x, y: c.y, w: c.w, h: c.h, insetX: a.insetX, insetY: a.insetY, transform: c.flip === 'y' ? 'scaleY(-1)' : 'rotate(180deg)' };
    }),
    dots: s.dots.map((d) => {
      const pad = DOT_PAD[d.d];
      if (pad === undefined) throw new Error(`흐린 점 그림 없음: 지름 ${d.d} (assets/svg/figma/dot-${d.d}.svg)`);
      return { file: `dot-${d.d}`, x: d.x, y: d.y, d: d.d, inset: pad / d.d };
    }),
  };
}
