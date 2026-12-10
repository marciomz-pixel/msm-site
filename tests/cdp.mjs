// Zero-dependency Chrome 158 CDP Launcher, PageSession, Network Interceptor & Input Helper
// Uses Node v26.13.1 built-in WebSocket, fetch, child_process, fs, os, path.

import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

export function findChromeExecutable() {
  for (const candidate of DEFAULT_CHROME_CANDIDATES) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // continue
    }
  }
  throw new Error(
    `Chrome executable not found. Checked: ${DEFAULT_CHROME_CANDIDATES.join(', ')}. Set CHROME_PATH env var.`
  );
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function toBase64(str) {
  return Buffer.from(str, 'utf8').toString('base64');
}

const CORS_HEADERS = [
  { name: 'Access-Control-Allow-Origin', value: '*' },
  { name: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
  { name: 'Access-Control-Allow-Headers', value: 'Content-Type, Authorization, X-Client-Version' },
  { name: 'Cache-Control', value: 'no-store' },
];

function buildFirebaseAppCompatShim() {
  return `(function () {
  window.__e2e = window.__e2e || { firebaseApps: [], emailJsInit: [] };
  var fb = window.firebase || {};
  fb._apps = fb._apps || [];
  fb.apps = fb._apps;
  fb.initializeApp = function (cfg) {
    var existing = fb._apps.find(function (a) { return a && a.name === '[DEFAULT]'; });
    if (existing) return existing;
    var app = { name: '[DEFAULT]', options: Object.assign({}, cfg || {}) };
    fb._apps.push(app);
    window.__e2e.firebaseApps.push(Object.assign({}, cfg || {}));
    return app;
  };
  fb.app = function () {
    if (!fb._apps.length) throw new Error('No Firebase App created');
    return fb._apps[0];
  };
  window.firebase = fb;
})();`;
}

function buildFirebaseFirestoreCompatShim() {
  return `(function () {
  window.__e2e = window.__e2e || { firebaseApps: [], emailJsInit: [] };
  var fb = window.firebase || (window.firebase = {});
  function FirestoreWrapper(app) {
    this._app = app;
  }
  FirestoreWrapper.prototype.collection = function (colName) {
    var cfg = (this._app && this._app.options) || (fb._apps && fb._apps[0] && fb._apps[0].options) || {};
    var projectId = cfg.projectId || 'msm-engenharia';
    return {
      add: function (doc) {
        var url = 'https://firestore.googleapis.com/v1/projects/' +
          encodeURIComponent(projectId) +
          '/databases/(default)/documents/' +
          encodeURIComponent(colName);
        return fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(doc)
        }).then(function (res) {
          if (!res.ok) {
            return res.text().then(function (txt) {
              var err = new Error('Firestore error ' + res.status + ': ' + txt);
              err.code = res.status === 403 ? 'permission-denied' : 'unavailable';
              throw err;
            });
          }
          return res.json().then(function (json) {
            return { id: (json && json.name ? json.name.split('/').pop() : 'mock-doc-id') };
          });
        });
      }
    };
  };
  var firestoreFn = function (app) {
    var targetApp = app || (typeof fb.app === 'function' ? fb.app() : { options: {} });
    return new FirestoreWrapper(targetApp);
  };
  firestoreFn.FieldValue = {
    serverTimestamp: function () {
      return { __serverTimestamp: true };
    }
  };
  fb.firestore = firestoreFn;
})();`;
}

function buildEmailJsUmdShim() {
  return `(function () {
  window.__e2e = window.__e2e || { firebaseApps: [], emailJsInit: [] };
  var state = { publicKey: null };
  window.emailjs = {
    init: function (arg) {
      var pk = typeof arg === 'string' ? arg : (arg && arg.publicKey) || null;
      state.publicKey = pk;
      window.__e2e.emailJsInit.push(pk);
    },
    send: function (serviceId, templateId, templateParams, opts) {
      var pk = (typeof opts === 'string' ? opts : (opts && opts.publicKey)) || state.publicKey || '';
      return fetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: serviceId,
          template_id: templateId,
          user_id: pk,
          template_params: templateParams || {}
        })
      }).then(function (res) {
        if (!res.ok) {
          return res.text().then(function (txt) {
            throw new Error('EmailJS error ' + res.status + ': ' + txt);
          });
        }
        return { status: res.status, text: 'OK' };
      });
    }
  };
})();`;
}

class CDPConnection {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.eventListeners = new Set();

    ws.addEventListener('message', (evt) => {
      let msg;
      try {
        msg = JSON.parse(String(evt.data));
      } catch {
        return;
      }
      if (typeof msg.id === 'number') {
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          if (msg.error) {
            entry.reject(
              new Error(`CDP ${entry.method} error (${msg.error.code}): ${msg.error.message}`)
            );
          } else {
            entry.resolve(msg.result || {});
          }
        }
        return;
      }
      for (const listener of this.eventListeners) {
        try {
          listener(msg);
        } catch {
          // ignore listener errors
        }
      }
    });

    ws.addEventListener('close', () => {
      for (const [, entry] of this.pending) {
        entry.reject(new Error(`CDP connection closed while waiting for ${entry.method}`));
      }
      this.pending.clear();
    });
  }

  send(method, params = {}, sessionId = null) {
    if (this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP WebSocket not open (cannot send ${method})`));
    }
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;

    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify(payload));
    });
  }

  onEvent(fn) {
    this.eventListeners.add(fn);
    return () => this.eventListeners.delete(fn);
  }
}

export class PageSession {
  constructor(conn, sessionId, targetId) {
    this.conn = conn;
    this.sessionId = sessionId;
    this.targetId = targetId;

    this.consoleErrors = [];
    this.pageErrors = [];
    this.failedRequests = [];
    this.dialogs = [];
    this.recordedRequests = { firestore: [], emailjs: [], allExternal: [] };

    this._pendingRequests = new Map();
    this._interceptionConfig = {
      onlineSdk: false,
      firestoreMode: 'ok',
      firestoreDelayMs: 0,
      emailJsMode: 'ok',
      emailJsDelayMs: 0,
      blockFonts: true,
    };
    this._loadWaiters = [];
    this._unsub = null;
  }

  send(method, params = {}) {
    return this.conn.send(method, params, this.sessionId);
  }

  setInterception(cfg = {}) {
    Object.assign(this._interceptionConfig, cfg);
  }

  clearRecordedRequests() {
    this.recordedRequests = { firestore: [], emailjs: [], allExternal: [] };
  }

  resetDiagnostics() {
    this.consoleErrors = [];
    this.pageErrors = [];
    this.failedRequests = [];
    this.dialogs = [];
    this._pendingRequests.clear();
  }

  async init(interceptionCfg = {}) {
    this.setInterception(interceptionCfg);

    this._unsub = this.conn.onEvent((msg) => {
      if (msg.sessionId !== this.sessionId) return;
      this._handleEvent(msg.method, msg.params || {});
    });

    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
    await this.send('DOM.enable');

    // Inject CLS observer on every document
    await this.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `
        (function () {
          window.__e2eCls = 0;
          try {
            var po = new PerformanceObserver(function (list) {
              var entries = list.getEntries();
              for (var i = 0; i < entries.length; i++) {
                var e = entries[i];
                if (!e.hadRecentInput) {
                  window.__e2eCls += e.value;
                }
              }
            });
            po.observe({ type: 'layout-shift', buffered: true });
          } catch (err) {}
        })();
      `,
    });

    // Enable Fetch interception ONLY for external CDNs, Firebase, EmailJS, Fonts & Vercel Insights
    // Local 127.0.0.1 HTTP traffic runs untouched at native speed.
    await this.send('Fetch.enable', {
      patterns: [
        { urlPattern: '*://www.gstatic.com/*', requestStage: 'Request' },
        { urlPattern: '*://cdn.jsdelivr.net/*', requestStage: 'Request' },
        { urlPattern: '*://esm.run/*', requestStage: 'Request' },
        { urlPattern: '*://unpkg.com/*', requestStage: 'Request' },
        { urlPattern: '*://firestore.googleapis.com/*', requestStage: 'Request' },
        { urlPattern: '*://fonts.googleapis.com/*', requestStage: 'Request' },
        { urlPattern: '*://fonts.gstatic.com/*', requestStage: 'Request' },
        { urlPattern: '*://api.emailjs.com/*', requestStage: 'Request' },
        { urlPattern: '*://vitals.vercel-insights.com/*', requestStage: 'Request' },
        { urlPattern: '*://va.vercel-scripts.com/*', requestStage: 'Request' },
        { urlPattern: '*/_vercel/speed-insights/*', requestStage: 'Request' },
      ],
    });
  }

  _handleEvent(method, params) {
    if (method === 'Page.loadEventFired') {
      const waiters = this._loadWaiters.splice(0);
      for (const w of waiters) w();
      return;
    }

    if (method === 'Page.javascriptDialogOpening') {
      this.dialogs.push({ type: params.type, message: params.message });
      this.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
      return;
    }

    if (method === 'Runtime.consoleAPICalled') {
      if (params.type === 'error') {
        const text = (params.args || [])
          .map((a) => (a.value !== undefined ? String(a.value) : a.description || a.type))
          .join(' ');
        this.consoleErrors.push(text);
      }
      return;
    }

    if (method === 'Runtime.exceptionThrown') {
      const ex = params.exceptionDetails || {};
      const desc =
        ex.exception?.description || ex.text || 'Uncaught exception';
      this.pageErrors.push(desc);
      return;
    }

    if (method === 'Network.requestWillBeSent') {
      if (params.requestId && params.request) {
        this._pendingRequests.set(params.requestId, params.request.url);
      }
      return;
    }

    if (method === 'Network.responseReceived') {
      const url = params.response?.url || '';
      const status = params.response?.status || 0;
      const isLocal = url.startsWith('http://127.0.0.1') || url.startsWith('http://localhost');
      if (isLocal && status >= 400) {
        this.failedRequests.push({ url, status });
      }
      return;
    }

    if (method === 'Network.loadingFailed') {
      const url = this._pendingRequests.get(params.requestId) || '';
      const isLocal = url.startsWith('http://127.0.0.1') || url.startsWith('http://localhost');
      if (isLocal && !params.canceled) {
        this.failedRequests.push({
          url,
          errorText: params.errorText || 'loadingFailed',
        });
      }
      return;
    }

    if (method === 'Fetch.requestPaused') {
      this._handleFetchPaused(params).catch(() => {});
    }
  }

  async _handleFetchPaused(params) {
    const { requestId, request } = params;
    const url = request?.url || '';
    const method = (request?.method || 'GET').toUpperCase();
    const postData = request?.postData || null;
    const cfg = this._interceptionConfig;

    this.recordedRequests.allExternal.push({ url, method });

    const fulfill = (status, contentType, body = '', extraHeaders = []) =>
      this.send('Fetch.fulfillRequest', {
        requestId,
        responseCode: status,
        responseHeaders: [
          { name: 'Content-Type', value: contentType },
          ...extraHeaders,
        ],
        body: toBase64(body),
      });

    try {
      // Handle CORS preflight
      if (method === 'OPTIONS') {
        await this.send('Fetch.fulfillRequest', {
          requestId,
          responseCode: 204,
          responseHeaders: CORS_HEADERS,
          body: '',
        });
        return;
      }

      // 1. Google Fonts & Vercel Speed Insights
      if (url.startsWith('https://fonts.googleapis.com/')) {
        if (!cfg.onlineSdk || cfg.blockFonts) {
          await fulfill(200, 'text/css; charset=utf-8', '', CORS_HEADERS);
          return;
        }
        await this.send('Fetch.continueRequest', { requestId });
        return;
      }
      if (url.startsWith('https://fonts.gstatic.com/')) {
        if (!cfg.onlineSdk || cfg.blockFonts) {
          await fulfill(200, 'font/woff2', '', CORS_HEADERS);
          return;
        }
        await this.send('Fetch.continueRequest', { requestId });
        return;
      }
      if (
        url.includes('/_vercel/speed-insights/') ||
        url.startsWith('https://vitals.vercel-insights.com/') ||
        url.startsWith('https://va.vercel-scripts.com/')
      ) {
        await fulfill(200, 'application/javascript; charset=utf-8', '', CORS_HEADERS);
        return;
      }

      // 2. Firebase SDK scripts
      if (url.startsWith('https://www.gstatic.com/firebasejs/')) {
        if (cfg.onlineSdk) {
          await this.send('Fetch.continueRequest', { requestId });
          return;
        }
        if (url.includes('firebase-app-compat')) {
          await fulfill(200, 'application/javascript; charset=utf-8', buildFirebaseAppCompatShim(), CORS_HEADERS);
          return;
        }
        if (url.includes('firebase-firestore-compat')) {
          await fulfill(200, 'application/javascript; charset=utf-8', buildFirebaseFirestoreCompatShim(), CORS_HEADERS);
          return;
        }
        // Fallback shim for any other compat script
        await fulfill(200, 'application/javascript; charset=utf-8', '/* firebase compat shim */', CORS_HEADERS);
        return;
      }

      // 3. EmailJS SDK script
      if (
        (url.startsWith('https://cdn.jsdelivr.net/') ||
          url.startsWith('https://esm.run/') ||
          url.startsWith('https://unpkg.com/')) &&
        url.includes('emailjs')
      ) {
        if (cfg.onlineSdk) {
          await this.send('Fetch.continueRequest', { requestId });
          return;
        }
        await fulfill(200, 'application/javascript; charset=utf-8', buildEmailJsUmdShim(), CORS_HEADERS);
        return;
      }

      // 4. Firestore REST / WebChannel API
      if (url.startsWith('https://firestore.googleapis.com/')) {
        let parsedBody = null;
        if (postData) {
          try {
            parsedBody = JSON.parse(postData);
          } catch {
            parsedBody = postData;
          }
        }
        if (method === 'POST') {
          this.recordedRequests.firestore.push({
            url,
            method,
            postData,
            parsedBody,
            timestamp: Date.now(),
          });
        }
        if (cfg.firestoreDelayMs > 0) {
          await sleep(cfg.firestoreDelayMs);
        }
        if (cfg.firestoreMode === 'fail') {
          await fulfill(
            403,
            'application/json; charset=utf-8',
            JSON.stringify([
              {
                error: {
                  code: 403,
                  message: 'Missing or insufficient permissions.',
                  status: 'PERMISSION_DENIED',
                },
              },
            ]),
            CORS_HEADERS
          );
          return;
        }
        await fulfill(
          200,
          'application/json; charset=utf-8',
          JSON.stringify({
            name: 'projects/msm-engenharia/databases/(default)/documents/contatos/mock-doc-id',
          }),
          CORS_HEADERS
        );
        return;
      }

      // 5. EmailJS API
      if (url.startsWith('https://api.emailjs.com/')) {
        let parsedBody = null;
        if (postData) {
          try {
            parsedBody = JSON.parse(postData);
          } catch {
            parsedBody = postData;
          }
        }
        if (method === 'POST') {
          this.recordedRequests.emailjs.push({
            url,
            method,
            postData,
            parsedBody,
            timestamp: Date.now(),
          });
        }
        if (cfg.emailJsDelayMs > 0) {
          await sleep(cfg.emailJsDelayMs);
        }
        if (cfg.emailJsMode === 'fail') {
          await fulfill(500, 'text/plain; charset=utf-8', 'EmailJS Simulated Error', CORS_HEADERS);
          return;
        }
        await fulfill(200, 'text/plain; charset=utf-8', 'OK', CORS_HEADERS);
        return;
      }

      await this.send('Fetch.continueRequest', { requestId });
    } catch {
      try {
        await this.send('Fetch.continueRequest', { requestId });
      } catch {
        // session might be closed
      }
    }
  }

  async setViewport({ width, height, deviceScaleFactor = 1, mobile = false }) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor,
      mobile,
    });
  }

  async setEmulatedMedia({ media = '', features = [] } = {}) {
    await this.send('Emulation.setEmulatedMedia', { media, features });
  }

  _waitForLoad(timeoutMs = 15000) {
    let timer = null;
    let done = null;
    let cancelled = false;
    let settleResolve = null;

    const loadEventPromise = new Promise((resolve, reject) => {
      done = () => {
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        resolve();
      };
      settleResolve = resolve;
      this._loadWaiters.push(done);
      timer = setTimeout(() => {
        timer = null;
        const idx = this._loadWaiters.indexOf(done);
        if (idx >= 0) this._loadWaiters.splice(idx, 1);
        reject(new Error(`Timed out waiting for Page.loadEventFired after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    const cancel = () => {
      if (cancelled) return;
      cancelled = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (done) {
        const idx = this._loadWaiters.indexOf(done);
        if (idx >= 0) this._loadWaiters.splice(idx, 1);
      }
      if (settleResolve) settleResolve();
    };

    const promise = loadEventPromise.then(async () => {
      if (cancelled) return;
      await this.evaluate(
        `new Promise((resolve) => {
          const finish = () => requestAnimationFrame(() => requestAnimationFrame(resolve));
          if (document.readyState === 'complete') finish();
          else window.addEventListener('load', finish, { once: true });
        })`
      );
    });

    return { promise, cancel };
  }

  async goto(url, { timeoutMs = 15000, keepDiagnostics = false } = {}) {
    if (!keepDiagnostics) this.resetDiagnostics();
    const { promise, cancel } = this._waitForLoad(timeoutMs);
    promise.catch(() => {});

    let deadlineTimer = null;
    const deadlinePromise = new Promise((_, reject) => {
      deadlineTimer = setTimeout(() => {
        deadlineTimer = null;
        reject(new Error(`Timed out navigating to ${url} after ${timeoutMs}ms`));
      }, timeoutMs);
    });
    deadlinePromise.catch(() => {});

    let navFailedDirectly = false;
    try {
      const navPromise = this.send('Page.navigate', { url });
      navPromise.catch(() => {});
      const navRes = await Promise.race([
        navPromise,
        promise.then(() => new Promise(() => {})),
        deadlinePromise,
      ]);
      if (navRes && navRes.errorText) {
        navFailedDirectly = true;
        throw new Error(`Navigation to ${url} failed: ${navRes.errorText}`);
      }
      await Promise.race([promise, deadlinePromise]);
    } catch (err) {
      cancel();
      if (!navFailedDirectly) {
        this.send('Page.stopLoading').catch(() => {});
      }
      throw err;
    } finally {
      if (deadlineTimer !== null) {
        clearTimeout(deadlineTimer);
        deadlineTimer = null;
      }
    }
  }

  async waitForNavigation(triggerFn, { timeoutMs = 10000 } = {}) {
    const { promise, cancel } = this._waitForLoad(timeoutMs);
    promise.catch(() => {});

    let deadlineTimer = null;
    const deadlinePromise = new Promise((_, reject) => {
      deadlineTimer = setTimeout(() => {
        deadlineTimer = null;
        reject(new Error(`Timed out waiting for navigation after ${timeoutMs}ms`));
      }, timeoutMs);
    });
    deadlinePromise.catch(() => {});

    try {
      const triggerPromise = Promise.resolve().then(() => triggerFn());
      triggerPromise.catch(() => {});
      await Promise.race([
        triggerPromise,
        promise.then(() => new Promise(() => {})),
        deadlinePromise,
      ]);
      await Promise.race([promise, deadlinePromise]);
    } catch (err) {
      cancel();
      this.send('Page.stopLoading').catch(() => {});
      throw err;
    } finally {
      if (deadlineTimer !== null) {
        clearTimeout(deadlineTimer);
        deadlineTimer = null;
      }
    }
  }

  async evaluate(fnOrExpr, ...args) {
    let expression;
    if (typeof fnOrExpr === 'function') {
      expression = `(${fnOrExpr.toString()})(...${JSON.stringify(args)})`;
    } else {
      expression = String(fnOrExpr);
    }
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      const ex = res.exceptionDetails;
      const msg =
        ex.exception?.description || ex.text || 'Runtime.evaluate exception';
      throw new Error(`Browser evaluate error: ${msg}`);
    }
    return res.result ? res.result.value : undefined;
  }

  async waitFor(fn, { timeoutMs = 5000, intervalMs = 40 } = {}, ...args) {
    const deadline = Date.now() + timeoutMs;
    let lastErr;
    while (Date.now() < deadline) {
      try {
        const val = await this.evaluate(fn, ...args);
        if (val) return val;
      } catch (err) {
        lastErr = err;
      }
      await sleep(intervalMs);
    }
    throw new Error(
      `waitFor timed out after ${timeoutMs}ms${lastErr ? `: ${lastErr.message}` : ''}`
    );
  }

  async getCenter(selector) {
    const box = await this.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return { found: false };
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      const r = el.getBoundingClientRect();
      return {
        found: true,
        width: r.width,
        height: r.height,
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
      };
    }, selector);
    if (!box.found) {
      throw new Error(`Element not found for selector: ${selector}`);
    }
    if (box.width <= 0 || box.height <= 0) {
      throw new Error(`Element has zero layout box (${box.width}x${box.height}): ${selector}`);
    }
    return box;
  }

  async click(selector) {
    const { x, y } = await this.getCenter(selector);
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y,
      button: 'none',
    });
    await this.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      clickCount: 1,
    });
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button: 'left',
      clickCount: 1,
    });
    await this.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  }

  async focus(selector) {
    const ok = await this.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      el.focus();
      return document.activeElement === el;
    }, selector);
    if (!ok) {
      throw new Error(`Failed to focus selector: ${selector}`);
    }
  }

  async fill(selector, value, { perChar = false, clear = true } = {}) {
    await this.focus(selector);
    if (clear) {
      await this.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (el) el.value = '';
      }, selector);
    }
    if (value.length > 0) {
      if (perChar) {
        for (const ch of value) {
          await this.send('Input.dispatchKeyEvent', {
            type: 'keyDown',
            text: ch,
            unmodifiedText: ch,
            key: ch,
          });
          await this.send('Input.dispatchKeyEvent', {
            type: 'keyUp',
            key: ch,
          });
        }
      } else {
        await this.send('Input.insertText', { text: value });
      }
    } else if (clear) {
      await this.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (el) el.dispatchEvent(new Event('input', { bubbles: true }));
      }, selector);
    }
  }

  async selectOption(selector, value) {
    const matched = await this.evaluate((sel, val) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      el.focus();
      el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return el.value === val;
    }, selector, value);
    if (!matched) {
      throw new Error(`Option "${value}" not selectable in ${selector}`);
    }
  }

  async pressKey(key, { shift = false } = {}) {
    const modifiers = shift ? 8 : 0;
    const keyMap = {
      Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, type: 'rawKeyDown' },
      Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, type: 'rawKeyDown' },
      Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r', unmodifiedText: '\r', type: 'keyDown' },
      Space: { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ', unmodifiedText: ' ', type: 'keyDown' },
      ' ': { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ', unmodifiedText: ' ', type: 'keyDown' },
    };
    const spec = keyMap[key] || { key, code: key, type: 'keyDown' };
    await this.send('Input.dispatchKeyEvent', {
      ...spec,
      modifiers,
    });
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: spec.key,
      code: spec.code,
      windowsVirtualKeyCode: spec.windowsVirtualKeyCode || 0,
      modifiers,
    });
    await this.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  }

  async close() {
    if (this._unsub) {
      this._unsub();
      this._unsub = null;
    }
    try {
      await this.conn.send('Target.closeTarget', { targetId: this.targetId });
    } catch {
      // ignore
    }
  }
}

