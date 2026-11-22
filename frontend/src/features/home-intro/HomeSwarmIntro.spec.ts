import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import HomeSwarmIntro from './HomeSwarmIntro.vue';
import { resetHomeIntroPlaybackState } from './useHomeSwarmIntro';

function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: width,
  });
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    writable: true,
    value: height,
  });
}

function mockReducedMotion(enabled: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: enabled && query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function mockElementRect(
  el: Element,
  rect: { left: number; top: number; width: number; height: number },
) {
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

function createSampleHomeDom() {
  const sidebar = document.createElement('aside');
  sidebar.className = 'app-sidebar';
  mockElementRect(sidebar, { left: 0, top: 0, width: 236, height: 900 });

  const heroTitle = document.createElement('h1');
  heroTitle.className = 'hero-title';
  heroTitle.textContent = '多维度编程与技能评测平台';
  mockElementRect(heroTitle, { left: 300, top: 160, width: 460, height: 112 });

  const specStrip = document.createElement('nav');
  specStrip.className = 'hero-spec-strip';
  const pill1 = document.createElement('a');
  pill1.className = 'spec-pill';
  pill1.textContent = '算法 OJ';
  mockElementRect(pill1, { left: 300, top: 410, width: 110, height: 28 });

  const pill2 = document.createElement('a');
  pill2.className = 'spec-pill';
  pill2.textContent = '数据库 OJ';
  mockElementRect(pill2, { left: 418, top: 410, width: 110, height: 28 });

  specStrip.appendChild(pill1);
  specStrip.appendChild(pill2);
  document.body.appendChild(sidebar);
  document.body.appendChild(heroTitle);
  document.body.appendChild(specStrip);

  return { sidebar, heroTitle, pill1, pill2 };
}

describe('HomeSwarmIntro v2', () => {
  const originalInnerWidth = window.innerWidth;
  const originalInnerHeight = window.innerHeight;
  const originalMatchMedia = window.matchMedia;
  const originalRaf = window.requestAnimationFrame;
  const originalCancelRaf = window.cancelAnimationFrame;

  let rafQueue: Array<{ id: number; cb: FrameRequestCallback }>;
  let nextRafId: number;
  let cancelRafSpy: ReturnType<typeof vi.fn>;
  let requestRafSpy: ReturnType<typeof vi.fn>;

  function stepRaf(timestamp: number) {
    const batch = [...rafQueue];
    rafQueue = [];
    for (const item of batch) {
      item.cb(timestamp);
    }
  }

  beforeEach(() => {
    resetHomeIntroPlaybackState();
    delete document.documentElement.dataset.keceIntro;
    rafQueue = [];
    nextRafId = 1;
    document.body.innerHTML = '';
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';

    requestRafSpy = vi.fn((cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    });
    cancelRafSpy = vi.fn((id: number) => {
      rafQueue = rafQueue.filter((item) => item.id !== id);
    });

    window.requestAnimationFrame = requestRafSpy as unknown as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = cancelRafSpy as unknown as typeof window.cancelAnimationFrame;
  });

  afterEach(() => {
    window.innerWidth = originalInnerWidth;
    window.innerHeight = originalInnerHeight;
    window.matchMedia = originalMatchMedia;
    window.requestAnimationFrame = originalRaf;
    window.cancelAnimationFrame = originalCancelRaf;
    delete document.documentElement.dataset.keceIntro;
    document.body.innerHTML = '';
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
    vi.restoreAllMocks();
  });

  it('reveals real DOM targets progressively, snaps title, blocks scroll during building, and restores styles cleanly', async () => {
    setViewport(1440, 900);
    mockReducedMotion(false);
    const { sidebar, heroTitle, pill1, pill2 } = createSampleHomeDom();

    const wrapper = mount(HomeSwarmIntro);
    // Boot guard sets synchronously on setup before mount finishes
    expect(document.documentElement.dataset.keceIntro).toBe('boot');

    await nextTick();
    await flushPromises();

    const overlay = document.body.querySelector('[data-test="home-swarm-intro"]');
    expect(overlay).not.toBeNull();
    expect(overlay?.getAttribute('aria-hidden')).toBe('true');
    expect(document.documentElement.dataset.keceIntro).toBe('running');

    // Never mutates root overflow
    expect(document.body.style.overflow).toBe('');
    expect(document.documentElement.style.overflow).toBe('');

    // Frame 0: targets are hidden, 4 engineering cursors present
    stepRaf(0);
    await nextTick();
    expect(sidebar.style.opacity).toBe('0');
    expect(heroTitle.style.opacity).toBe('0');
    expect(overlay?.textContent).toContain('LAYOUT');
    expect(overlay?.textContent).toContain('UI-SPEC');
    expect(overlay?.textContent).toContain('SANDBOX');
    expect(overlay?.textContent).toContain('COPY');

    // Wheel & ArrowDown are prevented during building phase
    const wheelBuilding = new WheelEvent('wheel', { deltaY: 120, cancelable: true });
    window.dispatchEvent(wheelBuilding);
    expect(wheelBuilding.defaultPrevented).toBe(true);

    const keyBuilding = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
    window.dispatchEvent(keyBuilding);
    expect(keyBuilding.defaultPrevented).toBe(true);

    // During title snap drag (2200ms): heroTitle has non-zero horizontal offset, sidebar already revealed
    stepRaf(2200);
    await nextTick();
    expect(sidebar.style.opacity).toBe('');
    expect(heroTitle.style.transform).toContain('translate3d(');

    // During Alt+Drag spec pills (2900ms): pill1 visible, pill2 still hidden while ghost drags
    stepRaf(2900);
    await nextTick();
    expect(pill1.style.opacity).toBe('');
    expect(pill2.style.opacity).toBe('0');

    // Enter exiting phase (3500ms >= 3450ms): DOM targets restored, dataset cleared, scroll lock released
    stepRaf(3500);
    await nextTick();
    expect(overlay?.classList.contains('is-exiting')).toBe(true);
    expect(document.documentElement.dataset.keceIntro).toBeUndefined();
    expect(heroTitle.style.opacity).toBe('');
    expect(heroTitle.style.transform).toBe('');
    expect(heroTitle.style.clipPath).toBe('');
    expect(pill2.style.opacity).toBe('');

    const wheelExiting = new WheelEvent('wheel', { deltaY: 120, cancelable: true });
    window.dispatchEvent(wheelExiting);
    expect(wheelExiting.defaultPrevented).toBe(false);

    // Step past total duration (3900ms >= 3850ms) -> overlay unmounts
    stepRaf(3900);
    await nextTick();
    expect(document.body.querySelector('[data-test="home-swarm-intro"]')).toBeNull();

    wrapper.unmount();
  });

  it('skips completely on mobile viewports (<= 860px) with zero RAF, boot flag, or scroll locking', async () => {
    for (const width of [860, 390]) {
      setViewport(width, 844);
      mockReducedMotion(false);
      requestRafSpy.mockClear();

      const wrapper = mount(HomeSwarmIntro);
      expect(document.documentElement.dataset.keceIntro).toBeUndefined();
      await nextTick();
      await flushPromises();

      expect(document.body.querySelector('[data-test="home-swarm-intro"]')).toBeNull();
      expect(requestRafSpy).not.toHaveBeenCalled();

      const wheelEvent = new WheelEvent('wheel', { deltaY: 100, cancelable: true });
      window.dispatchEvent(wheelEvent);
      expect(wheelEvent.defaultPrevented).toBe(false);

      wrapper.unmount();
    }
  });

  it('skips completely under prefers-reduced-motion: reduce with zero timers, boot flag, or RAF', async () => {
    vi.useFakeTimers();
    setViewport(1440, 900);
    mockReducedMotion(true);

    const wrapper = mount(HomeSwarmIntro);
    expect(document.documentElement.dataset.keceIntro).toBeUndefined();
    await nextTick();
    await flushPromises();

    expect(document.body.querySelector('[data-test="home-swarm-intro"]')).toBeNull();
    expect(requestRafSpy).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);

    wrapper.unmount();
    vi.useRealTimers();
  });

  it('cancels RAF, restores masked DOM styles, and releases scroll lock when unmounted mid-flight', async () => {
    setViewport(1440, 900);
    mockReducedMotion(false);
    const { sidebar, heroTitle } = createSampleHomeDom();
    heroTitle.style.opacity = '0.95';

    const wrapper = mount(HomeSwarmIntro);
    await nextTick();
    await flushPromises();

    stepRaf(0);
    stepRaf(600);
    await nextTick();
    expect(sidebar.style.opacity).toBe('0');
    expect(heroTitle.style.opacity).toBe('0');

    wrapper.unmount();
    await nextTick();

    expect(cancelRafSpy).toHaveBeenCalled();
    expect(document.documentElement.dataset.keceIntro).toBeUndefined();
    expect(document.body.querySelector('[data-test="home-swarm-intro"]')).toBeNull();
    expect(sidebar.style.opacity).toBe('');
    expect(heroTitle.style.opacity).toBe('0.95');

    const wheelAfter = new WheelEvent('wheel', { deltaY: 120, cancelable: true });
    window.dispatchEvent(wheelAfter);
    expect(wheelAfter.defaultPrevented).toBe(false);
  });

  it('aborts intro, restores DOM styles, and releases scroll lock when viewport resizes to <= 860px', async () => {
    setViewport(1440, 900);
    mockReducedMotion(false);
    const { sidebar, heroTitle } = createSampleHomeDom();

    const wrapper = mount(HomeSwarmIntro);
    await nextTick();
    await flushPromises();

    stepRaf(0);
    stepRaf(500);
    await nextTick();
    expect(sidebar.style.opacity).toBe('0');

    setViewport(768, 900);
    window.dispatchEvent(new Event('resize'));
    await nextTick();

    expect(cancelRafSpy).toHaveBeenCalled();
    expect(document.documentElement.dataset.keceIntro).toBeUndefined();
    expect(document.body.querySelector('[data-test="home-swarm-intro"]')).toBeNull();
    expect(sidebar.style.opacity).toBe('');
    expect(heroTitle.style.opacity).toBe('');

    const wheelAfter = new WheelEvent('wheel', { deltaY: 120, cancelable: true });
    window.dispatchEvent(wheelAfter);
    expect(wheelAfter.defaultPrevented).toBe(false);

    wrapper.unmount();
  });

  it('plays once per page load and skips subsequent SPA navigations back to Home until reset', async () => {
    setViewport(1440, 900);
    mockReducedMotion(false);

    const first = mount(HomeSwarmIntro);
    await nextTick();
    await flushPromises();
    expect(document.body.querySelector('[data-test="home-swarm-intro"]')).not.toBeNull();
    stepRaf(0);
    stepRaf(3900);
    await nextTick();
    first.unmount();

    requestRafSpy.mockClear();
    const second = mount(HomeSwarmIntro);
    await nextTick();
    await flushPromises();

    expect(document.documentElement.dataset.keceIntro).toBeUndefined();
    expect(document.body.querySelector('[data-test="home-swarm-intro"]')).toBeNull();
    expect(requestRafSpy).not.toHaveBeenCalled();

    const wheelSecond = new WheelEvent('wheel', { deltaY: 120, cancelable: true });
    window.dispatchEvent(wheelSecond);
    expect(wheelSecond.defaultPrevented).toBe(false);
    second.unmount();

    resetHomeIntroPlaybackState();
    const third = mount(HomeSwarmIntro);
    await nextTick();
    await flushPromises();
    expect(document.body.querySelector('[data-test="home-swarm-intro"]')).not.toBeNull();
    third.unmount();
  });
});
