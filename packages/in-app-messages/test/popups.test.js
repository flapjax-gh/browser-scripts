import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { init } from '../src/index.js';
import { FADE_MS } from '../src/render.js';

// Fake Pusher: channels with bind/unbind, plus emit() to deliver a payload.
function fakePusher({ keepChannels = false } = {}) {
  const channels = {};
  const p = {
    subscribed: [],
    unsubscribed: [],
    disconnected: false,
    subscribe: vi.fn((name) => {
      p.subscribed.push(name);
      const handlers = {};
      channels[name] = {
        handlers,
        bind: (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); },
        unbind: (ev, fn) => { handlers[ev] = (handlers[ev] || []).filter((f) => f !== fn); },
      };
      return channels[name];
    }),
    unsubscribe: vi.fn((name) => { p.unsubscribed.push(name); if (!keepChannels) Reflect.deleteProperty(channels, name); }),
    disconnect: vi.fn(() => { p.disconnected = true; }),
    emit(name, data, ev = 'flapjax.message') {
      const ch = channels[name];
      if (!ch) return;
      (ch.handlers[ev] || []).slice().forEach((fn) => fn(data));
    },
  };
  return p;
}

const CH = 'private-player-42';
let seq = 0;
const msg = (type, extra = {}) => ({ v: 1, id: `m${++seq}`, type, ...extra });
const root = () => document.getElementById('flapjax-popups-host')?.shadowRoot;
// A closed message fades out before it is removed; these helpers see only open ones.
const open = (e) => !e.closest('.fj-leaving');
const $$ = (sel) => Array.from(root()?.querySelectorAll(sel) || []).filter(open);
const $ = (sel) => $$(sel)[0] || null;

let pusher, handle;

function start(opts = {}) {
  pusher = fakePusher();
  handle = init({ playerId: '42', pusher, ...opts });
  return handle;
}

beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { handle?.destroy(); handle = null; vi.useRealTimers(); vi.restoreAllMocks(); });

