/**
 * 콘 조작 (STEP 8): Pointer Events로 마우스·터치를 같은 코드로 처리.
 * 화면 좌표는 여기서 칸 좌표로 바꾼 뒤 상태 저장소(store)에 넘긴다. 게임 규칙은 logic/에만 있다.
 *
 * 규칙 출처
 * - 드래그 시작: 5px 이상 움직이면 드래그, 아니면 탭 (9-2-2)
 * - 탭: 배치된 콘 → 보관함 (4-8, 4-9) / 보관함 콘 → 아무 일 없음 (Q16)
 * - 놓을 위치: 잡은 칸이 포인터 칸에 오도록 (anchorForGrab, LOGIC 질문 2)
 * - 놓기 결과: dropCone (격자 밖·보관 영역 → 보관함, 땅·찬 칸 → 원래 자리; Q17·Q24·LOGIC 질문 3)
 * - 미리보기: 놓일 격자 칸을 흰색으로 (Q23)
 * - 입력 취소(pointercancel 등) → 원래 자리 (13-4, 9-2-7)
 * - 한 번에 하나만, 멀티터치 무시 (13-9)
 * - 드래그 중 화면 위·아래 끝 근처에서 자동 스크롤 (Q32)
 */
import { cellKey } from '../logic/grid';
import { anchorForGrab, patternCells } from '../logic/placement';
import type { DropResult, DropSource } from '../logic/state';
import type { Cell, ConeDef } from '../logic/types';
import type { GameStore } from '../game/store';
import type { BoardView } from './board';
import { ART_SCALE } from './coneArt';
import { clientToArt, grabbedPatternCell } from './grab';
import { clientToApp, type Viewport } from './viewport';

const TAP_SLOP_PX = 5;
const AUTO_SCROLL_EDGE_PX = 80;
const AUTO_SCROLL_MAX_PX = 18;

export interface InteractionDeps {
  readonly app: HTMLElement;
  readonly store: GameStore;
  readonly board: BoardView;
  readonly storageEl: HTMLElement;
  readonly scroller: HTMLElement;
  readonly dragLayer: HTMLElement;
  readonly boardScale: number;
  readonly getViewport: () => { vp: Viewport; winW: number };
  /** 격자 화면 확대 배율 (+/− 버튼, 1 = Figma 크기) */
  readonly getZoom: () => number;
  /** 바뀐 상태를 다시 그리기(드래그 중 숨길 콘 지정) */
  readonly rerender: (hiddenInstance?: string) => void;
  /** 안내 띠 높이(디자인 px) — 아래쪽 자동 스크롤 경계 */
  readonly getTickerH: () => number;
  /** 놓기가 끝난 뒤(연출·소리용, 판정에는 관여하지 않음) */
  readonly onDrop?: (source: DropSource, result: DropResult) => void;
}

/**
 * 자동 스크롤 한 프레임의 이동량(px, 앱 세로 방향). 0이면 스크롤 안 함 (Q32)
 * @param y 포인터의 앱 세로 좌표(px)  @param bottomEdge 안내 띠 위 끝(px)
 */
export function autoScrollDelta(y: number, bottomEdge: number): number {
  if (y < AUTO_SCROLL_EDGE_PX) return -AUTO_SCROLL_MAX_PX * (1 - Math.max(0, y) / AUTO_SCROLL_EDGE_PX);
  const start = bottomEdge - AUTO_SCROLL_EDGE_PX;
  if (y > start) return AUTO_SCROLL_MAX_PX * Math.min(1, (y - start) / AUTO_SCROLL_EDGE_PX);
  return 0;
}

interface Session {
  readonly pointerId: number;
  readonly source: DropSource;
  readonly cone: ConeDef;
  readonly artEl: SVGSVGElement;
  readonly artW: number;
  readonly artH: number;
  readonly svgPoint: { x: number; y: number };
  readonly grabbed: Cell;
  readonly startX: number;
  readonly startY: number;
  dragging: boolean;
  lastX: number;
  lastY: number;
  ghost?: SVGSVGElement;
  raf?: number;
}

export interface InteractionHandle {
  isBusy(): boolean;
  /** false면 새 조작을 받지 않는다 (결과 띠 표시 중, 13-9) */
  setEnabled(on: boolean): void;
  /** 화면을 떠날 때 이벤트 해제 */
  destroy(): void;
}

