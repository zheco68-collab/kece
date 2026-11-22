<script setup lang="ts">
import { computed } from 'vue';
import { RULER_SIZE } from './motion';
import { useHomeSwarmIntro } from './useHomeSwarmIntro';
import type { CursorTool, RenderedCursor, SpacingMeasureOverlay } from './types';

const ARROW_PATH =
  'M4.6 3.9 C4.2 3.1 4.9 2.4 5.7 2.8 L20.6 9.4 C21.5 9.8 21.4 11.1 20.4 11.3 L13.9 12.9 C13.4 13 13 13.4 12.9 13.9 L11.3 20.4 C11.1 21.4 9.8 21.5 9.4 20.6 Z';
const TEXT_PATH =
  'M8.5 4.5 H10.5 Q12 4.5 12 6 Q12 4.5 13.5 4.5 H15.5 M12 6 V18 M8.5 19.5 H10.5 Q12 19.5 12 18 Q12 19.5 13.5 19.5 H15.5';
const RESIZE_PATH = 'M2.5 12 L7 7.5 V10.4 H17 V7.5 L21.5 12 L17 16.5 V13.6 H7 V16.5 Z';

const HOTSPOTS: Record<CursorTool, [number, number]> = {
  arrow: [5, 3.5],
  duplicate: [5, 3.5],
  pen: [3, 3],
  'pen-add': [3, 3],
  cross: [12, 12],
  text: [12, 12],
  'resize-x': [12, 12],
  'resize-y': [12, 12],
};

const { isActive, isExiting, frame, viewportWidth, viewportHeight } = useHomeSwarmIntro();

const horizontalTicks = computed(() => {
  const ticks: Array<{ pos: number; major: boolean }> = [];
  for (let pos = 50; pos < viewportWidth.value; pos += 50) {
    ticks.push({ pos, major: pos % 100 === 0 });
  }
  return ticks;
});

const verticalTicks = computed(() => {
  const ticks: Array<{ pos: number; major: boolean }> = [];
  for (let pos = 50; pos < viewportHeight.value; pos += 50) {
    ticks.push({ pos, major: pos % 100 === 0 });
  }
  return ticks;
});

const topRulerStyle = computed(() => {
  const progress = frame.value?.rulerProgress ?? 0;
  return {
    transform: `translate3d(0, ${(progress - 1) * 100}%, 0)`,
  };
});

const leftRulerStyle = computed(() => {
  const progress = frame.value?.rulerProgress ?? 0;
  return {
    transform: `translate3d(${(progress - 1) * 100}%, 0, 0)`,
  };
});

function guideColor(tone: 'accent' | 'danger'): string {
  return tone === 'danger' ? '#c4314b' : '#137969';
}

function rectBoxStyle(rect: { x: number; y: number; w: number; h: number }, opacity = 1) {
  return {
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    width: `${rect.w}px`,
    height: `${rect.h}px`,
    opacity: String(opacity),
  };
}

function spacingBadgeStyle(measure: SpacingMeasureOverlay) {
  const horizontal = Math.abs(measure.from.y - measure.to.y) < 1;
  const midX = (measure.from.x + measure.to.x) / 2;
  const midY = (measure.from.y + measure.to.y) / 2;
  return {
    left: `${horizontal ? midX : measure.from.x + 18}px`,
    top: `${horizontal ? midY + 8 : midY - 9}px`,
    background: measure.color,
  };
}

function rippleStyle(ripple: { x: number; y: number; color: string; progress: number }) {
  const size = 8 + ripple.progress * 14;
  const opacity = (1 - ripple.progress) * 0.65;
  return {
    left: `${ripple.x - size / 2}px`,
    top: `${ripple.y - size / 2}px`,
    width: `${size.toFixed(1)}px`,
    height: `${size.toFixed(1)}px`,
    borderColor: ripple.color,
    opacity: opacity.toFixed(2),
  };
}

