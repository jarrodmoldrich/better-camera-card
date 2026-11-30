import { assert, expect, it, onTestFinished, vi } from 'vitest';
import { cdp, commands, server } from 'vitest/browser';

import '../../src/components/timeline';

import type { InputBounds, ScreenPoint } from '../../scripts/vitest/pointer-commands';
import type { AdvancedCameraCardViews } from '../../src/components/views';
import { ViewItemClassifier } from '../../src/view/item-classifier';
import { deepQuery } from '../browser/dom';
import { createFrigateCameraDescription, FakeFrigate } from '../browser/fake-frigate';
import { createFixtureURL } from '../browser/fixtures';
import { MountedCardFactory } from '../browser/mounted-card';
import {
  CAMERA_NAME,
  createCameraHASS,
  createStillImageCardConfig,
  RESIZE_LOOP_CONSOLE_ERROR,
} from '../browser/test-utils';

const RECORDING_BAND = 'advanced-camera-card-timeline-core[mini] .vis-panel.vis-center';
const RECORDING_START = new Date('2025-08-04T12:28:00Z');
const RECORDING_URL = createFixtureURL('recording.mp4');
const CLIP_SECONDS = 120;
const WINDOW_SECONDS = 60;

const enableGestureClock = (now: Date): void => {
  // Keep new Date() at the fixture's live edge. Drag throttling uses Date.now()
  // to measure elapsed time and must keep ticking even while wall time is frozen.
  const started = performance.now();
  const clock = vi
    .spyOn(Date, 'now')
    .mockImplementation(() => now.getTime() + Math.floor(performance.now() - started));
  onTestFinished(() => {
    clock.mockRestore();
  });
};

const mountScrubber = async (interactive = false) => {
  // Keep the entire fixture in one Frigate recording hour, independent of the
  // machine's timezone and of whether a test starts just before midnight.
  const now = new Date(RECORDING_START.getTime() + CLIP_SECONDS * 1000);
  vi.useFakeTimers({
    now,
    toFake: ['Date'],
    shouldAdvanceTime: !interactive,
  });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  if (interactive) {
    enableGestureClock(now);
  }
  const hass = createCameraHASS([createFrigateCameraDescription()]);
  const frigate = new FakeFrigate(hass);
  frigate.setRecording(CAMERA_NAME, RECORDING_START, CLIP_SECONDS, RECORDING_URL);

  const card = await MountedCardFactory.createFromSource(
    createStillImageCardConfig({
      live: {
        controls: {
          thumbnails: { mode: 'none' },
          timeline: { mode: 'below', window_seconds: WINDOW_SECONDS },
        },
      },
    }),
    hass,
    { toleratedConsoleErrors: [RESIZE_LOOP_CONSOLE_ERROR] },
  );
  const views = await card.waitForSelector<AdvancedCameraCardViews>(
    'advanced-camera-card-views',
  );
  await card.waitForSelector('.vis-item.vis-background');
  const timeline = await card.waitForSelector('.vis-timeline');
  await card.waitForRender(
    () => (deepQuery(card.card, '.vis-loading-screen') ? null : true),
    'vis to uncover the timeline',
  );
  const getView = () => views.viewManagerEpoch?.manager.getView() ?? null;
  expect(getView()?.view).toBe('live');
  expect(getView()?.queryResults?.getSelectedResult()).toBeFalsy();
  return { card, getView, timeline };
};

const pointAt = (box: InputBounds, proportion: number): ScreenPoint => ({
  x: box.x + box.width * proportion,
  y: box.y + box.height * 0.25,
});

type PointerKind = 'mouse' | 'touch';
type Phase = 'down' | 'move' | 'up';

const input = async (
  kind: PointerKind,
  phase: Phase,
  point: ScreenPoint,
): Promise<void> => {
  if (kind === 'mouse') {
    await commands.mouseInput(phase, point);
  } else {
    await cdp().send('Input.dispatchTouchEvent', {
      type:
        phase === 'down' ? 'touchStart' : phase === 'move' ? 'touchMove' : 'touchEnd',
      touchPoints: phase === 'up' ? [] : [point],
    });
  }
};

