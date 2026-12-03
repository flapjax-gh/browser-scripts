# Flapjax browser script

`@flapjax/browser-facts` (about 11 KB unminified, no dependencies) reads a few standard browser settings when a
player logs in. Your backend adds them to the login event it already sends to Flapjax. With them, Flapjax can tell
when a device is not what it claims to be, when a browser is driven by a bot, and which region a player behind a VPN
is really in.

The script is optional. Every check that needs it stays quiet until the facts arrive.

## What it reads

| Field sent | Read from | Example |
| --- | --- | --- |
| `browser_timezone` | `Intl.DateTimeFormat().resolvedOptions().timeZone` | `Europe/Stockholm` |
| `browser_languages` | `navigator.languages`, preferred first | `sv-SE,sv,en-US,en` |
| `screen_width`, `screen_height` | `screen.width`, `screen.height` (CSS pixels) | `390`, `844` |
| `pixel_ratio` | `window.devicePixelRatio` | `3` |
| `touch_points` | `navigator.maxTouchPoints` (0 = no touch screen) | `5` |
| `platform` | `navigator.platform` | `iPhone`, `MacIntel`, `Win32` |
| `graphics_renderer` | the WebGL renderer name, when the browser shares it | `Apple GPU` |
| `automation_flag` | `navigator.webdriver` (true when the browser says it is remote controlled) | `false` |
| `claimed_device_type` | what the browser claims to be: `mobile`, `tablet` or `desktop` | `mobile` |
| `claimed_brand`, `claimed_model` | the claimed device; Chromium browsers share the phone model on request | `Samsung`, `SM-S918B` |
| `claimed_os`, `claimed_os_version` | the claimed operating system | `Android`, `14` |
| `claimed_browser`, `claimed_browser_version` | the claimed browser | `Chrome`, `130.0.6723.58` |
| `headless_flag` | true when the browser reports itself as headless | `false` |

What the script never does:
- It never asks for a permission and never reads GPS or precise location. The time zone gives a rough region.
- It sets no cookies, uses no local storage and makes no network requests.
- It creates a WebGL context only to read the graphics renderer name. It draws nothing and reads no pixels.
- It does no audio or font probing.
- It creates no device ID. Keep sending your own `device_fingerprint` as today.

A browser that hides a setting simply leaves that field out.

Reading these settings can still need consent or another legal basis where you operate, even without cookies (in the
EU, ePrivacy Article 5(3) also covers reading information from a device). Check with your legal adviser.

## 1. Add it to your site

With a bundler:

```sh
npm install @flapjax/browser-facts
```

```js
import { collect, attach } from '@flapjax/browser-facts';

const facts = await collect();   // send them with your login request
```

The examples below use the script tag form, `FlapjaxBrowser.collect()` and `FlapjaxBrowser.attach()`. With the package, call the imported `collect` and `attach` the same way. TypeScript types are included.

Without a bundler, take `dist/flapjax-browser.js` from the package (readable, not minified, global `FlapjaxBrowser`). Host the file yourself, next to your other scripts, or load a pinned version from a package CDN, and load it on the login page:

```html
<script src="/js/flapjax-browser.js" defer></script>
```

It needs no configuration and no key. Pin the version you deploy and update it when Flapjax ships a new one.

## 2. Pass the facts to your backend with the login

Pick the way your login works.

**A form that posts to your server.** `attach` adds a hidden field named `flapjax_browser` that holds the facts as
JSON. It fills the field at once and updates it a moment later, when the phone model arrives.

```html
<form id="login-form" method="post" action="/login"> ... </form>
<script>
  document.addEventListener("DOMContentLoaded", function () {
    FlapjaxBrowser.attach(document.getElementById("login-form"));
  });
</script>
```

**A login sent with fetch or XHR.** `collect` returns a promise with the facts. It never rejects.

```js
const facts = await FlapjaxBrowser.collect();
await fetch("/login", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ username, password, flapjax_browser: facts })
});
```

`collect` waits at most one second for the phone model; change that with `collect({ timeoutMs: 500 })`. It reads the
browser once per page and reuses the result.

