// Checks the built packages the way a client's project would use them: packs each one, installs the tarballs into
// an empty project, then loads them with import and require() in plain Node (no window, as in server-side rendering).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname);
const work = mkdtempSync(join(tmpdir(), 'flapjax-pack-'));
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
let failed = false;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`); if (!ok) failed = true; };

try {
  const tarballs = [];
  for (const dir of readdirSync(join(root, 'packages'))) {
    const pkgDir = join(root, 'packages', dir);
    const out = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', work], pkgDir))[0];
    const files = out.files.map((f) => f.path);
    const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
    check(`${pkg.name} tarball holds only dist, types, README, LICENSE and package.json`,
      files.every((f) => /^(dist\/|index\.d\.ts$|README\.md$|LICENSE$|package\.json$)/.test(f)), files.join(', '));
    check(`${pkg.name} ships the licence text`, files.includes('LICENSE'));
    for (const target of [pkg.main, pkg.module, pkg.types, pkg.unpkg, pkg.exports['./script']]) {
      check(`${pkg.name} ships ${target}`, files.includes(target.replace(/^\.\//, '')));
    }
    tarballs.push(join(work, out.filename));
  }
  const app = join(work, 'app');
  run('mkdir', ['-p', app]);
  writeFileSync(join(app, 'package.json'), '{"name":"app","private":true}');
  run('npm', ['install', '--no-audit', '--no-fund', '--silent', ...tarballs], app);
  writeFileSync(join(app, 'esm.mjs'), `
    import { init, version } from '@flapjax/in-app-messages';
    import facts, { collect } from '@flapjax/browser-facts';
    const h = init({ playerId: 'p1' });
    if (typeof h.on !== 'function' || typeof h.destroy !== 'function') throw new Error('no handle without a window');
    h.destroy();
    const f = await collect();
    if (typeof f !== 'object' || facts.collect !== collect) throw new Error('browser facts');
    console.log(version + ' ' + facts.version);`);
  writeFileSync(join(app, 'cjs.cjs'), `
    const { init, version } = require('@flapjax/in-app-messages');
    const facts = require('@flapjax/browser-facts');
    init({ playerId: 'p1' }).destroy();
    facts.collect().then((f) => { if (typeof f !== 'object') throw new Error('browser facts'); console.log(version + ' ' + facts.version); });`);
  for (const file of ['esm.mjs', 'cjs.cjs']) {
    try { check(`loads with ${file === 'esm.mjs' ? 'import' : 'require'} in Node, no window`, true, run('node', [file], app).trim()); }
    catch (e) { check(`loads with ${file}`, false, String(e.message).split('\n')[0]); }
  }
  const pusherCopies = run('npm', ['ls', 'pusher-js', '--all', '--parseable'], app).trim().split('\n').filter(Boolean).length;
  check('one copy of pusher-js installed', pusherCopies === 1, String(pusherCopies));
  const esm = readFileSync(join(app, 'node_modules/@flapjax/in-app-messages/dist/index.js'), 'utf8');
  check('module build imports pusher-js and dompurify instead of bundling them', /from "pusher-js"/.test(esm) && /from "dompurify"/.test(esm) && esm.length < 60000, `${esm.length} bytes`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
