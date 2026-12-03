# Flapjax in-app messages

Your Flapjax sequences send toasts, pop-ups, popovers and silent signals; this script shows them on your website. The Pusher auth endpoint (below) can be Flapjax's own, or one your team builds.

It makes no network calls except to Pusher and your auth endpoint, and does no analytics.

## Install

With a bundler (React, Vue, Next, Vite and others):

```sh
npm install @flapjax/in-app-messages
```

```js
import { init } from '@flapjax/in-app-messages';

const messages = init({
  key: 'YOUR_PUSHER_KEY',
  cluster: 'us2',
  playerId: 'player-123',            // the player's external id
  authEndpoint: '/pusher/auth',      // your backend, or the Flapjax sign-in address
});
```

`pusher-js` and `dompurify` are installed as dependencies. A site that already uses `pusher-js` 8 keeps one copy. TypeScript types are included.

Without a bundler, use the single file `dist/flapjax-popups.js` from the package (everything bundled, global `FlapjaxPopups`). Copy it to your own site, or load a pinned version from a package CDN:

```html
<script src="https://cdn.jsdelivr.net/npm/@flapjax/in-app-messages@1.1.0/dist/flapjax-popups.js"></script>
```

Always pin the full version. `version` (module) and `FlapjaxPopups.version` (script) say which one is running.

## Script tag

```html
<script src="/static/flapjax-popups.js"></script>
<script>
  const popups = FlapjaxPopups.init({
    key: 'YOUR_PUSHER_KEY',
    cluster: 'eu',
    playerId: 'player-123',            // the player's external id
    authEndpoint: '/pusher/auth',      // your backend
    onAction: (action, message) => { /* see "Buttons" */ },
  });
</script>
```

`init` returns `{ on(signalKey, fn), destroy() }`. Calling it with no `window` (server-side rendering) returns a harmless no-op handle.

Options: `key`, `cluster`, `playerId` (required unless `channels` is given; missing or blank logs a warning and returns a no-op handle), `authEndpoint`, `playerToken` (string, or a function returning one; sent as the `player_token` form field with every auth request, for the Flapjax sign-in address; a function is read again on each request, so a refreshed token is used after a reconnect), `authHeaders` (object of extra headers sent with the auth request, for sites that use a bearer token instead of cookies, e.g. `{ Authorization: 'Bearer ' + token }`), `channels` (replaces the default `["private-player-<playerId>"]`), `render`, `onSignal`, `onAction`, `pusher` (inject your own client, mainly for tests).

## React

```jsx
import { init } from '@flapjax/in-app-messages';

useEffect(() => {
  const popups = init({ key, cluster, playerId, authEndpoint: '/pusher/auth' });
  return () => popups.destroy();   // required: StrictMode runs effects twice
}, [playerId]);
```

## Vue

```js
import { init } from '@flapjax/in-app-messages';

let popups;
onMounted(() => {
  popups = init({ key, cluster, playerId, authEndpoint: '/pusher/auth' });
});
onBeforeUnmount(() => popups && popups.destroy());
```

## Auth endpoint: let Flapjax sign

Flapjax can sign players' channels, so the client builds no endpoint. On the Pusher connection in Flapjax (Settings → Applications) fill in one or both, then copy the **Player channel sign-in address** from the saved connection and use it as `authEndpoint`:

- **Website addresses**: Flapjax signs requests coming from those websites. No backend work. It checks the website, not the player: anyone on the website can ask for any player id. Fine for general offers, not for personal messages.
- **Player token signing key** (32+ characters): Flapjax signs only with a valid player token. The client's backend signs a JWT at login (HS256 with that key, `sub` = the player's external id, `exp` at most 24 hours ahead) and the page passes it as `playerToken`.

```js
FlapjaxPopups.init({
  key, cluster, playerId,
  authEndpoint: 'https://<flapjax listener>/in-app/auth/<workspace>/<connection>',
  playerToken: () => currentPlayerToken,   // only when a signing key is saved
});
```

