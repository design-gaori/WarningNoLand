import { cellKey, neighbors } from './grid';
import { patternCells, type Rules } from './placement';
import type { Cell, GameState } from './types';

/**
 * 채워진 칸 = 땅(시작·도착·섬) 칸 + 콘이 차지한 칸 (5-3).
 * 고정 콘(똥 콘)이 차지한 칸은 넣지 않는다 — 장애물이라 연결에 치지 않음(2026-12-03 사용자 답변)
 */
export function filledKeys(rules: Rules, state: GameState): Set<string> {
  const set = new Set(rules.landKeys);
  for (const pc of state.placed) {
    if (pc.fixed) continue;
    const cone = rules.cones.get(pc.coneId);
    if (!cone) continue;
    for (const c of patternCells(cone, pc.anchor)) set.add(cellKey(c));
  }
  return set;
}

const parseKey = (k: string): Cell => {
  const [c, r] = k.split(',').map(Number);
  return { col: c as number, row: r as number };
};

/** 시작 땅의 모든 칸에서 출발해, 채워진 칸만 따라 이웃(G-4)으로 퍼지는 BFS. 닿은 칸 key와 직전 칸을 돌려준다. */
function bfsFromStart(rules: Rules, filled: ReadonlySet<string>): Map<string, string | null> {
  const prev = new Map<string, string | null>();
  const queue: string[] = [];
  for (const c of rules.stage.start) {
    const k = cellKey(c);
    prev.set(k, null);
    queue.push(k);
  }
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i] as string;
    for (const n of neighbors(parseKey(cur))) {
      const nk = cellKey(n);
      if (filled.has(nk) && !prev.has(nk)) {
        prev.set(nk, cur);
        queue.push(nk);
      }
    }
  }
  return prev;
}

/**
 * 연결 판정 (1-4, 5-12).
 * 시작 땅에서 BFS로 닿은 칸에 도착 땅과 모든 중간 섬의 칸이 전부 들어 있으면 연결.
 */
export function isConnected(rules: Rules, state: GameState): boolean {
  const reached = bfsFromStart(rules, filledKeys(rules, state));
  const targets = [...rules.stage.end, ...rules.stage.islands.flat()];
  return targets.every((c) => reached.has(cellKey(c)));
}

/**
 * 연결 경로 복원: 시작 땅 → 도착 땅까지 채워진 칸을 따라가는 최단 경로(칸 순서).
 * 연결되지 않았으면 null.
 * 중간 섬이 있는 스테이지의 경로 규칙은 아직 정해지지 않아(질문 중) 지원하지 않는다 → 예외.
 */
export function findPath(rules: Rules, state: GameState): Cell[] | null {
  if (rules.stage.islands.length > 0) {
    throw new Error('중간 섬이 있는 스테이지의 경로 규칙은 아직 정해지지 않았습니다');
  }
  const prev = bfsFromStart(rules, filledKeys(rules, state));
  let best: string | null = null;
  // BFS 순서상 먼저 닿은(=가장 가까운) 도착 칸
  for (const k of prev.keys()) {
    if (rules.stage.end.some((c) => cellKey(c) === k)) {
      best = k;
      break;
    }
  }
  if (best === null) return null;
  const path: Cell[] = [];
  for (let k: string | null = best; k !== null; k = prev.get(k) ?? null) path.unshift(parseKey(k));
  return path;
}

/**
 * Special Stage 실패 판정 (2026-12-03 사용자 요청): 사람 콘이 차지한 칸이 고정 콘(똥 콘) 칸과
 * 맞닿으면(변을 공유하는 이웃, 연결 판정과 같은 기준) true. 고정 콘이 없는 스테이지는 항상 false.
 */
export function touchesFixed(rules: Rules, state: GameState): boolean {
  const fixedKeys = new Set<string>();
  for (const pc of state.placed) {
    if (!pc.fixed) continue;
    const cone = rules.cones.get(pc.coneId);
    if (cone) for (const c of patternCells(cone, pc.anchor)) fixedKeys.add(cellKey(c));
  }
  if (fixedKeys.size === 0) return false;
  for (const pc of state.placed) {
    if (pc.fixed) continue;
    const cone = rules.cones.get(pc.coneId);
    if (!cone) continue;
    for (const c of patternCells(cone, pc.anchor)) {
      if (neighbors(c).some((n) => fixedKeys.has(cellKey(n)))) return true;
    }
  }
  return false;
}