function cursorOuterStyle(cursor: RenderedCursor) {
  return {
    transform: `translate3d(${cursor.x.toFixed(2)}px, ${cursor.y.toFixed(2)}px, 0)`,
    opacity: String(cursor.opacity),
  };
}

function cursorSvgStyle(cursor: RenderedCursor) {
  const [hx, hy] = HOTSPOTS[cursor.tool];
  const scale = 1 - cursor.press * 0.14;
  return {
    transform: `translate3d(${-hx}px, ${-hy}px, 0) rotate(${cursor.angle.toFixed(2)}deg) scale(${scale.toFixed(3)})`,
    transformOrigin: `${hx}px ${hy}px`,
  };
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isActive"
      class="swarm-intro-stage"
      :class="{ 'is-exiting': isExiting }"
      aria-hidden="true"
      data-test="home-swarm-intro"
    >
      <template v-if="frame">
        <!-- 1. 顶部与左侧工程标尺 -->
        <div v-if="frame.rulerProgress > 0.001" class="ruler ruler-top" :style="topRulerStyle">
          <svg :width="viewportWidth" :height="RULER_SIZE">
            <rect
              v-for="(span, idx) in frame.topRulerSpans"
              :key="`tspan-${idx}`"
              :x="span.start"
              y="0"
              :width="Math.max(1, span.end - span.start)"
              :height="RULER_SIZE"
              :fill="span.color"
              fill-opacity="0.16"
            />
            <g v-for="tick in horizontalTicks" :key="`xtick-${tick.pos}`">
              <line
                :x1="tick.pos"
                :x2="tick.pos"
                :y1="tick.major ? 11 : 15"
                :y2="RULER_SIZE"
                stroke="#9aa3b2"
                stroke-width="1"
              />
              <text v-if="tick.major" :x="tick.pos + 3" y="10" class="ruler-label">
                {{ tick.pos }}
              </text>
            </g>
            <g
              v-for="guide in frame.guides.filter((g) => g.axis === 'x' && g.dragging)"
              :key="`rguide-x-${guide.id}`"
            >
              <line
                :x1="guide.pos"
                :x2="guide.pos"
                y1="0"
                :y2="RULER_SIZE"
                :stroke="guideColor(guide.tone)"
                stroke-width="1.5"
              />
              <text
                :x="guide.pos + 4"
                y="10"
                class="ruler-label is-active"
                :fill="guideColor(guide.tone)"
              >
                {{ Math.round(guide.pos) }}
              </text>
            </g>
          </svg>
        </div>

        <div v-if="frame.rulerProgress > 0.001" class="ruler ruler-left" :style="leftRulerStyle">
          <svg :width="RULER_SIZE" :height="viewportHeight">
            <rect
              v-for="(span, idx) in frame.leftRulerSpans"
              :key="`lspan-${idx}`"
              x="0"
              :y="span.start"
              :width="RULER_SIZE"
              :height="Math.max(1, span.end - span.start)"
              :fill="span.color"
              fill-opacity="0.16"
            />
            <g v-for="tick in verticalTicks" :key="`ytick-${tick.pos}`">
              <line
                :y1="tick.pos"
                :y2="tick.pos"
                :x1="tick.major ? 11 : 15"
                :x2="RULER_SIZE"
                stroke="#9aa3b2"
                stroke-width="1"
              />
              <text
                v-if="tick.major"
                x="10"
                :y="tick.pos - 3"
                class="ruler-label"
                :transform="`rotate(-90 10 ${tick.pos - 3})`"
              >
                {{ tick.pos }}
              </text>
            </g>
            <g
              v-for="guide in frame.guides.filter((g) => g.axis === 'y' && g.dragging)"
              :key="`rguide-y-${guide.id}`"
            >
              <line
                x1="0"
                :x2="RULER_SIZE"
                :y1="guide.pos"
                :y2="guide.pos"
                :stroke="guideColor(guide.tone)"
                stroke-width="1.5"
              />
            </g>
          </svg>
        </div>

        <div
          v-if="frame.rulerProgress > 0.001"
          class="ruler-corner mono"
          :style="{ opacity: String(frame.rulerProgress) }"
        >
          PX
        </div>

        <!-- 2. 透明画布上的瞬态灰框与 Alt+Drag 幽灵副本 -->
        <div class="draft-layer">
          <div
            v-for="draft in frame.draftBoxes"
            :key="draft.id"
            class="draft-placeholder"
            :class="{ 'has-accent-top': draft.accentTopBar }"
            :style="rectBoxStyle(draft.rect, draft.opacity)"
          ></div>

          <div
            v-for="ghost in frame.ghostBoxes"
            :key="ghost.id"
            class="ghost-placeholder"
            :style="{
              ...rectBoxStyle(ghost.rect, ghost.opacity),
              borderColor: ghost.color,
            }"
          ></div>

          <div
            v-for="rip in frame.clickRipples"
            :key="rip.id"
            class="click-ripple"
            :style="rippleStyle(rip)"
          ></div>
        </div>

        <!-- 3. SVG 辅助线、红线测距、钢笔锚点与选框角标 -->
        <div class="overlay-layer">
          <svg class="overlay-svg" :width="viewportWidth" :height="viewportHeight">
            <!-- 辅助线 + 吸附高光 -->
            <g v-for="g in frame.guides" :key="g.id">
              <line
                v-if="g.axis === 'x'"
                :x1="g.pos"
                :x2="g.pos"
                :y1="g.spanStart"
                :y2="g.spanEnd"
                :stroke="guideColor(g.tone)"
                :stroke-width="g.snapFlash > 0 ? 2 : 1"
                :stroke-dasharray="g.snapFlash > 0 ? undefined : '4 3'"
              />
              <line
                v-else
                :x1="g.spanStart"
                :x2="g.spanEnd"
                :y1="g.pos"
                :y2="g.pos"
                :stroke="guideColor(g.tone)"
                stroke-width="1"
                stroke-dasharray="4 3"
              />
            </g>

            <!-- Alt+Drag Figma 智能间距红线与端头刻度 -->
            <g v-for="m in frame.spacingMeasures" :key="m.id">
              <line
                :x1="m.from.x"
                :y1="m.from.y"
                :x2="m.to.x"
                :y2="m.to.y"
                :stroke="m.color"
                stroke-width="1.2"
              />
              <template v-if="Math.abs(m.from.y - m.to.y) < 1">
                <line
                  :x1="m.from.x"
                  :x2="m.from.x"
                  :y1="m.from.y - 4"
                  :y2="m.from.y + 4"
                  :stroke="m.color"
                  stroke-width="1.2"
                />
                <line
                  :x1="m.to.x"
                  :x2="m.to.x"
                  :y1="m.to.y - 4"
                  :y2="m.to.y + 4"
                  :stroke="m.color"
                  stroke-width="1.2"
                />
              </template>
              <template v-else>
                <line
                  :x1="m.from.x - 4"
                  :x2="m.from.x + 4"
                  :y1="m.from.y"
                  :y2="m.from.y"
                  :stroke="m.color"
                  stroke-width="1.2"
                />
                <line
                  :x1="m.to.x - 4"
                  :x2="m.to.x + 4"
                  :y1="m.to.y"
                  :y2="m.to.y"
                  :stroke="m.color"
                  stroke-width="1.2"
                />
              </template>
            </g>

            <!-- 钢笔渐进描边与方形锚点 -->
            <g v-for="p in frame.penPaths" :key="p.id">
              <path
                :d="p.d"
                :stroke="p.stroke"
                :stroke-width="p.strokeWidth"
                :stroke-dasharray="p.length"
                :stroke-dashoffset="p.length * (1 - p.progress)"
                fill="none"
              />
              <g v-if="p.showAnchors">
                <rect
                  v-for="(anchor, aIdx) in p.anchors"
                  :key="`${p.id}-a-${aIdx}`"
                  :x="anchor.x - 2.5"
                  :y="anchor.y - 2.5"
                  width="5"
                  height="5"
                  fill="#ffffff"
                  :stroke="p.stroke"
                  stroke-width="1.2"
                />
              </g>
            </g>

            <!-- 选框、角标手柄、标尺投影线与文字下划线 -->
            <g v-for="box in frame.selectionBoxes" :key="box.id">
              <rect
                :x="box.rect.x"
                :y="box.rect.y"
                :width="box.rect.w"
                :height="box.rect.h"
                fill="none"
                :stroke="box.color"
                stroke-width="1"
              />

              <line
                v-if="box.underline && box.underline.w > 0"
                :x1="box.underline.x"
                :x2="box.underline.x + box.underline.w"
                :y1="box.underline.y"
                :y2="box.underline.y"
                :stroke="box.color"
                stroke-width="1.5"
              />

              <g
                v-if="box.showRulerLines && frame.rulerProgress > 0.05"
                :stroke="box.color"
                stroke-width="1"
                stroke-dasharray="2 2"
                :opacity="frame.rulerProgress"
              >
                <line
                  :x1="RULER_SIZE"
                  :x2="box.rect.x"
                  :y1="box.rect.y + box.rect.h / 2"
                  :y2="box.rect.y + box.rect.h / 2"
                />
                <line
                  :x1="box.rect.x + box.rect.w / 2"
                  :x2="box.rect.x + box.rect.w / 2"
                  :y1="RULER_SIZE"
                  :y2="box.rect.y"
                />
              </g>

              <g v-if="box.handles">
                <rect
                  :x="box.rect.x - 3.5"
                  :y="box.rect.y - 3.5"
                  width="7"
                  height="7"
                  fill="#ffffff"
                  :stroke="box.color"
                  stroke-width="1"
                />
                <rect
                  :x="box.rect.x + box.rect.w - 3.5"
                  :y="box.rect.y - 3.5"
                  width="7"
                  height="7"
                  fill="#ffffff"
                  :stroke="box.color"
                  stroke-width="1"
                />
                <rect
                  :x="box.rect.x - 3.5"
                  :y="box.rect.y + box.rect.h - 3.5"
                  width="7"
                  height="7"
                  fill="#ffffff"
                  :stroke="box.color"
                  stroke-width="1"
                />
                <rect
                  :x="box.rect.x + box.rect.w - 3.5"
                  :y="box.rect.y + box.rect.h - 3.5"
                  width="7"
                  height="7"
                  fill="#ffffff"
                  :stroke="box.color"
                  stroke-width="1"
                />
              </g>
            </g>
          </svg>

          <!-- 辅助线坐标、红线像素间距与尺寸气泡 -->
          <div
            v-for="g in frame.guides.filter((item) => item.dragging)"
            :key="`gbadge-${g.id}`"
            class="coord-badge mono"
            :style="{
              left: g.axis === 'x' ? `${g.pos + 8}px` : `${g.spanStart + 28}px`,
              top: g.axis === 'x' ? `${RULER_SIZE + 14}px` : `${g.pos + 8}px`,
              background: guideColor(g.tone),
            }"
          >
            {{ g.label }}
          </div>

          <div
            v-for="m in frame.spacingMeasures"
            :key="`mbadge-${m.id}`"
            class="spacing-badge mono"
            :style="spacingBadgeStyle(m)"
          >
            {{ m.label }}
          </div>

          <div
            v-for="box in frame.selectionBoxes.filter((item) => item.badge)"
            :key="`sbadge-${box.id}`"
            class="dim-badge mono"
            :style="{
              left: `${box.rect.x + box.rect.w / 2}px`,
              top: `${Math.min(viewportHeight - 26, box.rect.y + box.rect.h + 8)}px`,
              background: box.color,
            }"
          >
            {{ box.badge }}
          </div>
        </div>

        <!-- 4. 多光标协同层（含钢笔/加锚点/复制/十字/I-beam/缩放） -->
        <div class="cursors-layer">
          <div
            v-for="cursor in frame.cursors"
            :key="cursor.id"
            class="swarm-cursor"
            :data-cursor-id="cursor.id"
            :data-tool="cursor.tool"
            :style="cursorOuterStyle(cursor)"
          >
            <svg width="28" height="28" viewBox="0 0 28 28" :style="cursorSvgStyle(cursor)">
              <g v-if="cursor.tool === 'arrow'">
                <path
                  :d="ARROW_PATH"
                  :fill="cursor.color"
                  stroke="#ffffff"
                  stroke-width="1.5"
                  stroke-linejoin="round"
                />
              </g>
              <g v-else-if="cursor.tool === 'duplicate'">
                <path
                  :d="ARROW_PATH"
                  transform="translate(4 3.5)"
                  fill="#ffffff"
                  :stroke="cursor.color"
                  stroke-width="1.3"
                  stroke-linejoin="round"
                />
                <path
                  :d="ARROW_PATH"
                  :fill="cursor.color"
                  stroke="#ffffff"
                  stroke-width="1.5"
                  stroke-linejoin="round"
                />
              </g>
              <g v-else-if="cursor.tool === 'pen' || cursor.tool === 'pen-add'">
                <path
                  d="M17.4 10.6 L20.6 13.8 L13.8 20.6 L10.6 17.4 Z"
                  :fill="cursor.color"
                  stroke="#ffffff"
                  stroke-width="1.5"
                  stroke-linejoin="round"
                />
                <path
                  d="M3 3 L13.1 6.3 L17.4 10.6 L10.6 17.4 L6.3 13.1 Z"
                  :fill="cursor.color"
                  stroke="#ffffff"
                  stroke-width="1.5"
                  stroke-linejoin="round"
                />
                <path
                  d="M3.6 3.6 L8.9 8.9"
                  stroke="#ffffff"
                  stroke-width="1.2"
                  stroke-linecap="round"
                />
                <circle
                  cx="10.2"
                  cy="10.2"
                  r="1.75"
                  fill="none"
                  stroke="#ffffff"
                  stroke-width="1.2"
                />
                <g v-if="cursor.tool === 'pen-add'" stroke-linecap="round">
                  <path d="M23 19.5 V26.5 M19.5 23 H26.5" stroke="#ffffff" stroke-width="3.4" />
                  <path d="M23 19.5 V26.5 M19.5 23 H26.5" stroke="#1e1e1e" stroke-width="1.3" />
                </g>
              </g>
              <g v-else-if="cursor.tool === 'cross'" stroke-linecap="round">
                <path d="M12 3.5 V20.5 M3.5 12 H20.5" stroke="#ffffff" stroke-width="3.6" />
                <path d="M12 3.5 V20.5 M3.5 12 H20.5" :stroke="cursor.color" stroke-width="1.6" />
              </g>
              <g v-else-if="cursor.tool === 'text'" fill="none" stroke-linecap="round">
                <path :d="TEXT_PATH" stroke="#ffffff" stroke-width="3.6" />
                <path :d="TEXT_PATH" :stroke="cursor.color" stroke-width="1.6" />
              </g>
              <g v-else-if="cursor.tool === 'resize-x' || cursor.tool === 'resize-y'">
                <path
                  :d="RESIZE_PATH"
                  :transform="cursor.tool === 'resize-y' ? 'rotate(90 12 12)' : undefined"
                  :fill="cursor.color"
                  stroke="#ffffff"
                  stroke-width="1.5"
                  stroke-linejoin="round"
                />
              </g>
            </svg>
            <span class="cursor-tag mono" :style="{ background: cursor.color }">
              {{ cursor.label }}
            </span>
          </div>
        </div>
      </template>
    </div>
  </Teleport>
