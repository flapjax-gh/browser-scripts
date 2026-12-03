import DOMPurify from 'dompurify';
import { CSS } from './styles.js';

export const DEFAULT_DURATION_MS = 8000;
// Matches the fade-out in styles.js; a closed message stays this long, fading, then is removed.
export const FADE_MS = 160;
const MAX_TIMER_MS = 2147483647; // setTimeout overflows (fires at once) above this
const HOST_ID = 'flapjax-popups-host';
const HOST_STYLE = [
  'all: initial', 'display: block', 'position: fixed', 'top: 0', 'left: 0',
  'width: 0', 'height: 0', 'overflow: visible', 'transform: none', 'filter: none',
  'contain: none',
  // A fixed element is its own stacking layer: without a z-index here the page's
  // sticky header (any z-index above 0) paints over every message inside.
  'z-index: var(--flapjax-z, 2147483000)',
].map((d) => `${d} !important`).join('; ');

const POSITIONS = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'];
const DEFAULT_POSITION = 'top-right';
const SIZES = ['small', 'large']; // medium is the base style
// A popover's side of its element. Below is the default; with no room on the asked side it
// flips to the opposite one when that has room.
const SIDES = ['bottom', 'top', 'left', 'right'];
const OPPOSITE = { bottom: 'top', top: 'bottom', left: 'right', right: 'left' };
const GAP = 8;

function sizeClass(options) {
  return SIZES.includes(options.size) ? ` fj-${options.size}` : '';
}

export function sanitizeHTML(html) {
  return DOMPurify.sanitize(String(html == null ? '' : html));
}

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null && text !== '') e.textContent = String(text);
  return e;
}

// The one content element shared by toast, pop-up and popover. Content is HTML and
// this is the only HTML sink; it is always sanitized.
function contentEl(html) {
  const c = el('div', 'fj-content');
  c.innerHTML = sanitizeHTML(html);
  // A link to another website opens in a new tab, so a message never takes the player away
  // from the page. Links within the site behave as on any page. (The sanitizer drops any
  // target the content carried, so this is the only place a target is set.)
  c.querySelectorAll('a[href]').forEach((a) => {
    let external = false;
    try { external = new URL(a.getAttribute('href'), window.location.href).origin !== window.location.origin; } catch (e) { external = false; }
    if (external) {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    }
  });
  return c;
}

// A top-level element with its own fixed width decides the message's width; S/M/L is only the default.
// Buttons are the client's own HTML: clicking any element marked data-flapjax-action closes the
// message, and a non-empty value is passed to onAction. Plain <a href> links work as on any page.
function appendContent(parent, html, item, onAction, message) {
  const content = contentEl(html);
  parent.appendChild(content);
  if (Array.from(content.children).some((child) => /\d(px|em|rem|vw)$/.test(child.style.width))) parent.classList.add('fj-fit');
  // Content that is one element with its own background is the whole card: the message box
  // drops its own background, border and padding so the client's design is not boxed in white.
  // The close button takes that element's text color so it stays visible on it.
  const only = content.children.length === 1 ? content.children[0] : null;
  if (only && (only.style.background || only.style.backgroundColor || only.style.backgroundImage)) {
    parent.classList.add('fj-bare');
    if (only.style.color) parent.style.setProperty('--fj-close-color', only.style.color);
  }
  content.addEventListener('click', (ev) => {
    const target = ev.target && ev.target.closest ? ev.target.closest('[data-flapjax-action]') : null;
    if (!target || !content.contains(target)) return;
    const action = target.getAttribute('data-flapjax-action');
    try {
      if (action) onAction(action, message);
    } finally {
      item.close();
    }
  });
}

function findAnchor(name) {
  if (typeof name !== 'string' || name === '') return null;
  const all = document.querySelectorAll('[data-flapjax-anchor]');
  for (let i = 0; i < all.length; i++) {
    if (all[i].getAttribute('data-flapjax-anchor') === name) return all[i];
  }
  return null;
}

