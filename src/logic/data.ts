import { cellKey } from './grid';
import type { Cell, ConeDef, PlacementSpec, StageDef, StageScene, StageSky } from './types';

/** scene(화면 배치) 형식 검사 — 숫자 값만 확인한다 */
function toScene(v: unknown, where: string): StageScene {
  const s = v as { board?: { x?: unknown; y?: unknown }; clouds?: unknown; dots?: unknown };
  const num = (x: unknown, w: string): number => {
    if (typeof x !== 'number' || !Number.isFinite(x)) throw new Error(`${where}.${w}: 숫자여야 합니다`);
    return x;
  };
  if (!Array.isArray(s?.clouds) || !Array.isArray(s?.dots)) throw new Error(`${where}: clouds, dots 배열이 필요합니다`);
  const cellW = (s as { cellW?: unknown }).cellW;
  const width = (s as { width?: unknown }).width;
  return {
    board: { x: num(s.board?.x, 'board.x'), y: num(s.board?.y, 'board.y') },
    ...(cellW !== undefined ? { cellW: num(cellW, 'cellW') } : {}),
    ...(width !== undefined ? { width: num(width, 'width') } : {}),
    clouds: s.clouds.map((c, i) => {
      const x = c as Record<string, unknown>;
      if (x.flip !== 'y' && x.flip !== 'xy') throw new Error(`${where}.clouds[${i}].flip: "y" 또는 "xy"`);
      return { x: num(x.x, `clouds[${i}].x`), y: num(x.y, `clouds[${i}].y`), w: num(x.w, `clouds[${i}].w`), h: num(x.h, `clouds[${i}].h`), flip: x.flip };
    }),
    dots: s.dots.map((d, i) => {
      const x = d as Record<string, unknown>;
      return { x: num(x.x, `dots[${i}].x`), y: num(x.y, `dots[${i}].y`), d: num(x.d, `dots[${i}].d`) };
    }),
  };
}

/** JSON의 [열, 행] 배열을 Cell로 바꾼다 */
function toCell(v: unknown, where: string): Cell {
  if (!Array.isArray(v) || v.length !== 2 || !Number.isInteger(v[0]) || !Number.isInteger(v[1])) {
    throw new Error(`${where}: 칸 좌표는 [열, 행] 정수 쌍이어야 합니다: ${JSON.stringify(v)}`);
  }
  return { col: v[0] as number, row: v[1] as number };
}

function toCells(v: unknown, where: string): Cell[] {
  if (!Array.isArray(v)) throw new Error(`${where}: 배열이어야 합니다`);
  return v.map((x, i) => toCell(x, `${where}[${i}]`));
}

function assertUnique(cells: readonly Cell[], where: string): void {
  const seen = new Set<string>();
  for (const c of cells) {
    const k = cellKey(c);
    if (seen.has(k)) throw new Error(`${where}: 중복 칸 ${k}`);
    seen.add(k);
  }
}

/** data/cones.json → ConeDef 목록 (형식 검사 포함) */
export function parseCones(json: unknown): ConeDef[] {
  const list = (json as { cones?: unknown }).cones;
  if (!Array.isArray(list)) throw new Error('cones.json: "cones" 배열이 없습니다');
  const ids = new Set<string>();
  return list.map((raw, i) => {
    const r = raw as { id?: unknown; pattern?: unknown; asset?: { piece?: unknown; icon?: unknown } };
    const where = `cones[${i}]`;
    if (typeof r.id !== 'string' || !r.id) throw new Error(`${where}: id가 없습니다`);
    if (ids.has(r.id)) throw new Error(`${where}: id 중복 ${r.id}`);
    ids.add(r.id);
    const pattern = toCells(r.pattern, `${where}(${r.id}).pattern`);
    if (pattern.length === 0) throw new Error(`${where}: 패턴이 비었습니다`);
    if (!pattern.some((c) => c.col === 0 && c.row === 0)) throw new Error(`${where}(${r.id}): 패턴에 기준 칸 (0,0)이 없습니다`);
    assertUnique(pattern, `${where}(${r.id}).pattern`);
    if (typeof r.asset?.piece !== 'string' || typeof r.asset?.icon !== 'string') {
      throw new Error(`${where}(${r.id}): asset.piece / asset.icon이 필요합니다`);
    }
    return { id: r.id, pattern, asset: { piece: r.asset.piece, icon: r.asset.icon } };
  });
}

