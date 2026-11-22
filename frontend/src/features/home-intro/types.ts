export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type CursorId = 'layout' | 'ui' | 'sandbox' | 'copy';

export type CursorTool =
  'arrow' | 'cross' | 'text' | 'duplicate' | 'resize-x' | 'resize-y' | 'pen' | 'pen-add';

export interface CursorConfig {
  id: CursorId;
  label: string;
  color: string;
  softBg: string;
  startPoint: Point;
  exitPoint: Point;
}

export interface BaseIntroTask {
  id: string;
  cursorId: CursorId;
  startMs: number;
  endMs: number;
}

export interface GuideTask extends BaseIntroTask {
  kind: 'guide';
  axis: 'x' | 'y';
  pos: number;
  spanStart: number;
  spanEnd: number;
  label: string;
  tone: 'accent' | 'danger';
  snapFlashAtMs?: number;
}

export interface RectRevealTask extends BaseIntroTask {
  kind: 'rect-reveal';
  targetKey: string;
  rect: Rect;
  dragEndMs: number;
  revealAtMs: number;
  accentTopBar?: boolean;
  showDimensionBadge?: boolean;
  showRulerLines?: boolean;
}

export interface TextRevealTask extends BaseIntroTask {
  kind: 'text-reveal';
  targetKey: string;
  rect: Rect;
  lineCount: number;
  boxEndMs: number;
  typeEndMs: number;
  initialOffsetX?: number;
  snapStartMs?: number;
  snapEndMs?: number;
  snapGuideX?: number;
}

export interface DuplicateTargetItem {
  targetKey: string;
  rect: Rect;
}

export interface DuplicateGroupTask extends BaseIntroTask {
  kind: 'duplicate-group';
  items: DuplicateTargetItem[];
}

export interface PenPathTask extends BaseIntroTask {
  kind: 'pen-path';
  points: Point[];
  stroke: string;
  strokeWidth: number;
}

export type IntroTask =
  GuideTask | RectRevealTask | TextRevealTask | DuplicateGroupTask | PenPathTask;

export interface MeasuredHomeLayout {
  viewportWidth: number;
  viewportHeight: number;
  sidebar: Rect;
  sidebarCollapsed: boolean;
  navSlots: Rect[];
  topbar: Rect;
  telemetryPill: Rect;
  heroEyebrow: Rect;
  heroTitle: Rect;
  heroTitleLineCount: number;
  heroSub: Rect;
  heroSubLineCount: number;
  primaryCta: Rect;
  secondaryCta: Rect;
  specPills: Rect[];
  consolePanel: Rect;
  consoleHead: Rect;
  consoleMetrics: Rect[];
  consoleMeter: Rect;
  practiceCard: Rect | null;
  practicePanels: Rect[];
  targets: Record<string, HTMLElement>;
}

export interface HomeScenePlan {
  viewportWidth: number;
  viewportHeight: number;
  targetKeys: string[];
  cursors: CursorConfig[];
  tasks: IntroTask[];
}

export interface DomNodeRenderState {
  opacity: number;
  clipPath: string;
  translateX: number;
  translateY: number;
}

export interface RenderedGuide {
  id: string;
  axis: 'x' | 'y';
  pos: number;
  spanStart: number;
  spanEnd: number;
  label: string;
  tone: 'accent' | 'danger';
  dragging: boolean;
  snapFlash: number;
}

export interface DraftBoxOverlay {
  id: string;
  rect: Rect;
  accentTopBar: boolean;
  opacity: number;
}

export interface GhostBoxOverlay {
  id: string;
  rect: Rect;
  color: string;
  opacity: number;
}

export interface SpacingMeasureOverlay {
  id: string;
  from: Point;
  to: Point;
  label: string;
  color: string;
}

export interface RenderedPenPath {
  id: string;
  d: string;
  length: number;
  progress: number;
  stroke: string;
  strokeWidth: number;
  anchors: Point[];
  showAnchors: boolean;
}

export interface ClickRippleOverlay {
  id: string;
  x: number;
  y: number;
  color: string;
  progress: number;
}

export interface SelectionBoxOverlay {
  id: string;
  rect: Rect;
  color: string;
  handles: boolean;
  showRulerLines: boolean;
  badge?: string;
  underline?: { x: number; y: number; w: number };
}

export interface RenderedCursor {
  id: CursorId;
  label: string;
  color: string;
  softBg: string;
  x: number;
  y: number;
  tool: CursorTool;
  opacity: number;
  press: number;
  angle: number;
}

export interface RulerSpan {
  start: number;
  end: number;
  color: string;
}

export type IntroPhase = 'building' | 'exiting' | 'done';

export interface TimelineFrame {
  phase: IntroPhase;
  elapsedMs: number;
  rulerProgress: number;
  guides: RenderedGuide[];
  draftBoxes: DraftBoxOverlay[];
  ghostBoxes: GhostBoxOverlay[];
  spacingMeasures: SpacingMeasureOverlay[];
  penPaths: RenderedPenPath[];
  clickRipples: ClickRippleOverlay[];
  selectionBoxes: SelectionBoxOverlay[];
  cursors: RenderedCursor[];
  topRulerSpans: RulerSpan[];
  leftRulerSpans: RulerSpan[];
  domStates: Record<string, DomNodeRenderState>;
}