</template>

<style>
/* 首帧防闪烁：仅在 nextTick 接管前隐藏首屏待施工节点，运行即移交 DomRevealController */
:root[data-kece-intro='boot'] .app-sidebar,
:root[data-kece-intro='boot'] .layout-topbar,
:root[data-kece-intro='boot'] .home .hero-text > *,
:root[data-kece-intro='boot'] .home .hero-visual,
:root[data-kece-intro='boot'] .home .practice-board {
  opacity: 0;
}
</style>

<style scoped>
.swarm-intro-stage {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: transparent;
  overflow: hidden;
  overscroll-behavior: contain;
  touch-action: none;
  user-select: none;
  pointer-events: auto;
}

.swarm-intro-stage.is-exiting {
  pointer-events: none;
}

.mono {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace);
}

/* 工程标尺 */
.ruler {
  position: fixed;
  z-index: 20;
  background: var(--kece-surface-muted, #f8fafc);
  pointer-events: none;
}

.ruler-top {
  top: 0;
  left: 0;
  right: 0;
  height: 20px;
  border-bottom: 1px solid var(--kece-border, #e4e7ec);
}

.ruler-left {
  top: 0;
  left: 0;
  bottom: 0;
  width: 20px;
  border-right: 1px solid var(--kece-border, #e4e7ec);
}

.ruler svg {
  display: block;
}

.ruler-corner {
  position: fixed;
  z-index: 21;
  top: 0;
  left: 0;
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--kece-surface-muted, #f8fafc);
  border-right: 1px solid var(--kece-border, #e4e7ec);
  border-bottom: 1px solid var(--kece-border, #e4e7ec);
  font-size: 8px;
  font-weight: 700;
  color: var(--ink-tertiary, #5c6370);
  pointer-events: none;
}

.ruler-label {
  font: 500 9px var(--font-mono, ui-monospace, monospace);
  fill: var(--ink-tertiary, #5c6370);
  font-variant-numeric: tabular-nums;
}

.ruler-label.is-active {
  font-weight: 700;
}

/* 瞬态草图灰框与 Alt+Drag 幽灵副本 */
.draft-layer {
  position: fixed;
  inset: 0;
  z-index: 10;
  pointer-events: none;
}

.draft-placeholder {
  position: absolute;
  border-radius: 0;
  box-sizing: border-box;
  background: rgba(238, 242, 246, 0.92);
  border: 1px solid var(--kece-border, #e4e7ec);
}

.draft-placeholder.has-accent-top {
  border-top: 2px solid var(--kece-accent, #137969);
}

.ghost-placeholder {
  position: absolute;
  border-radius: 0;
  box-sizing: border-box;
  background: rgba(248, 250, 252, 0.86);
  border: 1px dashed #e11d48;
}

.click-ripple {
  position: absolute;
  border-radius: 0;
  box-sizing: border-box;
  border: 1.5px solid #137969;
  pointer-events: none;
}

/* 辅助线与尺寸标注层 */
.overlay-layer {
  position: fixed;
  inset: 0;
  z-index: 25;
  pointer-events: none;
}

.overlay-svg {
  display: block;
  overflow: visible;
}

.coord-badge,
.spacing-badge,
.dim-badge {
  position: absolute;
  padding: 1px 6px;
  border-radius: 0;
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.spacing-badge,
.dim-badge {
  transform: translate3d(-50%, 0, 0);
}

/* 多光标协同层 */
.cursors-layer {
  position: fixed;
  inset: 0;
  z-index: 30;
  pointer-events: none;
}

.swarm-cursor {
  position: absolute;
  top: 0;
  left: 0;
  will-change: transform, opacity;
}

.swarm-cursor svg {
  display: block;
  overflow: visible;
  filter: drop-shadow(0 1px 2px rgba(17, 17, 17, 0.22));
}

.cursor-tag {
  position: absolute;
  left: 16px;
  top: 16px;
  padding: 1px 6px;
  border-radius: 0;
  color: #ffffff;
  font-size: 10px;
  font-weight: 700;
  line-height: 16px;
  letter-spacing: 0.04em;
  white-space: nowrap;
  box-shadow: 0 2px 6px rgba(17, 17, 17, 0.16);
}
</style>
