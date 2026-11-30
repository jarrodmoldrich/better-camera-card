import type { BrowserCommandContext } from 'vitest/node';

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface InputBounds extends ScreenPoint {
  width: number;
  height: number;
}

type MouseAction = 'down' | 'move' | 'up';

declare module 'vitest/browser' {
  interface BrowserCommands {
    inputBounds(selector: string): Promise<InputBounds>;
    mouseInput(action: MouseAction, point: ScreenPoint): Promise<void>;
  }
}

export const pointerCommands = {
  // Playwright's raw mouse and CDP touch use *top-level* viewport coordinates.
  // The card is in Vitest's tester iframe, which may be scaled in headed mode.
  async inputBounds(
    { iframe }: BrowserCommandContext,
    selector: string,
  ): Promise<InputBounds> {
    const element = iframe.locator(selector);
    await element.scrollIntoViewIfNeeded();
    const bounds = await element.boundingBox();
    if (!bounds) {
      throw new Error(`No pointer surface for ${selector}`);
    }
    return bounds;
  },

  // Unlike userEvent.dragAndDrop, this can leave the button down while the
  // browser renders a newly selected recording.
  async mouseInput(
    { page }: BrowserCommandContext,
    action: MouseAction,
    point: ScreenPoint,
  ): Promise<void> {
    await page.mouse.move(point.x, point.y);
    if (action === 'down') {
      await page.mouse.down();
    } else if (action === 'up') {
      await page.mouse.up();
    }
  },
};
