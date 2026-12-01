import { describe, expect, it } from 'vitest';
import { viewportToUser } from '../src/view/svgPoint';

describe('viewportToUser (getScreenCTM 대체 계산)', () => {
  it('viewBox 없음 → 상자 왼쪽 위 기준 이동만', () => {
    expect(viewportToUser({ x: 15, y: 25 }, { x: 10, y: 20, w: 100, h: 50 }, null, null)).toEqual({ x: 5, y: 5 });
  });

  it('같은 비율 → 배율·원점만 반영', () => {
    // 상자 200×100에 viewBox (-50,-20) 100×50 → 배율 2
    const p = viewportToUser({ x: 100, y: 40 }, { x: 0, y: 0, w: 200, h: 100 }, { x: -50, y: -20, w: 100, h: 50 }, null);
    expect(p).toEqual({ x: 0, y: 0 });
  });

  it('비율이 다르면 기본값 xMidYMid meet (가운데 정렬)', () => {
    // 상자 200×100, viewBox 50×50 → 배율 2, 가로 여백 50씩
    const p = viewportToUser({ x: 50, y: 0 }, { x: 0, y: 0, w: 200, h: 100 }, { x: 0, y: 0, w: 50, h: 50 }, null);
    expect(p).toEqual({ x: 0, y: 0 });
  });

  it("preserveAspectRatio='none' → 가로·세로 따로 늘이기", () => {
    const p = viewportToUser({ x: 200, y: 100 }, { x: 0, y: 0, w: 200, h: 100 }, { x: 0, y: 0, w: 50, h: 50 }, 'none');
    expect(p).toEqual({ x: 50, y: 50 });
  });
});
