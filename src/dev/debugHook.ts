/**
 * 개발 모드 전용 확인 도구 (배포 빌드에 포함되지 않음).
 * 브라우저 콘솔·자동 확인 스크립트에서 window.__ttang 으로 상태를 읽고, 칸의 화면 위치를 얻는다.
 */
import type { GameStore } from '../game/store';
import { cellToScreen } from '../logic/grid';
import type { Cell } from '../logic/types';
import type { BoardView } from '../view/board';

export function installDebugHook(d: { store: GameStore; board: BoardView; scroller: HTMLElement; stageId: string }): void {
  // 예시 해답 기록: 연결에 성공한 순간의 배치를 exampleSolution 형식으로 남긴다 (화면이 메인으로 넘어가도 유지)
  d.store.subscribe((state) => {
    if (!d.store.isConnected()) return;
    const solution = state.placed.map((p) => ({ coneId: p.coneId, anchor: [p.anchor.col, p.anchor.row] }));
    const all = JSON.parse(localStorage.getItem('ttang-solutions') ?? '{}') as Record<string, unknown>;
    all[d.stageId] = solution;
    try { localStorage.setItem('ttang-solutions', JSON.stringify(all)); } catch { /* 개발용 기록이라 실패해도 무시 */ }
    console.info(`[예시 해답] ${d.stageId}`, JSON.stringify(solution));
  });

  const api = {
    store: d.store,
    connected: () => d.store.isConnected(),
    /** 칸 중심의 브라우저 좌표 (보드 SVG 행렬 사용) */
    cellToClient(cell: Cell): { x: number; y: number } {
      const p = cellToScreen(cell, { x: 0, y: 0 });
      const m = d.board.svg.getScreenCTM();
      if (!m) return { x: NaN, y: NaN };
      const q = new DOMPoint(p.x, p.y).matrixTransform(m);
      return { x: q.x, y: q.y };
    },
    clientToCell: (x: number, y: number) => d.board.clientToCell(x, y),
    scroller: d.scroller,
  };
  (window as unknown as { __ttang: typeof api }).__ttang = api;
}
