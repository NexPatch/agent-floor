// The headless browser for the hero's tools (bake, posters, budget check; NexPatch plan 043).
// Chrome as installed (GitHub's ubuntu runners have it), or CHROME_PATH. playwright-core
// brings no browser of its own.
import { chromium } from 'playwright-core';

export async function launch() {
  const executablePath = process.env.CHROME_PATH || undefined;
  return chromium.launch({
    ...(executablePath ? { executablePath } : { channel: 'chrome' }),
    headless: true,
    args: ['--ignore-gpu-blocklist', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--enable-unsafe-swiftshader'],
  });
}
