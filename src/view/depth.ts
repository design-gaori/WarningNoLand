import type { Cell } from '../logic/types';

/**
 * 깊이 정렬 (G-8): 화면 아래쪽(앞쪽) 칸의 오브젝트를 나중에 그린다.
 * 기준값 (열 + 행), 같으면 열이 큰 쪽을 나중에.
 * 여러 칸을 차지하는 오브젝트는 **가장 앞쪽 칸**(기준값이 가장 큰 칸)으로 비교한다(해석, STEP 7).
 */
export function frontCell(cells: readonly Cell[]): Cell {
  if (cells.length === 0) throw new Error('칸이 없는 오브젝트');
  let best = cells[0] as Cell;
  for (const c of cells) {
    const s = c.col + c.row;
    const b = best.col + best.row;
    if (s > b || (s === b && c.col > best.col)) best = c;
  }
  return best;
}

export function compareDepth(a: readonly Cell[], b: readonly Cell[]): number {
  const fa = frontCell(a);
  const fb = frontCell(b);
  return fa.col + fa.row - (fb.col + fb.row) || fa.col - fb.col;
}

/**
 * a의 어떤 칸이 b의 어떤 칸보다 "뒤"인가: 열·행이 둘 다 작거나 같음(같은 칸 제외).
 * 아이소메트릭에서 이런 칸은 화면에서 위쪽(먼 쪽)이라, b의 그림이 a를 덮어야 한다.
 */
function hasCellBehind(a: readonly Cell[], b: readonly Cell[]): boolean {
  for (const x of a) for (const y of b) {
    if (x.col <= y.col && x.row <= y.row && (x.col !== y.col || x.row !== y.row)) return true;
  }
  return false;
}

/**
 * 그리는 순서로 정렬한 새 배열 (뒤 → 앞).
 * 여러 칸 오브젝트는 "가장 앞쪽 칸" 하나만 비교하면 옆 땅을 덮는 일이 생긴다(2026-12-09 제보:
 * 도착 땅과 ㄱ자 콘이 겹침). 그래서 칸끼리 앞뒤 관계를 먼저 보고(위상 정렬),
 * 관계가 없거나 서로 엇갈리면 기존 기준(compareDepth)으로 정한다.
 */
export function sortForDrawing<T extends { readonly cells: readonly Cell[] }>(items: readonly T[]): T[] {
  const base = [...items].sort((a, b) => compareDepth(a.cells, b.cells));
  const n = base.length;
  // after[i] = i보다 나중에 그려야 하는 것들
  const after: number[][] = base.map(() => []);
  const indeg = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = (base[i] as T).cells;
      const b = (base[j] as T).cells;
      const iBehindJ = hasCellBehind(a, b);
      const jBehindI = hasCellBehind(b, a);
      if (iBehindJ === jBehindI) continue; // 관계 없음 또는 엇갈림 → 기존 순서
      const [from, to] = iBehindJ ? [i, j] : [j, i];
      (after[from] as number[]).push(to);
      indeg[to] = (indeg[to] as number) + 1;
    }
  }
  const out: T[] = [];
  const done = new Array<boolean>(n).fill(false);
  for (let k = 0; k < n; k++) {
    // 준비된 것 중 기존 순서가 가장 빠른 것. 순환이 있으면 남은 것 중 가장 빠른 것
    let pick = -1;
    for (let i = 0; i < n; i++) if (!done[i] && indeg[i] === 0) { pick = i; break; }
    if (pick < 0) pick = done.indexOf(false);
    done[pick] = true;
    out.push(base[pick] as T);
    for (const t of after[pick] as number[]) indeg[t] = (indeg[t] as number) - 1;
  }
  return out;
}