export async function launchBrowser({
  noSandbox = process.env.CHROME_NO_SANDBOX !== '0',
  chromePath = findChromeExecutable(),
} = {}) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'msm-e2e-cdp-'));
  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--disable-background-networking',
    '--disable-extensions',
    ...(noSandbox ? ['--no-sandbox'] : []),
    'about:blank',
  ];

  let proc = null;
  let stderr = '';
  let exitCode = null;
  let spawnErr = null;
  let exitPromise = Promise.resolve();

  async function terminateAndClean() {
    if (exitCode === null && proc && proc.pid) {
      try {
        if (process.platform === 'win32') {
          execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
        } else {
          proc.kill('SIGKILL');
        }
      } catch {
        // already dead
      }
      await Promise.race([exitPromise, sleep(1000)]);
    }

    for (let i = 0; i < 40; i++) {
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
        if (!fs.existsSync(userDataDir)) break;
      } catch {
        // Windows Chrome child processes may still hold locks on BrowserMetrics-spare.pma / lockfile
      }
      await sleep(100);
    }
  }

  let ws = null;
  let conn = null;

  try {
    proc = spawn(chromePath, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    exitPromise = new Promise((resolve) => {
      proc.once('error', (err) => {
        spawnErr = err;
        if (exitCode === null) exitCode = -1;
        resolve(-1);
      });
      proc.once('exit', (code) => {
        exitCode = code;
        resolve(code);
      });
    });

    if (proc.stderr) {
      proc.stderr.on('data', (chunk) => {
        stderr += chunk.toString('utf8');
      });
    }

    // Discover DevTools WebSocket URL via DevToolsActivePort or stderr
    let wsUrl = null;
    const deadline = Date.now() + 12000;
    const portFile = path.join(userDataDir, 'DevToolsActivePort');

    while (Date.now() < deadline && !wsUrl) {
      if (spawnErr) {
        throw spawnErr;
      }
      if (exitCode !== null) {
        throw new Error(
          `Chrome exited prematurely with code ${exitCode}.\nStderr:\n${stderr}`
        );
      }
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\r\n]+)/);
      if (match) {
        wsUrl = match[1].trim();
        break;
      }
      try {
        if (fs.existsSync(portFile)) {
          const content = fs.readFileSync(portFile, 'utf8').trim();
          const lines = content.split(/\r?\n/);
          if (lines.length >= 2 && /^\d+$/.test(lines[0].trim())) {
            wsUrl = `ws://127.0.0.1:${lines[0].trim()}${lines[1].trim()}`;
            break;
          }
        }
      } catch {
        // Transient Windows EBUSY / EACCES / ENOENT while Chrome writes DevToolsActivePort
      }
      await sleep(30);
    }

    if (!wsUrl) {
      throw new Error(`Timed out discovering Chrome DevTools WebSocket URL.\nStderr:\n${stderr}`);
    }

    ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('WebSocket connect timeout')), 8000);
      ws.addEventListener('open', () => {
        clearTimeout(t);
        resolve();
      }, { once: true });
      ws.addEventListener('error', (err) => {
        clearTimeout(t);
        reject(new Error(`WebSocket error: ${err.message || err}`));
      }, { once: true });
    });

    conn = new CDPConnection(ws);
  } catch (err) {
    try {
      ws?.close();
    } catch {}
    await terminateAndClean();
    throw err;
  }

  async function newPage(interceptionCfg = {}) {
    let targetId = null;
    try {
      const created = await conn.send('Target.createTarget', { url: 'about:blank' });
      targetId = created.targetId;
      const { sessionId } = await conn.send('Target.attachToTarget', {
        targetId,
        flatten: true,
      });
      const page = new PageSession(conn, sessionId, targetId);
      await page.init(interceptionCfg);
      return page;
    } catch (err) {
      if (targetId) {
        try {
          await conn.send('Target.closeTarget', { targetId });
        } catch {
          // ignore
        }
      }
      throw err;
    }
  }

  async function close() {
    try {
      await Promise.race([
        conn.send('Browser.close'),
        sleep(2000),
      ]);
    } catch {
      // ignore
    }
    try {
      ws.close();
    } catch {}

    await Promise.race([exitPromise, sleep(2000)]);
    await terminateAndClean();
  }

  return { conn, newPage, close, userDataDir };
}