const exerciseDrag = async (kind: PointerKind): Promise<void> => {
  if (kind === 'touch') {
    await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: true });
    onTestFinished(async () => {
      await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: false });
    });
  }

  const { card, getView, timeline } = await mountScrubber();
  const box = await commands.inputBounds(RECORDING_BAND);
  const drag = async (phase: Phase, fraction: number) =>
    await input(kind, phase, pointAt(box, fraction));
  const seek = () => getView()?.context?.mediaViewer?.seek?.getTime();
  let releaseTime: number | undefined;

  await drag('down', 0.62);
  try {
    await drag('move', 0.66);
    await drag('move', 0.75);
    await expect.poll(() => getView()?.view).toBe('media');
    expect(
      ViewItemClassifier.isRecording(getView()?.queryResults?.getSelectedResult()),
    ).toBe(true);
    expect(getView()?.context?.mediaViewer?.scrubbing).toBe(true);
    expect(deepQuery(card.card, '.vis-timeline')).toBe(timeline);
    const video = await card.waitForSelector<HTMLVideoElement>('video');
    // `currentTime` can report a requested seek before the decoder has
    // presented that frame. Wait for the paused frame before moving again.
    const seekError = () =>
      video.seeking || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
        ? Infinity
        : video.currentTime - ((seek() ?? 0) - RECORDING_START.getTime()) / 1000;
    await expect.poll(seekError, { timeout: 5000 }).toBeCloseTo(0, 0);
    expect(video.paused).toBe(true);
    const firstSeek = seek();
    assert(firstSeek !== undefined);

    await drag('move', 0.86);
    await expect.poll(seek).toBeLessThan(firstSeek - 1000);
    await expect.poll(seekError, { timeout: 5000 }).toBeCloseTo(0, 0);
    expect(video.paused).toBe(true);
    releaseTime = seek();
  } finally {
    await drag('up', 0.86);
  }

  await expect.poll(() => getView()?.context?.mediaViewer?.scrubbing).toBe(false);
  expect(seek()).toBe(releaseTime);
  const video = await card.waitForSelector<HTMLVideoElement>('video');
  await expect.poll(() => video.paused).toBe(false);
  const resumedTime = video.currentTime;
  await expect.poll(() => video.currentTime).toBeGreaterThan(resumedTime + 0.05);

  const nextBand = await commands.inputBounds(RECORDING_BAND);
  await input(kind, 'down', pointAt(nextBand, 0.76));
  try {
    for (const fraction of [0.7, 0.58, 0.4, 0.23, 0.06]) {
      await input(kind, 'move', pointAt(nextBand, fraction));
    }
    await expect.poll(() => getView()?.view).toBe('live');
  } finally {
    await input(kind, 'up', pointAt(nextBand, 0.06));
  }
  await card.waitForSelector('advanced-camera-card-live-provider');
  expect(getView()?.view).toBe('live');
  expect(getView()?.context?.mediaViewer?.scrubbing).not.toBe(true);
  expect(deepQuery(card.card, '.vis-timeline')).toBe(timeline);
};

it('scrubs from live into a recording, resumes on mouse release and pans back to live', async () => {
  await exerciseDrag('mouse');
});

it.runIf(server.browser === 'chromium')(
  'scrubs a recording with a finger, releases and returns to live',
  async () => {
    await exerciseDrag('touch');
  },
);

it('seeks to the clicked time on the mini timeline and starts playback immediately', async () => {
  const { card, getView, timeline } = await mountScrubber();
  const box = await commands.inputBounds(RECORDING_BAND);
  const point = pointAt(box, 0.4);
  await input('mouse', 'down', point);
  await input('mouse', 'up', point);
  await expect.poll(() => getView()?.view).toBe('media');
  expect(getView()?.context?.mediaViewer?.scrubbing).toBe(false);
  const seek = getView()?.context?.mediaViewer?.seek;
  const window = getView()?.context?.timeline?.window;
  assert(seek && window);
  const clickedTime =
    window.start.getTime() + (window.end.getTime() - window.start.getTime()) * 0.4;
  expect(Math.abs(seek.getTime() - clickedTime)).toBeLessThan(300);
  const video = await card.waitForSelector<HTMLVideoElement>('video');
  await expect.poll(() => video.paused).toBe(false);
  await expect
    .poll(() => video.currentTime)
    .toBeCloseTo((seek.getTime() - RECORDING_START.getTime()) / 1000, 0);
  expect(deepQuery(card.card, '.vis-timeline')).toBe(timeline);
});

if (server.provider === 'scrub-preview') {
  it('interactive mini timeline preview', { timeout: 0 }, async () => {
    await mountScrubber(true);
    const instructions = document.createElement('p');
    instructions.textContent =
      'Red = live. Color bars = recording. Drag the timeline right and hold to seek, release to play, then drag left past now to return live.';
    const done = document.createElement('button');
    done.textContent = 'Finish preview';
    document.body.append(instructions, done);
    try {
      await new Promise<void>((resolve) =>
        done.addEventListener('click', () => resolve(), { once: true }),
      );
    } finally {
      instructions.remove();
      done.remove();
    }
  });
}
