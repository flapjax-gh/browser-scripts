/*!
 * Flapjax browser script 1.1.0 (2026-12-03)
 *
 * Reads a few standard browser settings for the Flapjax risk checks: time zone, languages, screen, touch support,
 * platform, graphics renderer, whether the browser says it is driven by automation, and what device the browser
 * claims to be. It asks for no permission and reads no GPS or precise location; the time zone gives a rough region.
 * It sets no cookies, uses no storage and makes no network requests. It creates a WebGL context only to read the
 * graphics renderer name: it draws nothing and reads no pixels. It does no audio or font probing.
 *
 * Your site hands the result to your own backend, which adds it to the login event it already sends to Flapjax
 * (gaming.session, session_event_type "start"). See README.md.
 *
 *   <script src="/js/flapjax-browser.js" defer></script>
 *
 *   // A form login: adds a hidden field "flapjax_browser" (JSON) to the form. Wait for DOMContentLoaded: a deferred
 *   // script has not run yet when an inline script does.
 *   document.addEventListener("DOMContentLoaded", function () {
 *     FlapjaxBrowser.attach(document.getElementById("login-form"));
 *   });
 *
 *   // A fetch / XHR login: send the facts with the login request.
 *   FlapjaxBrowser.collect().then(function (facts) { ...send facts with the login... });
 */
