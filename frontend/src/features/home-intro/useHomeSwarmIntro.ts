import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { DomRevealController } from './domRevealController';
import { buildHomeScenePlan, measureHomeLayout } from './measureHomeScene';
import { DESKTOP_MIN_WIDTH, evaluateTimeline } from './motion';
import type { HomeScenePlan, TimelineFrame } from './types';

const SCROLL_BLOCK_KEYS = new Set([
  ' ',
  'Spacebar',
  'PageDown',
  'PageUp',
  'ArrowDown',
  'ArrowUp',
  'Home',
  'End',
]);

let hasPlayedInPageLoad = false;

export function resetHomeIntroPlaybackState(): void {
  hasPlayedInPageLoad = false;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
}

export function isDesktopViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth > DESKTOP_MIN_WIDTH;
}

export function canPlayHomeIntro(): boolean {
  return (
    !hasPlayedInPageLoad &&
    isDesktopViewport() &&
    !prefersReducedMotion() &&
    typeof window !== 'undefined' &&
    typeof window.requestAnimationFrame === 'function'
  );
}

function clearIntroDataset(): void {
  if (typeof document !== 'undefined') {
    delete document.documentElement.dataset.keceIntro;
  }
}

export function useHomeSwarmIntro() {
  const shouldPlay = canPlayHomeIntro();
  if (shouldPlay) {
    hasPlayedInPageLoad = true;
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.keceIntro = 'boot';
    }
  }

  const isActive = ref(shouldPlay);
  const frame = ref<TimelineFrame | null>(null);
  const viewportWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1440);
  const viewportHeight = ref(typeof window !== 'undefined' ? window.innerHeight : 900);

  const isExiting = computed(() => frame.value?.phase === 'exiting');
  const controller = new DomRevealController();

  let isUnmounted = false;
  let rafId: number | null = null;
  let startTime: number | null = null;
  let lastElapsedMs = 0;
  let scenePlan: HomeScenePlan | null = null;
  let scrollLockAttached = false;
  let globalListenersAttached = false;
  let reducedMotionMql: MediaQueryList | null = null;

  function preventWheelOrTouch(event: Event) {
    if (event.cancelable) {
      event.preventDefault();
    }
  }

  function preventScrollKeys(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (SCROLL_BLOCK_KEYS.has(event.key) && event.cancelable) {
      event.preventDefault();
    }
  }

  function attachScrollLock() {
    if (scrollLockAttached || typeof window === 'undefined') return;
    window.addEventListener('wheel', preventWheelOrTouch, { passive: false });
    window.addEventListener('touchmove', preventWheelOrTouch, { passive: false });
    window.addEventListener('keydown', preventScrollKeys);
    scrollLockAttached = true;
  }

  function detachScrollLock() {
    if (!scrollLockAttached || typeof window === 'undefined') return;
    window.removeEventListener('wheel', preventWheelOrTouch);
    window.removeEventListener('touchmove', preventWheelOrTouch);
    window.removeEventListener('keydown', preventScrollKeys);
    scrollLockAttached = false;
  }

  function cancelScheduledFrame() {
    if (
      rafId !== null &&
      typeof window !== 'undefined' &&
      typeof window.cancelAnimationFrame === 'function'
    ) {
      window.cancelAnimationFrame(rafId);
    }
    rafId = null;
  }

  function detachGlobalListeners() {
    if (!globalListenersAttached || typeof window === 'undefined') return;
    window.removeEventListener('resize', handleResize);
    if (reducedMotionMql) {
      if (typeof reducedMotionMql.removeEventListener === 'function') {
        reducedMotionMql.removeEventListener('change', handleReducedMotionChange);
      } else if (typeof reducedMotionMql.removeListener === 'function') {
        reducedMotionMql.removeListener(handleReducedMotionChange);
      }
      reducedMotionMql = null;
    }
    globalListenersAttached = false;
  }

  function stopAndCleanup() {
    cancelScheduledFrame();
    detachScrollLock();
    detachGlobalListeners();
    controller.restoreAll();
    clearIntroDataset();
    scenePlan = null;
    isActive.value = false;
  }

  function setupScene() {
    const layout = controller.withUnmodifiedLayout(() => measureHomeLayout());
    controller.syncTargets(layout.targets);
    scenePlan = buildHomeScenePlan(layout);
  }

  function handleResize() {
    if (!isActive.value) return;
    if (!isDesktopViewport()) {
      stopAndCleanup();
      return;
    }
    viewportWidth.value = window.innerWidth;
    viewportHeight.value = window.innerHeight;
    setupScene();
    if (scenePlan) {
      const nextFrame = evaluateTimeline(scenePlan, lastElapsedMs);
      frame.value = nextFrame;
      if (nextFrame.phase === 'building') {
        controller.applyFrame(nextFrame.domStates);
      }
    }
  }

  function handleReducedMotionChange(event: MediaQueryListEvent) {
    if (event.matches) {
      stopAndCleanup();
    }
  }

  function tick(timestamp: number) {
    rafId = null;
    if (isUnmounted || !isActive.value || !scenePlan) {
      return;
    }
    if (startTime === null) {
      startTime = timestamp;
    }
    lastElapsedMs = Math.max(0, timestamp - startTime);
    const nextFrame = evaluateTimeline(scenePlan, lastElapsedMs);
    frame.value = nextFrame;

    if (nextFrame.phase === 'building') {
      controller.applyFrame(nextFrame.domStates);
    } else if (nextFrame.phase === 'exiting') {
      detachScrollLock();
      controller.restoreAll();
      clearIntroDataset();
    } else if (nextFrame.phase === 'done') {
      stopAndCleanup();
      return;
    }

    rafId = window.requestAnimationFrame(tick);
  }

  onMounted(async () => {
    if (!isActive.value) return;

    attachScrollLock();
    window.addEventListener('resize', handleResize);
    if (typeof window.matchMedia === 'function') {
      reducedMotionMql = window.matchMedia('(prefers-reduced-motion: reduce)');
      if (typeof reducedMotionMql.addEventListener === 'function') {
        reducedMotionMql.addEventListener('change', handleReducedMotionChange);
      } else if (typeof reducedMotionMql.addListener === 'function') {
        reducedMotionMql.addListener(handleReducedMotionChange);
      }
    }
    globalListenersAttached = true;

    await nextTick();
    if (isUnmounted || !isActive.value) return;

    viewportWidth.value = window.innerWidth;
    viewportHeight.value = window.innerHeight;
    setupScene();

    if (scenePlan) {
      const initialFrame = evaluateTimeline(scenePlan, 0);
      frame.value = initialFrame;
      controller.applyFrame(initialFrame.domStates);
    }

    if (typeof document !== 'undefined') {
      document.documentElement.dataset.keceIntro = 'running';
    }

    rafId = window.requestAnimationFrame(tick);
  });

  onBeforeUnmount(() => {
    isUnmounted = true;
    stopAndCleanup();
  });

  return {
    isActive,
    isExiting,
    frame,
    viewportWidth,
    viewportHeight,
  };
}
