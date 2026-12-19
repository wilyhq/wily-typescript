import { Stagehand } from '@browserbasehq/stagehand';
import { z } from 'zod';
import { RemoteBrowsers } from '@wilyhq/client';

// An AI agent in a remote wily browser: Stagehand (v3) attaches to its connect_url.
// WILY_API_KEY and ANTHROPIC_API_KEY. Stagehand v4 is not supported yet: it loads its own browser
// extension from a local path, which a remote browser cannot reach.
const task = process.argv.slice(2).join(' ') || 'the population of Lisbon';
await using remote = new RemoteBrowsers();
await remote.session({ timeout_s: 900, metadata: { example: 'agent' } }, async (browser) => {
  const stagehand = new Stagehand({
    env: 'LOCAL',
    localBrowserLaunchOptions: { cdpUrl: browser.connect_url },
    model: {
      modelName: 'anthropic/claude-sonnet-5-5',
      apiKey: process.env['ANTHROPIC_API_KEY'] ?? '',
    },
    verbose: 0,
  });
  await stagehand.init();
  try {
    const page = stagehand.context.pages()[0];
    await page?.goto('https://www.wikipedia.org/');
    await stagehand.act(`search Wikipedia for ${task}`);
    const answer = await stagehand.extract(
      `find ${task} on this page`,
      z.object({ answer: z.string() }),
    );
    console.log('answer:', answer.answer);
  } finally {
    await stagehand.close();
  }
  for await (const nav of remote.navigations(browser.id)) console.log('  went to', nav.url);
});
