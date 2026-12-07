# Flapjax browser scripts

The scripts a client runs on its own website.

| Package | What it does | Script tag file | Global |
| --- | --- | --- | --- |
| [`@flapjax/in-app-messages`](packages/in-app-messages) | Shows in-app messages (toasts, pop-ups, popovers) and delivers in-app events | `dist/flapjax-popups.js` | `FlapjaxPopups` |
| [`@flapjax/browser-facts`](packages/browser-facts) | Reads browser settings for the risk checks, to send with the login event | `dist/flapjax-browser.js` | `FlapjaxBrowser` |

Each package ships three builds: an ES module, a CommonJS module, and one file for a `<script>` tag.

## Work on it

```sh
npm install
npm run check    # build, tests, type check, then packs both packages and loads them in an empty project
```

## Release

1. Set the new version in the package's `package.json`. For browser facts also update `VERSION` and the header comment in `src/core.js` (the build stops when they differ).
2. `npm run check`.
3. Merge to `main`, then push a tag named `<package folder>-v<version>`, for example `in-app-messages-v1.1.0`.
4. The release workflow builds, tests and publishes that package to npm.

The workflow publishes without a stored npm token: each package on npmjs.com lists this repository and `release.yml` as its trusted publisher (package Settings, Trusted publishing).

Published versions are permanent: clients pin them. Never republish a version; release a new one.

## Rules for these scripts

- They run on clients' logged-in pages. No analytics, no cookies, no storage, no network calls other than the ones each README lists.
- Message HTML is sanitized in one place (`sanitizeHTML` in `packages/in-app-messages/src/render.js`). Keep it the only HTML sink.
- The browser facts script file stays readable (not minified), so a client's security team can review it.