describe('flapjax popups', () => {
  it('subscribes to the private player channel and flapjax.message', () => {
    start();
    expect(pusher.subscribed).toEqual([CH]);
    pusher.emit(CH, msg('toast', { content: 't' }));
    expect($('.fj-toast')).not.toBeNull();
  });

  it('toast renders content as sanitized HTML with no title element', () => {
    start();
    pusher.emit(CH, msg('toast', {
      content: '<p>Hi <b>there</b></p><script>window.__pwn=1</script><img src=x onerror="window.__pwn=1">',
    }));
    const t = $('.fj-toast');
    const c = t.querySelector('.fj-content');
    expect(c.querySelector('p b').textContent).toBe('there');
    expect(c.querySelector('script')).toBeNull();
    expect(c.querySelector('img')?.hasAttribute('onerror') ?? false).toBe(false);
    expect(t.innerHTML).not.toContain('onerror');
    expect(window.__pwn).toBeUndefined();
    expect(t.querySelector('.fj-title, h2, a.fj-link')).toBeNull();
  });

  it('popover renders sanitized HTML content', () => {
    document.body.innerHTML = '<button data-flapjax-anchor="deposit">Deposit</button>';
    start();
    pusher.emit(CH, msg('popover', { content: '<i>tip</i><script>1</script>', options: { anchor: 'deposit' } }));
    const c = $('.fj-popover .fj-content');
    expect(c.querySelector('i').textContent).toBe('tip');
    expect(c.querySelector('script')).toBeNull();
  });

  it('toast auto-dismisses after duration_ms and duration_ms 0 stays', () => {
    vi.useFakeTimers();
    start();
    pusher.emit(CH, msg('toast', { content: 'a', options: { duration_ms: 1000 } }));
    pusher.emit(CH, msg('toast', { content: 'b', options: { duration_ms: 0 } }));
    pusher.emit(CH, msg('toast', { content: 'c' }));
    expect($$('.fj-toast').length).toBe(3);
    vi.advanceTimersByTime(1001);
    expect($$('.fj-toast').length).toBe(2);
    vi.advanceTimersByTime(7000);
    expect($$('.fj-toast').map((e) => e.textContent)).toEqual([expect.stringContaining('b')]);
    vi.advanceTimersByTime(100000);
    expect($$('.fj-toast').length).toBe(1);
  });

  it('toasts stack and the close button removes one', () => {
    start();
    pusher.emit(CH, msg('toast', { content: 'a' }));
    pusher.emit(CH, msg('toast', { content: 'b' }));
    expect($$('.fj-toast').length).toBe(2);
    $('.fj-toast .fj-close').click();
    expect($$('.fj-toast').length).toBe(1);
  });

  it('a closed message fades out, then is removed', () => {
    vi.useFakeTimers();
    start();
    pusher.emit(CH, msg('toast', { content: 'a' }));
    $('.fj-toast .fj-close').click();
    const leaving = root().querySelector('.fj-toast');
    expect(leaving.classList.contains('fj-leaving')).toBe(true);
    vi.advanceTimersByTime(FADE_MS);
    expect(root().querySelector('.fj-toast')).toBeNull();
  });

  it('a closed pop-up fades with its overlay', () => {
    vi.useFakeTimers();
    start();
    pusher.emit(CH, msg('popup', { content: 'c' }));
    $('.fj-close').click();
    expect(root().querySelector('.fj-overlay').classList.contains('fj-leaving')).toBe(true);
    vi.advanceTimersByTime(FADE_MS);
    expect(root().querySelector('.fj-overlay')).toBeNull();
  });

  it('with reduced motion a closed message goes at once', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q.includes('reduce'), media: q }));
    start();
    pusher.emit(CH, msg('toast', { content: 'a' }));
    $('.fj-toast .fj-close').click();
    expect(root().querySelector('.fj-toast')).toBeNull();
  });

  it('toasts go to the stack for their position, top right by default', () => {
    start();
    pusher.emit(CH, msg('toast', { content: 'a', options: { position: 'bottom-left' } }));
    pusher.emit(CH, msg('toast', { content: 'b' }));
    pusher.emit(CH, msg('toast', { content: 'c', options: { position: 'nonsense' } }));
    expect($('.fj-bottom-left .fj-toast').textContent).toContain('a');
    expect($$('.fj-top-right .fj-toast').length).toBe(2);
    expect($$('.fj-toasts').length).toBe(2);
  });

  it('size classes reach each message and unknown sizes are ignored', () => {
    start();
    pusher.emit(CH, msg('toast', { content: 'a', options: { size: 'large' } }));
    pusher.emit(CH, msg('toast', { content: 'b', options: { size: 'x" onclick="y' } }));
    pusher.emit(CH, msg('popup', { content: 'c', options: { size: 'small' } }));
    expect($$('.fj-toast').map((e) => e.className)).toEqual(['fj-toast fj-large', 'fj-toast']);
    expect($('.fj-dialog').className).toBe('fj-dialog fj-small');
  });

  it('a fixed width in the content takes over from the size', () => {
    start();
    pusher.emit(CH, msg('toast', { content: '<div style="width:600px;height:200px">a</div>', options: { size: 'small' } }));
    pusher.emit(CH, msg('toast', { content: '<div style="width:100%">b</div>' }));
    pusher.emit(CH, msg('popup', { content: '<div style="width:30em">c</div>' }));
    const [fixed, relative] = $$('.fj-toast');
    expect(fixed.classList.contains('fj-fit')).toBe(true);
    expect(fixed.querySelector('.fj-content > div').style.height).toBe('200px');
    expect(relative.classList.contains('fj-fit')).toBe(false);
    expect($('.fj-dialog').classList.contains('fj-fit')).toBe(true);
  });

  it('one element with its own background becomes the whole card (no white box around it)', () => {
    start();
    pusher.emit(CH, msg('toast', { content: '\n<div style="background: #1a2c38; color: #ffffff; padding: 16px">a</div>\n' }));
    pusher.emit(CH, msg('popup', { content: '<div style="background-color: #000">b</div>' }));
    pusher.emit(CH, msg('toast', { content: '<div>plain</div>' }));
    pusher.emit(CH, msg('toast', { content: '<div style="background:#000">x</div><p>two elements</p>' }));
    const [dark, plain, two] = $$('.fj-toast');
    expect(dark.classList.contains('fj-bare')).toBe(true);
    expect(dark.style.getPropertyValue('--fj-close-color')).toBe('rgb(255, 255, 255)');
    expect($('.fj-dialog').classList.contains('fj-bare')).toBe(true);
    expect(plain.classList.contains('fj-bare')).toBe(false);
    expect(two.classList.contains('fj-bare')).toBe(false);
    expect($('style').textContent).toContain('.fj-toast.fj-bare');
  });

  it('popup sanitizes body', () => {
    start();
    pusher.emit(CH, msg('popup', {
      content: 'Hi',
      content: '<b>bold</b><img src=x onerror="window.__pwn=1"><script>window.__pwn=1</script>',
    }));
    const body = $('.fj-dialog .fj-content');
    expect(body.querySelector('b').textContent).toBe('bold');
    expect(body.querySelector('script')).toBeNull();
    expect(body.querySelector('img')?.hasAttribute('onerror') ?? false).toBe(false);
    expect(window.__pwn).toBeUndefined();
    expect($('.fj-dialog').getAttribute('aria-label')).toBe('Message');
    expect($('.fj-dialog').hasAttribute('aria-labelledby')).toBe(false);
  });

  it('popup is a modal dialog and takes focus', () => {
    start();
    pusher.emit(CH, msg('popup', { content: 'c' }));
    const d = $('[role="dialog"]');
    expect(d.getAttribute('aria-modal')).toBe('true');
    expect(root().activeElement).toBe(d);
  });

  it('popup dismissible closes with Escape and the close button', () => {
    start();
    pusher.emit(CH, msg('popup', { content: 'c' }));
    expect($('.fj-close')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect($('[role="dialog"]')).toBeNull();
  });

  it('popover closes after duration_ms; with none, or 0, it stays until closed', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<button data-flapjax-anchor="deposit">Deposit</button>';
    start();
    pusher.emit(CH, msg('popover', { content: 'timed', options: { anchor: 'deposit', duration_ms: 3000 } }));
    pusher.emit(CH, msg('popover', { content: 'old', options: { anchor: 'deposit' } }));
    pusher.emit(CH, msg('popover', { content: 'stay', options: { anchor: 'deposit', duration_ms: 0 } }));
    expect($$('.fj-popover').length).toBe(3);
    vi.advanceTimersByTime(3001);
    expect($$('.fj-popover').map((e) => e.textContent)).toEqual([expect.stringContaining('old'), expect.stringContaining('stay')]);
    vi.advanceTimersByTime(600000);
    expect($$('.fj-popover').length).toBe(2);
  });

  it('popover attaches to data-flapjax-anchor', () => {
    document.body.innerHTML = '<button data-flapjax-anchor="deposit">Deposit</button>';
    start();
    pusher.emit(CH, msg('popover', { content: 'here', options: { anchor: 'deposit' } }));
    const p = $('.fj-popover');
    expect(p).not.toBeNull();
    expect(p.style.position).toBe('fixed');
    expect($('.fj-toast')).toBeNull();
  });

  describe('popover side and stacking', () => {
    // jsdom has no layout: give the element a box and every popover a 200x60 size.
    const box = { top: 300, bottom: 340, left: 400, right: 500, width: 100, height: 40 };
    const setup = (rect = box) => {
      vi.useFakeTimers();
      document.body.innerHTML = '<button data-flapjax-anchor="deposit">Deposit</button>';
      document.querySelector('button').getBoundingClientRect = () => rect;
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60);
      Object.defineProperty(window, 'innerWidth', { value: 1200, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
      start();
    };
    const pop = (content, side) => pusher.emit(CH, msg('popover', { content, options: { anchor: 'deposit', ...(side ? { side } : {}) } }));
    const at = (p) => [parseFloat(p.style.left), parseFloat(p.style.top)];
    const byText = (t) => $$('.fj-popover').find((e) => e.textContent.includes(t));

    it('sits below by default, and on the side asked for', () => {
      setup();
      pop('below');
      pop('above', 'top');
      pop('right', 'right');
      pop('left', 'left');
      expect(at(byText('below'))).toEqual([400, 348]);
      expect(at(byText('above'))).toEqual([400, 300 - 8 - 60]);
      expect(at(byText('right'))).toEqual([508, 300]);
      expect(at(byText('left'))).toEqual([400 - 8 - 200, 300]);
      expect(byText('right').getAttribute('data-side')).toBe('right');
    });

    it('flips to the opposite side when the asked side has no room', () => {
      setup({ top: 20, bottom: 60, left: 400, right: 500, width: 100, height: 40 });
      pop('wants top', 'top');
      expect(byText('wants top').getAttribute('data-side')).toBe('bottom');
      expect(at(byText('wants top'))).toEqual([400, 68]);
    });

    it('stacks popovers on the same element instead of covering each other, and closes the gap', () => {
      setup();
      pop('first');
      pop('second');
      pop('third');
      expect(at(byText('first'))[1]).toBe(348);
      expect(at(byText('second'))[1]).toBe(348 + 68);
      expect(at(byText('third'))[1]).toBe(348 + 136);
      byText('first').querySelector('.fj-close').click();
      expect(at(byText('second'))[1]).toBe(348);
      expect(at(byText('third'))[1]).toBe(348 + 68);
    });
  });

  it('popover with missing anchor falls back to toast', () => {
    start();
    pusher.emit(CH, msg('popover', { content: 'here', options: { anchor: 'nope' } }));
    expect($('.fj-popover')).toBeNull();
    expect($('.fj-toast')).not.toBeNull();
  });

  it('toast ignores options.link: no link wrapper', () => {
    start();
    pusher.emit(CH, msg('toast', { content: '<p>a</p>', options: { link: '/ok' } }));
    expect($('.fj-toast a')).toBeNull();
  });

  it('drops unsafe links from the HTML', () => {
    start();
    pusher.emit(CH, msg('popup', { content: '<a href="javascript:alert(1)">Bad</a><a href="https://example.com/a">Good</a>' }));
    expect($$('.fj-content a').map((a) => a.getAttribute('href'))).toEqual([null, 'https://example.com/a']);
  });

  it('ignores the old buttons option', () => {
    start();
    pusher.emit(CH, msg('popup', { content: 'y', options: { buttons: [{ label: 'Go', action: 'go' }] } }));
    expect($('.fj-btn')).toBeNull();
  });

  it.each(['toast', 'popup'])('a %s element marked data-flapjax-action calls onAction(action, message) and closes', (type) => {
    const onAction = vi.fn();
    start({ onAction });
    const m = msg(type, { content: '<div class="fj-buttons"><button class="fj-btn" data-flapjax-action="open_deposit"><b>Go</b></button></div>' });
    pusher.emit(CH, m);
    $('.fj-btn b').click();
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction.mock.calls[0][0]).toBe('open_deposit');
    expect(onAction.mock.calls[0][1].id).toBe(m.id);
    expect($('.fj-content')).toBeNull();
  });

  it('an empty data-flapjax-action only closes; other clicks do nothing', () => {
    const onAction = vi.fn();
    start({ onAction });
    pusher.emit(CH, msg('popup', { content: '<p>text</p><button data-flapjax-action="">Close</button>' }));
    $('.fj-content p').click();
    expect($('[role="dialog"]')).not.toBeNull();
    $('[data-flapjax-action]').click();
    expect($('[role="dialog"]')).toBeNull();
    expect(onAction).not.toHaveBeenCalled();
  });

  it('signal shows nothing, calls onSignal and on(key)', () => {
    const onSignal = vi.fn();
    start({ onSignal });
    const fn = vi.fn();
    const other = vi.fn();
    handle.on('refresh', fn);
    handle.on('other', other);
    pusher.emit(CH, msg('signal', { key: 'refresh', values: { a: '1' } }));
    expect(root()).toBeUndefined();
    expect(onSignal).toHaveBeenCalledWith('refresh', { a: '1' }, expect.objectContaining({ key: 'refresh' }));
    expect(fn).toHaveBeenCalledWith({ a: '1' }, expect.objectContaining({ key: 'refresh' }));
    expect(other).not.toHaveBeenCalled();
  });

  it('on() returns an unsubscribe function', () => {
    start();
    const fn = vi.fn();
    const off = handle.on('k', fn);
    off();
    pusher.emit(CH, msg('signal', { key: 'k' }));
    expect(fn).not.toHaveBeenCalled();
  });

  it('same id twice shows once', () => {
    start();
    const m = msg('toast', { content: 'a' });
    pusher.emit(CH, m);
    pusher.emit(CH, { ...m });
    expect($$('.fj-toast').length).toBe(1);
  });

  it('unknown v or type is ignored with console.warn', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    start();
    pusher.emit(CH, { v: 2, id: 'z1', type: 'toast', content: 'a' });
    pusher.emit(CH, { v: 1, id: 'z2', type: 'banner', content: 'a' });
    expect(warn).toHaveBeenCalledTimes(2);
    expect(root()).toBeUndefined();
  });

  it('render callback replaces built-in UI', () => {
    const render = vi.fn();
    start({ render });
    const m = msg('popup', { content: '<b>x</b><script>1</script>' });
    pusher.emit(CH, m);
    expect(render).toHaveBeenCalledTimes(1);
    const arg = render.mock.calls[0][0];
    expect(arg.type).toBe('popup');
    expect(arg.content).not.toContain('<script');
    expect(root()).toBeUndefined();
  });

  it('destroy removes host, unsubscribes, disconnects, clears timers', () => {
    vi.useFakeTimers();
    start();
    pusher.emit(CH, msg('toast', { content: 'a', options: { duration_ms: 5000 } }));
    expect(document.getElementById('flapjax-popups-host')).not.toBeNull();
    handle.destroy();
    expect(document.getElementById('flapjax-popups-host')).toBeNull();
    expect(pusher.unsubscribed).toEqual([CH]);
    expect(pusher.disconnected).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    handle.destroy(); // idempotent
  });

  it('init, destroy, init shows one popup', () => {
    const p = fakePusher();
    const first = init({ playerId: '42', pusher: p });
    first.destroy();
    const second = init({ playerId: '42', pusher: p });
    handle = second;
    p.emit(CH, msg('popup', { content: 'y' }));
    expect(document.querySelectorAll('#flapjax-popups-host').length).toBe(1);
    expect($$('[role="dialog"]').length).toBe(1);
  });

  it('init without window returns a no-op handle', () => {
    vi.stubGlobal('window', undefined);
    let h;
    try {
      h = init({ playerId: '42' });
      expect(typeof h.on('x', () => {})).toBe('function');
      expect(() => h.destroy()).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('page CSS does not reach the shadow root', () => {
    const style = document.createElement('style');
    style.textContent = '.fj-toast { display: none !important; }';
    document.head.appendChild(style);
    start();
    pusher.emit(CH, msg('toast', { content: 'a' }));
    const host = document.getElementById('flapjax-popups-host');
    expect(host.shadowRoot).not.toBeNull();
    expect(document.querySelector('.fj-toast')).toBeNull();
    expect(root().querySelector('style').textContent).toContain('--flapjax-');
    // jsdom does not scope getComputedStyle to shadow trees, so scoping is asserted structurally.
    expect(document.head.contains(root().querySelector('style'))).toBe(false);
  });

  it('uses custom channels when given', () => {
    start({ channels: ['presence-x', 'private-y'] });
    expect(pusher.subscribed).toEqual(['presence-x', 'private-y']);
  });
});
