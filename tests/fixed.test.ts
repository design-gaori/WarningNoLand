/**
 * 고정 콘 (stage5 똥 콘, 2026-12-03 사용자 답변)
 * - 처음부터 격자에 있고, 옮기거나 보관함으로 회수할 수 없다
 * - 그 칸에는 다른 콘을 놓을 수 없다
 * - 시작~도착 연결에는 치지 않는다(장애물)
 * - 리셋해도 그대로 있다
 */
import { describe, expect, it } from 'vitest';
import { isConnected, touchesFixed } from '../src/logic/connection';
import { parseStage } from '../src/logic/data';
import { createRules } from '../src/logic/placement';
import { createInitialState, dropCone, moveCone, placeFromStorage, returnToStorage } from '../src/logic/state';
import { TEST_CONES } from './helpers';

// 일자 통로: 시작 (0,0) — (1,0)(2,0)(3,0) — 도착 (4,0), (2,0)에 고정 콘. 옆 줄 (1,1)(2,1)(3,1)로 돌아갈 수 있음
const stage = parseStage(
  {
    id: 'fixed-test',
    cells: [[1, 0], [2, 0], [3, 0], [1, 1], [2, 1], [3, 1]],
    start: [[0, 0]],
    end: [[4, 0]],
    islands: [],
    cones: [{ coneId: 'one', count: 10 }],
    fixed: [{ coneId: 'one', anchor: [2, 0] }],
  },
  TEST_CONES,
);
const rules = createRules(stage, TEST_CONES);

describe('고정 콘', () => {
  it('처음 상태에 놓여 있고 보관 수량과는 상관없다', () => {
    const s = createInitialState(rules);
    expect(s.placed).toEqual([{ instanceId: 'f1', coneId: 'one', anchor: { col: 2, row: 0 }, fixed: true }]);
    expect(s.storage.one).toBe(10);
  });

  it('그 칸에는 다른 콘을 놓을 수 없다', () => {
    const r = placeFromStorage(rules, createInitialState(rules), 'one', { col: 2, row: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('occupied');
  });

  it('옮기거나 보관함으로 회수할 수 없다', () => {
    const s = createInitialState(rules);
    const m = moveCone(rules, s, 'f1', { col: 1, row: 1 });
    expect(m.ok).toBe(false);
    const back = returnToStorage(s, 'f1');
    expect(back.ok).toBe(false);
    expect(dropCone(rules, s, { from: 'board', instanceId: 'f1' }, null).state).toBe(s);
  });

  it('연결에 치지 않는다: 고정 콘을 사이에 두고 양쪽만 채우면 연결 안 됨', () => {
    let s = createInitialState(rules);
    for (const col of [1, 3]) {
      const r = placeFromStorage(rules, s, 'one', { col, row: 0 });
      if (r.ok) s = r.state;
    }
    expect(isConnected(rules, s)).toBe(false);
  });

  it('고정 콘을 피해 돌아가면 연결된다', () => {
    let s = createInitialState(rules);
    for (const [col, row] of [[1, 0], [1, 1], [2, 1], [3, 1], [3, 0]] as const) {
      const r = placeFromStorage(rules, s, 'one', { col, row });
      if (r.ok) s = r.state;
    }
    expect(isConnected(rules, s)).toBe(true);
  });

  it('Game Over 판정: 고정 콘과 변을 맞댄 칸에 놓으면 true, 떨어져 있거나 대각선이면 false', () => {
    const s0 = createInitialState(rules);
    expect(touchesFixed(rules, s0)).toBe(false);
    const far = placeFromStorage(rules, s0, 'one', { col: 1, row: 1 }); // (2,0)과 대각선
    expect(far.ok && touchesFixed(rules, far.state)).toBe(false);
    const near = placeFromStorage(rules, s0, 'one', { col: 1, row: 0 }); // (2,0) 옆
    expect(near.ok && touchesFixed(rules, near.state)).toBe(true);
  });

  it('데이터 검사: 격자 밖이나 서로 겹치는 고정 콘은 읽을 때 오류', () => {
    const base = { id: 'x', cells: [[1, 0], [2, 0]], start: [[0, 0]], end: [[3, 0]], islands: [], cones: [] };
    expect(() => parseStage({ ...base, fixed: [{ coneId: 'one', anchor: [5, 5] }] }, TEST_CONES)).toThrow(/격자 밖/);
    expect(() => parseStage({ ...base, fixed: [{ coneId: 'one', anchor: [1, 0] }, { coneId: 'one', anchor: [1, 0] }] }, TEST_CONES)).toThrow(/겹치는/);
  });
});
