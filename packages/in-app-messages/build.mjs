// Three builds from one source:
//   dist/flapjax-popups.js  one file for a <script> tag, everything bundled, global FlapjaxPopups
//   dist/index.js           ES module for bundlers; pusher-js and dompurify stay as dependencies
//   dist/index.cjs          the same for require()
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)));
const banner = { js: `/*! Flapjax in-app messages ${version} */` };
const common = { entryPoints: ['src/index.js'], bundle: true, banner, define: { __VERSION__: JSON.stringify(version) }, logLevel: 'info' };
const external = ['pusher-js', 'dompurify'];

await build({ ...common, format: 'iife', globalName: 'FlapjaxPopups', minify: true, outfile: 'dist/flapjax-popups.js' });
await build({ ...common, format: 'esm', external, outfile: 'dist/index.js' });
await build({ ...common, format: 'cjs', external, outfile: 'dist/index.cjs' });
