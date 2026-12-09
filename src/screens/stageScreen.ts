/**
 * 게임 화면 (스테이지). STEP 6~8의 셸·보드·보관함·조작을 묶고, 성공 흐름을 연결한다.
 *
 * 성공 흐름 (STEP 9 답변): 콘을 놓아 시작~도착(+모든 섬)이 연결되는 순간 →
 *   Game Clear 띠(화면 가운데, 가로 꽉 참, 종이 질감 아래) 2.5초, 그동안 입력 막음(13-9) → 스테이지 선택 화면 (2026-12-09 변경, 이전: 메인).
 *   스테이지 상태는 저장하지 않으므로 다시 들어오면 처음 상태(13-8).
 * 실패 흐름: 따로 변화 없음(STEP 9).
 */
import type { AppContext, Screen } from '../app/types';
import { createStore } from '../game/store';
import { createRules } from '../logic/placement';
import { createInitialState } from '../logic/state';
import { touchesFixed } from '../logic/connection';
import type { StageDef } from '../logic/types';
import { createBoardView } from '../view/board';
import { readViewConfig } from '../view/config';
import { installInteraction } from '../view/interaction';
import { applyZoom, boardScaleOf, buildShell, sceneWidth, relayoutShell, tickerHeight } from '../view/shell';
import { createStorageView } from '../view/storage';
import { clientToApp, type Viewport } from '../view/viewport';
import { CONES } from '../game/stages';
import { showBanner } from './common';
import { playEffect } from '../audio/sound';
import { STAGE1_LAYOUT, sceneLayout } from '../view/layout';
import { MOTION } from '../view/motion';

export const RESULT_MS = 2500; // Q28

/**
 * C3 카드 펼침: i번째 카드를 "간격이 fromGap이었을 때의 자리"에서 지금 자리로 옮긴다.
 * (Figma: 카드 320, 간격 −200 → 카드 배율만큼 같이 줄임) 그림만 움직이고 자리·판정은 그대로.
 */
function spreadCards(storageEl: HTMLElement, cardS: number): void {
  const m = MOTION.cardSpread;
  const gap = STAGE1_LAYOUT.storage.gap;
  storageEl.querySelectorAll<HTMLElement>('.card-slot').forEach((slot, i) => {
    if (i === 0 || typeof slot.animate !== 'function') return;
    slot.getAnimations().forEach((a) => a.cancel()); // 펼치는 중에 다시 누르면 처음부터
    const from = i * (m.fromGap * cardS - gap);
    slot.animate([{ transform: `translateY(${from}px)` }, { transform: 'translateY(0)' }], {
      duration: m.duration,
      easing: m.easing,
      fill: 'backwards',
    });
  });
}

