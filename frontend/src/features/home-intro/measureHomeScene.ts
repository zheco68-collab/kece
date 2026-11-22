import type {
  CursorConfig,
  DuplicateTargetItem,
  HomeScenePlan,
  IntroTask,
  MeasuredHomeLayout,
  Rect,
} from './types';

const DEFAULT_SIDEBAR_EXPANDED_W = 236;
const DEFAULT_SIDEBAR_COLLAPSED_W = 68;
const DEFAULT_TOPBAR_H = 50;
const PRACTICE_VISIBLE_THRESHOLD_PX = 24;
const PRACTICE_BOTTOM_MARGIN_PX = 8;

function readVisibleRect(
  el: Element | null,
  viewportWidth: number,
  viewportHeight: number,
): Rect | null {
  if (!el || typeof el.getBoundingClientRect !== 'function') return null;
  const rect = el.getBoundingClientRect();
  if (!Number.isFinite(rect.width) || !Number.isFinite(rect.height)) return null;
  if (rect.width <= 0 || rect.height <= 0) return null;
  if (
    rect.bottom <= 0 ||
    rect.top >= viewportHeight ||
    rect.right <= 0 ||
    rect.left >= viewportWidth
  ) {
    return null;
  }
  return {
    x: rect.left,
    y: rect.top,
    w: rect.width,
    h: rect.height,
  };
}

function readMeasuredTargets(
  doc: Document,
  selector: string,
  prefix: string,
  viewportWidth: number,
  viewportHeight: number,
  limit: number,
  targets: Record<string, HTMLElement>,
): DuplicateTargetItem[] {
  const results: DuplicateTargetItem[] = [];
  const elements = doc.querySelectorAll(selector);
  for (const el of elements) {
    if (results.length >= limit) break;
    if (!(el instanceof HTMLElement)) continue;
    const rect = readVisibleRect(el, viewportWidth, viewportHeight);
    if (rect) {
      const targetKey = `${prefix}-${results.length}`;
      targets[targetKey] = el;
      results.push({ targetKey, rect });
    }
  }
  return results;
}

function registerSingleTarget(
  doc: Document,
  selector: string,
  targetKey: string,
  viewportWidth: number,
  viewportHeight: number,
  targets: Record<string, HTMLElement>,
): Rect | null {
  const el = doc.querySelector(selector);
  if (!(el instanceof HTMLElement)) return null;
  const rect = readVisibleRect(el, viewportWidth, viewportHeight);
  if (!rect) return null;
  targets[targetKey] = el;
  return rect;
}

function estimateLineCount(
  win: Window,
  el: Element | null,
  rect: Rect,
  fallbackFontSize: number,
  fallbackLineHeight: number,
  fallbackCount: number,
): number {
  if (!el || typeof win.getComputedStyle !== 'function') {
    return fallbackCount;
  }
  try {
    const computed = win.getComputedStyle(el);
    const parsedSize = Number.parseFloat(computed.fontSize);
    const fontSize = Number.isFinite(parsedSize) && parsedSize > 10 ? parsedSize : fallbackFontSize;
    const parsedLh = Number.parseFloat(computed.lineHeight);
    const linePx =
      Number.isFinite(parsedLh) && parsedLh > 0 ? parsedLh : fontSize * fallbackLineHeight;
    if (linePx <= 0) return fallbackCount;
    return Math.max(1, Math.min(4, Math.round(rect.h / linePx)));
  } catch {
    return fallbackCount;
  }
}

function buildFallbackNavSlots(sidebar: Rect): Rect[] {
  const slotX = sidebar.x + (sidebar.w <= 96 ? 14 : 16);
  const slotW = Math.max(24, sidebar.w - (sidebar.w <= 96 ? 28 : 32));
  const startY = 80;
  const slots: Rect[] = [];
  for (let i = 0; i < 6; i += 1) {
    slots.push({
      x: slotX,
      y: startY + i * 44,
      w: slotW,
      h: 36,
    });
  }
  return slots;
}

