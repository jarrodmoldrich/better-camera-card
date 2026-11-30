import { playwright } from '@vitest/browser-playwright';
import type { BrowserProviderOption } from 'vitest/node';

// Keep the real Vitest browser server (and the mounted-card harness), but let
// the developer open the session in their own browser instead of driving it.
export const scrubPreviewProvider = (): BrowserProviderOption => ({
  name: 'scrub-preview',
  options: {},
  serverFactory: playwright().serverFactory,
  providerFactory: () => ({
    name: 'scrub-preview',
    supportsParallelism: false,
    getCommandsContext: () => ({}),
    openPage: async (_sessionID, url) => {
      console.info(`\nOpen the mini timeline preview in your browser:\n${url}\n`);
    },
    close: () => undefined,
  }),
});