export async function mountStage(ctx: AppContext, stage: StageDef): Promise<Screen> {
  const { app } = ctx;
  const rules = createRules(stage, CONES);
  const store = createStore(rules, createInitialState(rules));

  // ── DEV DEMO: 개발 모드에서 ?demo=1 일 때만 테스트 배치 (src/dev/demoPlacement.ts). 제거할 때 이 블록을 지운다.
  if (import.meta.env.DEV && new URLSearchParams(location.search).get('demo') === '1') {
    const { applyDemoPlacement } = await import('../dev/demoPlacement');
    store.replace(applyDemoPlacement(rules, store.getState()));
  }
  // ── /DEV DEMO

  const shell = buildShell(app, stage, store.getState());
  const boardScale = boardScaleOf(stage);
  const board = createBoardView(shell.board, rules, readViewConfig(), boardScale, (x, y) => {
    const { vp: v, winW } = ctx.viewport();
    return clientToApp(v, winW, x, y);
  });
  const storage = createStorageView(shell.storage, rules);

  let hidden: string | undefined;
  const rerender = (hiddenInstance?: string): void => {
    hidden = hiddenInstance;
    const st = store.getState();
    board.render(st, hidden).catch(ctx.showError);
    storage.render(st).catch(ctx.showError);
  };
  await Promise.all([board.render(store.getState()), storage.render(store.getState())]);

  let vp: Viewport = ctx.viewport().vp;
  let zoom = 1; // 격자 화면 확대 배율 (+/− 버튼). 스테이지에 들어올 때마다 1
  const interaction = installInteraction({
    getZoom: () => zoom,
    app,
    store,
    board,
    storageEl: shell.storage,
    scroller: shell.scroller,
    dragLayer: shell.dragLayer,
    boardScale,
    getViewport: () => ({ vp, winW: ctx.viewport().winW }),
    rerender,
    getTickerH: () => tickerHeight(vp.u),
    // 2-9 + C6: 콘을 격자에 놓기 성공(보관함에서 놓기·옮기기)했을 때만 이펙트와 효과음
    onDrop: (source, result) => {
      if (result.outcome !== 'placed' && result.outcome !== 'moved') return;
      const id = source.from === 'board' ? source.instanceId : result.state.placed[result.state.placed.length - 1]?.instanceId;
      if (id) board.popOnNextRender(id);
      playEffect();
    },
  });

  // 성공 판정 → Game Clear → 스테이지 선택
  // Special Stage(고정 콘이 있는 스테이지)만: 사람 콘이 똥 칸에 맞닿으면 Game Over → 띠가 사라지며 처음 상태로 (2026-12-03)
  let clearTimer: number | undefined;
  let overTimer: number | undefined;
  const unsubscribe = store.subscribe(() => {
    rerender(hidden);
    if (clearTimer !== undefined || overTimer !== undefined) return;
    if (touchesFixed(rules, store.getState())) {
      interaction.setEnabled(false);
      const banner = showBanner(app, 'over');
      overTimer = window.setTimeout(() => {
        overTimer = undefined;
        banner.remove();
        store.reset();
        interaction.setEnabled(true);
        spreadCards(shell.storage, Number(app.style.getPropertyValue('--card-s')) || 1);
      }, RESULT_MS);
      return;
    }
    if (store.isConnected()) {
      interaction.setEnabled(false);
      showBanner(app, 'clear');
      clearTimer = window.setTimeout(() => ctx.navigate({ name: 'select' }), RESULT_MS); // 2026-12-09: 메인 → 스테이지 선택
    }
  });

  shell.restart.addEventListener('click', () => {
    if (interaction.isBusy() || clearTimer !== undefined || overTimer !== undefined) return;
    store.reset(); // 4-12
    // 사용자 요청: RESTART 때도 카드가 다시 펼쳐짐
    spreadCards(shell.storage, Number(app.style.getPropertyValue('--card-s')) || 1);
  });
  // BACK (Figma 7:194) → 스테이지 선택. 상태는 저장하지 않음(다시 들어오면 처음 상태)
  shell.back.addEventListener('click', () => {
    if (!interaction.isBusy() && clearTimer === undefined && overTimer === undefined) ctx.navigate({ name: 'select' });
  });

  // ── DEV HOOK: 개발 모드에서만 자동 확인용 (src/dev/debugHook.ts)
  if (import.meta.env.DEV) {
    const { installDebugHook } = await import('../dev/debugHook');
    installDebugHook({ store, board, scroller: shell.scroller, stageId: stage.id });
  }

  const relayout = (next: Viewport): void => {
    vp = next;
    relayoutShell(app, shell, stage, vp.u, vp.viewHDesign, zoom);
    updateZoomButtons();
  };

  // ── 격자 화면 확대·축소 (Figma Frame 36·35, 2026-12-03)
  // 누를 때마다 배율이 한 칸씩 부드럽게 바뀐다. 화면에 보이는 영역(안내 띠 위)의 가운데가 제자리에 머문다.
  const LEVELS = STAGE1_LAYOUT.zoom.levels;
  let level: number = LEVELS.indexOf(1);
  let zoomRaf = 0;
  const updateZoomButtons = (): void => {
    shell.zoomIn.disabled = level >= LEVELS.length - 1;
    shell.zoomOut.disabled = level <= 0;
  };
  const setZoomKeepingCenter = (z: number): void => {
    const sc = shell.scroller;
    const cx = vp.appW / 2;
    const cy = (vp.appH - tickerHeight(vp.u) * vp.u) / 2;
    const oldLeft = parseFloat(shell.stagePlane.style.left) || 0;
    // 화면 가운데에 있던 점 (디자인 px)
    const px = (sc.scrollLeft + cx - oldLeft) / (vp.u * zoom);
    const py = (sc.scrollTop + cy) / (vp.u * zoom);
    zoom = z;
    const left = applyZoom(shell, stage, vp.u, zoom);
    sc.scrollLeft = px * vp.u * zoom + left - cx;
    sc.scrollTop = py * vp.u * zoom - cy;
  };
  const zoomTo = (nextLevel: number): void => {
    if (interaction.isBusy() || clearTimer !== undefined || overTimer !== undefined) return;
    level = Math.max(0, Math.min(LEVELS.length - 1, nextLevel));
    updateZoomButtons();
    cancelAnimationFrame(zoomRaf);
    const from = zoom;
    const to = LEVELS[level] ?? 1;
    const t0 = performance.now();
    const step = (now: number): void => {
      const p = Math.min(1, (now - t0) / MOTION.zoom.duration);
      const e = 1 - Math.pow(1 - p, 3); // ease-out
      setZoomKeepingCenter(from + (to - from) * e);
      if (p < 1) zoomRaf = requestAnimationFrame(step);
    };
    zoomRaf = requestAnimationFrame(step);
  };
  shell.zoomIn.addEventListener('click', () => zoomTo(level + 1));
  shell.zoomOut.addEventListener('click', () => zoomTo(level - 1));
  relayout(vp);
  // 스크롤 면이 화면보다 넓은 스테이지: 시작 땅이 BACK·RESTART(오른쪽 끝 306)와 보관 카드(1587) 사이 가운데에 오게 넘겨 둔다
  if (sceneWidth(stage) > 1920) {
    const hudL = STAGE1_LAYOUT.restart.x + STAGE1_LAYOUT.restart.w;
    shell.scroller.scrollLeft = (sceneLayout(stage).board.originX - (hudL + STAGE1_LAYOUT.storage.x) / 2) * vp.u;
  }
  // 글꼴이 늦게 로드되면 안내 띠 문구 너비가 바뀌므로 한 번 더 맞춤
  void document.fonts.ready.then(() => relayout(vp));

  // 안내 팝업 (Figma stage5 info 89:7498, 2026-12-03): 들어올 때 띄우고, 화면 어디든(팝업 포함) 누르면 사라진다.
  // 떠 있는 동안은 아래 게임을 누를 수 없다(첫 입력은 닫기만 함)
  if (stage.info) {
    const layer = document.createElement('div');
    layer.className = 'info-layer';
    const plane = document.createElement('div');
    plane.className = 'info-plane';
    const box = document.createElement('div');
    box.className = 'info-box';
    box.dataset.stage = stage.id; // 스테이지별 크기·글자 위치 (Figma stage1 info 102:6 / stage5 info 89:7498)
    if (/[가-힣]/.test(stage.info.title)) box.classList.add('info-ko'); // 한글 제목 = YES Gothic
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', stage.info.title);
    const title = document.createElement('p');
    title.className = 'info-title';
    title.textContent = stage.info.title;
    const body = document.createElement('p');
    body.className = 'info-body';
    stage.info.lines.forEach((t, i) => body.append(...(i ? [document.createElement('br'), t] : [t])));
    box.append(title, body);
    plane.append(box);
    layer.append(plane);
    app.insertBefore(layer, app.querySelector('.paper'));
    // 줄바꿈 대신 맞춤: 기기 글꼴 차이(대체 글꼴·글자 크기 설정)로 줄이 팝업보다 길면 그 비율만큼 글자를 줄인다.
    // 팝업은 배율이 걸린 디자인 면 안에 있으므로 offsetWidth/scrollWidth(배율 전 값)로 비교한다
    const fitInfo = (): void => {
      for (const p of [title, body]) {
        p.style.fontSize = '';
        const over = p.scrollWidth / p.clientWidth;
        if (over > 1) p.style.fontSize = `${parseFloat(getComputedStyle(p).fontSize) / over}px`;
      }
    };
    fitInfo();
    void document.fonts.ready.then(() => layer.isConnected && fitInfo());
    layer.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      layer.dataset.closing = 'true';
      layer.style.pointerEvents = 'none';
      window.setTimeout(() => layer.remove(), MOTION.infoFade.duration);
    });
  }

  // C3: 들어올 때마다 보관 카드가 겹친 상태(간격 −200)에서 최종 간격으로 펼쳐짐. 입력은 막지 않음
  spreadCards(shell.storage, Number(app.style.getPropertyValue('--card-s')) || 1);

  return {
    relayout,
    destroy() {
      if (clearTimer !== undefined) window.clearTimeout(clearTimer);
      if (overTimer !== undefined) window.clearTimeout(overTimer);
      cancelAnimationFrame(zoomRaf);
      unsubscribe();
      interaction.destroy();
    },
  };
}