function buildFallbackSpecPills(anchorX: number, anchorY: number, maxW: number): Rect[] {
  const pillW = Math.min(118, Math.max(82, (maxW - 24) / 4));
  return [0, 1, 2, 3].map((idx) => ({
    x: anchorX + idx * (pillW + 8),
    y: anchorY,
    w: pillW,
    h: 28,
  }));
}

export function measureHomeLayout(
  doc: Document = document,
  win: Window = window,
): MeasuredHomeLayout {
  const viewportWidth = Math.max(861, win.innerWidth || 1440);
  const viewportHeight = Math.max(600, win.innerHeight || 900);
  const targets: Record<string, HTMLElement> = {};

  const sidebarEl = doc.querySelector('.app-sidebar');
  const measuredSidebar =
    sidebarEl instanceof HTMLElement
      ? readVisibleRect(sidebarEl, viewportWidth, viewportHeight)
      : null;
  if (sidebarEl instanceof HTMLElement && measuredSidebar) {
    targets.sidebar = sidebarEl;
  }
  const sidebarCollapsed = Boolean(
    sidebarEl?.classList.contains('is-collapsed') || (measuredSidebar && measuredSidebar.w <= 96),
  );
  const fallbackSidebarW = sidebarCollapsed
    ? DEFAULT_SIDEBAR_COLLAPSED_W
    : DEFAULT_SIDEBAR_EXPANDED_W;
  const sidebar: Rect = measuredSidebar ?? {
    x: 0,
    y: 0,
    w: fallbackSidebarW,
    h: viewportHeight,
  };

  const navItemsMeasured = readMeasuredTargets(
    doc,
    '.app-sidebar .sidebar-nav > .nav-item, .app-sidebar .sidebar-nav > .nav-accordion-group',
    'nav',
    viewportWidth,
    viewportHeight,
    6,
    targets,
  );
  const navSlots =
    navItemsMeasured.length > 0
      ? navItemsMeasured.map((item) => item.rect)
      : buildFallbackNavSlots(sidebar);

  const topbar = registerSingleTarget(
    doc,
    '.layout-topbar',
    'topbar',
    viewportWidth,
    viewportHeight,
    targets,
  ) ?? {
    x: sidebar.x + sidebar.w,
    y: 0,
    w: Math.max(320, viewportWidth - (sidebar.x + sidebar.w)),
    h: DEFAULT_TOPBAR_H,
  };

  const telemetryPill = registerSingleTarget(
    doc,
    '.layout-topbar .telemetry-pill',
    'telemetry-pill',
    viewportWidth,
    viewportHeight,
    targets,
  ) ?? {
    x: topbar.x + topbar.w - 212,
    y: topbar.y + 11,
    w: 184,
    h: 28,
  };

  const mainW = Math.max(480, viewportWidth - (sidebar.x + sidebar.w));
  const containerW = Math.min(1200, mainW - 48);
  const containerX = sidebar.x + sidebar.w + (mainW - containerW) / 2;
  const heroTop = topbar.y + topbar.h + 52;
  const leftColW = Math.min(520, Math.floor((containerW - 48) * 0.48));
  const rightColX = containerX + Math.floor((containerW - 48) * 0.48) + 48;
  const rightColW = Math.max(320, containerX + containerW - rightColX);

  const heroEyebrow = registerSingleTarget(
    doc,
    '.hero-eyebrow',
    'hero-eyebrow',
    viewportWidth,
    viewportHeight,
    targets,
  ) ?? {
    x: containerX,
    y: heroTop,
    w: Math.min(340, leftColW),
    h: 16,
  };

  const heroTitleEl = doc.querySelector('.hero-title');
  const heroTitle = registerSingleTarget(
    doc,
    '.hero-title',
    'hero-title',
    viewportWidth,
    viewportHeight,
    targets,
  ) ?? {
    x: containerX,
    y: heroEyebrow.y + heroEyebrow.h + 12,
    w: Math.min(460, leftColW),
    h: 112,
  };
  const heroTitleLineCount = estimateLineCount(win, heroTitleEl, heroTitle, 46, 1.2, 2);

  const heroSubEl = doc.querySelector('.hero-sub');
  const heroSub = registerSingleTarget(
    doc,
    '.hero-sub',
    'hero-sub',
    viewportWidth,
    viewportHeight,
    targets,
  ) ?? {
    x: containerX,
    y: heroTitle.y + heroTitle.h + 18,
    w: Math.min(500, leftColW),
    h: 52,
  };
  const heroSubLineCount = estimateLineCount(win, heroSubEl, heroSub, 15.5, 1.65, 2);

  const primaryCta = registerSingleTarget(
    doc,
    '.hero-actions .hero-cta',
    'primary-cta',
    viewportWidth,
    viewportHeight,
    targets,
  ) ?? {
    x: containerX,
    y: heroSub.y + heroSub.h + 28,
    w: 164,
    h: 48,
  };

  const secondaryCta = registerSingleTarget(
    doc,
    '.hero-actions a.btn-ghost',
    'secondary-cta',
    viewportWidth,
    viewportHeight,
    targets,
  ) ??
    registerSingleTarget(
      doc,
      '.hero-actions a',
      'secondary-cta',
      viewportWidth,
      viewportHeight,
      targets,
    ) ?? {
      x: primaryCta.x + primaryCta.w + 16,
      y: primaryCta.y,
      w: 152,
      h: 48,
    };

  const measuredPills = readMeasuredTargets(
    doc,
    '.hero-spec-strip .spec-pill',
    'spec',
    viewportWidth,
    viewportHeight,
    4,
    targets,
  );
  const specPills =
    measuredPills.length > 0
      ? measuredPills.map((item) => item.rect)
      : buildFallbackSpecPills(containerX, primaryCta.y + primaryCta.h + 24, leftColW);

  const consolePanel = registerSingleTarget(
    doc,
    '.hero-visual .cluster-console',
    'console-panel',
    viewportWidth,
    viewportHeight,
    targets,
  ) ??
    registerSingleTarget(
      doc,
      '.hero-visual',
      'console-panel',
      viewportWidth,
      viewportHeight,
      targets,
    ) ?? {
      x: rightColX,
      y: heroTop - 4,
      w: rightColW,
      h: 360,
    };

  const consoleHead = readVisibleRect(
    doc.querySelector('.cluster-console .console-head'),
    viewportWidth,
    viewportHeight,
  ) ?? {
    x: consolePanel.x + 20,
    y: consolePanel.y + 16,
    w: consolePanel.w - 40,
    h: 36,
  };

  const measuredMetrics = readMeasuredTargets(
    doc,
    '.cluster-console .console-metrics > div',
    'metric',
    viewportWidth,
    viewportHeight,
    3,
    targets,
  );
  const metricY = consoleHead.y + consoleHead.h + 16;
  const metricGap = 12;
  const metricW = Math.max(72, (consolePanel.w - 40 - metricGap * 2) / 3);
  const consoleMetrics =
    measuredMetrics.length > 0
      ? measuredMetrics.map((item) => item.rect)
      : [0, 1, 2].map((idx) => ({
          x: consolePanel.x + 20 + idx * (metricW + metricGap),
          y: metricY,
          w: metricW,
          h: 72,
        }));

  const consoleMeter = readVisibleRect(
    doc.querySelector('.cluster-console .metric-meter'),
    viewportWidth,
    viewportHeight,
  ) ?? {
    x: consolePanel.x + 20,
    y: metricY + 92,
    w: consolePanel.w - 40,
    h: 6,
  };

  const practiceCardEl = doc.querySelector('.practice-board .practice-card');
  let practiceCard: Rect | null = null;
  let practicePanels: Rect[] = [];

  if (practiceCardEl instanceof HTMLElement) {
    const rawCard = readVisibleRect(practiceCardEl, viewportWidth, viewportHeight);
    if (rawCard && rawCard.y < viewportHeight - PRACTICE_VISIBLE_THRESHOLD_PX) {
      const clampedH = Math.min(rawCard.h, viewportHeight - PRACTICE_BOTTOM_MARGIN_PX - rawCard.y);
      if (clampedH >= 40) {
        practiceCard = {
          x: rawCard.x,
          y: rawCard.y,
          w: rawCard.w,
          h: clampedH,
        };
        targets['practice-card'] = practiceCardEl;

        const panelEls = readMeasuredTargets(
          doc,
          '.practice-board .practice-intro, .practice-board .practice-list-panel',
          'practice-panel',
          viewportWidth,
          viewportHeight,
          2,
          targets,
        );
        practicePanels = panelEls.map((item) => ({
          ...item.rect,
          h: Math.min(
            item.rect.h,
            Math.max(24, viewportHeight - PRACTICE_BOTTOM_MARGIN_PX - item.rect.y),
          ),
        }));
      }
    }
  } else if (practiceCardEl === null && viewportHeight >= 740) {
    const cardTop = Math.max(
      consolePanel.y + consolePanel.h + 36,
      primaryCta.y + primaryCta.h + 76,
    );
    if (cardTop < viewportHeight - PRACTICE_VISIBLE_THRESHOLD_PX - 40) {
      const cardH = Math.min(260, viewportHeight - PRACTICE_BOTTOM_MARGIN_PX - cardTop);
      if (cardH >= 64) {
        practiceCard = {
          x: containerX,
          y: cardTop,
          w: containerW,
          h: cardH,
        };
      }
    }
  }

  return {
    viewportWidth,
    viewportHeight,
    sidebar,
    sidebarCollapsed,
    navSlots,
    topbar,
    telemetryPill,
    heroEyebrow,
    heroTitle,
    heroTitleLineCount,
    heroSub,
    heroSubLineCount,
    primaryCta,
    secondaryCta,
    specPills,
    consolePanel,
    consoleHead,
    consoleMetrics,
    consoleMeter,
    practiceCard,
    practicePanels,
    targets,
  };
}