// root is the page's window, or an empty object where there is none (server-side rendering).
export function create(root) {
  "use strict";

  var VERSION = "1.1.0";
  var FIELD = "flapjax_browser";
  // the longest value this script sends per text field (longer values are cut)
  var LIMITS = {
    browser_timezone: 64, browser_languages: 200, platform: 64, graphics_renderer: 300,
    claimed_device_type: 16, claimed_brand: 64, claimed_model: 64, claimed_os: 32, claimed_os_version: 32,
    claimed_browser: 32, claimed_browser_version: 32
  };
  // device brands by model name, for phones whose model the browser shares. CPH models are left out on purpose: OPPO
  // and OnePlus both use that prefix, and a blank brand is better than a wrong one.
  var BRANDS = [
    [/^SM-|^GT-|Galaxy/i, "Samsung"], [/^Pixel/i, "Google"], [/^moto|^XT\d/i, "Motorola"],
    [/^Redmi|^Mi |^MI |^POCO|^M\d{4}|^2\d{4}[0-9A-Z]{4,}$/i, "Xiaomi"], [/^OPPO/i, "OPPO"], [/^RMX/i, "realme"],
    [/^ONEPLUS|^OnePlus|^IN20|^KB20|^LE21|^NE22/i, "OnePlus"], [/^V\d{4}|^vivo/i, "vivo"], [/^Nokia|^TA-/i, "Nokia"],
    [/^HUAWEI|^ELE-|^VOG-|^ANA-/i, "Huawei"], [/^LM-|^LG/i, "LG"], [/^XQ-|^SO-|Xperia/i, "Sony"],
    [/^TECNO/i, "Tecno"], [/^Infinix/i, "Infinix"]
  ];
  // browser name and version from the browser string, first match wins
  var BROWSERS = [
    [/EdgA?\/([\d.]+)|EdgiOS\/([\d.]+)/, "Edge"], [/OPR\/([\d.]+)|Opera\/([\d.]+)/, "Opera"],
    [/SamsungBrowser\/([\d.]+)/, "Samsung Internet"], [/Firefox\/([\d.]+)|FxiOS\/([\d.]+)/, "Firefox"],
    [/CriOS\/([\d.]+)|(?:Headless)?Chrome\/([\d.]+)/, "Chrome"], [/Version\/([\d.]+).*Safari\//, "Safari"]
  ];

  var cached = null, snapshot = null;

  function nav() { return root.navigator || {}; }

  function text(key, value) {
    var s = value === null || value === undefined ? "" : String(value).replace(/\s+/g, " ").replace(/^ | $/g, "");
    return s.slice(0, LIMITS[key] || 64);
  }

  function whole(value) {
    var n = Number(value);
    return isFinite(n) ? Math.round(n) : null;
  }

  function timeZone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { return ""; }
  }

  function languages() {
    var n = nav();
    var list = n.languages && n.languages.length ? n.languages : [n.language || ""];
    return Array.prototype.join.call(list, ",");
  }

  function renderer() {
    try {
      var canvas = root.document.createElement("canvas");
      var gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
      if (!gl) return "";
      var value = "";
      // Firefox reports the renderer through RENDERER and warns about the debug extension
      var ext = /Firefox\//.test(nav().userAgent || "") ? null : gl.getExtension("WEBGL_debug_renderer_info");
      value = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      var lose = gl.getExtension("WEBGL_lose_context");
      if (lose) lose.loseContext();
      return value ? String(value) : "";
    } catch (e) {
      return "";
    }
  }

  function brandOf(model) {
    for (var i = 0; i < BRANDS.length; i++) if (BRANDS[i][0].test(model)) return BRANDS[i][1];
    return "";
  }

  // what the browser string says the device is
  function claimsFromString(ua) {
    var c = {
      claimed_device_type: "desktop", claimed_brand: "", claimed_model: "", claimed_os: "", claimed_os_version: "",
      claimed_browser: "", claimed_browser_version: "", headless_flag: /HeadlessChrome|PhantomJS/.test(ua)
    };
    var m;
    if (/iPad/.test(ua)) {
      c.claimed_device_type = "tablet"; c.claimed_brand = "Apple"; c.claimed_model = "iPad"; c.claimed_os = "iPadOS";
    } else if (/iPhone|iPod/.test(ua)) {
      c.claimed_device_type = "mobile"; c.claimed_brand = "Apple"; c.claimed_model = /iPod/.test(ua) ? "iPod" : "iPhone"; c.claimed_os = "iOS";
    } else if (/Android/.test(ua)) {
      c.claimed_device_type = /Mobile/.test(ua) ? "mobile" : "tablet"; c.claimed_os = "Android";
      m = ua.match(/Android [\d.]+; ([^;)]+?)(?: Build\/[^;)]*)?(?:; wv)?\)/);
      // Chrome's reduced string says "Android 10; K": no model in it, so the model is left to userAgentData
      if (m && m[1] !== "K") { c.claimed_model = m[1].replace(/^\s+|\s+$/g, "").replace(/^SAMSUNG\s+/i, ""); c.claimed_brand = brandOf(c.claimed_model); }
    } else if (/Windows Phone/.test(ua)) {
      c.claimed_device_type = "mobile"; c.claimed_os = "Windows Phone";
    } else if (/Windows/.test(ua)) {
      c.claimed_os = "Windows";
    } else if (/CrOS/.test(ua)) {
      c.claimed_os = "ChromeOS";
    } else if (/Macintosh|Mac OS X/.test(ua)) {
      c.claimed_os = "macOS"; c.claimed_brand = "Apple"; c.claimed_model = "Mac";
    } else if (/Linux|X11/.test(ua)) {
      c.claimed_os = "Linux";
    }
    if (c.claimed_device_type === "desktop" && /Tablet/.test(ua)) c.claimed_device_type = "tablet";
    else if (c.claimed_device_type === "desktop" && /Mobi/.test(ua)) c.claimed_device_type = "mobile";
    if ((m = ua.match(/OS (\d+)[_.](\d+)(?:[_.](\d+))? like Mac OS X/))) c.claimed_os_version = m[1] + "." + m[2] + (m[3] ? "." + m[3] : "");
    // browsers freeze these in the string, so they say nothing: Android 10 with "K", Windows NT 10.0, Mac OS X 10.15
    else if ((m = ua.match(/Android ([\d.]+)(; K\))?/))) { if (!m[2]) c.claimed_os_version = m[1]; }
    else if ((m = ua.match(/Windows NT ([\d.]+)/))) { if (m[1] !== "10.0") c.claimed_os_version = m[1]; }
    else if ((m = ua.match(/Mac OS X (\d+)[_.](\d+)(?:[_.](\d+))?/))) { if (!(m[1] === "10" && m[2] === "15")) c.claimed_os_version = m[1] + "." + m[2] + (m[3] ? "." + m[3] : ""); }
    for (var i = 0; i < BROWSERS.length; i++) {
      if ((m = ua.match(BROWSERS[i][0]))) { c.claimed_browser = BROWSERS[i][1]; c.claimed_browser_version = m[1] || m[2] || ""; break; }
    }
    return c;
  }

  // the facts that need no waiting
  function base() {
    var n = nav(), s = root.screen || {};
    var facts = {
      browser_timezone: timeZone(),
      browser_languages: languages(),
      screen_width: whole(s.width),
      screen_height: whole(s.height),
      pixel_ratio: Number(root.devicePixelRatio) > 0 ? Math.round(Number(root.devicePixelRatio) * 1000) / 1000 : null,
      touch_points: typeof n.maxTouchPoints === "number" ? whole(n.maxTouchPoints) : null,
      platform: n.platform || "",
      graphics_renderer: renderer(),
      automation_flag: typeof n.webdriver === "boolean" ? n.webdriver : null
    };
    var ua = n.userAgent || "";
    var claims = claimsFromString(ua);
    // no browser string: nothing is claimed
    if (!ua) { claims.claimed_device_type = ""; claims.headless_flag = null; }
    // iPad browsers describe themselves as a Mac by default, and a Mac has no touch screen
    if (claims.claimed_os === "macOS" && n.platform === "MacIntel" && n.maxTouchPoints > 1) {
      claims.claimed_device_type = "tablet"; claims.claimed_model = "iPad"; claims.claimed_os = "iPadOS"; claims.claimed_os_version = "";
    }
    var uad = n.userAgentData;
    if (uad) {
      if (uad.mobile === true && claims.claimed_device_type === "desktop") claims.claimed_device_type = "mobile";
      if (uad.brands && uad.brands.some && uad.brands.some(function (b) { return /Headless/i.test(b.brand); })) claims.headless_flag = true;
    }
    for (var k in claims) if (Object.prototype.hasOwnProperty.call(claims, k)) facts[k] = claims[k];
    return facts;
  }

  // drops empty values and cuts long text: Flapjax treats a missing fact as "not sent"
  function clean(facts) {
    var out = {};
    for (var k in facts) {
      if (!Object.prototype.hasOwnProperty.call(facts, k)) continue;
      var v = facts[k];
      if (v === null || v === undefined) continue;
      if (typeof v === "string") { v = text(k, v); if (v === "") continue; }
      out[k] = v;
    }
    return out;
  }

  // Chromium numbers Windows releases its own way: 13 and up is Windows 11, 1 to 12 is Windows 10
  function osVersionOf(os, version) {
    if (os !== "Windows") return version;
    var major = parseInt(version, 10);
    return major >= 13 ? "11" : major >= 1 ? "10" : "";
  }

  // Chromium browsers share the phone model and OS version only on request (no prompt)
  function withModel(facts, timeoutMs) {
    var uad = nav().userAgentData;
    if (!uad || !uad.getHighEntropyValues || typeof Promise === "undefined") return Promise.resolve(facts);
    var asked;
    try { asked = uad.getHighEntropyValues(["model", "platformVersion"]); } catch (e) { return Promise.resolve(facts); }
    if (!asked || !asked.then) return Promise.resolve(facts);
    var ask = asked.then(function (h) {
      if (h && h.model) { facts.claimed_model = h.model; facts.claimed_brand = brandOf(h.model) || facts.claimed_brand; }
      var version = h && h.platformVersion && facts.claimed_os ? osVersionOf(facts.claimed_os, h.platformVersion) : "";
      if (version) facts.claimed_os_version = version;
      return facts;
    }, function () { return facts; });
    var late = new Promise(function (resolve) { setTimeout(function () { resolve(facts); }, timeoutMs); });
    return Promise.race([ask, late]);
  }

  /**
   * Collects the facts. Never rejects: anything the browser does not share is left out.
   * options.timeoutMs: how long to wait for the phone model (default 1000).
   * options.fresh: true to read again instead of reusing the first result.
   * @returns {Promise<Object>} gaming.session fields, ready to add to the login event
   */
  function collect(options) {
    var opts = options || {};
    if (cached && !opts.fresh) return cached;
    var facts;
    try { facts = base(); } catch (e) { facts = {}; }
    snapshot = clean(facts);
    var timeoutMs = opts.timeoutMs > 0 ? opts.timeoutMs : 1000;
    var p = (typeof Promise === "undefined")
      ? { then: function (f) { return f(clean(facts)); } }
      : withModel(facts, timeoutMs).then(clean, function () { return clean(facts); });
    cached = p;
    return p;
  }

  /**
   * Adds a hidden field (default name "flapjax_browser") to a login form, holding the facts as JSON. The field is
   * filled at once and updated when the phone model arrives, so a form sent straight away still carries the facts.
   * @returns {HTMLInputElement|null} the hidden field
   */
  function attach(form, options) {
    if (!form || !form.appendChild) return null;
    var name = (options && options.field) || FIELD;
    var input = null;
    try { input = form.querySelector("input[name=\"" + name + "\"]"); } catch (e) { input = null; }
    if (!input) {
      input = root.document.createElement("input");
      input.type = "hidden";
      input.name = name;
      form.appendChild(input);
    }
    var ready = collect(options);
    try { input.value = JSON.stringify(snapshot || {}); } catch (e) { input.value = "{}"; }
    ready.then(function (facts) { input.value = JSON.stringify(facts); });
    return input;
  }

  return { version: VERSION, field: FIELD, collect: collect, attach: attach };
}
