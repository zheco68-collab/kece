import type { DomNodeRenderState } from './types';

interface SavedInlineStyles {
  element: HTMLElement;
  opacity: string;
  clipPath: string;
  transform: string;
  willChange: string;
}

/**
 * Generates an L-shaped polygon clip-path so multi-line real DOM text reveals
 * strictly left-to-right, line-by-line without layout reflow or fake redraws.
 */
export function buildStaircaseClipPath(lineCount: number, progress: number): string {
  if (progress <= 0) return 'inset(0 100% 0 0)';
  if (progress >= 1) return '';

  const totalLines = Math.max(1, Math.round(lineCount));
  if (totalLines === 1) {
    const rightInset = ((1 - progress) * 100).toFixed(2);
    return `inset(0 ${rightInset}% 0 0)`;
  }

  const scaled = progress * totalLines;
  const lineIdx = Math.min(totalLines - 1, Math.floor(scaled));
  const localPct = `${((scaled - lineIdx) * 100).toFixed(2)}%`;
  const topY = `${((lineIdx / totalLines) * 100).toFixed(2)}%`;
  const botY = `${(((lineIdx + 1) / totalLines) * 100).toFixed(2)}%`;

  if (lineIdx === 0) {
    return `polygon(0% 0%, ${localPct} 0%, ${localPct} ${botY}, 0% ${botY})`;
  }

  return `polygon(0% 0%, 100% 0%, 100% ${topY}, ${localPct} ${topY}, ${localPct} ${botY}, 0% ${botY})`;
}

export class DomRevealController {
  private entries = new Map<string, SavedInlineStyles>();
  private lastStates: Record<string, DomNodeRenderState> = {};

  register(key: string, element: HTMLElement | null | undefined): void {
    if (!element) return;
    const existing = this.entries.get(key);
    if (existing) {
      if (existing.element === element) return;
      this.restoreEntry(existing);
    }

    const saved: SavedInlineStyles = {
      element,
      opacity: element.style.opacity,
      clipPath: element.style.clipPath,
      transform: element.style.transform,
      willChange: element.style.willChange,
    };
    this.entries.set(key, saved);
  }

  syncTargets(targets: Record<string, HTMLElement>): void {
    const nextKeys = new Set(Object.keys(targets));
    for (const [key, saved] of this.entries.entries()) {
      if (!nextKeys.has(key)) {
        this.restoreEntry(saved);
        this.entries.delete(key);
      }
    }
    for (const [key, el] of Object.entries(targets)) {
      this.register(key, el);
    }
  }

  applyFrame(domStates: Record<string, DomNodeRenderState>): void {
    this.lastStates = domStates;
    for (const [key, saved] of this.entries.entries()) {
      const state = domStates[key];
      const { element } = saved;
      if (!state) {
        element.style.opacity = saved.opacity;
        element.style.clipPath = saved.clipPath;
        element.style.transform = saved.transform;
        element.style.willChange = saved.willChange;
        continue;
      }

      const isFullySettled =
        state.opacity >= 0.999 &&
        state.clipPath === '' &&
        Math.abs(state.translateX) < 0.05 &&
        Math.abs(state.translateY) < 0.05;

      if (isFullySettled) {
        element.style.opacity = saved.opacity;
        element.style.clipPath = saved.clipPath;
        element.style.transform = saved.transform;
        element.style.willChange = saved.willChange;
      } else {
        element.style.opacity = String(state.opacity);
        element.style.clipPath = state.clipPath || saved.clipPath;
        if (Math.abs(state.translateX) >= 0.05 || Math.abs(state.translateY) >= 0.05) {
          element.style.transform = `translate3d(${state.translateX.toFixed(2)}px, ${state.translateY.toFixed(2)}px, 0)`;
        } else {
          element.style.transform = saved.transform;
        }
        element.style.willChange = 'opacity, transform, clip-path';
      }
    }
  }

  withUnmodifiedLayout<T>(fn: () => T): T {
    for (const saved of this.entries.values()) {
      saved.element.style.transform = saved.transform;
      saved.element.style.clipPath = saved.clipPath;
    }
    try {
      return fn();
    } finally {
      this.applyFrame(this.lastStates);
    }
  }

  restoreAll(): void {
    for (const saved of this.entries.values()) {
      this.restoreEntry(saved);
    }
    this.entries.clear();
    this.lastStates = {};
  }

  private restoreEntry(saved: SavedInlineStyles): void {
    const { element } = saved;
    element.style.opacity = saved.opacity;
    element.style.clipPath = saved.clipPath;
    element.style.transform = saved.transform;
    element.style.willChange = saved.willChange;
  }
}
