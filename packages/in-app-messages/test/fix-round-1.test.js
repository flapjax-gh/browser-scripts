import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { init } from '../src/index.js';

function fakePusher() {
  const channels = {};
  const p = {
    subscribed: [],
    subscribe: (name) => {
      p.subscribed.push(name);
      const handlers = {};
      channels[name] = {
        handlers,
        bind: (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); },
        unbind: (ev, fn) => { handlers[ev] = (handlers[ev] || []).filter((f) => f !== fn); },
      };
      return channels[name];
    },
    unsubscribe: () => {},
    disconnect: () => {},
    emit(name, data) {
      const ch = channels[name];
      if (!ch) return;
      // like pusher-js holding a stale reference: call every handler ever bound
      Object.values(ch.handlers).flat().forEach((fn) => fn(data));
    },
  };
  return p;
}

const CH = 'private-player-42';
let seq = 0;
const msg = (type, extra = {}) => ({ v: 1, id: `f${++seq}`, type, ...extra });
const root = () => document.getElementById('flapjax-popups-host')?.shadowRoot;
// A closed message fades out before it is removed; these helpers see only open ones.
const $$ = (s) => Array.from(root()?.querySelectorAll(s) || []).filter((e) => !e.closest('.fj-leaving'));
const $ = (s) => $$(s)[0] || null;

let pusher, handle;
function start(opts = {}) {
  pusher = fakePusher();
  handle = init({ playerId: '42', pusher, ...opts });
  return handle;
}

beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { handle?.destroy(); handle = null; vi.useRealTimers(); vi.restoreAllMocks(); });

describe('fix round 1', () => {
  it('a throwing onSignal does not stop on(key) listeners', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    start({ onSignal: () => { throw new Error('boom'); } });
    const fn = vi.fn();
    handle.on('k', fn);
    expect(() => pusher.emit(CH, msg('signal', { key: 'k' }))).not.toThrow();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(err).toHaveBeenCalled();
  });

  it('a throwing on() listener does not skip the rest', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    start();
    const second = vi.fn();
    handle.on('k', () => { throw new Error('boom'); });
    handle.on('k', second);
    expect(() => pusher.emit(CH, msg('signal', { key: 'k' }))).not.toThrow();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('a throwing render callback does not reach the pusher dispatch', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    start({ render: () => { throw new Error('boom'); } });
    expect(() => pusher.emit(CH, msg('toast', { content: 'a' }))).not.toThrow();
    expect(err).toHaveBeenCalled();
  });

  it('a throwing onAction still closes the popup', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    start({ onAction: () => { throw new Error('boom'); } });
    pusher.emit(CH, msg('popup', { content: '<button data-flapjax-action="a">Go</button>' }));
    $('[data-flapjax-action]').click();
    expect($('[role="dialog"]')).toBeNull();
    expect(err).toHaveBeenCalled();
  });

  it('re-attaches the host after the page replaces body content', () => {
    start();
    pusher.emit(CH, msg('toast', { content: 'a' }));
    document.body.innerHTML = '<p>app</p>';
    expect(document.getElementById('flapjax-popups-host')).toBeNull();
    pusher.emit(CH, msg('toast', { content: 'b' }));
    expect(document.getElementById('flapjax-popups-host')).not.toBeNull();
    expect($$('.fj-toast').map((e) => e.textContent).join('|')).toContain('b');
  });

  it('waits for document.body when it is not ready', () => {
    start();
    Object.defineProperty(document, 'body', { get: () => null, configurable: true });
    try {
      expect(() => pusher.emit(CH, msg('toast', { content: 'late' }))).not.toThrow();
    } finally {
      Reflect.deleteProperty(document, 'body'); // back to the prototype getter
    }
    expect(document.getElementById('flapjax-popups-host')).toBeNull();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect($('.fj-toast').textContent).toContain('late');
  });

  it('missing or blank playerId warns and returns a no-op handle', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const p = fakePusher();
    [undefined, '', '   '].forEach((playerId) => {
      const h = init({ playerId, pusher: p });
      expect(() => { h.on('x', () => {}); h.destroy(); }).not.toThrow();
    });
    expect(p.subscribed).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('clamps duration_ms to the setTimeout maximum', () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(globalThis, 'setTimeout');
    start();
    pusher.emit(CH, msg('toast', { content: 'a', options: { duration_ms: 9e12 } }));
    const delays = spy.mock.calls.map((c) => c[1]).filter((d) => typeof d === 'number');
    expect(delays).toContain(2147483647);
    expect(Math.max(...delays)).toBe(2147483647);
  });

  it('Escape closes only the topmost popup', () => {
    start();
    pusher.emit(CH, msg('popup', { content: 'c' }));
    pusher.emit(CH, msg('popup', { content: 'c', options: { dismissible: false } }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect($$('[role="dialog"]').length).toBe(1);
  });

  it('a popup always has a close button and closes on an overlay click, whatever it asks', () => {
    start();
    pusher.emit(CH, msg('popup', { content: 'c', options: { dismissible: false, buttons: [{ label: 'Go', link: '/x' }] } }));
    expect($('.fj-close')).not.toBeNull();
    expect($('.fj-btn')).toBeNull();
    $('.fj-overlay').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect($('[role="dialog"]')).toBeNull();
  });

  it('logout then another player: old handle ignores late events', () => {
    // pusher-js can keep delivering to a channel object after unsubscribe
    // (a fake that never forgets channels and keeps its handlers).
    const stale = [];
    const p = {
      subscribe: (name) => ({
        bind: (ev, fn) => stale.push({ name, fn }),
        unbind: () => {},
      }),
      unsubscribe: () => {},
      disconnect: () => {},
    };
    const deliver = (name, data) => stale.filter((s) => s.name === name).forEach((s) => s.fn(data));
    const a = init({ playerId: '1', pusher: p });
    a.destroy();
    const b = init({ playerId: '2', pusher: p });
    handle = b;
    deliver('private-player-1', msg('toast', { content: 'for-1-late' }));
    expect(document.getElementById('flapjax-popups-host')).toBeNull();
    deliver('private-player-2', msg('toast', { content: 'for-2' }));
    const texts = $$('.fj-toast').map((e) => e.textContent);
    expect(texts.length).toBe(1);
    expect(texts[0]).toContain('for-2');
  });
});