## 3. Add the facts to the login event you send to Flapjax

When the login succeeds, your backend sends a `gaming.session` start event as it does today. Add the facts to it as
top-level fields, next to the ones you already send:

```json
{
  "external_id": "sess-8812-start",
  "session_event_type": "start",
  "session_id": "sess-8812",
  "player": "player-1029",
  "origin": "your-brand",
  "ip_address": "203.0.113.24",
  "device_fingerprint": "your-own-device-id",
  "browser_user_agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) ...",
  "session_event_timestamp": "2026-11-08T14:03:11Z",

  "browser_timezone": "Europe/Stockholm",
  "browser_languages": "sv-SE,sv,en",
  "screen_width": 390,
  "screen_height": 844,
  "pixel_ratio": 3,
  "touch_points": 5,
  "platform": "iPhone",
  "graphics_renderer": "Apple GPU",
  "automation_flag": false,
  "claimed_device_type": "mobile",
  "claimed_brand": "Apple",
  "claimed_model": "iPhone",
  "claimed_os": "iOS",
  "claimed_os_version": "17.5",
  "claimed_browser": "Safari",
  "claimed_browser_version": "17.5",
  "headless_flag": false
}
```

Check the facts on your server before you pass them on. They come from the browser, so treat them as claims. Flapjax
compares them with each other and with what it already knows.
- Accept only the field names in the table above, and drop anything else.
- Keep the types: whole numbers for `screen_width`, `screen_height` and `touch_points`; a number for `pixel_ratio`;
  true or false for `automation_flag` and `headless_flag`; text for the rest.
- Cut text to these lengths:
  - 300 characters: `graphics_renderer`;
  - 200 characters: `browser_languages`;
  - 64 characters: `browser_timezone`, `platform`, `claimed_brand` and `claimed_model`;
  - 32 characters: the other claim fields;
  - 16 characters: `claimed_device_type`.
- Ignore a `flapjax_browser` value larger than 4 KB.
- Leave out a fact you could not read. Never send an empty or made-up value.

`server.py` in Flapjax's local test page applies exactly these rules in its `clean_facts` function.

Keep sending `browser_user_agent` (the browser's `User-Agent` header) as today. When the script is missing, Flapjax
falls back to it. Read it from the request header, never from the script: Flapjax compares the two.

## What Flapjax checks with the facts

| Check | What it looks for |
| --- | --- |
| Device consistency | A browser that claims to be a phone but has no touch screen, a desktop-sized screen or a desktop platform; software graphics (a virtual machine or an emulator) |
| Script against browser string | The script names an operating system or browser that your `browser_user_agent` does not mention, which points to edited facts |
| Automation | A browser that says it is remote controlled or headless |
| One device, many models | One of your device IDs claiming three or more different phone models in 30 days |
| True location behind a VPN | A browser time zone in one country while the IP is a VPN exit in another (needs your IP lookup) |

Each finding is one warning with a small weight in the multi-accounting score. None of them blocks a player.

## Test it

- **Browser strings:** `feeder-tests/igaming-v2/browser_script_unit.mjs` checks how sample strings are read, with no browser
  or test stack.
- **Locally:** `risk_layer_build/phase4/test_page/` is a test login page that loads this script. It sends what the
  browser shares to the risk test stack and shows what Flapjax recorded. See its README.
- **End to end:** `feeder-tests/igaming-v2/browser_script_e2e.sh` runs real browsers through that page. It checks that
  the facts reach the session record and the device's row, and that a normal browser gets no warning. It also checks
  that remote-controlled, headless and fake-phone browsers do.

## Changes

- **1.0.1 (2026-11-08):** iPads that describe themselves as a Mac are reported as iPads. Android WebView keeps the
  phone model. More phone brands; `CPH` models get no brand, because OPPO and OnePlus share that prefix. Windows
  versions read 10 or 11, and version numbers browsers freeze in their string are left out. A setting the browser does
  not give is left out instead of filled with a default.
- **1.0.0 (2026-11-08):** first release. Nine browser settings, the claimed device, the claimed operating system and
  browser, and the headless flag.
