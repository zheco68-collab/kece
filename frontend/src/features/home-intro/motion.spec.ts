import { describe, expect, it } from 'vitest';
import { buildStaircaseClipPath, DomRevealController } from './domRevealController';
import {
  BUILD_DURATION_MS,
  TOTAL_DURATION_MS,
  computeSpacingOverlay,
  evaluateTimeline,
  formatDimensionBadge,
  quadraticBezier,
} from './motion';
import { buildHomeScenePlan, measureHomeLayout } from './measureHomeScene';
import type { HomeScenePlan } from './types';

function createSamplePlan(): HomeScenePlan {
  return {
    viewportWidth: 1440,
    viewportHeight: 900,
    targetKeys: ['sidebar', 'topbar', 'console-panel', 'hero-title', 'spec-0', 'spec-1', 'spec-2'],
    cursors: [
      {
        id: 'layout',
        label: 'LAYOUT',
        color: '#137969',
        softBg: '#eef6f4',
        startPoint: { x: 40, y: 120 },
        exitPoint: { x: -48, y: 420 },
      },
      {
        id: 'ui',
        label: 'UI-SPEC',
        color: '#1e1e1e',
        softBg: '#f4f5f7',
        startPoint: { x: 640, y: 36 },
        exitPoint: { x: 1488, y: 90 },
      },
      {
        id: 'sandbox',
        label: 'SANDBOX',
        color: '#2563eb',
        softBg: '#eff6ff',
        startPoint: { x: 1320, y: 180 },
        exitPoint: { x: 1488, y: 540 },
      },
      {
        id: 'copy',
        label: 'COPY',
        color: '#b45309',
        softBg: '#fff7ed',
        startPoint: { x: 340, y: 160 },
        exitPoint: { x: 420, y: -48 },
      },
    ],
    tasks: [
      {
        id: 'guide-hero-snap',
        kind: 'guide',
        cursorId: 'layout',
        startMs: 120,
        endMs: 420,
        axis: 'x',
        pos: 300,
        spanStart: 20,
        spanEnd: 900,
        label: 'x=300',
        tone: 'accent',
        snapFlashAtMs: 2360,
      },
      {
        id: 'rect-console',
        kind: 'rect-reveal',
        targetKey: 'console-panel',
        cursorId: 'sandbox',
        startMs: 460,
        dragEndMs: 1020,
        revealAtMs: 1130,
        endMs: 1300,
        rect: { x: 860, y: 120, w: 480, h: 360 },
        accentTopBar: true,
        showDimensionBadge: true,
        showRulerLines: true,
      },
      {
        id: 'text-hero-title',
        kind: 'text-reveal',
        targetKey: 'hero-title',
        cursorId: 'copy',
        startMs: 1480,
        boxEndMs: 1660,
        typeEndMs: 2040,
        snapStartMs: 2120,
        snapEndMs: 2360,
        snapGuideX: 300,
        endMs: 2520,
        rect: { x: 300, y: 140, w: 420, h: 110 },
        lineCount: 2,
        initialOffsetX: 28,
      },
      {
        id: 'dup-spec-pills',
        kind: 'duplicate-group',
        cursorId: 'ui',
        startMs: 2520,
        endMs: 3180,
        items: [
          { targetKey: 'spec-0', rect: { x: 300, y: 420, w: 110, h: 28 } },
          { targetKey: 'spec-1', rect: { x: 420, y: 420, w: 110, h: 28 } },
          { targetKey: 'spec-2', rect: { x: 540, y: 420, w: 110, h: 28 } },
        ],
      },
      {
        id: 'pen-console-accent',
        kind: 'pen-path',
        cursorId: 'sandbox',
        startMs: 2820,
        endMs: 3400,
        points: [
          { x: 860, y: 121 },
          { x: 1100, y: 121 },
          { x: 1340, y: 121 },
        ],
        stroke: '#137969',
        strokeWidth: 2,
      },
    ],
  };
}

describe('domRevealController helpers', () => {
  it('builds single-line and staircase multi-line clip paths cleanly', () => {
    expect(buildStaircaseClipPath(2, 0)).toBe('inset(0 100% 0 0)');
    expect(buildStaircaseClipPath(2, 1)).toBe('');
    expect(buildStaircaseClipPath(1, 0.4)).toBe('inset(0 60.00% 0 0)');
    expect(buildStaircaseClipPath(2, 0.25)).toBe(
      'polygon(0% 0%, 50.00% 0%, 50.00% 50.00%, 0% 50.00%)',
    );
    expect(buildStaircaseClipPath(2, 0.75)).toBe(
      'polygon(0% 0%, 100% 0%, 100% 50.00%, 50.00% 50.00%, 50.00% 100.00%, 0% 100.00%)',
    );
  });

  it('restores original inline styles cleanly on restoreAll', () => {
    const el = document.createElement('div');
    el.style.opacity = '0.9';
    el.style.transform = 'rotateX(1deg)';

    const controller = new DomRevealController();
    controller.register('card', el);
    controller.applyFrame({
      card: { opacity: 0, clipPath: 'inset(0 100% 0 0)', translateX: 28, translateY: 0 },
    });

    expect(el.style.opacity).toBe('0');
    expect(el.style.clipPath).toBe('inset(0 100% 0 0)');
    expect(el.style.transform).toContain('translate3d(28.00px');

    controller.restoreAll();
    expect(el.style.opacity).toBe('0.9');
    expect(el.style.clipPath).toBe('');
    expect(el.style.transform).toBe('rotateX(1deg)');
  });
});