// createRenderer builds the built-in UI. All of it lives in one shadow root.
export function createRenderer({ onAction }) {
  let host = null;
  let shadow = null;
  let stacks = {}; // position -> its toast stack, created on first use
  const timers = new Set();
  const pending = []; // messages that arrived before document.body existed
  let waiting = false;
  const items = []; // { node, close, dismissible, escape, anchor?, side? }
  let listening = false;

  function onKey(ev) {
    if (ev.key !== 'Escape') return;
    for (let i = items.length - 1; i >= 0; i--) {
      if (!items[i].escape) continue;
      if (items[i].dismissible) items[i].close();
      return; // only the topmost pop-up/popover closes
    }
  }
  // Places every open popover. Popovers on the same element and side stack outward from it
  // in the order they arrived (the newest furthest away), so none hides another.
  function reposition() {
    const used = new Map(); // element -> px already taken on each side
    items.slice().forEach((it) => {
      if (!it.anchor) return;
      if (!it.anchor.isConnected) { it.close(); return; }
      if (!used.has(it.anchor)) used.set(it.anchor, { bottom: 0, top: 0, left: 0, right: 0 });
      placePopover(it, used.get(it.anchor));
    });
  }
  function placePopover(item, taken) {
    const node = item.node;
    const r = item.anchor.getBoundingClientRect();
    const w = node.offsetWidth || 300;
    const h = node.offsetHeight || 80;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const room = { bottom: vh - r.bottom, top: r.top, right: vw - r.right, left: r.left };
    const need = (s) => taken[s] + (s === 'bottom' || s === 'top' ? h : w) + GAP * 2;
    let side = SIDES.includes(item.side) ? item.side : 'bottom';
    if (room[side] < need(side) && room[OPPOSITE[side]] >= need(OPPOSITE[side])) side = OPPOSITE[side];
    const clampX = (x) => Math.max(GAP, Math.min(x, vw - w - GAP));
    const clampY = (y) => Math.max(GAP, Math.min(y, vh - h - GAP));
    let top;
    let left;
    if (side === 'bottom') { top = r.bottom + GAP + taken.bottom; left = clampX(r.left); }
    else if (side === 'top') { top = r.top - GAP - taken.top - h; left = clampX(r.left); }
    else if (side === 'right') { left = r.right + GAP + taken.right; top = clampY(r.top); }
    else { left = r.left - GAP - taken.left - w; top = clampY(r.top); }
    taken[side] += (side === 'bottom' || side === 'top' ? h : w) + GAP;
    node.setAttribute('data-side', side);
    node.style.top = `${top}px`;
    node.style.left = `${left}px`;
  }

  function ensureHost() {
    if (host) {
      // The page may have replaced <body> (SPA hydration, innerHTML); re-attach.
      if (!host.isConnected) document.body.appendChild(host);
      return;
    }
    // A custom element name keeps page rules like `div {...}` off the host, and the
    // inline !important reset beats any page rule. Page CSS cannot reach the shadow tree.
    host = document.createElement('flapjax-popups');
    host.id = HOST_ID;
    host.setAttribute('style', HOST_STYLE);
    shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    shadow.appendChild(style);
    const wrapper = el('div', 'fj-root');
    shadow.appendChild(wrapper);
    document.body.appendChild(host);
    if (!listening) {
      document.addEventListener('keydown', onKey);
      window.addEventListener('resize', reposition);
      window.addEventListener('scroll', reposition, true);
      listening = true;
    }
  }

  function stackFor(position) {
    const name = POSITIONS.includes(position) ? position : DEFAULT_POSITION;
    if (!stacks[name]) {
      stacks[name] = el('div', `fj-toasts fj-${name}`);
      stacks[name].setAttribute('aria-live', 'polite');
      wrapper().appendChild(stacks[name]);
    }
    return stacks[name];
  }

  function wrapper() {
    return shadow.querySelector('.fj-root');
  }

  function track(item) {
    items.push(item);
    return item;
  }
  // The node leaves the open list at once (Escape, timers and repositioning ignore it) and is
  // removed once its fade-out ends. With reduced motion there is no fade, so it goes at once.
  function fadeOut(node) {
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { node.remove(); return; }
    node.classList.add('fj-leaving');
    const t = setTimeout(() => { timers.delete(t); node.remove(); }, FADE_MS);
    timers.add(t);
  }
  function closeItem(item) {
    const i = items.indexOf(item);
    if (i === -1) return;
    items.splice(i, 1);
    if (item.timer) { clearTimeout(item.timer); timers.delete(item.timer); }
    fadeOut(item.node);
    if (item.anchor) reposition(); // the popovers stacked after it move up into its place
    if (item.restoreFocus && item.restoreFocus.isConnected) {
      try { item.restoreFocus.focus(); } catch (e) { /* ignore */ }
    }
  }

  function closeButton(item) {
    const b = el('button', 'fj-close', '×');
    b.type = 'button';
    b.setAttribute('aria-label', 'Close');
    b.addEventListener('click', () => item.close());
    return b;
  }

  function showToast(message, asPopoverFallback) {
    const o = message.options || {};
    const node = el('div', `fj-toast${sizeClass(o)}`);
    node.setAttribute('role', 'status');
    const item = track({ node, dismissible: true, escape: false });
    item.close = () => closeItem(item);

    if (message.content) appendContent(node, message.content, item, onAction, message);
    node.appendChild(closeButton(item));
    stackFor(o.position).appendChild(node);

    let ms = o.duration_ms;
    if (typeof ms !== 'number' || !isFinite(ms) || ms < 0) ms = DEFAULT_DURATION_MS;
    ms = Math.min(ms, MAX_TIMER_MS);
    if (ms > 0) {
      item.timer = setTimeout(() => item.close(), ms);
      timers.add(item.timer);
    }
  }

  function showPopover(message, anchor) {
    const node = el('div', `fj-popover${sizeClass(message.options || {})}`);
    node.setAttribute('role', 'dialog');
    node.setAttribute('aria-modal', 'false');
    const item = track({ node, dismissible: true, escape: true, anchor, side: (message.options || {}).side });
    item.close = () => closeItem(item);
    if (message.content) appendContent(node, message.content, item, onAction, message);
    node.appendChild(closeButton(item));
    node.style.position = 'fixed';
    wrapper().appendChild(node);
    reposition();

    // Unlike a toast, a popover with no duration_ms stays until closed (as before it had one).
    let ms = (message.options || {}).duration_ms;
    if (typeof ms !== 'number' || !isFinite(ms) || ms < 0) ms = 0;
    ms = Math.min(ms, MAX_TIMER_MS);
    if (ms > 0) {
      item.timer = setTimeout(() => item.close(), ms);
      timers.add(item.timer);
    }
  }

  function showPopup(message) {
    const o = message.options || {};
    const overlay = el('div', 'fj-overlay');
    const dialog = el('div', `fj-dialog${sizeClass(o)}`);
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', 'Message');
    dialog.tabIndex = -1;
    // A pop-up can always be closed: the close button, Escape, or a click outside it.
    const item = track({ node: overlay, dismissible: true, escape: true, restoreFocus: document.activeElement });
    item.close = () => closeItem(item);

    if (message.content) appendContent(dialog, message.content, item, onAction, message);
    dialog.appendChild(closeButton(item));
    overlay.addEventListener('mousedown', (ev) => { if (ev.target === overlay) item.close(); });
    overlay.appendChild(dialog);
    wrapper().appendChild(overlay);
    dialog.focus();
  }

  function flushPending() {
    waiting = false;
    document.removeEventListener('DOMContentLoaded', flushPending);
    pending.splice(0).forEach(show);
  }

  function show(message) {
    if (!document.body) {
      pending.push(message);
      if (!waiting) {
        waiting = true;
        document.addEventListener('DOMContentLoaded', flushPending);
      }
      return;
    }
    ensureHost();
    if (message.type === 'popup') return showPopup(message);
    if (message.type === 'popover') {
      const anchor = findAnchor(message.options && message.options.anchor);
      if (anchor) return showPopover(message, anchor);
    }
    return showToast(message);
  }

  function destroy() {
    pending.length = 0;
    document.removeEventListener('DOMContentLoaded', flushPending);
    waiting = false;
    timers.forEach((t) => clearTimeout(t));
    timers.clear();
    items.length = 0;
    if (listening) {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
      listening = false;
    }
    if (host) host.remove();
    host = shadow = null;
    stacks = {};
  }

  return { show, destroy };
}
