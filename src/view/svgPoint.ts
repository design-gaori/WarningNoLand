/**
 * 브라우저 좌표(clientX/Y) → SVG 내부 좌표 (렌더링·포인터 변환 전용).
 *
 * getScreenCTM()을 쓰지 않는 이유: iOS Safari(WebKit)는 getScreenCTM()에
 * HTML 조상의 CSS transform(#app 90° 회전, 배율 등)을 넣지 않아, 휴대폰 세로(회전) 화면에서
 * 잡은 위치·놓을 칸이 손가락과 어긋났다(2026-11-30 아이폰 제보).
 *
 * 대신 모든 브라우저에서 같은 값을 주는 것만 쓴다.
 * - 바깥 <svg>(HTML 안에 놓인 svg)의 getBoundingClientRect() — CSS transform이 반영된 화면 상자
 * - clientToApp — #app 회전을 되돌림
 * - 중첩 <svg>의 x·y·width·height·viewBox 속성 — 직접 계산
 * 가정: #app 안에는 회전이 없고(이동·배율만), 콘 그림을 감싼 <g>에는 놓기 연출 중일 때만 transform이 있다(무시).
 */

export interface Pt {
  x: number;
  y: number;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 브라우저 좌표 → 앱 좌표(회전 전 기준) */
export type ToApp = (clientX: number, clientY: number) => Pt;

/**
 * SVG 뷰포트(부모 좌표계의 상자) 안의 점 → 그 <svg>의 내부(viewBox) 좌표.
 * preserveAspectRatio: 'none'이면 늘이기, 그 밖에는 기본값(xMidYMid meet)으로 계산.
 */
export function viewportToUser(p: Pt, box: Box, viewBox: Box | null, par: string | null): Pt {
  if (!viewBox || viewBox.w <= 0 || viewBox.h <= 0) return { x: p.x - box.x, y: p.y - box.y };
  if (par?.trim().startsWith('none')) {
    return {
      x: viewBox.x + ((p.x - box.x) * viewBox.w) / box.w,
      y: viewBox.y + ((p.y - box.y) * viewBox.h) / box.h,
    };
  }
  const s = Math.min(box.w / viewBox.w, box.h / viewBox.h);
  const ox = box.x + (box.w - viewBox.w * s) / 2;
  const oy = box.y + (box.h - viewBox.h * s) / 2;
  return { x: viewBox.x + (p.x - ox) / s, y: viewBox.y + (p.y - oy) / s };
}

function readViewBox(el: SVGSVGElement): Box | null {
  const raw = el.getAttribute('viewBox');
  if (!raw) return null;
  const n = raw.trim().split(/[\s,]+/).map(Number);
  if (n.length !== 4 || n.some((v) => !Number.isFinite(v))) return null;
  return { x: n[0] as number, y: n[1] as number, w: n[2] as number, h: n[3] as number };
}

function attrNum(el: Element, name: string): number {
  const v = parseFloat(el.getAttribute(name) ?? '');
  return Number.isFinite(v) ? v : 0;
}

/** 브라우저 좌표 → el(<svg>, 바깥이든 중첩이든)의 내부 좌표 */
export function clientToSvg(el: SVGSVGElement, clientX: number, clientY: number, toApp: ToApp): Pt {
  // el부터 바깥 <svg>까지 거슬러 올라간 목록 (바깥이 마지막)
  const chain: SVGSVGElement[] = [];
  for (let cur: SVGSVGElement | null = el; cur; cur = cur.ownerSVGElement) chain.push(cur);
  const outer = chain[chain.length - 1] as SVGSVGElement;

  // 바깥 <svg>의 화면 상자 → 앱 좌표 상자 (90° 회전이면 가로·세로가 바뀌므로 두 모서리의 최소·최대)
  const r = outer.getBoundingClientRect();
  const a = toApp(r.left, r.top);
  const b = toApp(r.right, r.bottom);
  const box: Box = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
  if (box.w === 0 || box.h === 0) return { x: NaN, y: NaN };

  let p = viewportToUser(toApp(clientX, clientY), box, readViewBox(outer), outer.getAttribute('preserveAspectRatio'));
  for (let i = chain.length - 2; i >= 0; i--) {
    const s = chain[i] as SVGSVGElement;
    const nb: Box = { x: attrNum(s, 'x'), y: attrNum(s, 'y'), w: attrNum(s, 'width'), h: attrNum(s, 'height') };
    p = viewportToUser(p, nb, readViewBox(s), s.getAttribute('preserveAspectRatio'));
  }
  return p;
}
