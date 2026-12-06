/** Read local report history; this example does not start paid traffic. */
import { Wily } from '../../src/index.ts';

await using wily = await Wily.connect();
console.log(await wily.proxies.surveys());
