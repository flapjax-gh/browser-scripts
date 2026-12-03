import { describe, it, expect } from 'vitest';
import api, { collect, attach, version, field } from '../src/index.js';
import pkg from '../package.json';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('browser facts', () => {
  it('exports the same API by name and as default, and sets no global', () => {
    expect(api.collect).toBe(collect);
    expect(api.attach).toBe(attach);
    expect(field).toBe('flapjax_browser');
    expect(window.FlapjaxBrowser).toBeUndefined();
  });

  it('the script tag build sets the FlapjaxBrowser global (needs npm run build)', async () => {
    const code = readFileSync(resolve(process.cwd(), 'dist/flapjax-browser.js'), 'utf8');
    expect(code).toContain(`Flapjax browser script ${pkg.version} `);
    new Function('window', code)(window);
    expect(window.FlapjaxBrowser.version).toBe(pkg.version);
    expect(typeof (await window.FlapjaxBrowser.collect())).toBe('object');
    delete window.FlapjaxBrowser;
  });

  it('carries the package version', () => {
    expect(version).toBe(pkg.version);
  });

  it('collects facts as session field names and leaves out what the browser does not share', async () => {
    const facts = await collect({ fresh: true, timeoutMs: 50 });
    expect(typeof facts).toBe('object');
    const allowed = ['browser_timezone', 'browser_languages', 'screen_width', 'screen_height', 'pixel_ratio', 'touch_points',
      'platform', 'graphics_renderer', 'automation_flag', 'claimed_device_type', 'claimed_brand', 'claimed_model', 'claimed_os',
      'claimed_os_version', 'claimed_browser', 'claimed_browser_version', 'headless_flag'];
    Object.keys(facts).forEach((k) => expect(allowed).toContain(k));
    Object.values(facts).forEach((v) => { expect(v).not.toBeNull(); expect(v).not.toBe(''); });
    expect(typeof facts.browser_languages).toBe('string');
  });

  it('reuses the first result unless asked for a fresh one', () => {
    const first = collect();
    expect(collect()).toBe(first);
    expect(collect({ fresh: true })).not.toBe(first);
  });

  it('adds one hidden field to a form and fills it with JSON', async () => {
    const form = document.createElement('form');
    document.body.appendChild(form);
    const input = attach(form);
    expect(input.type).toBe('hidden');
    expect(input.name).toBe('flapjax_browser');
    expect(() => JSON.parse(input.value)).not.toThrow();
    expect(attach(form)).toBe(input);
    expect(form.querySelectorAll('input').length).toBe(1);
    await collect();
    expect(JSON.parse(input.value)).toEqual(await collect());
  });

  it('uses a custom field name and returns null without a form', () => {
    const form = document.createElement('form');
    expect(attach(form, { field: 'facts' }).name).toBe('facts');
    expect(attach(null)).toBeNull();
  });
});
