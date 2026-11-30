import { describe, expect, it, vi } from 'vitest';
import { mock } from 'vitest-mock-extended';

import { ScrubPaneSizeController } from '../../src/components-lib/scrub-pane-size-controller';
import type { View } from '../../src/view/view';
import {
  createLitElement,
  createMediaLoadedInfo,
  createMediaLoadedInfoEvent,
} from '../test-utils';
import { createView } from '../view/test-utils';

const scrubbing = { mediaViewer: { scrubbing: true } };

const setup = () => {
  const host = createLitElement();
  vi.mocked(host.addController).mockImplementation((controller) =>
    controller.hostConnected?.(),
  );
  const getView = vi
    .fn<() => View | null>()
    .mockReturnValue(createView({ context: scrubbing }));
  const pane = document.createElement('div');
  const measure = vi
    .spyOn(pane, 'getBoundingClientRect')
    .mockReturnValue(mock<DOMRect>({ width: 400, height: 300 }));
  const getPane = vi.fn<() => Element | null>().mockReturnValue(pane);
  const controller = new ScrubPaneSizeController(host, getView, getPane);
  return { host, getView, getPane, pane, measure, controller };
};

// @vitest-environment jsdom
describe('ScrubPaneSizeController', () => {
  it('should reserve the original pane until the released target loads', () => {
    const { host, getView, measure, controller } = setup();
    controller.hostUpdate();
    expect(controller.aspectRatio).toBe('400 / 300');

    measure.mockReturnValue(mock<DOMRect>({ width: 400, height: 60 }));
    controller.hostUpdate();
    getView.mockReturnValue(createView({ camera: 'second' }));
    host.dispatchEvent(createMediaLoadedInfoEvent());
    controller.hostUpdate();
    expect(controller.aspectRatio).toBe('400 / 300');

    host.dispatchEvent(
      createMediaLoadedInfoEvent({
        info: createMediaLoadedInfo({ targetID: 'second' }),
      }),
    );
    controller.hostUpdate();
    expect(controller.aspectRatio).toBeNull();
    expect(measure).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['hidden', null],
    ['a grid', createView({ displayMode: 'grid', context: scrubbing })],
    ['a gallery', createView({ view: 'clips', context: scrubbing })],
    ['without a release target', createView({ view: 'media' })],
  ] as const)('should clear the retained size when %s', (_description, view) => {
    const { getView, controller } = setup();
    controller.hostUpdate();
    getView.mockReturnValue(view);
    controller.hostUpdate();
    expect(controller.aspectRatio).toBeNull();
  });

  it('should not carry an unmeasurable or disconnected pane forward', () => {
    const { getPane, host, getView, measure, controller } = setup();
    host.dispatchEvent(createMediaLoadedInfoEvent());
    getView.mockReturnValueOnce(createView());
    controller.hostUpdate();
    expect(getPane).not.toHaveBeenCalled();

    getPane.mockReturnValueOnce(null);
    controller.hostUpdate();
    measure.mockReturnValueOnce(mock<DOMRect>({ width: 400, height: 0 }));
    controller.hostUpdate();
    expect(controller.aspectRatio).toBeNull();
    controller.hostUpdate();
    controller.hostDisconnected();
    expect(controller.aspectRatio).toBeNull();
  });
});
