import type { ReactiveController, ReactiveControllerHost } from 'lit';

import { getViewTargetID } from '../view/target-id.js';
import type { View } from '../view/view.js';
import { MediaLoadedInfoSinkController } from './media-loaded-info-sink-controller.js';

// Unlike the height cap on an individual carousel, this size must survive
// replacing that carousel (live ↔ viewer), but only for the scrub transition.
export class ScrubPaneSizeController implements ReactiveController {
  private _aspectRatio: string | null = null;
  private _mediaLoaded: MediaLoadedInfoSinkController;
  private _getView: () => View | null;
  private _getVisiblePane: () => Element | null;

  constructor(
    host: ReactiveControllerHost & HTMLElement,
    getView: () => View | null,
    getVisiblePane: () => Element | null,
  ) {
    this._getView = getView;
    this._getVisiblePane = getVisiblePane;
    host.addController(this);
    this._mediaLoaded = new MediaLoadedInfoSinkController(host, {
      getTargetID: () => {
        const view = this._getView();
        return this._aspectRatio && view ? getViewTargetID(view) : null;
      },
    });
  }

  public get aspectRatio(): string | null {
    return this._aspectRatio;
  }

  public hostDisconnected(): void {
    this._aspectRatio = null;
  }

  public hostUpdate(): void {
    const view = this._getView();
    const scrubbing = view?.context?.mediaViewer?.scrubbing;
    if (!scrubbing && !this._aspectRatio) {
      return;
    }

    if (
      !view ||
      view.isGrid() ||
      !(view.is('live') || view.isViewerView()) ||
      (!scrubbing && (this._mediaLoaded.has() || !getViewTargetID(view)))
    ) {
      this._aspectRatio = null;
    } else if (!this._aspectRatio) {
      // Measure before render replaces the pane, not after its player unloads.
      const bounds = this._getVisiblePane()?.getBoundingClientRect();
      if (bounds?.width && bounds.height) {
        this._aspectRatio = `${bounds.width} / ${bounds.height}`;
      }
    }
  }
}
