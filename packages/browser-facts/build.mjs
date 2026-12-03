//   dist/flapjax-browser.js  one readable file for a <script> tag, global FlapjaxBrowser (not minified on purpose:
//                            a client's security team can read what it does)
//   dist/index.js            ES module for bundlers
//   dist/index.cjs           the same for require()
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)));
const source = readFileSync(new URL('./src/core.js', import.meta.url), 'utf8');
if (!source.includes(`var VERSION = "${version}";`) || !source.includes(`Flapjax browser script ${version} `)) {
  throw new Error(`src/core.js does not carry version ${version}: update VERSION and the header comment`);
}
const common = { bundle: true, logLevel: 'info', legalComments: 'inline' };
await build({ ...common, entryPoints: ['src/script.js'], format: 'iife', outfile: 'dist/flapjax-browser.js' });
await build({ ...common, entryPoints: ['src/index.js'], format: 'esm', outfile: 'dist/index.js' });
await build({ ...common, entryPoints: ['src/index.js'], format: 'cjs', outfile: 'dist/index.cjs' });