With neither filled in Flapjax signs nothing. It signs `private-player-<id>` channels only; custom `channels` need the client's own endpoint. A refusal is a 403 (or 400) with `{"error": "<reason>"}`: `not_set_up`, `origin_not_allowed`, `token_missing`, `token_invalid`, `player_mismatch`, `bad_request`.

## Auth endpoint: your own (backend work)

Channels are private: `private-player-<id>`. Pusher-js POSTs `socket_id` and `channel_name` to `authEndpoint`. Your backend must verify the logged-in player owns that exact channel (the id in `channel_name` equals the session's player) and only then return the signed auth from the Pusher server SDK. If you skip this check, any player can read any other player's messages. Return 403 otherwise.

Derive the player from the session, never from the request body. Example (Node/Express with the `pusher` server SDK):

```js
app.post('/pusher/auth', requireLogin, (req, res) => {
  const { socket_id, channel_name } = req.body;
  const playerId = req.session.playerId;              // from the session, not the request
  if (channel_name !== `private-player-${playerId}`) {
    return res.status(403).end();
  }
  res.json(pusher.authorizeChannel(socket_id, channel_name));
});
```

Custom `channels` need the same ownership check on your backend for every channel name you allow.

Logout: call `destroy()` before the next player logs in on the same page, so the old player's connection and subscription are gone. After `destroy()` a late event is ignored.

## What it shows

Toasts, pop-ups and popovers have one text field, `content`, which is HTML for all three. There is no title. The script sanitizes it with DOMPurify (scripts, event handlers and `javascript:` URLs are removed) before showing it.

```json
{ "v": 1, "id": "m1", "type": "toast", "content": "<p>Your <b>50 free spins</b> are live.</p>", "options": { "duration_ms": 5000 } }
```

| Type | Shows | Options |
| --- | --- | --- |
| toast | `content`, stacked top right with a close button. | `duration_ms`: absent = 8000, `0` = stays until closed. |
| popup | `content` in a modal dialog (`role="dialog"`, `aria-modal`, `aria-label="Message"`), takes focus. Always closes with the close button, Escape or a click outside. | |
| popover | `content` attached to the element with the matching `data-flapjax-anchor`; falls back to a toast if none is found. | `anchor` |
| signal | Nothing. Calls `onSignal` and `on(key)` listeners. | |

`content` is plain HTML, shown inside one `<div class="fj-content">`. Put links in it as normal `<a href>` markup; DOMPurify drops unsafe schemes. Duplicate message ids (last 200) show once; unknown `v` or `type` is ignored with a `console.warn`.

## Anchors

```html
<button data-flapjax-anchor="deposit">Deposit</button>
```

A popover sent with anchor `deposit` appears under this element and follows it on scroll and resize.

## Buttons

There are no built-in buttons. Write them in the HTML. Any element with `data-flapjax-action` closes the message when clicked, and a non-empty value is passed to `onAction`. The `fj-buttons` row (bottom right) and `fj-btn` style are there if you want them:

```html
<p>Your bonus is ready.</p>
<div class="fj-buttons">
  <button class="fj-btn" data-flapjax-action="">Later</button>
  <button class="fj-btn" data-flapjax-action="open_deposit">Deposit</button>
</div>
```

## Actions and signals

```js
FlapjaxPopups.init({
  /* ... */
  onAction: (action, message) => { if (action === 'open_deposit') openDepositModal(); },
  onSignal: (key, values, message) => {},
});
popups.on('refresh_balance', (values) => refreshBalance());   // returns an unsubscribe function
```

## Custom rendering

Pass `render: (message) => {...}` to replace the built-in UI. You get the message with `content` already sanitized (toast, pop-up and popover). Signals do not go through `render`.

## Branding

All UI lives in a shadow root, so page CSS cannot break it. Set these on `:root` (or any ancestor of `<body>`) to brand it:

```css
:root {
  --flapjax-bg: #111; --flapjax-fg: #fff;
  --flapjax-accent: #f5a623; --flapjax-accent-fg: #000;
  --flapjax-border: #333; --flapjax-radius: 12px;
  --flapjax-font: "Inter", sans-serif; --flapjax-z: 2147483000;
  --flapjax-shadow: 0 8px 28px rgba(0,0,0,.4);
}
```