export function installInteraction(d: InteractionDeps): InteractionHandle {
  let s: Session | null = null;
  let enabled = true;
  const { store } = d;
  const ac = new AbortController();
  const signal = ac.signal;

  /**
   * 잡을 콘 그림 찾기.
   * - 보드: 콘 그림의 그려진 부분 (Q15)
   * - 보관함 (사용자 수정, 2026-11-19): 마우스는 카드의 흰 영역 어디든 → 그 카드의 콘
   *   터치(사용자 수정, 2026-12-08): 콘 그림의 그려진 부분만. 카드 흰 영역을 끌면 보관 영역 스크롤
   */
  const findArt = (target: EventTarget | null, mouse: boolean): SVGSVGElement | null => {
    if (!(target instanceof Element)) return null;
    const card = target.closest<HTMLElement>('.card');
    if (card && mouse) return card.querySelector<SVGSVGElement>('svg.art-storage');
    return target.closest<SVGSVGElement>('svg.art-cone, svg.art-storage');
  };

  // 콘·카드 위에서 시작한 터치는 브라우저 기본 스크롤 대신 직접 처리 (Q33)
  d.app.addEventListener(
    'touchstart',
    (e) => {
      if (e.target instanceof Element && e.target.closest('.card, svg.art-cone')) e.preventDefault();
    },
    { passive: false, signal },
  );

  const isOverStorage = (x: number, y: number): boolean => {
    const r = d.storageEl.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };

  /** 지금 포인터 위치에서 놓으면 기준 칸이 어디인지. null = 격자 밖(또는 보관 영역 위) */
  const targetAnchor = (sess: Session, x: number, y: number): Cell | null => {
    if (isOverStorage(x, y)) return null;
    const pc = d.board.clientToCell(x, y);
    const k = cellKey(pc);
    if (!store.rules.gridKeys.has(k) && !store.rules.landKeys.has(k)) return null;
    return anchorForGrab(pc, sess.grabbed);
  };

  const updatePreview = (sess: Session): void => {
    const anchor = targetAnchor(sess, sess.lastX, sess.lastY);
    if (!anchor) {
      d.board.setPreview(null);
      return;
    }
    const cells = patternCells(sess.cone, anchor).filter((c) => store.rules.gridKeys.has(cellKey(c)));
    d.board.setPreview(cells);
  };

  const moveGhost = (sess: Session): void => {
    if (!sess.ghost) return;
    const { vp, winW } = d.getViewport();
    const p = clientToApp(vp, winW, sess.lastX, sess.lastY);
    const k = ART_SCALE * d.boardScale * vp.u * d.getZoom(); // SVG 내부 1 → 화면 px (확대 배율 포함)
    sess.ghost.style.left = `${p.x - sess.svgPoint.x * k}px`;
    sess.ghost.style.top = `${p.y - sess.svgPoint.y * k}px`;
    sess.ghost.style.width = `${sess.artW * k}px`;
    sess.ghost.style.height = `${sess.artH * k}px`;
  };

  const autoScroll = (): void => {
    if (!s || !s.dragging) return;
    const { vp, winW } = d.getViewport();
    const p = clientToApp(vp, winW, s.lastX, s.lastY);
    const dy = autoScrollDelta(p.y, vp.appH - d.getTickerH() * vp.u);
    if (dy !== 0) {
      const before = d.scroller.scrollTop;
      d.scroller.scrollTop = before + dy;
      if (d.scroller.scrollTop !== before) updatePreview(s);
    }
    s.raf = requestAnimationFrame(autoScroll);
  };

  const beginDrag = (sess: Session): void => {
    sess.dragging = true;
    const ghost = sess.artEl.cloneNode(true) as SVGSVGElement;
    ghost.removeAttribute('x');
    ghost.removeAttribute('y');
    ghost.setAttribute('class', 'drag-ghost');
    ghost.style.visibility = 'visible';
    d.dragLayer.appendChild(ghost);
    sess.ghost = ghost;
    moveGhost(sess);
    if (sess.source.from === 'board') d.rerender(sess.source.instanceId);
    updatePreview(sess);
    sess.raf = requestAnimationFrame(autoScroll);
  };

  const finish = (): void => {
    const sess = s;
    if (!sess) return;
    s = null; // 먼저 비워서 lostpointercapture가 다시 들어와도 무시되게
    if (sess.raf !== undefined) cancelAnimationFrame(sess.raf);
    sess.ghost?.remove();
    d.board.setPreview(null);
    if (d.app.hasPointerCapture(sess.pointerId)) d.app.releasePointerCapture(sess.pointerId);
    d.rerender();
  };

  /*
   * 터치 스크롤 (사용자 수정, 2026-11-19): 콘이 아닌 곳을 손가락으로 끌면 화면을 위아래로 스크롤.
   * 휴대폰 세로에서는 앱을 90° 돌려 보여주기 때문에 브라우저 기본 스크롤 방향이 손가락 방향과 맞지 않아
   * 직접 처리한다(손가락 이동 → 앱 좌표로 바꿔 세로 이동량만 사용). 손을 떼면 짧게 미끄러지며 멈춘다.
   * 마우스 휠·트랙패드는 브라우저 기본 스크롤 그대로.
   */
  // 확대 버튼(2026-12-03)으로 화면이 가로로도 넓어질 수 있어 가로 이동도 함께 처리한다.
  // 마우스도 빈 곳을 끌면 화면이 움직인다(확대했을 때 휠만으로는 옆으로 가기 어려워서)
  // 보관 영역(카드) 터치 스크롤: 보관 영역은 화면 배율(--u)로 줄여 그리므로 손가락 이동(앱 px) ÷ u 만큼, 세로로만
  let pan: {
    pointerId: number;
    el: HTMLElement;
    k: number;
    horizontal: boolean;
    lastX: number;
    lastY: number;
    samples: { t: number; x: number; y: number }[];
  } | null = null;
  let inertiaRaf: number | undefined;
  const appPt = (e: PointerEvent): { x: number; y: number } => {
    const { vp, winW } = d.getViewport();
    return clientToApp(vp, winW, e.clientX, e.clientY);
  };
  const stopInertia = (): void => {
    if (inertiaRaf !== undefined) cancelAnimationFrame(inertiaRaf);
    inertiaRaf = undefined;
  };
  const endPan = (withInertia: boolean): void => {
    const p = pan;
    if (!p) return;
    pan = null;
    if (d.app.hasPointerCapture(p.pointerId)) d.app.releasePointerCapture(p.pointerId);
    if (!withInertia) return;
    const now = performance.now();
    const recent = p.samples.filter((q) => now - q.t < 100);
    const first = recent[0];
    const last = recent[recent.length - 1];
    if (!first || !last || last.t === first.t) return;
    let vx = p.horizontal ? ((last.x - first.x) / (last.t - first.t)) * 16 * p.k : 0; // px / 프레임(약 16ms)
    let v = ((last.y - first.y) / (last.t - first.t)) * 16 * p.k;
    const step = (): void => {
      if (Math.abs(v) < 0.5 && Math.abs(vx) < 0.5) {
        inertiaRaf = undefined;
        return;
      }
      p.el.scrollTop -= v;
      if (p.horizontal) p.el.scrollLeft -= vx;
      v *= 0.94;
      vx *= 0.94;
      inertiaRaf = requestAnimationFrame(step);
    };
    inertiaRaf = requestAnimationFrame(step);
  };

  d.app.addEventListener('pointerdown', (e) => {
    stopInertia();
    if (s || pan || !enabled) return; // 한 번에 하나만, 결과 띠 중에는 막음 (13-9)
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const artEl = findArt(e.target, e.pointerType === 'mouse');
    if (!artEl) {
      // 콘이 아닌 곳의 터치 → 스크롤 (카드 위면 보관 영역, 아니면 화면)
      const onCard = e.target instanceof Element && e.target.closest('.card') !== null;
      const el = onCard ? d.storageEl : d.scroller;
      if (e.target instanceof Node && el.contains(e.target)) {
        const { x, y } = appPt(e);
        const k = onCard ? 1 / d.getViewport().vp.u : 1;
        pan = { pointerId: e.pointerId, el, k, horizontal: !onCard, lastX: x, lastY: y, samples: [{ t: performance.now(), x, y }] };
        try {
          d.app.setPointerCapture(e.pointerId);
        } catch {
          // 캡처할 수 없는 포인터는 캡처 없이 진행
        }
      }
      return;
    }

    let source: DropSource;
    let coneId: string;
    if (artEl.classList.contains('art-storage')) {
      coneId = artEl.dataset.coneId ?? '';
      if ((store.getState().storage[coneId] ?? 0) <= 0) return; // 남은 수 0
      source = { from: 'storage', coneId };
    } else {
      const instanceId = artEl.dataset.instanceId ?? '';
      const pc = store.getState().placed.find((p) => p.instanceId === instanceId);
      if (!pc || pc.fixed) return; // 고정 콘(똥 콘)은 옮길 수 없음
      coneId = pc.coneId;
      source = { from: 'board', instanceId };
    }
    const cone = store.rules.cones.get(coneId);
    if (!cone) return;

    const vb = artEl.viewBox.baseVal;
    const raw = clientToArt(artEl, e.clientX, e.clientY, (x, y) => {
      const { vp, winW } = d.getViewport();
      return clientToApp(vp, winW, x, y);
    });
    // 카드 빈 곳을 잡으면 콘 그림 밖일 수 있음 → 그림 범위 안으로 당겨서, 콘이 손가락 가까이 붙어 오게
    const svgPoint = {
      x: Math.min(vb.x + vb.width, Math.max(vb.x, raw.x)),
      y: Math.min(vb.y + vb.height, Math.max(vb.y, raw.y)),
    };
    s = {
      pointerId: e.pointerId,
      source,
      cone,
      artEl,
      artW: vb.width,
      artH: vb.height,
      svgPoint,
      grabbed: grabbedPatternCell(cone, vb.width, vb.height, svgPoint),
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      dragging: false,
    };
    try {
      // 포인터가 창 밖으로 나가도 이벤트를 계속 받는다
      d.app.setPointerCapture(e.pointerId);
    } catch {
      // 캡처할 수 없는 포인터(합성 이벤트 등)는 캡처 없이 진행
    }
    e.preventDefault();
  }, { signal });

  d.app.addEventListener('pointermove', (e) => {
    if (pan && e.pointerId === pan.pointerId) {
      const { x, y } = appPt(e);
      pan.el.scrollTop -= (y - pan.lastY) * pan.k;
      if (pan.horizontal) pan.el.scrollLeft -= (x - pan.lastX) * pan.k;
      pan.lastX = x;
      pan.lastY = y;
      pan.samples.push({ t: performance.now(), x, y });
      if (pan.samples.length > 20) pan.samples.shift();
      return;
    }
    if (!s || e.pointerId !== s.pointerId) return;
    s.lastX = e.clientX;
    s.lastY = e.clientY;
    if (!s.dragging) {
      if (Math.hypot(e.clientX - s.startX, e.clientY - s.startY) < TAP_SLOP_PX) return;
      beginDrag(s);
      return;
    }
    moveGhost(s);
    updatePreview(s);
  }, { signal });

  d.app.addEventListener('pointerup', (e) => {
    if (pan && e.pointerId === pan.pointerId) {
      endPan(true);
      return;
    }
    if (!s || e.pointerId !== s.pointerId) return;
    const sess = s;
    if (!sess.dragging) {
      if (sess.source.from === 'board') store.tapReturn(sess.source.instanceId); // 탭 회수
      finish();
      return;
    }
    const anchor = targetAnchor(sess, e.clientX, e.clientY);
    const result = store.drop(sess.source, anchor);
    d.onDrop?.(sess.source, result);
    finish();
  }, { signal });

  // 입력 취소 → 원래 자리 (13-4, 9-2-7)
  const cancel = (e: PointerEvent): void => {
    if (pan && e.pointerId === pan.pointerId) {
      endPan(false);
      return;
    }
    if (!s || e.pointerId !== s.pointerId) return;
    finish();
  };
  d.app.addEventListener('pointercancel', cancel, { signal });
  d.app.addEventListener('lostpointercapture', cancel, { signal });

  return {
    isBusy: () => s !== null,
    setEnabled(on) {
      enabled = on;
      if (!on) {
        endPan(false);
        stopInertia();
      }
    },
    destroy() {
      endPan(false);
      stopInertia();
      finish();
      ac.abort();
    },
  };
}
