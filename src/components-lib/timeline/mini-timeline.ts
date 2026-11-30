import type { View } from '../../view/view';

export const getMiniTimelineSource = (
  view?: View | null,
): 'live' | 'media_viewer' | null => {
  if (!view || (!view.is('live') && !view.isViewerView())) {
    return null;
  }
  // Keep the initiating controls mounted as the media pane changes, without
  // enabling a disabled timeline for ordinary viewer navigation.
  if (
    view.context?.timeline?.scrubOrigin &&
    (view.context.mediaViewer?.scrubbing ||
      (view.is('media') && view.context.mediaViewer?.seek))
  ) {
    return view.context.timeline.scrubOrigin;
  }
  return view.is('live') ? 'live' : 'media_viewer';
};