/** data/stages/*.json → StageDef (형식·참조 검사 포함) */
export function parseStage(json: unknown, cones: readonly ConeDef[]): StageDef {
  const r = json as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id : '';
  if (!id) throw new Error('stage: id가 없습니다');
  const where = `stage(${id})`;
  const cells = toCells(r.cells, `${where}.cells`);
  const start = toCells(r.start, `${where}.start`);
  const end = toCells(r.end, `${where}.end`);
  if (!Array.isArray(r.islands)) throw new Error(`${where}.islands: 배열이어야 합니다(없으면 [])`);
  const islands = r.islands.map((isl, i) => toCells(isl, `${where}.islands[${i}]`));
  if (start.length === 0 || end.length === 0) throw new Error(`${where}: 시작·도착 땅이 필요합니다`);

  const all = [...cells, ...start, ...end, ...islands.flat()];
  assertUnique(all, `${where}: 격자·땅 칸이 겹칩니다`);

  if (!Array.isArray(r.cones)) throw new Error(`${where}.cones: 배열이어야 합니다`);
  const known = new Set(cones.map((c) => c.id));
  const supply = r.cones.map((s, i) => {
    const x = s as { coneId?: unknown; count?: unknown };
    if (typeof x.coneId !== 'string' || !known.has(x.coneId)) throw new Error(`${where}.cones[${i}]: 없는 콘 ${String(x.coneId)}`);
    if (!Number.isInteger(x.count) || (x.count as number) < 1) throw new Error(`${where}.cones[${i}]: 수량은 1 이상의 정수`);
    return { coneId: x.coneId, count: x.count as number };
  });

  let exampleSolution: PlacementSpec[] | undefined;
  if (r.exampleSolution !== undefined) {
    if (!Array.isArray(r.exampleSolution)) throw new Error(`${where}.exampleSolution: 배열이어야 합니다`);
    exampleSolution = r.exampleSolution.map((p, i) => {
      const x = p as { coneId?: unknown; anchor?: unknown };
      if (typeof x.coneId !== 'string') throw new Error(`${where}.exampleSolution[${i}]: coneId`);
      return { coneId: x.coneId, anchor: toCell(x.anchor, `${where}.exampleSolution[${i}].anchor`) };
    });
  }

  // 고정 콘: 있는 콘이어야 하고, 모든 칸이 격자 안이며 서로 겹치지 않아야 한다
  let fixed: PlacementSpec[] | undefined;
  if (r.fixed !== undefined) {
    if (!Array.isArray(r.fixed)) throw new Error(`${where}.fixed: 배열이어야 합니다`);
    const byId = new Map(cones.map((c) => [c.id, c]));
    const grid = new Set(cells.map(cellKey));
    const used = new Set<string>();
    fixed = r.fixed.map((p, i) => {
      const x = p as { coneId?: unknown; anchor?: unknown };
      const cone = typeof x.coneId === 'string' ? byId.get(x.coneId) : undefined;
      if (!cone) throw new Error(`${where}.fixed[${i}]: 없는 콘 ${String(x.coneId)}`);
      const anchor = toCell(x.anchor, `${where}.fixed[${i}].anchor`);
      for (const c of cone.pattern) {
        const k = cellKey({ col: anchor.col + c.col, row: anchor.row + c.row });
        if (!grid.has(k)) throw new Error(`${where}.fixed[${i}]: 격자 밖 칸 ${k}`);
        if (used.has(k)) throw new Error(`${where}.fixed[${i}]: 다른 고정 콘과 겹치는 칸 ${k}`);
        used.add(k);
      }
      return { coneId: cone.id, anchor };
    });
  }

  let info: { title: string; lines: string[] } | undefined;
  if (r.info !== undefined) {
    const x = r.info as { title?: unknown; lines?: unknown };
    if (typeof x?.title !== 'string' || !Array.isArray(x.lines) || !x.lines.every((l) => typeof l === 'string')) {
      throw new Error(`${where}.info: { "title": "...", "lines": ["..."] } 형식이어야 합니다`);
    }
    info = { title: x.title, lines: x.lines as string[] };
  }

  let ticker: { text: string; lang: 'ko' | 'en' }[] | undefined;
  if (r.ticker !== undefined) {
    const t = r.ticker as { text?: unknown; lang?: unknown }[];
    if (!Array.isArray(t) || t.length === 0 || !t.every((x) => typeof x?.text === 'string' && (x.lang === 'ko' || x.lang === 'en'))) {
      throw new Error(`${where}.ticker: [{ "text": "...", "lang": "ko" | "en" }] 형식이어야 합니다`);
    }
    ticker = t.map((x) => ({ text: x.text as string, lang: x.lang as 'ko' | 'en' }));
  }

  let sky: StageSky | undefined;
  if (r.sky !== undefined) {
    const x = r.sky as { top?: unknown; bottom?: unknown };
    const hex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
    if (!hex(x?.top) || !hex(x?.bottom)) throw new Error(`${where}.sky: { "top": "#rrggbb", "bottom": "#rrggbb" } 형식이어야 합니다`);
    sky = { top: x.top, bottom: x.bottom };
  }

  return {
    id,
    name: typeof r.name === 'string' ? r.name : id,
    cells,
    start,
    end,
    islands,
    cones: supply,
    ...(fixed ? { fixed } : {}),
    ...(info ? { info } : {}),
    ...(ticker ? { ticker } : {}),
    ...(exampleSolution ? { exampleSolution } : {}),
    ...(sky ? { sky } : {}),
    ...(r.scene !== undefined ? { scene: toScene(r.scene, `${where}.scene`) } : {}),
  };
}