describe('motion v2 timeline engine', () => {
  it('formats dimension badges and computes smart spacing overlays', () => {
    expect(formatDimensionBadge(480.4, 359.6)).toBe('480 × 360');

    const hGap = computeSpacingOverlay(
      { x: 300, y: 420, w: 110, h: 28 },
      { x: 420, y: 420, w: 110, h: 28 },
    );
    expect(hGap).toEqual({
      from: { x: 410, y: 434 },
      to: { x: 420, y: 434 },
      label: '10',
    });

    const vGap = computeSpacingOverlay(
      { x: 20, y: 100, w: 200, h: 36 },
      { x: 20, y: 148, w: 200, h: 36 },
    );
    expect(vGap).toEqual({
      from: { x: 120, y: 136 },
      to: { x: 120, y: 148 },
      label: '12',
    });

    const overlap = computeSpacingOverlay(
      { x: 100, y: 100, w: 80, h: 40 },
      { x: 120, y: 110, w: 80, h: 40 },
    );
    expect(overlap).toBeNull();
  });

  it('evaluates organic quadraticBezier paths with endpoints pinned', () => {
    const start = { x: 100, y: 100 };
    const end = { x: 400, y: 300 };
    expect(quadraticBezier(start, end, 0)).toEqual(start);
    expect(quadraticBezier(start, end, 1)).toEqual(end);
    const mid = quadraticBezier(start, end, 0.5);
    expect(mid.x).not.toBe(250);
  });

  it('orchestrates real-DOM materialization, title snap drag, Alt+Drag spacing, pen anchors, and exit flight', () => {
    const plan = createSamplePlan();

    // 0ms: targets hidden, building phase
    const f0 = evaluateTimeline(plan, 0);
    expect(f0.phase).toBe('building');
    expect(f0.domStates['console-panel']?.opacity).toBe(0);
    expect(f0.domStates['hero-title']?.opacity).toBe(0);

    // 800ms: dragging gray draft box for console-panel before revealAtMs (1130ms)
    const fDraft = evaluateTimeline(plan, 800);
    expect(fDraft.domStates['console-panel']?.opacity).toBe(0);
    expect(fDraft.draftBoxes.some((b) => b.id === 'rect-console')).toBe(true);
    expect(fDraft.selectionBoxes.some((b) => b.badge && b.handles && b.showRulerLines)).toBe(true);
    expect(fDraft.cursors.find((c) => c.id === 'sandbox')?.tool).toBe('cross');

    // 1200ms: past revealAtMs -> draft box vanishes & real console-panel snaps visible
    const fRevealed = evaluateTimeline(plan, 1200);
    expect(fRevealed.domStates['console-panel']?.opacity).toBe(1);
    expect(fRevealed.draftBoxes.some((b) => b.id === 'rect-console')).toBe(false);

    // 1850ms: typing hero-title at initialOffsetX=28 with staircase clipPath
    const fTyping = evaluateTimeline(plan, 1850);
    expect(fTyping.cursors.find((c) => c.id === 'copy')?.tool).toBe('text');
    expect(fTyping.domStates['hero-title']?.opacity).toBe(1);
    expect(fTyping.domStates['hero-title']?.translateX).toBe(28);
    expect(fTyping.domStates['hero-title']?.clipPath).toContain('polygon');

    // 2240ms: dragging hero-title back toward 0px snap
    const fSnapDrag = evaluateTimeline(plan, 2240);
    expect(fSnapDrag.cursors.find((c) => c.id === 'copy')?.tool).toBe('arrow');
    expect(fSnapDrag.domStates['hero-title']?.translateX).toBeGreaterThan(0);
    expect(fSnapDrag.domStates['hero-title']?.translateX).toBeLessThan(28);
    expect(fSnapDrag.domStates['hero-title']?.clipPath).toBe('');

    // 2380ms: snapped cleanly to 0px and snap guide flashes
    const fSnapped = evaluateTimeline(plan, 2380);
    expect(fSnapped.domStates['hero-title']?.translateX).toBe(0);
    expect(fSnapped.guides.find((g) => g.id === 'guide-hero-snap')?.snapFlash).toBeGreaterThan(0);

    // 2700ms: Alt+Drag duplicate ghost + red spacing measure
    const fDup = evaluateTimeline(plan, 2700);
    expect(fDup.cursors.find((c) => c.id === 'ui')?.tool).toBe('duplicate');
    expect(fDup.domStates['spec-0']?.opacity).toBe(1);
    expect(fDup.ghostBoxes.length).toBeGreaterThan(0);
    expect(fDup.spacingMeasures.length).toBeGreaterThan(0);

    // 3100ms: Pen tool placing square vertex anchors
    const fPen = evaluateTimeline(plan, 3100);
    const sandboxTool = fPen.cursors.find((c) => c.id === 'sandbox')?.tool;
    expect(sandboxTool === 'pen' || sandboxTool === 'pen-add').toBe(true);
    expect(fPen.penPaths[0]?.showAnchors).toBe(true);
    expect(fPen.penPaths[0]?.anchors.length).toBeGreaterThanOrEqual(2);

    // 3450..3850ms: exiting phase -> all DOM settled & cursors fly toward edge
    const fExit = evaluateTimeline(plan, BUILD_DURATION_MS + 150);
    expect(fExit.phase).toBe('exiting');
    expect(fExit.cursors.every((c) => c.tool === 'arrow')).toBe(true);
    expect(fExit.cursors.every((c) => c.opacity < 1)).toBe(true);

    const fDone = evaluateTimeline(plan, TOTAL_DURATION_MS);
    expect(fDone.phase).toBe('done');
  });
});

