import { buildStaircaseClipPath } from './domRevealController';
import type {
  ClickRippleOverlay,
  CursorConfig,
  CursorTool,
  DomNodeRenderState,
  DraftBoxOverlay,
  DuplicateGroupTask,
  GhostBoxOverlay,
  GuideTask,
  HomeScenePlan,
  IntroPhase,
  IntroTask,
  PenPathTask,
  Point,
  Rect,
  RectRevealTask,
  RenderedCursor,
  RenderedGuide,
  RenderedPenPath,
  RulerSpan,
  SelectionBoxOverlay,
  SpacingMeasureOverlay,
  TextRevealTask,
  TimelineFrame,
} from './types';

export const DESKTOP_MIN_WIDTH = 860;
export const RULER_SIZE = 20;
export const BUILD_DURATION_MS = 3450;
export const EXIT_DURATION_MS = 400;
export const TOTAL_DURATION_MS = BUILD_DURATION_MS + EXIT_DURATION_MS;

const RULER_IN_MS = 240;
const RULER_OUT_START_MS = BUILD_DURATION_MS;
const RULER_OUT_END_MS = TOTAL_DURATION_MS;
const CURSOR_EXIT_FADE_START_MS = 3550;
const CURSOR_EXIT_FADE_END_MS = 3840;
const FIGMA_MEASURE_COLOR = '#e11d48';
const CLICK_RIPPLE_DURATION_MS = 220;

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

export function lerp(start: number, end: number, progress: number): number {
  return start + (end - start) * progress;
}

export function easeOutCubic(progress: number): number {
  const t = clamp(progress, 0, 1);
  return 1 - (1 - t) ** 3;
}

export function easeInOutCubic(progress: number): number {
  const t = clamp(progress, 0, 1);
  return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
}

/**
 * Subtle back-out easing giving free cursor movement a slight 4-7px natural
 * deceleration overshoot without excessive bounce.
 */
export function easeOutBackSubtle(progress: number): number {
  const t = clamp(progress, 0, 1);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const s = 0.65;
  const inv = t - 1;
  return 1 + inv * inv * ((s + 1) * inv + s);
}

/**
 * Computes a gentle organic arc between two screen points. Endpoints at t=0
 * and t=1 are exact.
 */
export function quadraticBezier(start: Point, end: Point, progress: number, arcBias = 0.14): Point {
  const t = clamp(progress, 0, 1);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) {
    return { x: lerp(start.x, end.x, t), y: lerp(start.y, end.y, t) };
  }
  const normalX = -dy / dist;
  const normalY = dx / dist;
  const offset = clamp(dist * arcBias, 12, 72);
  const ctrlX = (start.x + end.x) / 2 + normalX * offset;
  const ctrlY = (start.y + end.y) / 2 + normalY * offset;
  const inv = 1 - t;
  return {
    x: inv * inv * start.x + 2 * inv * t * ctrlX + t * t * end.x,
    y: inv * inv * start.y + 2 * inv * t * ctrlY + t * t * end.y,
  };
}

export function formatDimensionBadge(width: number, height: number): string {
  return `${Math.max(1, Math.round(width))} × ${Math.max(1, Math.round(height))}`;
}

/**
 * Computes Figma-style smart spacing measurement between two non-overlapping
 * rects along their shared axis projection. Ported from DrawingEngine.js.
 */
export function computeSpacingOverlay(
  first: Rect,
  second: Rect,
): { from: Point; to: Point; label: string } | null {
  const overlapY = Math.min(first.y + first.h, second.y + second.h) - Math.max(first.y, second.y);
  const overlapX = Math.min(first.x + first.w, second.x + second.w) - Math.max(first.x, second.x);

  if (overlapY > 0) {
    const y = Math.max(first.y, second.y) + overlapY / 2;
    const [left, right] = first.x < second.x ? [first, second] : [second, first];
    const gap = right.x - (left.x + left.w);
    if (gap > 0) {
      return {
        from: { x: left.x + left.w, y },
        to: { x: right.x, y },
        label: String(Math.round(gap)),
      };
    }
  } else if (overlapX > 0) {
    const x = Math.max(first.x, second.x) + overlapX / 2;
    const [top, bottom] = first.y < second.y ? [first, second] : [second, first];
    const gap = bottom.y - (top.y + top.h);
    if (gap > 0) {
      return {
        from: { x, y: top.y + top.h },
        to: { x, y: bottom.y },
        label: String(Math.round(gap)),
      };
    }
  }
  return null;
}

function getTaskProgress(task: IntroTask, elapsedMs: number): number {
  if (elapsedMs <= task.startMs) return 0;
  if (elapsedMs >= task.endMs) return 1;
  return clamp((elapsedMs - task.startMs) / Math.max(1, task.endMs - task.startMs), 0, 1);
}

function getGuideAnchor(task: GuideTask): number {
  const span = Math.max(100, task.spanEnd - task.spanStart);
  return task.spanStart + Math.min(180, span * 0.25);
}

function getGuideCurrentPos(task: GuideTask, progress: number): number {
  return lerp(RULER_SIZE, task.pos, easeOutCubic(progress));
}

