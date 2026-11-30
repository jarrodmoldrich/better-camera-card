import { describe, expect, it } from 'vitest';

import { getMiniTimelineSource } from '../../../src/components-lib/timeline/mini-timeline';
import { createView } from '../../view/test-utils';

describe('mini timeline controls', () => {
  it('uses the controls for the current view during ordinary navigation', () => {
    expect(getMiniTimelineSource(null)).toBeNull();
    expect(getMiniTimelineSource(createView({ view: 'gallery' }))).toBeNull();
    expect(getMiniTimelineSource(createView({ view: 'live' }))).toBe('live');
    expect(getMiniTimelineSource(createView({ view: 'clip' }))).toBe('media_viewer');
  });

  it('retains the live controls while playing media selected by a scrub', () => {
    const view = createView({
      view: 'media',
      context: {
        timeline: { scrubOrigin: 'live' },
        mediaViewer: { seek: new Date(), scrubbing: false },
      },
    });
    expect(getMiniTimelineSource(view)).toBe('live');
    view.removeContext('mediaViewer');
    expect(getMiniTimelineSource(view)).toBe('media_viewer');
  });

  it('keeps the viewer timeline when an active gesture crosses into live', () => {
    const view = createView({
      view: 'live',
      context: {
        timeline: { scrubOrigin: 'media_viewer' },
        mediaViewer: { scrubbing: true },
      },
    });
    expect(getMiniTimelineSource(view)).toBe('media_viewer');
    view.mergeInContext({ mediaViewer: { scrubbing: false } });
    expect(getMiniTimelineSource(view)).toBe('live');
  });
});