describe('style isolation', () => {
  it('host is a custom element reset inline with !important', () => {
    start();
    pusher.emit(CH, msg('toast', { content: 'a' }));
    const host = document.getElementById('flapjax-popups-host');
    expect(host.tagName.toLowerCase()).toBe('flapjax-popups');
    const style = host.getAttribute('style');
    expect(style).toContain('all: initial !important');
    expect(style).toContain('position: fixed !important');
  });

  it('all content sits in one .fj-root wrapper that resets and sets its own typography', () => {
    start();
    pusher.emit(CH, msg('toast', { content: 'a' }));
    pusher.emit(CH, msg('popup', { content: 'c' }));
    const sr = root();
    const wrappers = Array.from(sr.children).filter((c) => c.tagName !== 'STYLE');
    expect(wrappers.length).toBe(1);
    expect(wrappers[0].classList.contains('fj-root')).toBe(true);
    expect(wrappers[0].querySelector('.fj-toasts')).not.toBeNull();
    expect(wrappers[0].querySelector('[role="dialog"]')).not.toBeNull();
    const css = sr.querySelector('style').textContent;
    const rule = css.match(/\.fj-root\s*\{[^}]*\}/)[0];
    for (const needle of ['all: initial', 'line-height', 'color', 'direction', 'font-family']) {
      expect(rule).toContain(needle);
    }
    expect(css).not.toContain(':host');
  });

  it('buttons and links inherit from the root', () => {
    start();
    const css = (pusher.emit(CH, msg('toast', { content: 'a' })), root().querySelector('style').textContent);
    expect(css).toMatch(/\.fj-root button,\s*\.fj-root a\s*\{[^}]*font:\s*inherit/);
  });
});

import { createRenderer as createRendererZ } from '../src/render.js';
import { CSS as CSS_Z } from '../src/styles.js';
describe('layering and link buttons', () => {
  it('the host carries the z-index, so a page header cannot cover messages', () => {
    const r = createRendererZ({});
    r.show({ v: 1, type: 'toast', content: '<p>hi</p>' });
    const host = document.getElementById('flapjax-popups-host');
    expect(host.getAttribute('style')).toMatch(/z-index:\s*var\(--flapjax-z, 2147483000\)\s*!important/);
    r.destroy();
  });
  it('a link button keeps the button text colour', () => {
    expect(CSS_Z).toMatch(/\.fj-root \.fj-btn \{[^}]*color: var\(--fj-accent-fg\)/);
  });
});

describe('links in messages', () => {
  it('opens a link to another website in a new tab and leaves same-site links alone', () => {
    const r = createRendererZ({});
    r.show({ v: 1, type: 'toast', content: '<a id="ext" href="https://cal.com/x" target="_top">book</a><a id="int" href="/missions">missions</a>' });
    const root = document.getElementById('flapjax-popups-host').shadowRoot;
    const ext = root.querySelector('#ext');
    const int = root.querySelector('#int');
    expect(ext.getAttribute('target')).toBe('_blank');
    expect(ext.getAttribute('rel')).toBe('noopener noreferrer');
    expect(int.hasAttribute('target')).toBe(false);
    r.destroy();
  });
});