export function buildHomeScenePlan(layout: MeasuredHomeLayout): HomeScenePlan {
  const { viewportWidth: vw, viewportHeight: vh } = layout;

  const cursors: CursorConfig[] = [
    {
      id: 'layout',
      label: 'LAYOUT',
      color: '#137969',
      softBg: '#eef6f4',
      startPoint: { x: 24, y: 120 },
      exitPoint: { x: -56, y: Math.round(vh * 0.56) },
    },
    {
      id: 'ui',
      label: 'UI-SPEC',
      color: '#1e1e1e',
      softBg: '#f4f5f7',
      startPoint: { x: Math.max(320, layout.topbar.x + 120), y: 24 },
      exitPoint: { x: vw + 56, y: 96 },
    },
    {
      id: 'sandbox',
      label: 'SANDBOX',
      color: '#2563eb',
      softBg: '#eff6ff',
      startPoint: { x: vw - 64, y: 160 },
      exitPoint: {
        x: vw + 56,
        y: Math.round(layout.consolePanel.y + layout.consolePanel.h * 0.7),
      },
    },
    {
      id: 'copy',
      label: 'COPY',
      color: '#b45309',
      softBg: '#fff7ed',
      startPoint: {
        x: layout.heroEyebrow.x + 12,
        y: Math.max(70, layout.heroEyebrow.y - 36),
      },
      exitPoint: { x: layout.heroTitle.x + 80, y: -56 },
    },
  ];

  const tasks: IntroTask[] = [
    // Act 1 (0 - 450ms): Rulers + alignment guides
    {
      id: 'guide-sidebar',
      kind: 'guide',
      cursorId: 'layout',
      startMs: 0,
      endMs: 260,
      axis: 'x',
      pos: Math.round(layout.sidebar.x + layout.sidebar.w),
      spanStart: 20,
      spanEnd: vh,
      label: `x=${Math.round(layout.sidebar.w)}`,
      tone: 'accent',
    },
    {
      id: 'guide-hero-snap',
      kind: 'guide',
      cursorId: 'layout',
      startMs: 280,
      endMs: 480,
      axis: 'x',
      pos: Math.round(layout.heroTitle.x),
      spanStart: 20,
      spanEnd: vh,
      label: `x=${Math.round(layout.heroTitle.x)}`,
      tone: 'accent',
      snapFlashAtMs: 2360,
    },
    {
      id: 'guide-topbar',
      kind: 'guide',
      cursorId: 'ui',
      startMs: 40,
      endMs: 360,
      axis: 'y',
      pos: Math.round(layout.topbar.y + layout.topbar.h),
      spanStart: layout.topbar.x,
      spanEnd: vw,
      label: `y=${Math.round(layout.topbar.h)}`,
      tone: 'danger',
    },

    // Act 2 (450 - 1500ms): Main structural skeletons materialize
    {
      id: 'rect-sidebar',
      kind: 'rect-reveal',
      targetKey: 'sidebar',
      cursorId: 'layout',
      startMs: 520,
      dragEndMs: 1020,
      revealAtMs: 1130,
      endMs: 1280,
      rect: layout.sidebar,
      showDimensionBadge: true,
    },
    {
      id: 'rect-topbar',
      kind: 'rect-reveal',
      targetKey: 'topbar',
      cursorId: 'ui',
      startMs: 440,
      dragEndMs: 840,
      revealAtMs: 950,
      endMs: 1100,
      rect: layout.topbar,
    },
    {
      id: 'rect-telemetry-pill',
      kind: 'rect-reveal',
      targetKey: 'telemetry-pill',
      cursorId: 'ui',
      startMs: 1140,
      dragEndMs: 1360,
      revealAtMs: 1450,
      endMs: 1580,
      rect: layout.telemetryPill,
    },
    {
      id: 'rect-console-panel',
      kind: 'rect-reveal',
      targetKey: 'console-panel',
      cursorId: 'sandbox',
      startMs: 460,
      dragEndMs: 1120,
      revealAtMs: 1230,
      endMs: 1400,
      rect: layout.consolePanel,
      accentTopBar: true,
      showDimensionBadge: true,
      showRulerLines: true,
    },
    {
      id: 'text-hero-eyebrow',
      kind: 'text-reveal',
      targetKey: 'hero-eyebrow',
      cursorId: 'copy',
      startMs: 560,
      boxEndMs: 760,
      typeEndMs: 1180,
      endMs: 1280,
      rect: layout.heroEyebrow,
      lineCount: 1,
    },

    // Act 3 (1500 - 2550ms): Hero title wipe + Snap-to-Guide, CTAs, Console metric clone, Nav clone
    {
      id: 'text-hero-title',
      kind: 'text-reveal',
      targetKey: 'hero-title',
      cursorId: 'copy',
      startMs: 1360,
      boxEndMs: 1560,
      typeEndMs: 1980,
      snapStartMs: 2100,
      snapEndMs: 2360,
      snapGuideX: Math.round(layout.heroTitle.x),
      endMs: 2520,
      rect: layout.heroTitle,
      lineCount: layout.heroTitleLineCount,
      initialOffsetX: 28,
    },
    {
      id: 'text-hero-sub',
      kind: 'text-reveal',
      targetKey: 'hero-sub',
      cursorId: 'copy',
      startMs: 2580,
      boxEndMs: 2740,
      typeEndMs: 3220,
      endMs: 3340,
      rect: layout.heroSub,
      lineCount: layout.heroSubLineCount,
    },
    {
      id: 'rect-primary-cta',
      kind: 'rect-reveal',
      targetKey: 'primary-cta',
      cursorId: 'ui',
      startMs: 1640,
      dragEndMs: 1900,
      revealAtMs: 2010,
      endMs: 2150,
      rect: layout.primaryCta,
      showDimensionBadge: true,
    },
    {
      id: 'rect-secondary-cta',
      kind: 'rect-reveal',
      targetKey: 'secondary-cta',
      cursorId: 'ui',
      startMs: 2190,
      dragEndMs: 2390,
      revealAtMs: 2490,
      endMs: 2610,
      rect: layout.secondaryCta,
    },
    {
      id: 'dup-console-metrics',
      kind: 'duplicate-group',
      cursorId: 'sandbox',
      startMs: 1520,
      endMs: 2440,
      items: layout.consoleMetrics.map((rect, idx) => ({
        targetKey: `metric-${idx}`,
        rect,
      })),
    },
    {
      id: 'dup-nav-slots',
      kind: 'duplicate-group',
      cursorId: 'layout',
      startMs: 1340,
      endMs: 2400,
      items: layout.navSlots.map((rect, idx) => ({
        targetKey: `nav-${idx}`,
        rect,
      })),
    },

    // Act 4 (2550 - 3450ms): Spec pills Alt+Drag, Pen vertex trace, First-fold Practice Board
    {
      id: 'dup-spec-pills',
      kind: 'duplicate-group',
      cursorId: 'ui',
      startMs: 2650,
      endMs: 3380,
      items: layout.specPills.map((rect, idx) => ({
        targetKey: `spec-${idx}`,
        rect,
      })),
    },
    {
      id: 'pen-console-accent',
      kind: 'pen-path',
      cursorId: 'sandbox',
      startMs: 2520,
      endMs: 2940,
      points: [
        { x: layout.consolePanel.x, y: layout.consolePanel.y + 1 },
        { x: layout.consolePanel.x + layout.consolePanel.w * 0.5, y: layout.consolePanel.y + 1 },
        { x: layout.consolePanel.x + layout.consolePanel.w, y: layout.consolePanel.y + 1 },
      ],
      stroke: '#137969',
      strokeWidth: 2,
    },
    {
      id: 'pen-console-meter',
      kind: 'pen-path',
      cursorId: 'sandbox',
      startMs: 2970,
      endMs: 3240,
      points: [
        { x: layout.consoleMeter.x, y: layout.consoleMeter.y + layout.consoleMeter.h / 2 },
        {
          x: layout.consoleMeter.x + layout.consoleMeter.w,
          y: layout.consoleMeter.y + layout.consoleMeter.h / 2,
        },
      ],
      stroke: '#137969',
      strokeWidth: 2,
    },
  ];

  if (layout.practiceCard) {
    tasks.push({
      id: 'rect-practice-card',
      kind: 'rect-reveal',
      targetKey: 'practice-card',
      cursorId: 'layout',
      startMs: 2480,
      dragEndMs: 2820,
      revealAtMs: 2920,
      endMs: 3050,
      rect: layout.practiceCard,
      accentTopBar: true,
      showDimensionBadge: true,
    });

    tasks.push({
      id: 'pen-practice-accent',
      kind: 'pen-path',
      cursorId: 'sandbox',
      startMs: 3260,
      endMs: 3440,
      points: [
        { x: layout.practiceCard.x, y: layout.practiceCard.y + 1 },
        {
          x: layout.practiceCard.x + layout.practiceCard.w * 0.5,
          y: layout.practiceCard.y + 1,
        },
        {
          x: layout.practiceCard.x + layout.practiceCard.w,
          y: layout.practiceCard.y + 1,
        },
      ],
      stroke: '#137969',
      strokeWidth: 2,
    });

    if (layout.practicePanels.length > 0) {
      tasks.push({
        id: 'dup-practice-panels',
        kind: 'duplicate-group',
        cursorId: 'layout',
        startMs: 3080,
        endMs: 3420,
        items: layout.practicePanels.map((rect, idx) => ({
          targetKey: `practice-panel-${idx}`,
          rect,
        })),
      });
    }
  }

  const targetKeys = Array.from(
    new Set([
      ...Object.keys(layout.targets),
      'sidebar',
      'topbar',
      'telemetry-pill',
      'hero-eyebrow',
      'hero-title',
      'hero-sub',
      'primary-cta',
      'secondary-cta',
      'console-panel',
      ...layout.navSlots.map((_, idx) => `nav-${idx}`),
      ...layout.specPills.map((_, idx) => `spec-${idx}`),
      ...layout.consoleMetrics.map((_, idx) => `metric-${idx}`),
      ...(layout.practiceCard ? ['practice-card'] : []),
      ...layout.practicePanels.map((_, idx) => `practice-panel-${idx}`),
    ]),
  );

  return {
    viewportWidth: vw,
    viewportHeight: vh,
    targetKeys,
    cursors,
    tasks,
  };
}