function computePolylineMetrics(points: Point[]): {
  totalLength: number;
  segments: number[];
  cumLengths: number[];
} {
  if (points.length < 2) {
    return { totalLength: 0, segments: [], cumLengths: [0] };
  }
  const segments: number[] = [];
  const cumLengths: number[] = [0];
  let totalLength = 0;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const len = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    segments.push(len);
    totalLength += len;
    cumLengths.push(totalLength);
  }
  return { totalLength, segments, cumLengths };
}

function samplePolylinePoint(points: Point[], progress: number): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0]!;
  const { totalLength, segments } = computePolylineMetrics(points);
  if (totalLength <= 0) return points[points.length - 1]!;
  let remaining = totalLength * clamp(progress, 0, 1);
  for (let i = 0; i < segments.length; i += 1) {
    const segLen = segments[i]!;
    const start = points[i]!;
    const end = points[i + 1]!;
    if (remaining <= segLen || i === segments.length - 1) {
      const localT = segLen > 0 ? clamp(remaining / segLen, 0, 1) : 1;
      return { x: lerp(start.x, end.x, localT), y: lerp(start.y, end.y, localT) };
    }
    remaining -= segLen;
  }
  return points[points.length - 1]!;
}

function buildSvgPath(points: Point[]): string {
  if (points.length === 0) return '';
  const [first, ...rest] = points;
  if (!first) return '';
  const parts = [`M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`];
  for (const pt of rest) {
    parts.push(`L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
  }
  return parts.join(' ');
}

function getCursorColor(plan: HomeScenePlan, cursorId: IntroTask['cursorId']): string {
  return plan.cursors.find((c) => c.id === cursorId)?.color ?? '#137969';
}

function pushClickRipple(
  ripples: ClickRippleOverlay[],
  id: string,
  pt: Point,
  color: string,
  clickAtMs: number,
  elapsedMs: number,
): void {
  const dt = elapsedMs - clickAtMs;
  if (dt >= 0 && dt <= CLICK_RIPPLE_DURATION_MS) {
    ripples.push({
      id,
      x: pt.x,
      y: pt.y,
      color,
      progress: clamp(dt / CLICK_RIPPLE_DURATION_MS, 0, 1),
    });
  }
}

function computeDuplicateSlice(
  task: DuplicateGroupTask,
  elapsedMs: number,
): {
  cloneCount: number;
  sliceIndex: number;
  localT: number;
  prevRect: Rect;
  currRect: Rect;
  movingGhost: Rect;
  ghostCenter: Point;
  prevCenter: Point;
  currCenter: Point;
  sliceStartMs: number;
  sliceSpanMs: number;
} | null {
  if (task.items.length < 2) return null;
  const cloneCount = task.items.length - 1;
  const totalSpan = Math.max(1, task.endMs - task.startMs);
  const sliceSpanMs = totalSpan / cloneCount;
  const rawProgress = getTaskProgress(task, elapsedMs);
  const scaled = rawProgress * cloneCount;
  const sliceIndex = Math.min(cloneCount - 1, Math.floor(scaled));
  const localT = clamp(scaled - sliceIndex, 0, 1);
  const prevRect = task.items[sliceIndex]!.rect;
  const currRect = task.items[sliceIndex + 1]!.rect;
  const prevCenter = { x: prevRect.x + prevRect.w / 2, y: prevRect.y + prevRect.h / 2 };
  const currCenter = { x: currRect.x + currRect.w / 2, y: currRect.y + currRect.h / 2 };
  const dragT = localT <= 0.18 ? 0 : localT >= 0.82 ? 1 : easeInOutCubic((localT - 0.18) / 0.64);
  const movingGhost: Rect = {
    x: lerp(prevRect.x, currRect.x, dragT),
    y: lerp(prevRect.y, currRect.y, dragT),
    w: lerp(prevRect.w, currRect.w, dragT),
    h: lerp(prevRect.h, currRect.h, dragT),
  };
  const ghostCenter = {
    x: movingGhost.x + movingGhost.w / 2,
    y: movingGhost.y + movingGhost.h / 2,
  };
  return {
    cloneCount,
    sliceIndex,
    localT,
    prevRect,
    currRect,
    movingGhost,
    ghostCenter,
    prevCenter,
    currCenter,
    sliceStartMs: task.startMs + sliceIndex * sliceSpanMs,
    sliceSpanMs,
  };
}

function getTextGrabPoint(task: TextRevealTask, offsetX: number): Point {
  return {
    x: task.rect.x + offsetX + Math.min(64, task.rect.w * 0.3),
    y: task.rect.y + task.rect.h * 0.48,
  };
}

function computeTextTypeTip(task: TextRevealTask, typeProgress: number): Point {
  const offsetX = task.initialOffsetX ?? 0;
  const totalLines = Math.max(1, task.lineCount);
  const scaled = clamp(typeProgress, 0, 1) * totalLines;
  const lineIdx = Math.min(totalLines - 1, Math.floor(scaled));
  const lineProgress = scaled - lineIdx;
  const lineHeightPx = task.rect.h / totalLines;
  return {
    x: task.rect.x + offsetX + task.rect.w * clamp(lineProgress, 0.02, 0.96),
    y: task.rect.y + (lineIdx + 0.55) * lineHeightPx,
  };
}

function getTaskEntryPoint(task: IntroTask): Point {
  switch (task.kind) {
    case 'guide': {
      const anchor = getGuideAnchor(task);
      return task.axis === 'x' ? { x: RULER_SIZE, y: anchor } : { x: anchor, y: RULER_SIZE };
    }
    case 'rect-reveal':
      return { x: task.rect.x, y: task.rect.y };
    case 'text-reveal':
      return { x: task.rect.x + (task.initialOffsetX ?? 0), y: task.rect.y };
    case 'duplicate-group': {
      const first = task.items[0]?.rect;
      return first ? { x: first.x + first.w / 2, y: first.y + first.h / 2 } : { x: 0, y: 0 };
    }
    case 'pen-path':
      return task.points[0] ?? { x: 0, y: 0 };
  }
}

function getTaskExitPoint(task: IntroTask): Point {
  switch (task.kind) {
    case 'guide': {
      const anchor = getGuideAnchor(task);
      return task.axis === 'x' ? { x: task.pos, y: anchor } : { x: anchor, y: task.pos };
    }
    case 'rect-reveal':
      return { x: task.rect.x + task.rect.w, y: task.rect.y + task.rect.h };
    case 'text-reveal':
      return task.snapStartMs !== undefined
        ? getTextGrabPoint(task, 0)
        : computeTextTypeTip(task, 1);
    case 'duplicate-group': {
      const last = task.items[task.items.length - 1]?.rect;
      return last ? { x: last.x + last.w / 2, y: last.y + last.h / 2 } : { x: 0, y: 0 };
    }
    case 'pen-path': {
      const last = task.points[task.points.length - 1];
      return last ? { x: last.x + 18, y: last.y + 12 } : { x: 0, y: 0 };
    }
  }
}

function evaluateActiveCursorForTask(
  task: IntroTask,
  elapsedMs: number,
): { tip: Point; tool: CursorTool; press: number } {
  switch (task.kind) {
    case 'guide': {
      const anchor = getGuideAnchor(task);
      const pos = getGuideCurrentPos(task, getTaskProgress(task, elapsedMs));
      return {
        tip: task.axis === 'x' ? { x: pos, y: anchor } : { x: anchor, y: pos },
        tool: task.axis === 'x' ? 'resize-x' : 'resize-y',
        press: 0.75,
      };
    }
    case 'rect-reveal': {
      if (elapsedMs <= task.dragEndMs) {
        const dragT = easeInOutCubic(
          (elapsedMs - task.startMs) / Math.max(1, task.dragEndMs - task.startMs),
        );
        return {
          tip: {
            x: task.rect.x + task.rect.w * dragT,
            y: task.rect.y + task.rect.h * dragT,
          },
          tool: 'cross',
          press: 0.85,
        };
      }
      const clickDecay =
        elapsedMs >= task.revealAtMs
          ? clamp(1 - (elapsedMs - task.revealAtMs) / 140, 0, 1)
          : clamp(1 - (elapsedMs - task.dragEndMs) / 120, 0, 1) * 0.4;
      return {
        tip: { x: task.rect.x + task.rect.w, y: task.rect.y + task.rect.h },
        tool: 'arrow',
        press: clickDecay,
      };
    }
    case 'text-reveal': {
      const offsetX = task.initialOffsetX ?? 0;
      if (elapsedMs <= task.boxEndMs) {
        const boxT = easeInOutCubic(
          (elapsedMs - task.startMs) / Math.max(1, task.boxEndMs - task.startMs),
        );
        return {
          tip: {
            x: task.rect.x + offsetX + task.rect.w * boxT,
            y: task.rect.y + task.rect.h * boxT,
          },
          tool: 'cross',
          press: 0.8,
        };
      }
      if (elapsedMs <= task.typeEndMs) {
        const typeT = (elapsedMs - task.boxEndMs) / Math.max(1, task.typeEndMs - task.boxEndMs);
        return {
          tip: computeTextTypeTip(task, typeT),
          tool: 'text',
          press: elapsedMs - task.boxEndMs < 110 ? 0.65 : 0.15,
        };
      }
      if (task.snapStartMs !== undefined && task.snapEndMs !== undefined && offsetX !== 0) {
        if (elapsedMs < task.snapStartMs) {
          const moveT = easeOutBackSubtle(
            (elapsedMs - task.typeEndMs) / Math.max(1, task.snapStartMs - task.typeEndMs),
          );
          const from = computeTextTypeTip(task, 1);
          const to = getTextGrabPoint(task, offsetX);
          return {
            tip: quadraticBezier(from, to, moveT, 0.1),
            tool: 'arrow',
            press: 0,
          };
        }
        if (elapsedMs <= task.snapEndMs) {
          const snapT = easeInOutCubic(
            (elapsedMs - task.snapStartMs) / Math.max(1, task.snapEndMs - task.snapStartMs),
          );
          return {
            tip: getTextGrabPoint(task, lerp(offsetX, 0, snapT)),
            tool: 'arrow',
            press: 0.85,
          };
        }
        return {
          tip: getTextGrabPoint(task, 0),
          tool: 'arrow',
          press: clamp(1 - (elapsedMs - task.snapEndMs) / 140, 0, 1),
        };
      }
      return {
        tip: computeTextTypeTip(task, 1),
        tool: 'arrow',
        press: 0,
      };
    }
    case 'duplicate-group': {
      const slice = computeDuplicateSlice(task, elapsedMs);
      if (!slice) {
        return { tip: getTaskEntryPoint(task), tool: 'duplicate', press: 0 };
      }
      if (slice.localT <= 0.18) {
        return {
          tip: slice.prevCenter,
          tool: 'duplicate',
          press: slice.localT > 0.1 ? 0.9 : 0.2,
        };
      }
      if (slice.localT <= 0.82) {
        return {
          tip: slice.ghostCenter,
          tool: 'duplicate',
          press: 0.8,
        };
      }
      return {
        tip: slice.currCenter,
        tool: 'duplicate',
        press: clamp(1 - (slice.localT - 0.82) / 0.18, 0, 1) * 0.5,
      };
    }
    case 'pen-path': {
      const rawP = getTaskProgress(task, elapsedMs);
      const drawCutoff = 0.9;
      if (rawP <= drawCutoff) {
        const drawT = clamp(rawP / drawCutoff, 0, 1);
        const pointCount = Math.max(2, task.points.length);
        const segFloat = drawT * (pointCount - 1);
        const nearVertex = Math.abs(segFloat - Math.round(segFloat)) < 0.16;
        return {
          tip: samplePolylinePoint(task.points, drawT),
          tool: nearVertex ? 'pen-add' : 'pen',
          press: nearVertex ? 0.8 : 0.2,
        };
      }
      const retreatT = easeOutCubic((rawP - drawCutoff) / (1 - drawCutoff));
      const last = task.points[task.points.length - 1] ?? { x: 0, y: 0 };
      return {
        tip: {
          x: lerp(last.x, last.x + 18, retreatT),
          y: lerp(last.y, last.y + 12, retreatT),
        },
        tool: 'pen',
        press: 0,
      };
    }
  }
}

function evaluateCursorState(
  config: CursorConfig,
  cursorTasks: IntroTask[],
  elapsedMs: number,
  phase: IntroPhase,
): RenderedCursor {
  const ordered = [...cursorTasks].sort((a, b) => a.startMs - b.startMs);
  let opacity = 1;
  if (elapsedMs > CURSOR_EXIT_FADE_START_MS) {
    opacity =
      1 -
      easeOutCubic(
        (elapsedMs - CURSOR_EXIT_FADE_START_MS) /
          (CURSOR_EXIT_FADE_END_MS - CURSOR_EXIT_FADE_START_MS),
      );
  }
  opacity = clamp(opacity, 0, 1);

  if (ordered.length === 0) {
    const t = clamp(elapsedMs / TOTAL_DURATION_MS, 0, 1);
    const pt = quadraticBezier(config.startPoint, config.exitPoint, easeInOutCubic(t), 0.12);
    return {
      id: config.id,
      label: config.label,
      color: config.color,
      softBg: config.softBg,
      x: pt.x,
      y: pt.y,
      tool: 'arrow',
      opacity,
      press: 0,
      angle: 0,
    };
  }

  if (phase === 'exiting' || phase === 'done' || elapsedMs > ordered[ordered.length - 1]!.endMs) {
    const lastTask = ordered[ordered.length - 1]!;
    const exitStartMs = Math.min(lastTask.endMs, BUILD_DURATION_MS);
    const exitSpan = Math.max(1, TOTAL_DURATION_MS - exitStartMs);
    const exitT = easeInOutCubic((elapsedMs - exitStartMs) / exitSpan);
    const from = getTaskExitPoint(lastTask);
    const pt = quadraticBezier(from, config.exitPoint, exitT, 0.14);
    const dir = config.exitPoint.x >= from.x ? 1 : -1;
    return {
      id: config.id,
      label: config.label,
      color: config.color,
      softBg: config.softBg,
      x: pt.x,
      y: pt.y,
      tool: 'arrow',
      opacity,
      press: 0,
      angle: dir * 7 * Math.sin(exitT * Math.PI),
    };
  }

  const activeTask = ordered.find((t) => elapsedMs >= t.startMs && elapsedMs <= t.endMs);
  if (activeTask) {
    const { tip, tool, press } = evaluateActiveCursorForTask(activeTask, elapsedMs);
    return {
      id: config.id,
      label: config.label,
      color: config.color,
      softBg: config.softBg,
      x: tip.x,
      y: tip.y,
      tool,
      opacity,
      press,
      angle: 0,
    };
  }

  const firstTask = ordered[0]!;
  if (elapsedMs < firstTask.startMs) {
    const t = easeOutBackSubtle(elapsedMs / Math.max(1, firstTask.startMs));
    const pt = quadraticBezier(config.startPoint, getTaskEntryPoint(firstTask), t);
    return {
      id: config.id,
      label: config.label,
      color: config.color,
      softBg: config.softBg,
      x: pt.x,
      y: pt.y,
      tool: 'arrow',
      opacity,
      press: 0,
      angle: -4 * Math.sin(clamp(t, 0, 1) * Math.PI),
    };
  }

  for (let i = 0; i < ordered.length - 1; i += 1) {
    const prev = ordered[i]!;
    const next = ordered[i + 1]!;
    if (elapsedMs > prev.endMs && elapsedMs < next.startMs) {
      const gap = Math.max(1, next.startMs - prev.endMs);
      const t = easeOutBackSubtle((elapsedMs - prev.endMs) / gap);
      const from = getTaskExitPoint(prev);
      const to = getTaskEntryPoint(next);
      const pt = quadraticBezier(from, to, t);
      const dir = to.x >= from.x ? 1 : -1;
      return {
        id: config.id,
        label: config.label,
        color: config.color,
        softBg: config.softBg,
        x: pt.x,
        y: pt.y,
        tool: 'arrow',
        opacity,
        press: 0,
        angle: dir * 5.5 * Math.sin(clamp(t, 0, 1) * Math.PI),
      };
    }
  }

  const fallbackEnd = getTaskExitPoint(ordered[ordered.length - 1]!);
  return {
    id: config.id,
    label: config.label,
    color: config.color,
    softBg: config.softBg,
    x: fallbackEnd.x,
    y: fallbackEnd.y,
    tool: 'arrow',
    opacity,
    press: 0,
    angle: 0,
  };
}

function evaluateRectRevealTask(
  task: RectRevealTask,
  plan: HomeScenePlan,
  elapsedMs: number,
  domStates: Record<string, DomNodeRenderState>,
  draftBoxes: DraftBoxOverlay[],
  selectionBoxes: SelectionBoxOverlay[],
  clickRipples: ClickRippleOverlay[],
  topRulerSpans: RulerSpan[],
  leftRulerSpans: RulerSpan[],
): void {
  const color = getCursorColor(plan, task.cursorId);

  if (elapsedMs < task.startMs) return;

  pushClickRipple(
    clickRipples,
    `rip-start-${task.id}`,
    { x: task.rect.x, y: task.rect.y },
    color,
    task.startMs,
    elapsedMs,
  );
  pushClickRipple(
    clickRipples,
    `rip-snap-${task.id}`,
    { x: task.rect.x + task.rect.w, y: task.rect.y + task.rect.h },
    color,
    task.revealAtMs,
    elapsedMs,
  );

  if (elapsedMs >= task.revealAtMs) {
    domStates[task.targetKey] = {
      opacity: 1,
      clipPath: '',
      translateX: 0,
      translateY: 0,
    };
  }

  if (elapsedMs > task.endMs) return;

  const isDragging = elapsedMs <= task.dragEndMs;
  const dragProgress = isDragging
    ? easeInOutCubic((elapsedMs - task.startMs) / Math.max(1, task.dragEndMs - task.startMs))
    : 1;
  const activeRect: Rect = isDragging
    ? {
        x: task.rect.x,
        y: task.rect.y,
        w: Math.max(2, task.rect.w * dragProgress),
        h: Math.max(2, task.rect.h * dragProgress),
      }
    : task.rect;

  if (elapsedMs < task.revealAtMs) {
    draftBoxes.push({
      id: task.id,
      rect: activeRect,
      accentTopBar: Boolean(task.accentTopBar),
      opacity: 1,
    });
  }

  selectionBoxes.push({
    id: `sel-${task.id}`,
    rect: activeRect,
    color,
    handles: true,
    showRulerLines: Boolean(task.showRulerLines),
    badge: task.showDimensionBadge ? formatDimensionBadge(activeRect.w, activeRect.h) : undefined,
  });

  topRulerSpans.push({
    start: activeRect.x,
    end: activeRect.x + activeRect.w,
    color,
  });
  leftRulerSpans.push({
    start: activeRect.y,
    end: activeRect.y + activeRect.h,
    color,
  });
}

function evaluateTextRevealTask(
  task: TextRevealTask,
  plan: HomeScenePlan,
  elapsedMs: number,
  domStates: Record<string, DomNodeRenderState>,
  draftBoxes: DraftBoxOverlay[],
  selectionBoxes: SelectionBoxOverlay[],
  clickRipples: ClickRippleOverlay[],
  topRulerSpans: RulerSpan[],
  leftRulerSpans: RulerSpan[],
): void {
  const color = getCursorColor(plan, task.cursorId);
  const offsetX = task.initialOffsetX ?? 0;

  if (elapsedMs < task.startMs) return;

  pushClickRipple(
    clickRipples,
    `rip-tbox-${task.id}`,
    { x: task.rect.x + offsetX, y: task.rect.y },
    color,
    task.startMs,
    elapsedMs,
  );
  pushClickRipple(
    clickRipples,
    `rip-type-${task.id}`,
    { x: task.rect.x + offsetX, y: task.rect.y + task.rect.h * 0.45 },
    color,
    task.boxEndMs,
    elapsedMs,
  );
  if (task.snapStartMs !== undefined) {
    pushClickRipple(
      clickRipples,
      `rip-grab-${task.id}`,
      getTextGrabPoint(task, offsetX),
      color,
      task.snapStartMs,
      elapsedMs,
    );
  }
  if (task.snapEndMs !== undefined) {
    pushClickRipple(
      clickRipples,
      `rip-snap-${task.id}`,
      getTextGrabPoint(task, 0),
      '#137969',
      task.snapEndMs,
      elapsedMs,
    );
  }

  // Phase 1: drawing gray draft textbox
  if (elapsedMs <= task.boxEndMs) {
    const boxT = easeInOutCubic(
      (elapsedMs - task.startMs) / Math.max(1, task.boxEndMs - task.startMs),
    );
    const activeRect: Rect = {
      x: task.rect.x + offsetX,
      y: task.rect.y,
      w: Math.max(2, task.rect.w * boxT),
      h: Math.max(2, task.rect.h * boxT),
    };
    draftBoxes.push({
      id: task.id,
      rect: activeRect,
      accentTopBar: false,
      opacity: 1,
    });
    selectionBoxes.push({
      id: `sel-${task.id}`,
      rect: activeRect,
      color,
      handles: true,
      showRulerLines: false,
    });
    return;
  }

  // Phase 2: typing real DOM text via staircase clip-path
  if (elapsedMs <= task.typeEndMs) {
    const typeT = clamp(
      (elapsedMs - task.boxEndMs) / Math.max(1, task.typeEndMs - task.boxEndMs),
      0,
      1,
    );
    domStates[task.targetKey] = {
      opacity: 1,
      clipPath: buildStaircaseClipPath(task.lineCount, typeT),
      translateX: offsetX,
      translateY: 0,
    };

    const totalLines = Math.max(1, task.lineCount);
    const scaled = typeT * totalLines;
    const lineIdx = Math.min(totalLines - 1, Math.floor(scaled));
    const lineT = clamp(scaled - lineIdx, 0, 1);
    const lineHeightPx = task.rect.h / totalLines;
    selectionBoxes.push({
      id: `sel-${task.id}`,
      rect: { ...task.rect, x: task.rect.x + offsetX },
      color,
      handles: false,
      showRulerLines: false,
      underline: {
        x: task.rect.x + offsetX,
        y: task.rect.y + (lineIdx + 0.92) * lineHeightPx,
        w: task.rect.w * lineT,
      },
    });
    return;
  }

  // Phase 3: snapping offset title back to guide (if configured)
  let currentTranslateX = 0;
  if (task.snapStartMs !== undefined && task.snapEndMs !== undefined && offsetX !== 0) {
    if (elapsedMs < task.snapStartMs) {
      currentTranslateX = offsetX;
    } else if (elapsedMs < task.snapEndMs) {
      const snapT = easeInOutCubic(
        (elapsedMs - task.snapStartMs) / Math.max(1, task.snapEndMs - task.snapStartMs),
      );
      currentTranslateX = lerp(offsetX, 0, snapT);
    } else {
      currentTranslateX = 0;
    }
  }

  domStates[task.targetKey] = {
    opacity: 1,
    clipPath: '',
    translateX: currentTranslateX,
    translateY: 0,
  };

  if (elapsedMs <= task.endMs) {
    const activeRect: Rect = {
      ...task.rect,
      x: task.rect.x + currentTranslateX,
    };
    const isSnapping =
      task.snapStartMs !== undefined &&
      task.snapEndMs !== undefined &&
      elapsedMs >= task.snapStartMs &&
      elapsedMs <= task.snapEndMs;
    const snappedAlready = task.snapEndMs !== undefined && elapsedMs >= task.snapEndMs;
    const boxColor = snappedAlready ? '#137969' : isSnapping ? FIGMA_MEASURE_COLOR : color;

    selectionBoxes.push({
      id: `sel-${task.id}`,
      rect: activeRect,
      color: boxColor,
      handles: true,
      showRulerLines: snappedAlready,
      badge: isSnapping
        ? `x=${Math.round(activeRect.x)}`
        : snappedAlready && task.snapGuideX !== undefined
          ? `SNAP · x=${Math.round(task.snapGuideX)}`
          : undefined,
    });
    topRulerSpans.push({
      start: activeRect.x,
      end: activeRect.x + activeRect.w,
      color: boxColor,
    });
    leftRulerSpans.push({
      start: activeRect.y,
      end: activeRect.y + activeRect.h,
      color: boxColor,
    });
  }
}

function evaluateDuplicateGroupTask(
  task: DuplicateGroupTask,
  plan: HomeScenePlan,
  elapsedMs: number,
  domStates: Record<string, DomNodeRenderState>,
  ghostBoxes: GhostBoxOverlay[],
  spacingMeasures: SpacingMeasureOverlay[],
  selectionBoxes: SelectionBoxOverlay[],
  clickRipples: ClickRippleOverlay[],
): void {
  if (task.items.length === 0) return;
  const color = getCursorColor(plan, task.cursorId);

  if (elapsedMs < task.startMs) return;

  // Source item reveals at task start
  domStates[task.items[0]!.targetKey] = {
    opacity: 1,
    clipPath: '',
    translateX: 0,
    translateY: 0,
  };

  if (elapsedMs >= task.endMs || task.items.length < 2) {
    for (const item of task.items) {
      domStates[item.targetKey] = {
        opacity: 1,
        clipPath: '',
        translateX: 0,
        translateY: 0,
      };
    }
    return;
  }

  const slice = computeDuplicateSlice(task, elapsedMs);
  if (!slice) return;

  for (let i = 0; i <= slice.sliceIndex; i += 1) {
    domStates[task.items[i]!.targetKey] = {
      opacity: 1,
      clipPath: '',
      translateX: 0,
      translateY: 0,
    };
  }

  const clickTime = slice.sliceStartMs + slice.sliceSpanMs * 0.14;
  const dropTime = slice.sliceStartMs + slice.sliceSpanMs * 0.82;
  pushClickRipple(
    clickRipples,
    `rip-dup-src-${task.id}-${slice.sliceIndex}`,
    slice.prevCenter,
    color,
    clickTime,
    elapsedMs,
  );
  pushClickRipple(
    clickRipples,
    `rip-dup-dst-${task.id}-${slice.sliceIndex}`,
    slice.currCenter,
    color,
    dropTime,
    elapsedMs,
  );

  if (slice.localT >= 0.82) {
    domStates[task.items[slice.sliceIndex + 1]!.targetKey] = {
      opacity: 1,
      clipPath: '',
      translateX: 0,
      translateY: 0,
    };
    selectionBoxes.push({
      id: `sel-${task.id}-${slice.sliceIndex}`,
      rect: slice.currRect,
      color,
      handles: true,
      showRulerLines: false,
      badge: formatDimensionBadge(slice.currRect.w, slice.currRect.h),
    });
    return;
  }

  if (slice.localT > 0.18) {
    ghostBoxes.push({
      id: `ghost-${task.id}-${slice.sliceIndex}`,
      rect: slice.movingGhost,
      color: FIGMA_MEASURE_COLOR,
      opacity: 0.88,
    });
    selectionBoxes.push(
      {
        id: `dup-src-${task.id}-${slice.sliceIndex}`,
        rect: slice.prevRect,
        color: FIGMA_MEASURE_COLOR,
        handles: false,
        showRulerLines: false,
      },
      {
        id: `dup-dst-${task.id}-${slice.sliceIndex}`,
        rect: slice.movingGhost,
        color: FIGMA_MEASURE_COLOR,
        handles: false,
        showRulerLines: false,
      },
    );
    const spacing = computeSpacingOverlay(slice.prevRect, slice.movingGhost);
    if (spacing) {
      spacingMeasures.push({
        id: `gap-${task.id}-${slice.sliceIndex}`,
        from: spacing.from,
        to: spacing.to,
        label: spacing.label,
        color: FIGMA_MEASURE_COLOR,
      });
    } else {
      const dx = slice.movingGhost.x - slice.prevRect.x;
      const dy = slice.movingGhost.y - slice.prevRect.y;
      if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) >= 4) {
        const y = Math.max(24, slice.prevRect.y - 6);
        spacingMeasures.push({
          id: `gap-${task.id}-${slice.sliceIndex}`,
          from: { x: slice.prevRect.x, y },
          to: { x: slice.movingGhost.x, y },
          label: `+${Math.round(Math.abs(dx))}`,
          color: FIGMA_MEASURE_COLOR,
        });
      } else if (Math.abs(dy) >= 4) {
        const x = slice.prevRect.x + slice.prevRect.w + 8;
        spacingMeasures.push({
          id: `gap-${task.id}-${slice.sliceIndex}`,
          from: { x, y: slice.prevRect.y },
          to: { x, y: slice.movingGhost.y },
          label: `+${Math.round(Math.abs(dy))}`,
          color: FIGMA_MEASURE_COLOR,
        });
      }
    }
  } else {
    selectionBoxes.push({
      id: `dup-ready-${task.id}-${slice.sliceIndex}`,
      rect: slice.prevRect,
      color,
      handles: true,
      showRulerLines: false,
    });
  }
}

function evaluatePenPathTask(
  task: PenPathTask,
  elapsedMs: number,
  penPaths: RenderedPenPath[],
  clickRipples: ClickRippleOverlay[],
): void {
  if (elapsedMs < task.startMs || task.points.length < 2) return;
  const rawProgress = getTaskProgress(task, elapsedMs);
  const drawT = clamp(rawProgress / 0.9, 0, 1);
  const { totalLength, cumLengths } = computePolylineMetrics(task.points);
  const currentLength = totalLength * drawT;

  const anchors: Point[] = [];
  const drawDuration = Math.max(1, (task.endMs - task.startMs) * 0.9);
  for (let i = 0; i < task.points.length; i += 1) {
    const threshold = totalLength > 0 ? (cumLengths[i] ?? 0) / totalLength : 0;
    const clickAtMs = task.startMs + drawDuration * threshold;
    if (elapsedMs >= clickAtMs) {
      const pt = task.points[i]!;
      anchors.push(pt);
      pushClickRipple(
        clickRipples,
        `rip-pen-${task.id}-${i}`,
        pt,
        task.stroke,
        clickAtMs,
        elapsedMs,
      );
    }
  }

  penPaths.push({
    id: task.id,
    d: buildSvgPath(task.points),
    length: totalLength,
    progress: currentLength / Math.max(1, totalLength),
    stroke: task.stroke,
    strokeWidth: task.strokeWidth,
    anchors,
    showAnchors: elapsedMs <= task.endMs,
  });
}

export function evaluateTimeline(plan: HomeScenePlan, rawElapsedMs: number): TimelineFrame {
  const elapsedMs = Math.max(0, rawElapsedMs);
  let phase: IntroPhase = 'building';
  if (elapsedMs >= TOTAL_DURATION_MS) {
    phase = 'done';
  } else if (elapsedMs >= BUILD_DURATION_MS) {
    phase = 'exiting';
  }

  let rulerProgress = 1;
  if (elapsedMs < RULER_IN_MS) {
    rulerProgress = easeOutCubic(elapsedMs / RULER_IN_MS);
  } else if (elapsedMs >= RULER_OUT_START_MS) {
    rulerProgress = clamp(
      1 -
        easeInOutCubic((elapsedMs - RULER_OUT_START_MS) / (RULER_OUT_END_MS - RULER_OUT_START_MS)),
      0,
      1,
    );
  }

  const domStates: Record<string, DomNodeRenderState> = {};
  const defaultOpacity = phase === 'building' ? 0 : 1;
  for (const key of plan.targetKeys) {
    domStates[key] = {
      opacity: defaultOpacity,
      clipPath: '',
      translateX: 0,
      translateY: 0,
    };
  }

  const guides: RenderedGuide[] = [];
  const draftBoxes: DraftBoxOverlay[] = [];
  const ghostBoxes: GhostBoxOverlay[] = [];
  const spacingMeasures: SpacingMeasureOverlay[] = [];
  const penPaths: RenderedPenPath[] = [];
  const clickRipples: ClickRippleOverlay[] = [];
  const selectionBoxes: SelectionBoxOverlay[] = [];
  const topRulerSpans: RulerSpan[] = [];
  const leftRulerSpans: RulerSpan[] = [];

  for (const task of plan.tasks) {
    switch (task.kind) {
      case 'guide': {
        if (elapsedMs >= task.startMs && elapsedMs < RULER_OUT_START_MS) {
          const rawProgress = getTaskProgress(task, elapsedMs);
          let snapFlash = 0;
          if (task.snapFlashAtMs !== undefined) {
            const flashDt = elapsedMs - task.snapFlashAtMs;
            if (flashDt >= 0 && flashDt <= 260) {
              snapFlash = 1 - flashDt / 260;
            }
          }
          guides.push({
            id: task.id,
            axis: task.axis,
            pos: getGuideCurrentPos(task, rawProgress),
            spanStart: task.spanStart,
            spanEnd: task.spanEnd,
            label: task.label,
            tone: task.tone,
            dragging: elapsedMs <= task.endMs,
            snapFlash,
          });
        }
        break;
      }
      case 'rect-reveal':
        evaluateRectRevealTask(
          task,
          plan,
          elapsedMs,
          domStates,
          draftBoxes,
          selectionBoxes,
          clickRipples,
          topRulerSpans,
          leftRulerSpans,
        );
        break;
      case 'text-reveal':
        evaluateTextRevealTask(
          task,
          plan,
          elapsedMs,
          domStates,
          draftBoxes,
          selectionBoxes,
          clickRipples,
          topRulerSpans,
          leftRulerSpans,
        );
        break;
      case 'duplicate-group':
        evaluateDuplicateGroupTask(
          task,
          plan,
          elapsedMs,
          domStates,
          ghostBoxes,
          spacingMeasures,
          selectionBoxes,
          clickRipples,
        );
        break;
      case 'pen-path':
        evaluatePenPathTask(task, elapsedMs, penPaths, clickRipples);
        break;
    }
  }

  if (phase !== 'building') {
    for (const key of plan.targetKeys) {
      domStates[key] = {
        opacity: 1,
        clipPath: '',
        translateX: 0,
        translateY: 0,
      };
    }
  }

  const cursors = plan.cursors.map((cursorConfig) => {
    const tasks = plan.tasks.filter((t) => t.cursorId === cursorConfig.id);
    return evaluateCursorState(cursorConfig, tasks, elapsedMs, phase);
  });

  return {
    phase,
    elapsedMs,
    rulerProgress,
    guides,
    draftBoxes,
    ghostBoxes,
    spacingMeasures,
    penPaths,
    clickRipples,
    selectionBoxes,
    cursors,
    topRulerSpans,
    leftRulerSpans,
    domStates,
  };
}