function mockRect(el: Element, rect: { left: number; top: number; width: number; height: number }) {
  Object.defineProperty(el, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
      x: rect.left,
      y: rect.top,
      toJSON: () => ({}),
    }),
  });
}

describe('measureHomeScene v2', () => {
  it('supports expanded (236px) and collapsed (68px) sidebar measurements and registers DOM targets', () => {
    const doc = document.implementation.createHTMLDocument('kece-home');
    const sidebar = doc.createElement('aside');
    sidebar.className = 'app-sidebar is-collapsed';
    mockRect(sidebar, { left: 0, top: 0, width: 68, height: 900 });
    doc.body.appendChild(sidebar);

    const topbar = doc.createElement('header');
    topbar.className = 'layout-topbar';
    mockRect(topbar, { left: 68, top: 0, width: 1372, height: 50 });
    doc.body.appendChild(topbar);

    const win = { innerWidth: 1440, innerHeight: 900 } as Window;
    const layout = measureHomeLayout(doc, win);

    expect(layout.sidebarCollapsed).toBe(true);
    expect(layout.sidebar.w).toBe(68);
    expect(layout.topbar.x).toBe(68);
    expect(layout.targets.sidebar).toBe(sidebar);
    expect(layout.targets.topbar).toBe(topbar);

    const plan = buildHomeScenePlan(layout);
    expect(plan.cursors.map((c) => c.id)).toEqual(['layout', 'ui', 'sandbox', 'copy']);
    const sidebarGuide = plan.tasks.find((t) => t.id === 'guide-sidebar');
    expect(sidebarGuide && sidebarGuide.kind === 'guide' ? sidebarGuide.pos : null).toBe(68);
    expect(sidebarGuide && sidebarGuide.kind === 'guide' ? sidebarGuide.label : null).toBe('x=68');

    const emptyDoc = document.implementation.createHTMLDocument('empty');
    const expandedLayout = measureHomeLayout(emptyDoc, win);
    expect(expandedLayout.sidebarCollapsed).toBe(false);
    expect(expandedLayout.sidebar.w).toBe(236);
  });

  it('clamps first-fold practice card and ignores offscreen practice cards', () => {
    const doc = document.implementation.createHTMLDocument('kece-practice');
    const card = doc.createElement('div');
    card.className = 'practice-card';
    const board = doc.createElement('section');
    board.className = 'practice-board';
    board.appendChild(card);
    doc.body.appendChild(board);

    mockRect(card, { left: 260, top: 680, width: 1120, height: 420 });
    const visibleLayout = measureHomeLayout(doc, { innerWidth: 1440, innerHeight: 900 } as Window);
    expect(visibleLayout.practiceCard).not.toBeNull();
    expect(visibleLayout.practiceCard!.y).toBe(680);
    expect(visibleLayout.practiceCard!.y + visibleLayout.practiceCard!.h).toBe(892);
    expect(visibleLayout.targets['practice-card']).toBe(card);

    mockRect(card, { left: 260, top: 890, width: 1120, height: 420 });
    const offscreenLayout = measureHomeLayout(doc, {
      innerWidth: 1440,
      innerHeight: 900,
    } as Window);
    expect(offscreenLayout.practiceCard).toBeNull();
    expect(offscreenLayout.targets['practice-card']).toBeUndefined();
  });
});
