import Pusher from 'pusher-js';
import { createRenderer, sanitizeHTML } from './render.js';

const EVENT = 'flapjax.message';
const VERSION = 1;
const TYPES = ['toast', 'popup', 'popover', 'signal'];
const SEEN_MAX = 200;

// The package version, for support questions ("which script do you run?").
export const version = __VERSION__;

const noop = () => {};

function noopHandle() {
  return { on: () => noop, destroy: noop };
}

// Make the message safe for any renderer, including a client's own: the HTML
// content of a toast, pop-up or popover is sanitized.
function normalize(raw) {
  const m = { ...raw };
  if (raw.options && typeof raw.options === 'object') m.options = { ...raw.options };
  if ((m.type === 'toast' || m.type === 'popup' || m.type === 'popover') && m.content) m.content = sanitizeHTML(m.content);
  return m;
}

// Client callbacks must never break message handling or pusher-js dispatch.
function guard(name, fn, ...args) {
  if (typeof fn !== 'function') return;
  try {
    fn(...args);
  } catch (e) {
    console.error(`[flapjax-popups] ${name} threw`, e);
  }
}

export function init(opts = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return noopHandle();

  const { key, cluster, playerId, authEndpoint, authHeaders, playerToken, channels, render, onSignal, onAction } = opts;
  let channelNames;
  if (Array.isArray(channels) && channels.length) {
    channelNames = channels;
  } else if (typeof playerId === 'string' ? playerId.trim() !== '' : typeof playerId === 'number') {
    channelNames = [`private-player-${playerId}`];
  } else {
    console.warn('[flapjax-popups] playerId is missing or blank; not connecting');
    return noopHandle();
  }

  const pusher = opts.pusher || new Pusher(key, {
    cluster,
    channelAuthorization: playerToken === undefined || playerToken === null
      ? { endpoint: authEndpoint, headers: authHeaders || {} }
      : {
          endpoint: authEndpoint,
          headers: authHeaders || {},
          // Sent as the player_token form field with every auth request. A function is
          // called each time, so a refreshed token is used after a reconnect.
          paramsProvider: () => {
            let token = playerToken;
            if (typeof playerToken === 'function') {
              try { token = playerToken(); } catch (e) { console.error('[flapjax-popups] playerToken threw', e); token = ''; }
            }
            return { player_token: token == null ? '' : String(token) };
          },
        },
  });

  const renderer = render ? null : createRenderer({ onAction: (a, m) => guard('onAction', onAction, a, m) });
  const listeners = new Map(); // signal key -> Set<fn>
  const seen = [];
  const bound = [];
  let destroyed = false;

  function handle(data) {
    if (destroyed) return;
    let raw = data;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch (e) { raw = null; }
    }
    if (!raw || typeof raw !== 'object' || raw.v !== VERSION || !TYPES.includes(raw.type)) {
      console.warn('[flapjax-popups] ignoring message with unknown version or type', raw && raw.v, raw && raw.type);
      return;
    }
    if (raw.id) {
      if (seen.includes(raw.id)) return;
      seen.push(raw.id);
      if (seen.length > SEEN_MAX) seen.shift();
    }
    const message = normalize(raw);
    if (message.type === 'signal') {
      const values = message.values || {};
      guard('onSignal', onSignal, message.key, values, message);
      const set = listeners.get(message.key);
      if (set) Array.from(set).forEach((fn) => guard('signal listener', fn, values, message));
      return;
    }
    if (render) guard('render', render, message);
    else renderer.show(message);
  }

  channelNames.forEach((name) => {
    const ch = pusher.subscribe(name);
    ch.bind(EVENT, handle);
    bound.push({ name, ch });
  });

  return {
    on(signalKey, fn) {
      if (!listeners.has(signalKey)) listeners.set(signalKey, new Set());
      listeners.get(signalKey).add(fn);
      return () => listeners.get(signalKey) && listeners.get(signalKey).delete(fn);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      bound.forEach(({ name, ch }) => {
        try { ch.unbind(EVENT, handle); } catch (e) { /* ignore */ }
        pusher.unsubscribe(name);
      });
      pusher.disconnect();
      listeners.clear();
      if (renderer) renderer.destroy();
    },
  };
}
