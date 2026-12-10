// Opaque-Box E2E Test Runner (Tiers 1–4, 154 Tests) for MSM Engenharia e Consultoria
// Zero external dependencies (Node v26.13.1 + Chrome 158 CDP).
// NEVER imports or reads scripts/build.mjs, src/templates/*, or src/data/*.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  SITE_URL,
  BUSINESS,
  FIREBASE_CONFIG,
  EMAILJS_CONFIG,
  PRESERVED_ASSETS,
  DERIVED_ICONS,
  SERVICES,
  ROUTES,
  SELECT_OPTIONS,
  parsePngInfo,
} from './spec.mjs';
import { startServer } from './server.mjs';
import { launchBrowser } from './cdp.mjs';

function makeResult(id, tier, feature, status, durationMs, error = null) {
  return { id, tier, feature, status, durationMs, error: error ? String(error.message || error) : null };
}

async function waitUntil(predicate, { timeoutMs = 5000, intervalMs = 40 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return true;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`waitUntil timed out after ${timeoutMs}ms`);
}

async function waitForFormSubmitSettled(page) {
  await waitUntil(
    () => page.recordedRequests.firestore.length === 1 && page.recordedRequests.emailjs.length === 1
  );
  await page.waitFor(() => {
    const btn = document.querySelector('#submitBtn');
    const st = document.querySelector('#form-status');
    return btn && !btn.disabled && st && !st.hasAttribute('hidden') && st.textContent.trim().length > 0;
  });
}

function getAllJsonLdNodes(parsedBlocks) {
  const nodes = [];
  for (const block of parsedBlocks) {
    if (!block || typeof block !== 'object') continue;
    if (Array.isArray(block['@graph'])) {
      nodes.push(...block['@graph']);
    } else if (Array.isArray(block)) {
      nodes.push(...block);
    } else {
      nodes.push(block);
    }
  }
  return nodes;
}

function hasJsonLdType(node, expectedType) {
  if (!node || !node['@type']) return false;
  if (Array.isArray(node['@type'])) return node['@type'].includes(expectedType);
  return node['@type'] === expectedType;
}

async function fetchHttp(baseUrl, reqPath, { method = 'GET', redirect = 'manual' } = {}) {
  const res = await fetch(`${baseUrl}${reqPath}`, { method, redirect });
  const buf = Buffer.from(await res.arrayBuffer());
  return {
    status: res.status,
    headers: res.headers,
    location: res.headers.get('location'),
    contentType: res.headers.get('content-type') || '',
    buffer: buf,
    text: buf.toString('utf8'),
  };
}

async function inspectPageSnapshot(page, baseUrl, routeObj) {
  const url = `${baseUrl}${routeObj.route}`;
  await page.goto(url);
  // Scroll incrementally to trigger lazy-loaded images and measure CLS
  await page.evaluate(async () => {
    const step = Math.max(300, Math.floor(window.innerHeight * 0.8));
    for (let y = 0; y <= document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    window.scrollTo(0, 0);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });

  // Wait briefly for any lazy image decoding
  await page.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll('img'));
    await Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise((res) => {
          img.addEventListener('load', res, { once: true });
          img.addEventListener('error', res, { once: true });
          setTimeout(res, 2000);
        });
      })
    );
  });

  const snap = await page.evaluate(() => {
    const html = document.documentElement.outerHTML;
    const lang = document.documentElement.getAttribute('lang') || '';
    const charsetMeta = document.querySelector('meta[charset]');
    const charset = charsetMeta ? (charsetMeta.getAttribute('charset') || '').toLowerCase() : '';
    const viewportMeta = document.querySelector('meta[name="viewport"]');
    const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
    const title = (document.title || '').trim();
    const descMeta = document.querySelector('meta[name="description"]');
    const description = descMeta ? (descMeta.getAttribute('content') || '').trim() : '';
    const canonicalEl = document.querySelector('link[rel="canonical"]');
    const canonical = canonicalEl ? (canonicalEl.getAttribute('href') || '').trim() : '';
    const robotsMetas = Array.from(document.querySelectorAll('meta[name="robots"]')).map((m) =>
      (m.getAttribute('content') || '').toLowerCase()
    );

    const og = {
      title: document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '',
      description: document.querySelector('meta[property="og:description"]')?.getAttribute('content') || '',
      url: document.querySelector('meta[property="og:url"]')?.getAttribute('content') || '',
      image: document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '',
    };

    const icons = Array.from(document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]')).map((l) => ({
      rel: l.getAttribute('rel') || '',
      href: l.getAttribute('href') || '',
    }));

    const h1s = Array.from(document.querySelectorAll('h1')).map((el) => el.textContent.trim());
    const h2s = Array.from(document.querySelectorAll('h2')).map((el) => el.textContent.trim());
    const headingOrder = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6')).map((el) =>
      Number(el.tagName.slice(1))
    );

    const jsonLdRaw = Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map((s) =>
      s.textContent
    );

    const imgs = Array.from(document.querySelectorAll('img')).map((img) => {
      const pic = img.closest('picture');
      const sources = pic
        ? Array.from(pic.querySelectorAll('source')).map((s) => ({
            srcset: s.getAttribute('srcset') || '',
            type: s.getAttribute('type') || '',
          }))
        : [];
      const rect = img.getBoundingClientRect();
      return {
        src: img.getAttribute('src') || '',
        currentSrc: img.currentSrc || '',
        alt: img.getAttribute('alt'),
        ariaHidden: img.getAttribute('aria-hidden'),
        widthAttr: img.getAttribute('width'),
        heightAttr: img.getAttribute('height'),
        loading: img.getAttribute('loading'),
        fetchpriority: img.getAttribute('fetchpriority'),
        complete: img.complete,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        renderedWidth: rect.width,
        isVisible: img.offsetWidth > 0 || img.getClientRects().length > 0,
        inHeroOrHeader: Boolean(img.closest('header, .hero, #hero, [data-hero]')),
        inServicesGrid: Boolean(img.closest('#servicos')),
        sources,
      };
    });

    const links = Array.from(document.querySelectorAll('a[href]')).map((a) => ({
      href: a.getAttribute('href') || '',
      target: a.getAttribute('target') || '',
      rel: a.getAttribute('rel') || '',
      ariaCurrent: a.getAttribute('aria-current') || '',
      inHeaderNav: Boolean(a.closest('nav[aria-label="Navegação principal"]')),
      inServicesMenu: Boolean(a.closest('#services-menu')),
      inMobileDialog: Boolean(a.closest('#mobile-nav-dialog')),
      inBreadcrumbs: Boolean(a.closest('nav[aria-label="Breadcrumbs"]')),
      inFooter: Boolean(a.closest('footer')),
      inServicosSection: Boolean(a.closest('#servicos')),
    }));

    const navCount = document.querySelectorAll('nav[aria-label="Navegação principal"]').length;
    const skipLink = document.querySelector('a.skip-link[href="#conteudo-principal"]');
    const mainTarget = document.querySelector('#conteudo-principal');
    const servicesBtn = document.querySelector('#services-menu-btn');
    const servicesMenu = document.querySelector('#services-menu');
    const mobileBtn = document.querySelector('#mobile-menu-btn');
    const mobileDialog = document.querySelector('#mobile-nav-dialog');

    const breadcrumbsNav = document.querySelector('nav[aria-label="Breadcrumbs"].breadcrumbs');
    let breadcrumbInfo = null;
    if (breadcrumbsNav) {
      const ol = breadcrumbsNav.querySelector('ol');
      const lis = ol ? Array.from(ol.querySelectorAll('li')) : [];
      const literalSeps = lis.some((li) =>
        Array.from(li.childNodes).some(
          (n) => n.nodeType === Node.TEXT_NODE && /[/>]/.test(n.textContent || '')
        )
      );
      const lastLink = lis.length ? lis[lis.length - 1].querySelector('a') : null;
      const firstLink = lis.length ? lis[0].querySelector('a') : null;
      breadcrumbInfo = {
        hasOl: Boolean(ol),
        count: lis.length,
        literalSeps,
        firstHref: firstLink ? firstLink.getAttribute('href') : null,
        lastHref: lastLink ? lastLink.getAttribute('href') : null,
        lastAriaCurrent: lastLink ? lastLink.getAttribute('aria-current') : null,
      };
    }

    const form = document.querySelector('#contatoForm');
    let formInfo = null;
    if (form) {
      const servicoEl = form.querySelector('#servico');
      const options = servicoEl
        ? Array.from(servicoEl.querySelectorAll('option')).map((o) => o.value)
        : [];
      const requiredIds = ['nome', 'email', 'telefone', 'servico', 'mensagem', 'lgpd'];
      const initialInvalid = requiredIds.map((id) => ({
        id,
        ariaInvalid: form.querySelector(`#${id}`)?.getAttribute('aria-invalid'),
        ariaDescribedBy: form.querySelector(`#${id}`)?.getAttribute('aria-describedby') || '',
        errHidden: form.querySelector(`#${id}-error`)?.hasAttribute('hidden'),
      }));
      const hp = form.querySelector('#website');
      const lgpdPolicyLink = form.querySelector('label[for="lgpd"] a[href], #lgpd ~ label a[href]') ||
        form.querySelector('a[href="/politica-privacidade"]');
      formInfo = {
        servicoValue: servicoEl ? servicoEl.value : null,
        options,
        initialInvalid,
        hasEmpresa: Boolean(form.querySelector('#empresa') && !form.querySelector('#empresa').hasAttribute('required')),
        hasLiveAnnouncer: Boolean(form.querySelector('#form-live-announcer[aria-live="polite"]') || document.querySelector('#form-live-announcer[aria-live="polite"]')),
        hasStatus: Boolean(form.querySelector('#form-status[role="status"]') || document.querySelector('#form-status[role="status"]')),
        hasSubmitBtn: Boolean(form.querySelector('#submitBtn[type="submit"]')),
        hasLgpdLink: Boolean(lgpdPolicyLink),
        honeypot: hp
          ? {
              tabindex: hp.getAttribute('tabindex'),
              ariaHidden: hp.getAttribute('aria-hidden'),
              autocomplete: hp.getAttribute('autocomplete'),
              name: hp.getAttribute('name'),
            }
          : null,
      };
    }

    const faqDetails = Array.from(document.querySelectorAll('#faq details'));
    const faqHasHeadingInSummary = faqDetails.some((d) =>
      Boolean(d.querySelector('summary h1, summary h2, summary h3, summary h4, summary h5, summary h6'))
    );

    // Inline event handlers scan
    const inlineHandlerAttrs = [];
    for (const el of document.querySelectorAll('*')) {
      for (const attr of el.attributes) {
        if (/^on[a-z]+$/i.test(attr.name)) {
          inlineHandlerAttrs.push(`${el.tagName.toLowerCase()}[${attr.name}]`);
        }
      }
    }

    // External CDN scripts scan
    const scripts = Array.from(document.querySelectorAll('script[src]')).map((s) => ({
      src: s.getAttribute('src') || '',
      crossorigin: s.getAttribute('crossorigin'),
      referrerpolicy: s.getAttribute('referrerpolicy'),
      integrity: s.getAttribute('integrity'),
    }));

    const stylesheetLinks = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((l) =>
      l.getAttribute('href') || ''
    );

    const bodyStyle = getComputedStyle(document.body);
    const ids = new Set(Array.from(document.querySelectorAll('[id]')).map((el) => el.id));

    return {
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      cls: window.__e2eCls || 0,
      lang,
      charset,
      hasViewport: Boolean(viewportMeta && (viewportMeta.getAttribute('content') || '').includes('width=device-width')),
      colorSchemeContent: colorSchemeMeta ? colorSchemeMeta.getAttribute('content') : null,
      computedColorScheme: bodyStyle.colorScheme,
      computedFontFamily: bodyStyle.fontFamily,
      title,
      description,
      canonical,
      robotsMetas,
      og,
      icons,
      h1s,
      h2s,
      headingOrder,
      jsonLdRaw,
      imgs,
      links,
      navCount,
      hasSkipLink: Boolean(skipLink),
      hasMainTarget: Boolean(mainTarget),
      hasServicesMenuBtn: Boolean(servicesBtn),
      hasServicesMenu: Boolean(servicesMenu),
      hasMobileMenuBtn: Boolean(mobileBtn),
      hasMobileDialog: Boolean(mobileDialog && mobileDialog.tagName.toLowerCase() === 'dialog'),
      breadcrumbInfo,
      formInfo,
      faqCount: faqDetails.length,
      faqHasHeadingInSummary,
      inlineHandlerAttrs,
      scripts,
      stylesheetLinks,
      bodyText: document.body.innerText,
      footerText: document.querySelector('footer')?.innerText || '',
      rawHtmlLength: html.length,
      ids: Array.from(ids),
      e2eInit: window.__e2e || null,
    };
  });

  snap.consoleErrors = [...page.consoleErrors];
  snap.pageErrors = [...page.pageErrors];
  snap.failedRequests = [...page.failedRequests];
  snap.dialogs = [...page.dialogs];
  return snap;
}

async function measureContrastAndPalette(page) {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    function parseColor(str) {
      if (!str || typeof str !== 'string') return null;
      const trimmed = str.trim();
      if (!trimmed || trimmed === 'none') return null;
      const m = trimmed.match(
        /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$/i
      );
      if (m) {
        let a = 1;
        if (m[4] !== undefined) {
          a = m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
        }
        return {
          r: Number(m[1]),
          g: Number(m[2]),
          b: Number(m[3]),
          a,
        };
      }
      if (!ctx || typeof CSS === 'undefined' || !CSS.supports('color', trimmed)) {
        return null;
      }
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000000';
      ctx.fillStyle = trimmed;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
    }

    function extractGradientColors(bgImage) {
      if (!bgImage || bgImage === 'none' || !bgImage.includes('gradient(')) return [];
      const colors = [];
      const fnRe = /(?:repeating-)?(?:linear|radial|conic)-gradient\(/gi;
      let match;
      while ((match = fnRe.exec(bgImage)) !== null) {
        const start = match.index + match[0].length;
        let depth = 1;
        let cur = '';
        const args = [];
        for (let i = start; i < bgImage.length && depth > 0; i++) {
          const ch = bgImage[i];
          if (ch === '(') {
            depth++;
            cur += ch;
          } else if (ch === ')') {
            depth--;
            if (depth === 0) {
              if (cur.trim()) args.push(cur.trim());
              break;
            }
            cur += ch;
          } else if (ch === ',' && depth === 1) {
            if (cur.trim()) args.push(cur.trim());
            cur = '';
          } else {
            cur += ch;
          }
        }
        for (const arg of args) {
          let colorToken = '';
          if (/^[a-z-]+\(/i.test(arg)) {
            let d = 0;
            for (let j = 0; j < arg.length; j++) {
              if (arg[j] === '(') d++;
              else if (arg[j] === ')') {
                d--;
                if (d === 0) {
                  colorToken = arg.slice(0, j + 1);
                  break;
                }
              }
            }
          } else {
            colorToken = arg.split(/\s+/)[0];
          }
          const parsed = parseColor(colorToken);
          if (parsed) colors.push(parsed);
        }
      }
      return colors;
    }

    function blendOver(fg, bg) {
      const a = fg.a;
      return {
        r: fg.r * a + bg.r * (1 - a),
        g: fg.g * a + bg.g * (1 - a),
        b: fg.b * a + bg.b * (1 - a),
        a: 1,
      };
    }

    function getEffectiveBgs(el) {
      const ancestors = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        ancestors.push(cur);
        cur = cur.parentElement;
      }
      let outs = [{ r: 255, g: 255, b: 255, a: 1 }];
      for (let i = ancestors.length - 1; i >= 0; i--) {
        const st = getComputedStyle(ancestors[i]);
        const bg = parseColor(st.backgroundColor);
        if (bg && bg.a > 0) {
          outs = bg.a >= 0.999 ? [{ ...bg, a: 1 }] : outs.map((o) => blendOver(bg, o));
        }
        const gradStops = extractGradientColors(st.backgroundImage).filter((c) => c.a > 0);
        if (gradStops.length > 0) {
          const sampled = gradStops.slice(0, 6);
          const next = [];
          for (const o of outs) {
            for (const stop of sampled) {
              next.push(stop.a >= 0.999 ? { ...stop, a: 1 } : blendOver(stop, o));
            }
          }
          outs = next.slice(0, 12);
        }
      }
      return outs;
    }

    function relLum({ r, g, b }) {
      const conv = (v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * conv(r) + 0.7152 * conv(g) + 0.0722 * conv(b);
    }

    function contrast(c1, c2) {
      const l1 = relLum(c1);
      const l2 = relLum(c2);
      const hi = Math.max(l1, l2);
      const lo = Math.min(l1, l2);
      return (hi + 0.05) / (lo + 0.05);
    }

    const targets = [
      { label: 'body', el: document.querySelector('main p') || document.body },
      { label: 'link', el: document.querySelector('main a:not(.btn):not(.cta-btn)') || document.querySelector('footer a') },
      { label: 'cta-button', el: document.querySelector('#submitBtn') || document.querySelector('a.btn-primary, a.btn, button.btn') },
    ].filter((t) => t.el);

    const results = targets.map(({ label, el }) => {
      const st = getComputedStyle(el);
      const fg = parseColor(st.color) || { r: 0, g: 0, b: 0, a: 1 };
      const bgs = getEffectiveBgs(el);
      let worstBg = bgs[0];
      let minRatio = Infinity;
      for (const bg of bgs) {
        const r = contrast(fg, bg);
        if (r < minRatio) {
          minRatio = r;
          worstBg = bg;
        }
      }
      return { label, ratio: minRatio, fg, bg: worstBg };
    });

    // Check presence of blue palette in header/primary accents/buttons (including CSS Color 4 & gradients)
    const paletteEls = Array.from(
      document.querySelectorAll('header, .hero, #submitBtn, .btn-primary, a.btn')
    );
    const hasBlueTone = paletteEls.some((el) => {
      const st = getComputedStyle(el);
      const candidates = [
        parseColor(st.backgroundColor),
        parseColor(st.color),
        ...extractGradientColors(st.backgroundImage),
      ].filter(Boolean);
      return candidates.some((c) => c.a > 0.2 && c.b > c.r + 15);
    });

    return { results, hasBlueTone };
  });
}

async function fillValidForm(page, overrides = {}) {
  const data = {
    nome: 'Carlos Eduardo Silva',
    empresa: 'Indústria Carioca S.A.',
    email: 'carlos.silva@industriarj.com.br',
    telefone: '21976215799',
    servico: 'Segurança de máquinas NR 12',
    mensagem: 'Precisamos de laudo técnico NR-12 com emissão de ART no Rio de Janeiro.',
    lgpd: true,
    ...overrides,
  };

  await page.fill('#nome', data.nome);
  if (data.empresa !== undefined) {
    await page.fill('#empresa', data.empresa);
  }
  await page.fill('#email', data.email);
  await page.fill('#telefone', data.telefone, { perChar: true });
  if (data.servico !== null) {
    await page.selectOption('#servico', data.servico);
  }
  await page.fill('#mensagem', data.mensagem);

  const isChecked = await page.evaluate(() => Boolean(document.querySelector('#lgpd')?.checked));
  if (Boolean(data.lgpd) !== isChecked) {
    await page.click('#lgpd');
  }
  return data;
}

async function waitAndVerifyHoneypot(page) {
  const outcome = await page.waitFor(() => {
    const st = document.querySelector('#form-status');
    const nome = document.querySelector('#nome');
    const hp = document.querySelector('#website');
    const btn = document.querySelector('#submitBtn');
    const statusShown = Boolean(
      st && !st.hasAttribute('hidden') && st.textContent.trim().length > 0
    );
    const silentReset = Boolean(
      nome &&
        nome.value === '' &&
        (!hp || hp.value === '') &&
        (!btn || !btn.disabled)
    );
    if (statusShown || silentReset) {
      return {
        statusShown,
        statusText: st ? st.textContent.trim() : '',
        silentReset,
      };
    }
    return null;
  });
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(page.recordedRequests.firestore.length, 0, 'Honeypot must block Firestore');
  assert.equal(page.recordedRequests.emailjs.length, 0, 'Honeypot must block EmailJS');
  if (outcome.statusShown) {
    assert.ok(
      !/erro|falha|não foi possível/i.test(outcome.statusText),
      `Honeypot should not show error status: "${outcome.statusText}"`
    );
  }
}

const VALID_TIERS = new Set(['1', '2', '3', '4', 'all']);

export async function runE2E({
  rootDir,
  tier = 'all',
  onlineSdk = false,
  quiet = false,
} = {}) {
  const tierStr = String(tier);
  if (!VALID_TIERS.has(tierStr)) {
    throw new Error(`Invalid tier "${tier}". Expected one of: 1, 2, 3, 4, all.`);
  }
  const absRoot = path.resolve(rootDir);
  const selectedTiers =
    tierStr === 'all' ? new Set([1, 2, 3, 4]) : new Set([Number(tierStr)]);

  const results = [];
  const log = (r) => {
    results.push(r);
    if (!quiet) {
      const tag = r.status === 'PASS' ? 'PASS' : 'FAIL';
      console.log(`[${tag}] ${r.id} (${r.durationMs}ms)${r.error ? ` -> ${r.error}` : ''}`);
    }
  };

  async function runTest(id, tierNum, feature, fn) {
    if (!selectedTiers.has(tierNum)) return;
    const t0 = Date.now();
    try {
      await fn();
      log(makeResult(id, tierNum, feature, 'PASS', Date.now() - t0));
    } catch (err) {
      log(makeResult(id, tierNum, feature, 'FAIL', Date.now() - t0, err));
    }
  }

  let server = null;
  let browser = null;
  let page = null;

  try {
    server = await startServer({ rootDir: absRoot, port: 0 });
    browser = await launchBrowser();
    page = await browser.newPage({ onlineSdk });
    // Load static infrastructure files once
    const readRoot = (rel) => fs.readFileSync(path.join(absRoot, rel), 'utf8');
    const existsRoot = (rel) => fs.existsSync(path.join(absRoot, rel));

    // Pre-crawl all 14 routes at desktop (1440x900) and mobile (390x844) when needed
    const needCrawl = selectedTiers.has(1) || selectedTiers.has(2) || selectedTiers.has(3);
    const desktopSnaps = new Map();
    const mobileSnaps = new Map();

    if (needCrawl) {
      await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      for (const r of ROUTES) {
        desktopSnaps.set(r.route, await inspectPageSnapshot(page, server.baseUrl, r));
      }
      await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      for (const r of ROUTES) {
        mobileSnaps.set(r.route, await inspectPageSnapshot(page, server.baseUrl, r));
      }
      await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    }

    // Helper to reset page cleanly for interactive tests
    const openClean = async (routePath, viewport = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }) => {
      await page.setEmulatedMedia({ media: '', features: [] });
      await page.setViewport(viewport);
      page.setInterception({
        onlineSdk,
        firestoreMode: 'ok',
        firestoreDelayMs: 0,
        emailJsMode: 'ok',
        emailJsDelayMs: 0,
        blockFonts: !onlineSdk,
      });
      page.clearRecordedRequests();
      await page.goto(`${server.baseUrl}${routePath}`);
    };

    // =========================================================================
    // TIER 1 — FEATURE COVERAGE (65 TESTS: T1-F01-01 .. T1-F13-05)
    // =========================================================================

    await runTest('T1-F01-01', 1, 'F01', async () => {
      for (const rel of PRESERVED_ASSETS) {
        const diskPath = path.join(absRoot, rel);
        assert.ok(fs.existsSync(diskPath), `Missing preserved asset on disk: ${rel}`);
        const diskBuf = fs.readFileSync(diskPath);
        assert.ok(diskBuf.length > 0, `Empty asset on disk: ${rel}`);
        const png = parsePngInfo(diskBuf);
        assert.ok(png.valid, `Invalid PNG (${rel}): ${png.reason}`);
        const res = await fetchHttp(server.baseUrl, `/${rel}`);
        assert.equal(res.status, 200, `Expected 200 for /${rel}, got ${res.status}`);
        assert.ok(res.contentType.includes('image/png'), `Bad Content-Type for /${rel}: ${res.contentType}`);
      }
    });

    await runTest('T1-F01-02', 1, 'F01', async () => {
      for (const icon of DERIVED_ICONS) {
        const res = await fetchHttp(server.baseUrl, `/${icon.path}`);
        assert.equal(res.status, 200, `Expected 200 for /${icon.path}`);
        const png = parsePngInfo(res.buffer);
        assert.ok(png.valid, `Invalid PNG for /${icon.path}: ${png.reason}`);
        assert.equal(png.width, icon.width, `${icon.path} width expected ${icon.width}, got ${png.width}`);
        assert.equal(png.height, icon.height, `${icon.path} height expected ${icon.height}, got ${png.height}`);
      }
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        assert.ok(
          snap.icons.some((i) => i.rel === 'icon' && i.href.includes('favicon-32.png')),
          `${r.route} missing <link rel="icon" href="...favicon-32.png">`
        );
        assert.ok(
          snap.icons.some((i) => i.rel === 'apple-touch-icon' && i.href.includes('apple-touch-icon.png')),
          `${r.route} missing <link rel="apple-touch-icon" href="...apple-touch-icon.png">`
        );
      }
    });

    await runTest('T1-F01-03', 1, 'F01', async () => {
      const home = desktopSnaps.get('/');
      for (const asset of ['logo.png', 'hero.png', 'marcio.png']) {
        const found = home.imgs.find((img) => img.src.includes(asset) || img.currentSrc.includes(asset));
        assert.ok(found, `Home DOM missing image referencing ${asset}`);
        assert.ok(found.complete && found.naturalWidth > 0, `Image ${asset} failed to decode on Home`);
      }
    });

    await runTest('T1-F01-04', 1, 'F01', async () => {
      assert.ok(existsRoot('firestore.rules'), 'Missing firestore.rules');
      const rules = readRoot('firestore.rules');
      assert.match(rules, /rules_version\s*=\s*'2'\s*;/);
      assert.match(rules, /match\s+\/contatos\/\{contatoId\}/);
      assert.match(rules, /allow\s+create\s*:/);
      for (const key of ['nome', 'email', 'telefone', 'servico', 'mensagem']) {
        assert.ok(rules.includes(`'${key}'`), `firestore.rules missing required field '${key}'`);
      }
      assert.match(rules, /status\s*==\s*'novo'/);
      assert.match(rules, /allow\s+read,\s*update,\s*delete:\s*if\s+false\s*;/);
    });

    await runTest('T1-F01-05', 1, 'F01', async () => {
      assert.ok(existsRoot('.gitignore'), 'Missing .gitignore');
      const gi = readRoot('.gitignore');
      for (const token of ['node_modules/', '.vercel', '.DS_Store', 'Thumbs.db', 'desktop.ini', '*.log', '.env', '.env.local']) {
        assert.ok(gi.includes(token), `.gitignore missing entry: ${token}`);
      }
      const lines = gi.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
      for (const forbidden of ['*.html', 'index.html', 'assets/', 'css/', 'js/', 'sitemap.xml', 'robots.txt']) {
        assert.ok(!lines.includes(forbidden), `.gitignore must NOT ignore ${forbidden}`);
      }
    });

    await runTest('T1-F02-01', 1, 'F02', async () => {
      for (const svc of SERVICES) {
        const rel = svc.image.replace(/^\//, '');
        const diskPath = path.join(absRoot, rel);
        assert.ok(fs.existsSync(diskPath), `Missing service image on disk: ${rel}`);
        const buf = fs.readFileSync(diskPath);
        const png = parsePngInfo(buf);
        assert.ok(png.valid, `Invalid PNG ${rel}: ${png.reason}`);
        assert.ok(png.width >= 800, `${rel} width ${png.width} < 800`);
        const res = await fetchHttp(server.baseUrl, svc.image);
        assert.equal(res.status, 200, `HTTP status for ${svc.image} was ${res.status}`);
      }
    });

    await runTest('T1-F02-02', 1, 'F02', async () => {
      const home = desktopSnaps.get('/');
      for (const svc of SERVICES) {
        const cardImg = home.imgs.find(
          (img) => img.src.includes(svc.slug) || img.sources.some((s) => s.srcset.includes(svc.slug))
        );
        assert.ok(cardImg, `Home missing card image for ${svc.slug}`);
        assert.ok(cardImg.complete && cardImg.naturalWidth > 0, `Card image broken for ${svc.slug}`);
      }
    });

    await runTest('T1-F02-03', 1, 'F02', async () => {
      for (const svc of SERVICES) {
        const snap = desktopSnaps.get(svc.route);
        const mainImg = snap.imgs.find(
          (img) => img.src.includes(svc.slug) || img.sources.some((s) => s.srcset.includes(svc.slug))
        );
        assert.ok(mainImg, `${svc.route} missing service image for ${svc.slug}`);
        assert.ok(mainImg.complete && mainImg.naturalWidth > 0, `${svc.route} service image broken`);
      }
    });

    await runTest('T1-F02-04', 1, 'F02', async () => {
      for (const r of ROUTES.filter((x) => x.kind !== 'privacy')) {
        const snap = desktopSnaps.get(r.route);
        const informative = snap.imgs.filter((img) => img.alt !== '' && img.ariaHidden !== 'true');
        assert.ok(informative.length > 0, `${r.route} has no informative <img>`);
        for (const img of informative) {
          const isLogo =
            /(?:^|\/)logo\.png(?:[?#].*)?$/i.test(img.src) ||
            img.src.includes('/assets/logo.png');
          const minAltLen = isLogo ? 10 : 15;
          assert.ok(
            img.alt && img.alt.trim().length >= minAltLen,
            `${r.route} img ${img.src} alt too short (< ${minAltLen}): "${img.alt}"`
          );
          assert.ok(Number(img.widthAttr) > 0 && Number(img.heightAttr) > 0, `${r.route} img ${img.src} missing numeric width/height`);
        }
      }
    });

    await runTest('T1-F02-05', 1, 'F02', async () => {
      for (const routePath of ['/', '/servicos/seguranca-de-maquinas-nr-12']) {
        const snap = desktopSnaps.get(routePath);
        const heroImg = snap.imgs.find((img) => img.fetchpriority === 'high');
        assert.ok(heroImg, `${routePath} missing hero <img> with fetchpriority="high"`);
        assert.notEqual(heroImg.loading, 'lazy', `${routePath} hero <img> must NOT have loading="lazy"`);
      }
    });

    await runTest('T1-F03-01', 1, 'F03', async () => {
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        const txt = snap.bodyText;
        assert.ok(txt.includes(BUSINESS.name), `${r.route} missing business name`);
        assert.ok(txt.includes(BUSINESS.crea), `${r.route} missing ${BUSINESS.crea}`);
        assert.ok(/\bART\b|Anotação de Responsabilidade Técnica/i.test(txt), `${r.route} missing ART mention`);
        assert.ok(txt.includes(BUSINESS.phoneDisplay), `${r.route} missing phone ${BUSINESS.phoneDisplay}`);
        assert.ok(txt.includes(BUSINESS.email), `${r.route} missing email ${BUSINESS.email}`);
      }
    });

    await runTest('T1-F03-02', 1, 'F03', async () => {
      const cfgRes = await fetchHttp(server.baseUrl, '/js/config.js');
      assert.equal(cfgRes.status, 200, 'Missing /js/config.js');
      for (const [k, v] of Object.entries(FIREBASE_CONFIG)) {
        assert.ok(cfgRes.text.includes(v), `/js/config.js missing FIREBASE_CONFIG.${k}`);
      }
      for (const [k, v] of Object.entries(EMAILJS_CONFIG)) {
        assert.ok(cfgRes.text.includes(v), `/js/config.js missing EMAILJS_CONFIG.${k}`);
      }
      const home = desktopSnaps.get('/');
      if (!onlineSdk) {
        assert.ok(home.e2eInit?.firebaseApps?.length > 0, 'Firebase initializeApp was not called on Home');
        const appCfg = home.e2eInit.firebaseApps[0];
        assert.equal(appCfg.projectId, FIREBASE_CONFIG.projectId);
        assert.equal(appCfg.apiKey, FIREBASE_CONFIG.apiKey);
      }
    });

    await runTest('T1-F03-03', 1, 'F03', async () => {
      const sitemapXml = readRoot('sitemap.xml');
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        assert.equal(snap.canonical, r.canonical, `${r.route} canonical mismatch`);
        assert.equal(snap.og.url, r.canonical, `${r.route} og:url mismatch`);
        assert.ok(sitemapXml.includes(`<loc>${r.canonical}</loc>`), `sitemap.xml missing ${r.canonical}`);
        const nodes = getAllJsonLdNodes(snap.jsonLdRaw.map((s) => JSON.parse(s)));
        assert.ok(
          nodes.some((n) => n.url === r.canonical || n['@id'] === r.canonical || JSON.stringify(n).includes(r.canonical)),
          `${r.route} JSON-LD missing canonical ${r.canonical}`
        );
      }
    });

    await runTest('T1-F03-04', 1, 'F03', async () => {
      for (const r of ROUTES.filter((x) => x.hasForm)) {
        const snap = desktopSnaps.get(r.route);
        assert.ok(snap.formInfo, `${r.route} missing #contatoForm`);
        for (const opt of SELECT_OPTIONS) {
          assert.ok(
            snap.formInfo.options.includes(opt),
            `${r.route} #servico missing option "${opt}"`
          );
        }
      }
    });

    await runTest('T1-F03-05', 1, 'F03', async () => {
      const checkedTargets = new Map();
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        for (const link of snap.links) {
          const href = link.href.trim();
          if (!href || href.startsWith('http://') || href.startsWith('https://') || href.startsWith('mailto:') || href.startsWith('tel:')) {
            continue;
          }
          const [rawPath, fragment] = href.split('#');
          const targetPath = rawPath ? (rawPath.startsWith('/') ? rawPath : `/${rawPath}`) : r.route;
          if (!checkedTargets.has(targetPath)) {
            const res = await fetchHttp(server.baseUrl, targetPath);
            assert.equal(res.status, 200, `Broken internal link ${href} on ${r.route} (status ${res.status})`);
            checkedTargets.set(targetPath, true);
          }
          if (fragment) {
            const targetSnap = desktopSnaps.get(targetPath);
            assert.ok(targetSnap, `Fragment link ${href} points to non-HTML route ${targetPath}`);
            assert.ok(
              targetSnap.ids.includes(fragment),
              `Dead #anchor "${fragment}" in link ${href} from ${r.route}`
            );
          }
        }
      }
    });

    await runTest('T1-F04-01', 1, 'F04', async () => {
      const cssRes = await fetchHttp(server.baseUrl, '/css/style.css');
      assert.equal(cssRes.status, 200, 'Expected 200 for /css/style.css');
      assert.ok(cssRes.contentType.includes('text/css'), `Bad MIME for style.css: ${cssRes.contentType}`);
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        assert.ok(
          snap.stylesheetLinks.some((h) => h.includes('/css/style.css')),
          `${r.route} missing /css/style.css link`
        );
        assert.ok(snap.computedFontFamily.length > 0, `${r.route} missing computed font-family`);
      }
    });

    await runTest('T1-F04-02', 1, 'F04', async () => {
      for (const routePath of ['/', '/servicos/consultoria-em-manutencao', '/politica-privacidade']) {
        await openClean(routePath);
        const { results: cr, hasBlueTone } = await measureContrastAndPalette(page);
        assert.ok(hasBlueTone, `${routePath} lacks blue primary palette tones`);
        for (const item of cr) {
          assert.ok(
            item.ratio >= 4.5,
            `${routePath} contrast for ${item.label} is ${item.ratio.toFixed(2)} (< 4.5)`
          );
        }
      }
    });

    await runTest('T1-F04-03', 1, 'F04', async () => {
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        assert.equal(snap.innerWidth, 1440, `${r.route} desktop innerWidth mismatch`);
        assert.ok(
          snap.scrollWidth <= snap.innerWidth,
          `${r.route} desktop overflow: scrollWidth ${snap.scrollWidth} > ${snap.innerWidth}`
        );
      }
    });

    await runTest('T1-F04-04', 1, 'F04', async () => {
      for (const r of ROUTES) {
        const snap = mobileSnaps.get(r.route);
        assert.equal(snap.innerWidth, 390, `${r.route} mobile innerWidth ${snap.innerWidth} !== 390 (check viewport meta)`);
        assert.ok(
          snap.scrollWidth <= snap.innerWidth,
          `${r.route} mobile overflow: scrollWidth ${snap.scrollWidth} > ${snap.innerWidth}`
        );
      }
    });

    await runTest('T1-F04-05', 1, 'F04', async () => {
      const home = desktopSnaps.get('/');
      assert.ok(home.cls <= 0.1, `Home CLS too high: ${home.cls}`);
      for (const img of home.imgs) {
        if (img.alt !== '') {
          assert.ok(Number(img.widthAttr) > 0 && Number(img.heightAttr) > 0, `Home img ${img.src} lacks explicit width/height`);
        }
      }
    });

    await runTest('T1-F05-01', 1, 'F05', async () => {
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        assert.equal(snap.navCount, 1, `${r.route} expected 1 primary <nav>, got ${snap.navCount}`);
        assert.ok(snap.hasSkipLink, `${r.route} missing a.skip-link[href="#conteudo-principal"]`);
        assert.ok(snap.hasMainTarget, `${r.route} missing #conteudo-principal`);
      }
    });

    await runTest('T1-F05-02', 1, 'F05', async () => {
      await openClean('/');
      await page.click('#services-menu-btn');
      const state = await page.evaluate(() => {
        const btn = document.querySelector('#services-menu-btn');
        const menu = document.querySelector('#services-menu');
        const rect = menu ? menu.getBoundingClientRect() : { width: 0, height: 0 };
        const links = menu ? Array.from(menu.querySelectorAll('a[href]')).map((a) => a.getAttribute('href')) : [];
        return {
          expanded: btn?.getAttribute('aria-expanded'),
          visible: Boolean(menu && !menu.hasAttribute('hidden') && rect.width > 0 && rect.height > 0),
          links,
        };
      });
      assert.equal(state.expanded, 'true', 'Expected #services-menu-btn aria-expanded="true"');
      assert.ok(state.visible, '#services-menu did not become visible on click');
      for (const svc of SERVICES) {
        assert.ok(state.links.includes(svc.route), `#services-menu missing ${svc.route}`);
      }
    });

    await runTest('T1-F05-03', 1, 'F05', async () => {
      await openClean('/', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await page.click('#mobile-menu-btn');
      const state = await page.evaluate(() => {
        const btn = document.querySelector('#mobile-menu-btn');
        const dlg = document.querySelector('#mobile-nav-dialog');
        const links = dlg ? Array.from(dlg.querySelectorAll('a[href]')).map((a) => a.getAttribute('href')) : [];
        return {
          expanded: btn?.getAttribute('aria-expanded'),
          open: Boolean(dlg && dlg.open),
          links,
        };
      });
      assert.equal(state.expanded, 'true');
      assert.ok(state.open, 'dialog#mobile-nav-dialog did not open');
      for (const svc of SERVICES) {
        assert.ok(state.links.includes(svc.route), `Mobile dialog missing ${svc.route}`);
      }
    });

    await runTest('T1-F05-04', 1, 'F05', async () => {
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        const activeLinks = snap.links.filter((l) => l.ariaCurrent === 'page');
        assert.ok(activeLinks.length >= 1, `${r.route} missing any link with aria-current="page"`);
        for (const l of activeLinks) {
          assert.equal(l.href, r.route, `${r.route} has aria-current="page" on wrong href ${l.href}`);
        }
      }
    });

    await runTest('T1-F05-05', 1, 'F05', async () => {
      for (const r of ROUTES.filter((x) => x.kind !== 'home')) {
        const snap = desktopSnaps.get(r.route);
        assert.ok(snap.breadcrumbInfo, `${r.route} missing breadcrumbs`);
        assert.ok(snap.breadcrumbInfo.hasOl, `${r.route} breadcrumbs missing <ol>`);
        assert.equal(snap.breadcrumbInfo.firstHref, '/', `${r.route} breadcrumb first link must be /`);
        assert.equal(snap.breadcrumbInfo.lastHref, r.route, `${r.route} breadcrumb last link must be ${r.route}`);
        assert.equal(snap.breadcrumbInfo.lastAriaCurrent, 'page', `${r.route} breadcrumb last link missing aria-current="page"`);
      }
    });

    await runTest('T1-F06-01', 1, 'F06', async () => {
      await openClean('/');
      const data = await fillValidForm(page);
      await page.click('#submitBtn');
      const statusText = await page.waitFor(() => {
        const el = document.querySelector('#form-status');
        return el && !el.hasAttribute('hidden') && el.textContent.trim().length > 0 ? el.textContent.trim() : null;
      });
      assert.match(statusText, /sucesso|recebida|enviada|obrigado/i, `Unexpected success message: ${statusText}`);
      assert.equal(page.recordedRequests.firestore.length, 1, 'Expected 1 Firestore POST');
      if (!onlineSdk) {
        const fsDoc = page.recordedRequests.firestore[0].parsedBody;
        assert.equal(fsDoc.nome, data.nome);
        assert.equal(fsDoc.email, data.email);
        assert.equal(fsDoc.servico, data.servico);
        assert.equal(fsDoc.mensagem, data.mensagem);
        assert.equal(fsDoc.status, 'novo');
      }
      assert.equal(page.recordedRequests.emailjs.length, 1, 'Expected 1 EmailJS POST');
      const ej = page.recordedRequests.emailjs[0].parsedBody;
      assert.equal(ej.service_id, EMAILJS_CONFIG.serviceId);
      assert.equal(ej.template_id, EMAILJS_CONFIG.templateId);
      assert.equal(ej.user_id, EMAILJS_CONFIG.publicKey);
    });

    await runTest('T1-F06-02', 1, 'F06', async () => {
      await openClean('/');
      await page.click('#submitBtn');
      const res = await page.evaluate(() => ({
        nomeInvalid: document.querySelector('#nome')?.getAttribute('aria-invalid'),
        emailInvalid: document.querySelector('#email')?.getAttribute('aria-invalid'),
        telInvalid: document.querySelector('#telefone')?.getAttribute('aria-invalid'),
        servInvalid: document.querySelector('#servico')?.getAttribute('aria-invalid'),
        msgInvalid: document.querySelector('#mensagem')?.getAttribute('aria-invalid'),
        lgpdInvalid: document.querySelector('#lgpd')?.getAttribute('aria-invalid'),
        nomeErrVisible: !document.querySelector('#nome-error')?.hasAttribute('hidden'),
        activeId: document.activeElement?.id,
      }));
      assert.equal(res.nomeInvalid, 'true');
      assert.equal(res.emailInvalid, 'true');
      assert.equal(res.telInvalid, 'true');
      assert.equal(res.servInvalid, 'true');
      assert.equal(res.msgInvalid, 'true');
      assert.equal(res.lgpdInvalid, 'true');
      assert.ok(res.nomeErrVisible, '#nome-error should be visible');
      assert.equal(res.activeId, 'nome', 'Focus should move to first invalid field (#nome)');
      assert.equal(page.recordedRequests.firestore.length, 0);
      assert.equal(page.recordedRequests.emailjs.length, 0);
    });

    await runTest('T1-F06-03', 1, 'F06', async () => {
      await openClean('/');
      await page.fill('#email', 'invalido');
      await page.pressKey('Tab');
      const invalidState = await page.evaluate(() => ({
        ariaInvalid: document.querySelector('#email')?.getAttribute('aria-invalid'),
        describedBy: document.querySelector('#email')?.getAttribute('aria-describedby') || '',
        errHidden: document.querySelector('#email-error')?.hasAttribute('hidden'),
        liveText: document.querySelector('#form-live-announcer')?.textContent.trim() || '',
      }));
      assert.equal(invalidState.ariaInvalid, 'true');
      assert.ok(invalidState.describedBy.includes('email-error'));
      assert.equal(invalidState.errHidden, false);
      assert.ok(invalidState.liveText.length > 0, '#form-live-announcer should announce error');

      await page.fill('#email', 'valido@empresa.com.br');
      const clearedState = await page.evaluate(() => ({
        ariaInvalid: document.querySelector('#email')?.getAttribute('aria-invalid'),
        errHidden: document.querySelector('#email-error')?.hasAttribute('hidden'),
      }));
      assert.equal(clearedState.ariaInvalid, 'false');
      assert.equal(clearedState.errHidden, true);
    });

    await runTest('T1-F06-04', 1, 'F06', async () => {
      await openClean('/');
      await page.fill('#telefone', '21976215799', { perChar: true });
      const val = await page.evaluate(() => document.querySelector('#telefone')?.value);
      assert.equal(val, '(21) 97621-5799');
    });

    await runTest('T1-F06-05', 1, 'F06', async () => {
      for (const svc of SERVICES) {
        const snap = desktopSnaps.get(svc.route);
        assert.equal(
          snap.formInfo?.servicoValue,
          svc.selectValue,
          `${svc.route} #servico pre-selected "${snap.formInfo?.servicoValue}" !== "${svc.selectValue}"`
        );
      }
    });

    await runTest('T1-F07-01', 1, 'F07', async () => {
      const home = desktopSnaps.get('/');
      assert.equal(home.h1s.length, 1);
      assert.ok(home.links.some((l) => l.href.includes('#contato')));
      assert.ok(home.links.some((l) => l.href.startsWith(BUSINESS.whatsappPrefix)));
      assert.ok(home.imgs.some((img) => img.src.includes('marcio.png') && img.naturalWidth > 0));
      assert.ok(/30/.test(home.bodyText), 'Home missing 30 years experience');
      assert.ok(home.bodyText.includes(BUSINESS.crea));
      assert.ok(/\bART\b/i.test(home.bodyText));
    });

    await runTest('T1-F07-02', 1, 'F07', async () => {
      const home = desktopSnaps.get('/');
      const svcCardHrefs = new Set(
        home.links
          .filter((l) => l.inServicosSection && l.href.startsWith('/servicos/'))
          .map((l) => l.href)
      );
      assert.equal(svcCardHrefs.size, 12, `Expected 12 service links in #servicos, got ${svcCardHrefs.size}`);
      for (const svc of SERVICES) {
        assert.ok(svcCardHrefs.has(svc.route), `#servicos missing card link for ${svc.route}`);
      }
    });

    await runTest('T1-F07-03', 1, 'F07', async () => {
      const home = desktopSnaps.get('/');
      assert.ok(home.ids.includes('diferenciais'), 'Home missing #diferenciais');
      assert.ok(home.ids.includes('processo'), 'Home missing #processo');
      assert.ok(/30\+/.test(home.bodyText), 'Home missing 30+ stat');
      assert.ok(/\b12\b/.test(home.bodyText), 'Home missing 12 stat');
      assert.ok(/\b4\b/.test(home.bodyText), 'Home missing 4-step process');
    });

    await runTest('T1-F07-04', 1, 'F07', async () => {
      await openClean('/');
      const count = await page.evaluate(() => document.querySelectorAll('#faq details').length);
      assert.ok(count >= 6, `Expected >= 6 FAQ <details>, got ${count}`);
      for (let i = 0; i < count; i++) {
        await page.click(`#faq details:nth-of-type(${i + 1}) summary`);
        const isOpen = await page.evaluate((idx) => document.querySelectorAll('#faq details')[idx]?.open, i);
        assert.equal(isOpen, true, `FAQ item ${i + 1} did not open on click`);
        await page.click(`#faq details:nth-of-type(${i + 1}) summary`);
        const isClosed = await page.evaluate((idx) => document.querySelectorAll('#faq details')[idx]?.open, i);
        assert.equal(isClosed, false, `FAQ item ${i + 1} did not close on second click`);
      }
    });

    await runTest('T1-F07-05', 1, 'F07', async () => {
      const home = desktopSnaps.get('/');
      const waLinks = home.links.filter((l) => l.href.startsWith(BUSINESS.whatsappPrefix));
      assert.ok(waLinks.length >= 2, 'Home should have multiple WhatsApp CTAs');
      assert.ok(home.links.some((l) => l.href === `mailto:${BUSINESS.email}`));
      assert.ok(
        home.bodyText.includes(BUSINESS.instagramHandle) ||
          home.links.some((l) => l.href.includes('msm_engenharia_e_consultoria'))
      );
    });

    await runTest('T1-F08-01', 1, 'F08', async () => {
      const res = await fetchHttp(server.baseUrl, '/politica-privacidade');
      assert.equal(res.status, 200);
      const priv = desktopSnaps.get('/politica-privacidade');
      assert.ok(priv.title.length > 0);
      assert.equal(priv.canonical, `${SITE_URL}/politica-privacidade`);
      assert.ok(!priv.robotsMetas.some((c) => c.includes('noindex')), 'Privacy page must NOT have noindex');
    });

    await runTest('T1-F08-02', 1, 'F08', async () => {
      const priv = desktopSnaps.get('/politica-privacidade');
      assert.equal(priv.h1s.length, 1);
      assert.ok(priv.h2s.length >= 2);
      assert.match(priv.bodyText, /Firebase|Firestore/i);
      assert.match(priv.bodyText, /EmailJS/i);
      assert.match(priv.bodyText, /Vercel/i);
      assert.match(priv.bodyText, /LGPD|13\.?709|Art\.?\s*18/i);
      assert.ok(priv.bodyText.includes(BUSINESS.email));
    });

    await runTest('T1-F08-03', 1, 'F08', async () => {
      await openClean('/');
      await page.waitForNavigation(() => page.click('#contatoForm a[href="/politica-privacidade"]'));
      const pathname = await page.evaluate(() => location.pathname);
      assert.equal(pathname, '/politica-privacidade');
    });

    await runTest('T1-F08-04', 1, 'F08', async () => {
      for (const routePath of ['/', '/servicos/combate-a-incendio']) {
        await openClean(routePath);
        await page.waitForNavigation(() => page.click('footer a[href="/politica-privacidade"]'));
        const pathname = await page.evaluate(() => location.pathname);
        assert.equal(pathname, '/politica-privacidade');
      }
    });

    await runTest('T1-F08-05', 1, 'F08', async () => {
      const priv = desktopSnaps.get('/politica-privacidade');
      assert.ok(priv.breadcrumbInfo);
      assert.equal(priv.breadcrumbInfo.firstHref, '/');
      assert.equal(priv.breadcrumbInfo.lastHref, '/politica-privacidade');
      assert.equal(priv.breadcrumbInfo.lastAriaCurrent, 'page');
    });

    await runTest('T1-F09-01', 1, 'F09', async () => {
      for (const svc of SERVICES) {
        const res = await fetchHttp(server.baseUrl, svc.route);
        assert.equal(res.status, 200, `${svc.route} returned ${res.status}`);
        assert.ok(res.contentType.includes('text/html'));
      }
    });

    await runTest('T1-F09-02', 1, 'F09', async () => {
      for (const svc of SERVICES) {
        const snap = desktopSnaps.get(svc.route);
        assert.ok(snap.title.length > 10, `${svc.route} title too short`);
        assert.ok(snap.description.length >= 60, `${svc.route} meta description too short`);
        assert.equal(snap.h1s.length, 1, `${svc.route} must have exactly 1 <h1>`);
        assert.ok(snap.h2s.length >= 2, `${svc.route} needs >= 2 <h2>s`);
        assert.match(snap.bodyText, /Rio de Janeiro|\bRJ\b/i);
      }
    });

    await runTest('T1-F09-03', 1, 'F09', async () => {
      for (const svc of SERVICES) {
        const snap = desktopSnaps.get(svc.route);
        for (const normRegex of svc.norms) {
          assert.match(
            snap.bodyText,
            normRegex,
            `${svc.route} missing required norm keyword matching ${normRegex}`
          );
        }
      }
    });

    await runTest('T1-F09-04', 1, 'F09', async () => {
      for (const svc of SERVICES) {
        const snap = desktopSnaps.get(svc.route);
        assert.ok(snap.bodyText.includes(BUSINESS.responsible), `${svc.route} missing Marcio Menezes`);
        assert.ok(snap.bodyText.includes(BUSINESS.crea), `${svc.route} missing CREA-RJ`);
        assert.ok(/\bART\b/i.test(snap.bodyText), `${svc.route} missing ART`);
        assert.ok(snap.links.some((l) => l.href.startsWith(BUSINESS.whatsappPrefix)), `${svc.route} missing WhatsApp CTA`);
        assert.ok(snap.links.some((l) => l.href === `mailto:${BUSINESS.email}`), `${svc.route} missing mailto CTA`);
        assert.ok(snap.formInfo, `${svc.route} missing #contatoForm`);
      }
    });

    await runTest('T1-F09-05', 1, 'F09', async () => {
      for (const svc of SERVICES) {
        const snap = desktopSnaps.get(svc.route);
        const navOrFooterTargets = new Set(
          snap.links
            .filter((l) => l.href.startsWith('/servicos/'))
            .map((l) => l.href)
        );
        for (const other of SERVICES) {
          assert.ok(navOrFooterTargets.has(other.route), `${svc.route} missing cross-link to ${other.route}`);
        }
      }
    });

    await runTest('T1-F10-01', 1, 'F10', async () => {
      const home = desktopSnaps.get('/');
      const nodes = getAllJsonLdNodes(home.jsonLdRaw.map((s) => JSON.parse(s)));
      const prof = nodes.find((n) => hasJsonLdType(n, 'ProfessionalService'));
      assert.ok(prof, 'Home JSON-LD missing @type: "ProfessionalService"');
      const serialized = JSON.stringify(prof);
      assert.ok(serialized.includes(BUSINESS.name));
      assert.ok(serialized.includes(BUSINESS.creaNumber));
      assert.ok(serialized.includes('Rio de Janeiro'));
      assert.ok(serialized.includes('97621-5799'));
      assert.ok(prof.hasOfferCatalog, 'Home JSON-LD missing hasOfferCatalog');
      const items = prof.hasOfferCatalog.itemListElement || [];
      assert.equal(items.length, 12, `OfferCatalog expected 12 services, got ${items.length}`);
    });

    await runTest('T1-F10-02', 1, 'F10', async () => {
      for (const svc of SERVICES) {
        const snap = desktopSnaps.get(svc.route);
        const nodes = getAllJsonLdNodes(snap.jsonLdRaw.map((s) => JSON.parse(s)));
        const svcNode = nodes.find((n) => hasJsonLdType(n, 'Service'));
        assert.ok(svcNode, `${svc.route} JSON-LD missing @type: "Service"`);
        assert.ok(JSON.stringify(svcNode).includes(`${SITE_URL}${svc.route}`), `${svc.route} Service JSON-LD missing canonical URL`);
        assert.ok(JSON.stringify(svcNode).includes('Rio de Janeiro'), `${svc.route} Service JSON-LD missing Rio de Janeiro`);
        const bcNode = nodes.find((n) => hasJsonLdType(n, 'BreadcrumbList'));
        assert.ok(bcNode, `${svc.route} JSON-LD missing @type: "BreadcrumbList"`);
        assert.equal(bcNode.itemListElement?.length, 3, `${svc.route} BreadcrumbList expected 3 items`);
      }
    });

    await runTest('T1-F10-03', 1, 'F10', async () => {
      for (const r of ROUTES) {
        const raw = readRoot(r.file);
        assert.ok(!raw.includes('EngineeringBusiness'), `${r.file} contains invalid EngineeringBusiness`);
        const snap = desktopSnaps.get(r.route);
        assert.ok(!snap.robotsMetas.some((c) => c.includes('noindex')), `${r.route} contains noindex`);
      }
    });

    await runTest('T1-F10-04', 1, 'F10', async () => {
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        assert.ok(snap.og.title.length > 0, `${r.route} missing og:title`);
        assert.ok(snap.og.description.length > 0, `${r.route} missing og:description`);
        assert.equal(snap.og.url, r.canonical, `${r.route} og:url mismatch`);
        assert.ok(snap.og.image.startsWith(`${SITE_URL}/assets/`), `${r.route} og:image invalid: ${snap.og.image}`);
      }
    });

    await runTest('T1-F10-05', 1, 'F10', async () => {
      const titles = new Set();
      const descs = new Set();
      const h1s = new Set();
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        titles.add(snap.title);
        descs.add(snap.description);
        h1s.add(snap.h1s[0]);
      }
      assert.equal(titles.size, 14, `Expected 14 unique titles, got ${titles.size}`);
      assert.equal(descs.size, 14, `Expected 14 unique descriptions, got ${descs.size}`);
      assert.equal(h1s.size, 14, `Expected 14 unique h1s, got ${h1s.size}`);
    });

    await runTest('T1-F11-01', 1, 'F11', async () => {
      const vj = JSON.parse(readRoot('vercel.json'));
      assert.equal(vj.cleanUrls, true);
      assert.equal(vj.trailingSlash, false);
      assert.ok(Array.isArray(vj.headers), 'vercel.json missing headers array');
      const assetRule = vj.headers.find((h) => h.source === '/assets/(.*)');
      assert.ok(assetRule, 'vercel.json missing /assets/(.*) cache header rule');
      const cacheHdr = assetRule.headers.find((x) => x.key.toLowerCase() === 'cache-control');
      assert.ok(cacheHdr && cacheHdr.value.includes('max-age=31536000') && cacheHdr.value.includes('immutable'));
      const globalRule = vj.headers.find((h) => h.source === '/(.*)');
      assert.ok(globalRule, 'vercel.json missing /(.*) security headers');
      const keys = globalRule.headers.map((x) => x.key.toLowerCase());
      for (const reqHdr of ['x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy']) {
        assert.ok(keys.includes(reqHdr), `vercel.json missing security header ${reqHdr}`);
      }
    });

    await runTest('T1-F11-02', 1, 'F11', async () => {
      const res = await fetchHttp(server.baseUrl, '/robots.txt');
      assert.equal(res.status, 200);
      assert.match(res.text, /User-agent:\s*\*/i);
      assert.match(res.text, /Allow:\s*\//i);
      assert.ok(res.text.includes(`Sitemap: ${SITE_URL}/sitemap.xml`));
      assert.ok(!/^\s*Disallow:\s*\/\s*$/m.test(res.text), 'robots.txt must not block entire site');
    });

    await runTest('T1-F11-03', 1, 'F11', async () => {
      const res = await fetchHttp(server.baseUrl, '/sitemap.xml');
      assert.equal(res.status, 200);
      assert.ok(res.text.includes('<?xml') && res.text.includes('<urlset'));
      const locs = Array.from(res.text.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1].trim());
      assert.equal(locs.length, 14, `sitemap.xml expected 14 <loc>, got ${locs.length}`);
      const expectedLocs = new Set(ROUTES.map((r) => r.canonical));
      for (const loc of locs) {
        assert.ok(expectedLocs.has(loc), `Unexpected <loc> in sitemap.xml: ${loc}`);
      }
      assert.equal(new Set(locs).size, 14);
    });

    await runTest('T1-F11-04', 1, 'F11', async () => {
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        assert.equal(
          snap.inlineHandlerAttrs.length,
          0,
          `${r.route} has inline JS event handlers: ${snap.inlineHandlerAttrs.join(', ')}`
        );
      }
    });

    await runTest('T1-F11-05', 1, 'F11', async () => {
      for (const r of ROUTES.filter((x) => x.hasForm)) {
        const snap = desktopSnaps.get(r.route);
        const cdnScripts = snap.scripts.filter((s) => s.src.startsWith('https://'));
        assert.ok(cdnScripts.some((s) => s.src.includes('firebase-app-compat.js') && s.src.includes('10.12.0')));
        assert.ok(cdnScripts.some((s) => s.src.includes('firebase-firestore-compat.js') && s.src.includes('10.12.0')));
        assert.ok(cdnScripts.some((s) => s.src.includes('@emailjs/browser@4')));
        for (const s of cdnScripts) {
          assert.equal(s.crossorigin, 'anonymous', `${r.route} script ${s.src} missing crossorigin="anonymous"`);
          assert.equal(s.referrerpolicy, 'no-referrer', `${r.route} script ${s.src} missing referrerpolicy="no-referrer"`);
        }
      }
    });

    await runTest('T1-F12-01', 1, 'F12', async () => {
      const ok = await fetchHttp(server.baseUrl, '/servicos/combate-a-incendio');
      assert.equal(ok.status, 200);
      const redirHtml = await fetchHttp(server.baseUrl, '/servicos/combate-a-incendio.html');
      assert.equal(redirHtml.status, 308);
      const redirSlash = await fetchHttp(server.baseUrl, '/servicos/combate-a-incendio/');
      assert.equal(redirSlash.status, 308);
      const missing = await fetchHttp(server.baseUrl, '/rota-nao-existe-e2e');
      assert.equal(missing.status, 404);
    });

    await runTest('T1-F12-02', 1, 'F12', async () => {
      const testDir = import.meta.dirname;
      const testFiles = fs.readdirSync(testDir).filter((f) => f.endsWith('.mjs'));
      const importPattern = /(?:from|import\(|readFileSync|readFile)\s*\(?\s*['"`][^'"`]*(?:scripts\/build\.mjs|src\/templates|src\/data)/;
      for (const f of testFiles) {
        const content = fs.readFileSync(path.join(testDir, f), 'utf8');
        assert.ok(!importPattern.test(content), `Opaque-box violation in tests/${f}`);
      }
    });

    await runTest('T1-F12-03', 1, 'F12', async () => {
      await openClean('/');
      await fillValidForm(page);
      await page.click('#submitBtn');
      await page.waitFor(() => {
        const el = document.querySelector('#form-status');
        return el && !el.hasAttribute('hidden') && el.textContent.trim().length > 0;
      });
      assert.ok(page.recordedRequests.firestore.length === 1, 'Firestore request must be intercepted');
      assert.ok(page.recordedRequests.emailjs.length === 1, 'EmailJS request must be intercepted');
      if (!onlineSdk) {
        const externalNonLocal = page.recordedRequests.allExternal.every(
          (r) =>
            r.url.includes('gstatic.com') ||
            r.url.includes('cdn.jsdelivr.net') ||
            r.url.includes('googleapis.com') ||
            r.url.includes('emailjs.com') ||
            r.url.includes('vercel')
        );
        assert.ok(externalNonLocal);
      }
    });

    await runTest('T1-F12-04', 1, 'F12', async () => {
      assert.equal(ROUTES.length, 14);
      assert.equal(desktopSnaps.size, 14);
      assert.equal(mobileSnaps.size, 14);
    });

    await runTest('T1-F12-05', 1, 'F12', async () => {
      assert.equal(desktopSnaps.get('/').innerWidth, 1440);
      assert.equal(mobileSnaps.get('/').innerWidth, 390);
    });

    await runTest('T1-F13-01', 1, 'F13', async () => {
      for (const r of ROUTES) {
        const d = desktopSnaps.get(r.route);
        assert.equal(d.consoleErrors.length, 0, `${r.route} console errors: ${d.consoleErrors.join('; ')}`);
        assert.equal(d.pageErrors.length, 0, `${r.route} page errors: ${d.pageErrors.join('; ')}`);
        assert.equal(d.failedRequests.length, 0, `${r.route} failed local requests: ${JSON.stringify(d.failedRequests)}`);
      }
    });

    await runTest('T1-F13-02', 1, 'F13', async () => {
      for (const routePath of ['/', '/servicos/combate-a-incendio']) {
        await openClean(routePath);
        await page.setEmulatedMedia({
          features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
        });
        await page.goto(`${server.baseUrl}${routePath}`);
        assert.equal(page.pageErrors.length, 0);
        assert.equal(page.consoleErrors.length, 0);
        await page.click('#services-menu-btn');
        const expanded = await page.evaluate(() => document.querySelector('#services-menu-btn')?.getAttribute('aria-expanded'));
        assert.equal(expanded, 'true');
      }
    });

    await runTest('T1-F13-03', 1, 'F13', async () => {
      await openClean('/');
      await page.setEmulatedMedia({
        features: [{ name: 'forced-colors', value: 'active' }],
      });
      await page.goto(`${server.baseUrl}/`);
      const check = await page.evaluate(() => {
        const navCurrent = document.querySelector('a[aria-current="page"]');
        const submitBtn = document.querySelector('#submitBtn');
        return {
          hasNavCurrent: Boolean(navCurrent),
          hasSubmitBtn: Boolean(submitBtn && submitBtn.getBoundingClientRect().height > 0),
        };
      });
      assert.ok(check.hasNavCurrent);
      assert.ok(check.hasSubmitBtn);
    });

    await runTest('T1-F13-04', 1, 'F13', async () => {
      await openClean('/');
      await page.pressKey('Tab');
      const firstId = await page.evaluate(() => document.activeElement?.className || '');
      assert.ok(firstId.includes('skip-link'), `Expected first Tab to focus skip-link, got "${firstId}"`);
      await page.pressKey('Enter');
      await page.focus('#services-menu-btn');
      await page.pressKey('Enter');
      assert.equal(await page.evaluate(() => document.querySelector('#services-menu-btn')?.getAttribute('aria-expanded')), 'true');
      await page.pressKey('Escape');
      assert.equal(await page.evaluate(() => document.querySelector('#services-menu-btn')?.getAttribute('aria-expanded')), 'false');
    });

    await runTest('T1-F13-05', 1, 'F13', async () => {
      await openClean('/');
      await fillValidForm(page, {
        nome: '<script>alert("xss")</script> Maria',
        mensagem: '<img src=x onerror=alert(2)> Preciso de laudo técnico urgente.',
      });
      await page.click('#submitBtn');
      await page.waitFor(() => {
        const el = document.querySelector('#form-status');
        return el && !el.hasAttribute('hidden') && el.textContent.trim().length > 0;
      });
      assert.equal(page.dialogs.length, 0, `Unexpected alert/dialog triggered: ${JSON.stringify(page.dialogs)}`);
      assert.equal(page.pageErrors.length, 0);
    });

    // =========================================================================
    // TIER 2 — BOUNDARY & CORNER CASES (65 TESTS: T2-F01-01 .. T2-F13-05)
    // =========================================================================

    await runTest('T2-F01-01', 2, 'F01', async () => {
      assert.ok(existsRoot('assets/favicon.png'));
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        assert.ok(snap.icons.some((i) => i.href.includes('favicon-32.png')));
        assert.ok(snap.icons.some((i) => i.href.includes('apple-touch-icon.png')));
      }
    });

    await runTest('T2-F01-02', 2, 'F01', async () => {
      const rules = readRoot('firestore.rules');
      assert.match(rules, /nome\.size\(\)\s*>=\s*3\s*&&\s*request\.resource\.data\.nome\.size\(\)\s*<=\s*120/);
      assert.match(rules, /email\.size\(\)\s*>=\s*5\s*&&\s*request\.resource\.data\.email\.size\(\)\s*<=\s*160/);
      assert.match(rules, /telefone\.size\(\)\s*>=\s*10/);
      assert.match(rules, /servico\.size\(\)\s*>=\s*2/);
      assert.match(rules, /mensagem\.size\(\)\s*>=\s*10\s*&&\s*request\.resource\.data\.mensagem\.size\(\)\s*<=\s*3000/);
    });

    await runTest('T2-F01-03', 2, 'F01', async () => {
      for (const rel of ['assets/hero.png', 'assets/logo.png']) {
        const st = fs.statSync(path.join(absRoot, rel));
        assert.ok(st.size > 50 * 1024, `${rel} size ${st.size} <= 50KB`);
        const png = parsePngInfo(fs.readFileSync(path.join(absRoot, rel)));
        assert.ok(png.valid);
      }
    });

    await runTest('T2-F01-04', 2, 'F01', async () => {
      const res = await fetchHttp(server.baseUrl, '/assets/missing-e2e.png');
      assert.equal(res.status, 404);
    });

    await runTest('T2-F01-05', 2, 'F01', async () => {
      for (const snap of [desktopSnaps.get('/'), mobileSnaps.get('/')]) {
        const marcio = snap.imgs.find((i) => i.src.includes('marcio.png'));
        assert.ok(marcio && marcio.naturalWidth > 0);
        assert.ok(marcio.renderedWidth <= snap.innerWidth);
      }
    });

    await runTest('T2-F02-01', 2, 'F02', async () => {
      for (const r of ROUTES.filter((x) => x.kind !== 'privacy')) {
        const snap = desktopSnaps.get(r.route);
        for (const img of snap.imgs) {
          if (!img.alt) continue;
          assert.ok(
            !/^(Imagem de|Foto de|Image of)/i.test(img.alt.trim()) && !/\.png$/i.test(img.alt.trim()),
            `${r.route} bad alt: "${img.alt}"`
          );
        }
      }
    });

    await runTest('T2-F02-02', 2, 'F02', async () => {
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        for (const img of snap.imgs) {
          if (img.ariaHidden === 'true') {
            assert.equal(
              img.alt,
              '',
              `${r.route} <img aria-hidden="true"> (${img.src}) must have empty alt=""`
            );
          }
          if (img.alt === '' && img.isVisible) {
            assert.ok(
              img.complete && img.naturalWidth > 0,
              `${r.route} visible decorative <img alt=""> (${img.src}) failed to load`
            );
          }
        }
      }
    });

    await runTest('T2-F02-03', 2, 'F02', async () => {
      for (const svc of SERVICES) {
        const snap = desktopSnaps.get(svc.route);
        const img = snap.imgs.find((i) => i.src.includes(svc.slug));
        assert.ok(img, `${svc.route} missing fallback <img src="...${svc.slug}...">`);
        for (const srcObj of img.sources) {
          const urlPath = srcObj.srcset.split(/\s+/)[0];
          const res = await fetchHttp(server.baseUrl, urlPath);
          assert.equal(res.status, 200, `Broken <source> ${urlPath}`);
        }
      }
    });

    await runTest('T2-F02-04', 2, 'F02', async () => {
      const home = desktopSnaps.get('/');
      const cardImgs = home.imgs.filter((i) => i.inServicesGrid);
      assert.equal(cardImgs.length, 12);
      for (const img of cardImgs) {
        assert.equal(img.loading, 'lazy', `Service card img ${img.src} must use loading="lazy"`);
        assert.notEqual(img.fetchpriority, 'low');
      }
    });

    await runTest('T2-F02-05', 2, 'F02', async () => {
      for (const svc of SERVICES) {
        const buf = fs.readFileSync(path.join(absRoot, svc.image.replace(/^\//, '')));
        const png = parsePngInfo(buf);
        assert.ok(png.valid && png.width >= 800);
        const ratio = png.width / png.height;
        assert.ok(ratio >= 1.6 && ratio <= 1.9, `${svc.slug} aspect ratio ${ratio.toFixed(2)} not ~16:9`);
      }
    });

    await runTest('T2-F03-01', 2, 'F03', async () => {
      for (const r of ROUTES) {
        const raw = readRoot(r.file);
        assert.ok(
          !/\b(TODO|TBD|FIXME)\b/.test(raw) && !/example\.com|00000-0000/i.test(raw),
          `${r.file} contains placeholder token`
        );
      }
    });

    await runTest('T2-F03-02', 2, 'F03', async () => {
      for (const r of ROUTES) {
        const raw = readRoot(r.file);
        assert.ok(!raw.includes('http://msm-engenharia.vercel.app'), `${r.file} contains non-HTTPS canonical URL`);
      }
    });

    await runTest('T2-F03-03', 2, 'F03', async () => {
      for (const svc of SERVICES) {
        const snap = desktopSnaps.get(svc.route);
        const waLinks = snap.links.filter((l) => l.href.startsWith(BUSINESS.whatsappPrefix));
        assert.ok(waLinks.length > 0);
        for (const l of waLinks) {
          if (l.target === '_blank') {
            assert.ok(l.rel.includes('noopener'), `${svc.route} WhatsApp target=_blank missing noopener`);
          }
        }
      }
    });

    await runTest('T2-F03-04', 2, 'F03', async () => {
      const cfg = readRoot('js/config.js');
      assert.ok(cfg.includes(EMAILJS_CONFIG.serviceId));
      assert.ok(cfg.includes(EMAILJS_CONFIG.templateId));
      assert.ok(cfg.includes(EMAILJS_CONFIG.publicKey));
    });

    await runTest('T2-F03-05', 2, 'F03', async () => {
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        assert.equal(snap.lang, 'pt-BR', `${r.route} <html lang> expected pt-BR, got ${snap.lang}`);
        assert.equal(snap.charset, 'utf-8', `${r.route} <meta charset> expected utf-8, got ${snap.charset}`);
      }
    });

    await runTest('T2-F04-01', 2, 'F04', async () => {
      for (const r of ROUTES) {
        const snap = mobileSnaps.get(r.route);
        assert.ok(snap.scrollWidth <= 390, `${r.route} overflow at 390px: ${snap.scrollWidth}`);
      }
    });

    await runTest('T2-F04-02', 2, 'F04', async () => {
      for (const routePath of ['/', '/servicos/seguranca-de-maquinas-nr-12']) {
        await openClean(routePath, { width: 320, height: 568, deviceScaleFactor: 2, mobile: true });
        const box = await page.evaluate(() => ({
          innerWidth: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
        }));
        assert.equal(box.innerWidth, 320);
        assert.ok(box.scrollWidth <= 320, `${routePath} overflow at 320px: ${box.scrollWidth}`);
      }
    });

    await runTest('T2-F04-03', 2, 'F04', async () => {
      await openClean('/');
      const clipped = await page.evaluate(() => {
        document.documentElement.style.fontSize = '32px';
        const cards = Array.from(
          document.querySelectorAll('#servicos a, #servicos article, #servicos .service-card')
        );
        const isClippedOverflow = (val) => val === 'hidden' || val === 'clip';
        return cards.some((el) => {
          const st = getComputedStyle(el);
          const xClipped =
            (isClippedOverflow(st.overflowX) || isClippedOverflow(st.overflow)) &&
            el.scrollWidth > el.clientWidth + 4;
          const yClipped =
            (isClippedOverflow(st.overflowY) || isClippedOverflow(st.overflow)) &&
            el.scrollHeight > el.clientHeight + 4;
          return xClipped || yClipped;
        });
      });
      assert.equal(clipped, false, 'Enlarged font-size caused clipped card content');
    });

    await runTest('T2-F04-04', 2, 'F04', async () => {
      for (const routePath of ['/', '/politica-privacidade', '/servicos/combate-a-incendio']) {
        await openClean(routePath, { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
        const layout = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          mainWidth: document.querySelector('main')?.getBoundingClientRect().width || 0,
        }));
        assert.ok(layout.scrollWidth <= 1920);
        assert.ok(layout.mainWidth > 0);
      }
    });

    await runTest('T2-F04-05', 2, 'F04', async () => {
      for (const routePath of ['/', '/servicos/estruturas-metalicas']) {
        const snap = desktopSnaps.get(routePath);
        assert.equal(snap.colorSchemeContent, 'light', `${routePath} missing <meta name="color-scheme" content="light">`);
      }
    });

    await runTest('T2-F05-01', 2, 'F05', async () => {
      await openClean('/');
      await page.click('#services-menu-btn');
      const opened = await page.evaluate(() => {
        const btn = document.querySelector('#services-menu-btn');
        const menu = document.querySelector('#services-menu');
        const st = menu ? getComputedStyle(menu) : null;
        const rect = menu ? menu.getBoundingClientRect() : { width: 0, height: 0 };
        const isClosed =
          !menu ||
          (menu.hasAttribute('popover') && !menu.matches(':popover-open')) ||
          st.display === 'none' ||
          st.visibility === 'hidden' ||
          rect.width === 0 ||
          rect.height === 0;
        return { expanded: btn?.getAttribute('aria-expanded'), isClosed };
      });
      assert.equal(opened.expanded, 'true');
      assert.equal(opened.isClosed, false, '#services-menu must be visible when opened');

      await page.pressKey('Escape');
      const after = await page.evaluate(() => {
        const btn = document.querySelector('#services-menu-btn');
        const menu = document.querySelector('#services-menu');
        const st = menu ? getComputedStyle(menu) : null;
        const rect = menu ? menu.getBoundingClientRect() : { width: 0, height: 0 };
        const isClosed =
          !menu ||
          (menu.hasAttribute('popover') && !menu.matches(':popover-open')) ||
          st.display === 'none' ||
          st.visibility === 'hidden' ||
          rect.width === 0 ||
          rect.height === 0;
        return {
          expanded: btn?.getAttribute('aria-expanded'),
          activeId: document.activeElement?.id,
          isClosed,
        };
      });
      assert.equal(after.expanded, 'false');
      assert.equal(after.isClosed, true, '#services-menu must be hidden/closed after Escape');
      assert.equal(after.activeId, 'services-menu-btn');
    });

    await runTest('T2-F05-02', 2, 'F05', async () => {
      await openClean('/');
      await page.click('#services-menu-btn');
      const opened = await page.evaluate(() => {
        const btn = document.querySelector('#services-menu-btn');
        const menu = document.querySelector('#services-menu');
        const st = menu ? getComputedStyle(menu) : null;
        const rect = menu ? menu.getBoundingClientRect() : { width: 0, height: 0 };
        const isClosed =
          !menu ||
          (menu.hasAttribute('popover') && !menu.matches(':popover-open')) ||
          st.display === 'none' ||
          st.visibility === 'hidden' ||
          rect.width === 0 ||
          rect.height === 0;
        return { expanded: btn?.getAttribute('aria-expanded'), isClosed };
      });
      assert.equal(opened.expanded, 'true');
      assert.equal(opened.isClosed, false, '#services-menu must be visible when opened');

      await page.click('main h1');
      const after = await page.evaluate(() => {
        const btn = document.querySelector('#services-menu-btn');
        const menu = document.querySelector('#services-menu');
        const st = menu ? getComputedStyle(menu) : null;
        const rect = menu ? menu.getBoundingClientRect() : { width: 0, height: 0 };
        const isClosed =
          !menu ||
          (menu.hasAttribute('popover') && !menu.matches(':popover-open')) ||
          st.display === 'none' ||
          st.visibility === 'hidden' ||
          rect.width === 0 ||
          rect.height === 0;
        return {
          expanded: btn?.getAttribute('aria-expanded'),
          isClosed,
        };
      });
      assert.equal(after.expanded, 'false');
      assert.equal(after.isClosed, true, '#services-menu must be hidden/closed after outside click');
    });

    await runTest('T2-F05-03', 2, 'F05', async () => {
      await openClean('/', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await page.click('#mobile-menu-btn');
      assert.equal(await page.evaluate(() => document.querySelector('#mobile-nav-dialog')?.open), true);
      await page.pressKey('Escape');
      const after = await page.evaluate(() => ({
        open: Boolean(document.querySelector('#mobile-nav-dialog')?.open),
        expanded: document.querySelector('#mobile-menu-btn')?.getAttribute('aria-expanded'),
      }));
      assert.equal(after.open, false);
      assert.equal(after.expanded, 'false');
    });

    await runTest('T2-F05-04', 2, 'F05', async () => {
      await openClean('/', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await page.click('#mobile-menu-btn');
      assert.equal(await page.evaluate(() => document.querySelector('#mobile-nav-dialog')?.open), true);
      await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await page.waitFor(() => {
        const dlg = document.querySelector('#mobile-nav-dialog');
        return dlg && !dlg.open;
      });
    });

    await runTest('T2-F05-05', 2, 'F05', async () => {
      for (const r of ROUTES.filter((x) => x.kind !== 'home')) {
        const snap = desktopSnaps.get(r.route);
        assert.equal(snap.breadcrumbInfo?.literalSeps, false, `${r.route} has literal / or > inside breadcrumb DOM`);
      }
    });

    await runTest('T2-F06-01', 2, 'F06', async () => {
      const home = desktopSnaps.get('/');
      for (const item of home.formInfo.initialInvalid) {
        assert.equal(item.ariaInvalid, 'false', `#${item.id} initial aria-invalid should be false`);
        assert.equal(item.errHidden, true, `#${item.id}-error should be hidden initially`);
        assert.ok(!item.ariaDescribedBy.includes(`${item.id}-error`), `#${item.id} should not reference hidden error`);
      }
    });

    await runTest('T2-F06-02', 2, 'F06', async () => {
      await openClean('/');
      await page.fill('#nome', 'Ab');
      await page.pressKey('Tab');
      assert.equal(await page.evaluate(() => document.querySelector('#nome')?.getAttribute('aria-invalid')), 'true');
      await page.fill('#nome', 'Ana');
      assert.equal(await page.evaluate(() => document.querySelector('#nome')?.getAttribute('aria-invalid')), 'false');
      assert.equal(await page.evaluate(() => document.querySelector('#nome')?.getAttribute('maxlength')), '120');
    });

    await runTest('T2-F06-03', 2, 'F06', async () => {
      await openClean('/');
      for (const bad of ['a@b', 'user@domain']) {
        await page.fill('#email', bad);
        await page.pressKey('Tab');
        assert.equal(
          await page.evaluate(() => document.querySelector('#email')?.getAttribute('aria-invalid')),
          'true',
          `Email "${bad}" should fail`
        );
      }
      await page.fill('#email', 'a@b.co');
      assert.equal(await page.evaluate(() => document.querySelector('#email')?.getAttribute('aria-invalid')), 'false');
      assert.equal(await page.evaluate(() => document.querySelector('#email')?.getAttribute('maxlength')), '160');
    });

    await runTest('T2-F06-04', 2, 'F06', async () => {
      await openClean('/');
      await page.fill('#telefone', '219999999', { perChar: true });
      await page.pressKey('Tab');
      assert.equal(await page.evaluate(() => document.querySelector('#telefone')?.getAttribute('aria-invalid')), 'true');

      await page.fill('#telefone', '2122223333', { perChar: true });
      assert.equal(await page.evaluate(() => document.querySelector('#telefone')?.value), '(21) 2222-3333');
      assert.equal(await page.evaluate(() => document.querySelector('#telefone')?.getAttribute('aria-invalid')), 'false');

      await page.fill('#telefone', '2199999999999', { perChar: true });
      const val13 = await page.evaluate(() => document.querySelector('#telefone')?.value);
      assert.ok(val13.length <= 15, `Phone length ${val13.length} > 15`);
    });

    await runTest('T2-F06-05', 2, 'F06', async () => {
      await openClean('/');
      // Tab through untouched field must not trigger premature error
      await page.focus('#nome');
      await page.pressKey('Tab');
      assert.equal(await page.evaluate(() => document.querySelector('#nome')?.getAttribute('aria-invalid')), 'false');

      // Mensagem boundaries
      await page.fill('#mensagem', '123456789');
      await page.pressKey('Tab');
      assert.equal(await page.evaluate(() => document.querySelector('#mensagem')?.getAttribute('aria-invalid')), 'true');
      await page.fill('#mensagem', '          ');
      await page.pressKey('Tab');
      assert.equal(await page.evaluate(() => document.querySelector('#mensagem')?.getAttribute('aria-invalid')), 'true');
      await page.fill('#mensagem', 'Preciso de');
      assert.equal(await page.evaluate(() => document.querySelector('#mensagem')?.getAttribute('aria-invalid')), 'false');

      // Servico & LGPD + honeypot silent reset
      await fillValidForm(page, { servico: 'Outro' });
      await page.evaluate(() => {
        const hp = document.querySelector('#website');
        if (hp) hp.value = 'http://spam.example';
      });
      await page.click('#submitBtn');
      await waitAndVerifyHoneypot(page);
    });

    await runTest('T2-F07-01', 2, 'F07', async () => {
      await openClean('/');
      await page.pressKey('Tab');
      const isSkip = await page.evaluate(() => document.activeElement?.classList.contains('skip-link'));
      assert.ok(isSkip, 'First Tab element must be .skip-link');
      await page.pressKey('Enter');
      const targetId = await page.evaluate(() => document.activeElement?.id || location.hash);
      assert.ok(targetId.includes('conteudo-principal'));
    });

    await runTest('T2-F07-02', 2, 'F07', async () => {
      const home = desktopSnaps.get('/');
      assert.equal(home.faqHasHeadingInSummary, false, 'FAQ <summary> must not wrap heading tags');
    });

    await runTest('T2-F07-03', 2, 'F07', async () => {
      await openClean('/');
      await page.click('#faq details:nth-of-type(1) summary');
      await page.click('#faq details:nth-of-type(3) summary');
      const bothOpen = await page.evaluate(() => {
        const d = document.querySelectorAll('#faq details');
        return Boolean(d[0]?.open && d[2]?.open);
      });
      assert.equal(bothOpen, true, 'FAQ <details> should allow multiple items open simultaneously');
    });

    await runTest('T2-F07-04', 2, 'F07', async () => {
      await openClean('/');
      await fillValidForm(page, { empresa: '' });
      await page.click('#submitBtn');
      await page.waitFor(() => {
        const el = document.querySelector('#form-status');
        return el && !el.hasAttribute('hidden') && el.textContent.trim().length > 0;
      });
      assert.equal(page.recordedRequests.firestore.length, 1);
      assert.equal(page.recordedRequests.emailjs.length, 1);
    });

    await runTest('T2-F07-05', 2, 'F07', async () => {
      await openClean('/');
      page.setInterception({ firestoreDelayMs: 500 });
      await fillValidForm(page);
      await page.click('#submitBtn');
      const disabledDuringFlight = await page.evaluate(() => Boolean(document.querySelector('#submitBtn')?.disabled));
      assert.equal(disabledDuringFlight, true, '#submitBtn must disable while request is in flight');
      await page.evaluate(() => document.querySelector('#submitBtn')?.click());
      await page.waitFor(() => {
        const btn = document.querySelector('#submitBtn');
        const st = document.querySelector('#form-status');
        return btn && !btn.disabled && st && !st.hasAttribute('hidden');
      });
      assert.equal(page.recordedRequests.firestore.length, 1, 'Double click triggered duplicate Firestore write');
    });

    await runTest('T2-F08-01', 2, 'F08', async () => {
      const priv = desktopSnaps.get('/politica-privacidade');
      assert.ok(!priv.robotsMetas.some((c) => c.includes('noindex') || c.includes('nofollow')));
    });

    await runTest('T2-F08-02', 2, 'F08', async () => {
      const priv = desktopSnaps.get('/politica-privacidade');
      assert.equal(priv.consoleErrors.length, 0);
      assert.equal(priv.pageErrors.length, 0);
    });

    await runTest('T2-F08-03', 2, 'F08', async () => {
      const privMob = mobileSnaps.get('/politica-privacidade');
      assert.ok(privMob.scrollWidth <= 390, `Privacy mobile overflow: ${privMob.scrollWidth}`);
    });

    await runTest('T2-F08-04', 2, 'F08', async () => {
      const priv = desktopSnaps.get('/politica-privacidade');
      assert.ok(priv.links.some((l) => l.href === `mailto:${BUSINESS.email}`));
      assert.ok(priv.links.some((l) => l.href.startsWith(BUSINESS.whatsappPrefix)));
    });

    await runTest('T2-F08-05', 2, 'F08', async () => {
      await openClean('/politica-privacidade');
      await page.waitForNavigation(() => page.click('nav[aria-label="Breadcrumbs"] a[href="/"]'));
      assert.equal(await page.evaluate(() => location.pathname), '/');
    });

    await runTest('T2-F09-01', 2, 'F09', async () => {
      await openClean('/servicos/combate-a-incendio');
      assert.equal(await page.evaluate(() => document.querySelector('#servico')?.value), 'Combate a incêndio');
      await page.evaluate(() => {
        document.querySelector('#contatoForm')?.reset();
      });
      assert.equal(await page.evaluate(() => document.querySelector('#servico')?.value), 'Combate a incêndio');
    });

    await runTest('T2-F09-02', 2, 'F09', async () => {
      const t = new Set();
      const d = new Set();
      const h = new Set();
      for (const svc of SERVICES) {
        const snap = desktopSnaps.get(svc.route);
        t.add(snap.title);
        d.add(snap.description);
        h.add(snap.h1s[0]);
      }
      assert.equal(t.size, 12);
      assert.equal(d.size, 12);
      assert.equal(h.size, 12);
    });

    await runTest('T2-F09-03', 2, 'F09', async () => {
      for (const routePath of ['/servicos/combate-a-incendio', '/servicos/perito-e-assistente-tecnico-judicial']) {
        const snap = mobileSnaps.get(routePath);
        assert.ok(snap.scrollWidth <= 390, `${routePath} overflow at 390px: ${snap.scrollWidth}`);
      }
    });

    await runTest('T2-F09-04', 2, 'F09', async () => {
      await openClean('/servicos/refrigeracao-e-ar-condicionado');
      await fillValidForm(page, { servico: 'Outro' });
      await page.click('#submitBtn');
      await waitForFormSubmitSettled(page);
      if (!onlineSdk) {
        assert.equal(page.recordedRequests.firestore[0].parsedBody.servico, 'Outro');
      }
    });

    await runTest('T2-F09-05', 2, 'F09', async () => {
      for (const vp of [
        { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false },
        { width: 390, height: 844, deviceScaleFactor: 2, mobile: true },
      ]) {
        await openClean('/servicos/caldeiras-e-vasos-de-pressao-nr-13', vp);
        const topCta = await page.evaluate(() => {
          const cta = document.querySelector('a[href="#contato"], a[href^="https://wa.me/5521976215799"]');
          if (!cta) return null;
          const r = cta.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, vh: window.innerHeight };
        });
        assert.ok(topCta && topCta.top < topCta.vh, `Above-the-fold CTA not visible at ${vp.width}x${vp.height}`);
      }
    });

    await runTest('T2-F10-01', 2, 'F10', async () => {
      const validContexts = new Set(['https://schema.org', 'http://schema.org']);
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        assert.ok(snap.jsonLdRaw.length > 0, `${r.route} missing JSON-LD`);
        for (const raw of snap.jsonLdRaw) {
          const parsed = JSON.parse(raw);
          const items = Array.isArray(parsed) ? parsed : [parsed];
          assert.ok(items.length > 0, `${r.route} JSON-LD array is empty`);
          for (const item of items) {
            assert.ok(
              item && typeof item === 'object' && validContexts.has(item['@context']),
              `${r.route} JSON-LD invalid @context: ${item?.['@context']}`
            );
          }
        }
      }
    });

    await runTest('T2-F10-02', 2, 'F10', async () => {
      const home = desktopSnaps.get('/');
      const nodes = getAllJsonLdNodes(home.jsonLdRaw.map((s) => JSON.parse(s)));
      const prof = nodes.find((n) => hasJsonLdType(n, 'ProfessionalService'));
      const serialized = JSON.stringify(prof.hasOfferCatalog);
      for (const svc of SERVICES) {
        assert.ok(serialized.includes(svc.route), `OfferCatalog missing ${svc.route}`);
      }
    });

    await runTest('T2-F10-03', 2, 'F10', async () => {
      for (const svc of SERVICES) {
        const snap = desktopSnaps.get(svc.route);
        const nodes = getAllJsonLdNodes(snap.jsonLdRaw.map((s) => JSON.parse(s)));
        const bc = nodes.find((n) => hasJsonLdType(n, 'BreadcrumbList'));
        assert.deepEqual(
          bc.itemListElement.map((x) => x.position),
          [1, 2, 3],
          `${svc.route} BreadcrumbList positions invalid`
        );
      }
    });

    await runTest('T2-F10-04', 2, 'F10', async () => {
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        assert.ok(snap.og.image.startsWith('https://msm-engenharia.vercel.app/assets/'), `${r.route} og:image not absolute HTTPS`);
      }
    });

    await runTest('T2-F10-05', 2, 'F10', async () => {
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        assert.equal(snap.h1s.length, 1);
        assert.equal(snap.headingOrder[0], 1, `${r.route} first heading is h${snap.headingOrder[0]}, expected h1`);
      }
    });

    await runTest('T2-F11-01', 2, 'F11', async () => {
      const res = await fetchHttp(server.baseUrl, '/servicos/combate-a-incendio.html');
      assert.equal(res.status, 308);
      assert.equal(res.location, '/servicos/combate-a-incendio');
    });

    await runTest('T2-F11-02', 2, 'F11', async () => {
      const res = await fetchHttp(server.baseUrl, '/servicos/combate-a-incendio/');
      assert.equal(res.status, 308);
      assert.equal(res.location, '/servicos/combate-a-incendio');
    });

    await runTest('T2-F11-03', 2, 'F11', async () => {
      for (const bad of ['/rota-inexistente-123', '/servicos/inexistente']) {
        const res = await fetchHttp(server.baseUrl, bad);
        assert.equal(res.status, 404);
      }
    });

    await runTest('T2-F11-04', 2, 'F11', async () => {
      const vj = JSON.parse(readRoot('vercel.json'));
      for (const rule of vj.headers || []) {
        if (/css|js/i.test(rule.source)) {
          const cc = rule.headers.find((h) => h.key.toLowerCase() === 'cache-control');
          if (cc) {
            assert.ok(!cc.value.includes('immutable'), `Unhashed ${rule.source} must not use immutable cache`);
          }
        }
      }
    });

    await runTest('T2-F11-05', 2, 'F11', async () => {
      const xml = readRoot('sitemap.xml');
      const locs = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1].trim());
      assert.equal(new Set(locs).size, locs.length, 'Duplicate <loc> in sitemap.xml');
      for (const loc of locs) {
        assert.ok(!loc.endsWith('.html'), `sitemap <loc> ends with .html: ${loc}`);
        if (loc !== `${SITE_URL}/`) {
          assert.ok(!loc.endsWith('/'), `sitemap subpage <loc> ends with /: ${loc}`);
        }
      }
    });

    await runTest('T2-F12-01', 2, 'F12', async () => {
      await openClean('/');
      page.setInterception({ firestoreDelayMs: 600 });
      await fillValidForm(page);
      await page.click('#submitBtn');
      await page.waitFor(
        () => {
          const btn = document.querySelector('#submitBtn');
          const st = document.querySelector('#form-status');
          return btn && !btn.disabled && st && !st.hasAttribute('hidden');
        },
        { timeoutMs: 5000 }
      );
      assert.equal(page.recordedRequests.firestore.length, 1);
    });

    await runTest('T2-F12-02', 2, 'F12', async () => {
      await openClean('/');
      assert.equal(page.consoleErrors.length, 0);
      assert.equal(page.pageErrors.length, 0);
    });

    await runTest('T2-F12-03', 2, 'F12', async () => {
      await openClean('/');
      await page.click('#submitBtn');
      assert.equal(await page.evaluate(() => document.querySelector('#nome')?.getAttribute('aria-invalid')), 'true');
      await openClean('/');
      assert.equal(await page.evaluate(() => document.querySelector('#nome')?.getAttribute('aria-invalid')), 'false');
      assert.equal(await page.evaluate(() => document.querySelector('#nome')?.value), '');
    });

    await runTest('T2-F12-04', 2, 'F12', async () => {
      const r1 = await fetchHttp(server.baseUrl, '/?utm_source=test');
      assert.equal(r1.status, 200);
      const r2 = await fetchHttp(server.baseUrl, '/politica-privacidade?ref=lgpd');
      assert.equal(r2.status, 200);
      const r3 = await fetchHttp(server.baseUrl, '/servicos/combate-a-incendio/?utm=1');
      assert.equal(r3.status, 308);
      assert.equal(r3.location, '/servicos/combate-a-incendio?utm=1');
    });

    await runTest('T2-F12-05', 2, 'F12', async () => {
      await openClean('/');
      page.setInterception({ firestoreMode: 'fail' });
      await fillValidForm(page);
      await page.click('#submitBtn');
      const statusHtml = await page.waitFor(() => {
        const el = document.querySelector('#form-status');
        return el && !el.hasAttribute('hidden') && el.textContent.trim().length > 0 ? el.innerHTML : null;
      });
      assert.ok(statusHtml.includes(BUSINESS.whatsappPrefix), 'Error fallback must contain clickable WhatsApp link');
    });

    await runTest('T2-F13-01', 2, 'F13', async () => {
      await openClean('/');
      page.setInterception({ firestoreMode: 'fail' });
      await fillValidForm(page);
      await page.click('#submitBtn');
      const status = await page.waitFor(
        (waPrefix) => {
          const el = document.querySelector('#form-status');
          return el && !el.hasAttribute('hidden') && el.textContent.trim().length > 0
            ? { text: el.textContent, hasWa: Boolean(el.querySelector(`a[href^="${waPrefix}"]`)) }
            : null;
        },
        {},
        BUSINESS.whatsappPrefix
      );
      assert.ok(!/enviada com sucesso|recebida com sucesso/i.test(status.text), `Fake success on Firestore failure: ${status.text}`);
      assert.match(status.text, /erro|falha|não foi possível|tente/i);
      assert.ok(status.hasWa, '#form-status error must expose clickable WhatsApp link');
    });

    await runTest('T2-F13-02', 2, 'F13', async () => {
      await openClean('/');
      page.setInterception({ firestoreMode: 'ok', emailJsMode: 'fail' });
      await fillValidForm(page);
      await page.click('#submitBtn');
      const statusText = await page.waitFor(() => {
        const el = document.querySelector('#form-status');
        return el && !el.hasAttribute('hidden') && el.textContent.trim().length > 0 ? el.textContent.trim() : null;
      });
      assert.match(statusText, /sucesso|recebida|enviada|obrigado/i);
      assert.equal(page.pageErrors.length, 0);
    });

    await runTest('T2-F13-03', 2, 'F13', async () => {
      await openClean('/');
      page.setInterception({ firestoreMode: 'fail' });
      await fillValidForm(page);
      await page.click('#submitBtn');
      await page.waitFor(() => {
        const btn = document.querySelector('#submitBtn');
        const st = document.querySelector('#form-status');
        return btn && !btn.disabled && st && !st.hasAttribute('hidden');
      });
      page.setInterception({ firestoreMode: 'ok' });
      await page.click('#submitBtn');
      const txt = await page.waitFor(() => {
        const st = document.querySelector('#form-status');
        return st && /sucesso|recebida|enviada|obrigado/i.test(st.textContent) ? st.textContent : null;
      });
      assert.match(txt, /sucesso|recebida|enviada|obrigado/i);
    });

    await runTest('T2-F13-04', 2, 'F13', async () => {
      for (const r of ROUTES) {
        const snap = desktopSnaps.get(r.route);
        for (const l of snap.links.filter((x) => x.target === '_blank')) {
          assert.ok(l.rel.includes('noopener'), `${r.route} target=_blank link ${l.href} missing rel="noopener"`);
        }
      }
    });

    await runTest('T2-F13-05', 2, 'F13', async () => {
      const home = desktopSnaps.get('/');
      const hp = home.formInfo?.honeypot;
      assert.ok(hp, 'Missing #website honeypot');
      assert.equal(hp.tabindex, '-1');
      assert.equal(hp.ariaHidden, 'true');
      assert.equal(hp.autocomplete, 'off');
    });

    // =========================================================================
    // TIER 3 — CROSS-FEATURE COMBINATIONS (16 TESTS: T3-01 .. T3-16)
    // =========================================================================

    await runTest('T3-01', 3, 'F05xF09xF06', async () => {
      await openClean('/');
      await page.click('#services-menu-btn');
      await page.waitForNavigation(() =>
        page.click('#services-menu a[href="/servicos/seguranca-de-maquinas-nr-12"]')
      );
      assert.equal(await page.evaluate(() => location.pathname), '/servicos/seguranca-de-maquinas-nr-12');
      assert.equal(await page.evaluate(() => document.querySelector('#servico')?.value), 'Segurança de máquinas NR 12');
      await fillValidForm(page, { servico: null });
      await page.click('#submitBtn');
      await page.waitFor(() => {
        const st = document.querySelector('#form-status');
        return st && !st.hasAttribute('hidden') && st.textContent.trim().length > 0;
      });
      if (!onlineSdk) {
        assert.equal(page.recordedRequests.firestore[0].parsedBody.servico, 'Segurança de máquinas NR 12');
        assert.equal(page.recordedRequests.firestore[0].parsedBody.status, 'novo');
      }
      assert.equal(page.recordedRequests.emailjs.length, 1);
    });

    await runTest('T3-02', 3, 'F05xF09xF10', async () => {
      await openClean('/servicos/combate-a-incendio');
      await page.click('#services-menu-btn');
      await page.waitForNavigation(() =>
        page.click('#services-menu a[href="/servicos/caldeiras-e-vasos-de-pressao-nr-13"]')
      );
      const info = await page.evaluate(() => ({
        path: location.pathname,
        servicoVal: document.querySelector('#servico')?.value,
        text: document.body.innerText,
        jsonLd: Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map((s) => s.textContent).join('\n'),
      }));
      assert.equal(info.path, '/servicos/caldeiras-e-vasos-de-pressao-nr-13');
      assert.equal(info.servicoVal, 'Caldeiras e vasos de pressão NR 13');
      assert.match(info.text, /NR[-\s]?13/i);
      assert.match(info.text, /ASME/i);
      assert.ok(info.jsonLd.includes('/servicos/caldeiras-e-vasos-de-pressao-nr-13'));
    });

    await runTest('T3-03', 3, 'F05xF04xF09', async () => {
      await openClean('/', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await page.click('#mobile-menu-btn');
      await page.waitForNavigation(() =>
        page.click('#mobile-nav-dialog a[href="/servicos/andaimes-e-linha-de-vida"]')
      );
      const st = await page.evaluate(() => ({
        path: location.pathname,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        text: document.body.innerText,
        hasBc: Boolean(document.querySelector('nav[aria-label="Breadcrumbs"]')),
      }));
      assert.equal(st.path, '/servicos/andaimes-e-linha-de-vida');
      assert.ok(st.scrollWidth <= st.innerWidth);
      assert.ok(st.hasBc);
      assert.match(st.text, /NR[-\s]?35/i);
      assert.match(st.text, /NBR\s*16325/i);
    });

    await runTest('T3-04', 3, 'F05xF04', async () => {
      await openClean('/', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await page.click('#mobile-menu-btn');
      await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await page.waitFor(() => !document.querySelector('#mobile-nav-dialog')?.open);
      await page.click('#services-menu-btn');
      assert.equal(await page.evaluate(() => document.querySelector('#services-menu-btn')?.getAttribute('aria-expanded')), 'true');
    });

    await runTest('T3-05', 3, 'F07xF06', async () => {
      await openClean('/');
      await page.click('#faq details:nth-of-type(1) summary');
      await page.click('a[href="#contato"]');
      await fillValidForm(page, { servico: 'Refrigeração e ar condicionado' });
      await page.click('#submitBtn');
      await waitForFormSubmitSettled(page);
    });

    await runTest('T3-06', 3, 'F09xF07xF03', async () => {
      await openClean('/servicos/elevadores-e-escadas-rolantes');
      const info = await page.evaluate((waPrefix, email) => {
        const wa = document.querySelector(`a[href^="${waPrefix}"]`);
        const mail = document.querySelector(`a[href="mailto:${email}"]`);
        return {
          waHref: wa?.getAttribute('href'),
          waTarget: wa?.getAttribute('target'),
          waRel: wa?.getAttribute('rel') || '',
          hasMail: Boolean(mail),
        };
      }, BUSINESS.whatsappPrefix, BUSINESS.email);
      assert.ok(info.waHref.startsWith(BUSINESS.whatsappPrefix));
      if (info.waTarget === '_blank') assert.ok(info.waRel.includes('noopener'));
      assert.ok(info.hasMail);
    });

    await runTest('T3-07', 3, 'F06xF08xF10', async () => {
      await openClean('/');
      await page.waitForNavigation(() => page.click('#contatoForm a[href="/politica-privacidade"]'));
      const priv = await page.evaluate(() => ({
        path: location.pathname,
        hasNoindex: Array.from(document.querySelectorAll('meta[name="robots"]')).some((m) =>
          (m.getAttribute('content') || '').toLowerCase().includes('noindex')
        ),
        text: document.body.innerText,
      }));
      assert.equal(priv.path, '/politica-privacidade');
      assert.equal(priv.hasNoindex, false);
      assert.match(priv.text, /Firebase/i);
      assert.match(priv.text, /EmailJS/i);
      await page.waitForNavigation(() => page.click('nav[aria-label="Breadcrumbs"] a[href="/"]'));
      assert.equal(await page.evaluate(() => location.pathname), '/');
    });

    await runTest('T3-08', 3, 'F06xF13', async () => {
      await openClean('/');
      page.setInterception({ firestoreMode: 'fail' });
      const data = await fillValidForm(page);
      await page.click('#submitBtn');
      const res = await page.waitFor(
        (waPrefix) => {
          const st = document.querySelector('#form-status');
          if (!st || st.hasAttribute('hidden') || !st.textContent.trim()) return null;
          return {
            text: st.textContent,
            hasWa: Boolean(st.querySelector(`a[href^="${waPrefix}"]`)),
            nomeVal: document.querySelector('#nome')?.value,
          };
        },
        {},
        BUSINESS.whatsappPrefix
      );
      assert.ok(res.hasWa);
      assert.equal(page.recordedRequests.emailjs.length, 0);
      assert.equal(res.nomeVal, data.nome, 'User input must NOT be wiped on Firestore error');
    });

    await runTest('T3-09', 3, 'F06xF13', async () => {
      await openClean('/');
      page.setInterception({ firestoreMode: 'fail' });
      await fillValidForm(page);
      await page.click('#submitBtn');
      await page.waitFor(() => !document.querySelector('#submitBtn')?.disabled && !document.querySelector('#form-status')?.hasAttribute('hidden'));
      page.setInterception({ firestoreMode: 'ok' });
      await page.click('#submitBtn');
      await page.waitFor(() => {
        const st = document.querySelector('#form-status');
        return st && /sucesso|recebida|enviada|obrigado/i.test(st.textContent);
      });
      assert.equal(page.recordedRequests.emailjs.length, 1);
    });

    await runTest('T3-10', 3, 'F06xF13', async () => {
      await openClean('/');
      page.setInterception({ firestoreMode: 'ok', emailJsMode: 'fail' });
      await fillValidForm(page);
      await page.click('#submitBtn');
      const txt = await page.waitFor(() => {
        const st = document.querySelector('#form-status');
        return st && !st.hasAttribute('hidden') && st.textContent.trim().length > 0 ? st.textContent : null;
      });
      assert.match(txt, /sucesso|recebida|enviada|obrigado/i);
      assert.equal(page.pageErrors.length, 0);
    });

    await runTest('T3-11', 3, 'F06xF13', async () => {
      await openClean('/servicos/estruturas-metalicas');
      await fillValidForm(page, { servico: null });
      await page.evaluate(() => {
        document.querySelector('#website').value = 'bot-spam';
      });
      await page.click('#submitBtn');
      await waitAndVerifyHoneypot(page);
    });

    await runTest('T3-12', 3, 'F11xF03xF10', async () => {
      const xmlRes = await fetchHttp(server.baseUrl, '/sitemap.xml');
      assert.equal(xmlRes.status, 200);
      const locs = Array.from(xmlRes.text.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1].trim());
      assert.equal(locs.length, 14);
      for (const loc of locs) {
        const rel = loc.slice(SITE_URL.length) || '/';
        const pageRes = await fetchHttp(server.baseUrl, rel);
        assert.equal(pageRes.status, 200, `${rel} from sitemap returned ${pageRes.status}`);
        assert.ok(pageRes.text.includes(`href="${loc}"`), `${rel} HTML missing canonical ${loc}`);
      }
    });

    await runTest('T3-13', 3, 'F11xF01', async () => {
      const rSlash = await fetchHttp(server.baseUrl, '/servicos/consultoria-em-manutencao/');
      assert.equal(rSlash.status, 308);
      assert.equal(rSlash.location, '/servicos/consultoria-em-manutencao');
      const rHtml = await fetchHttp(server.baseUrl, '/servicos/consultoria-em-manutencao.html');
      assert.equal(rHtml.status, 308);
      assert.equal(rHtml.location, '/servicos/consultoria-em-manutencao');
      const rAsset = await fetchHttp(server.baseUrl, '/assets/logo.png');
      assert.equal(rAsset.status, 200);
      assert.ok(parsePngInfo(rAsset.buffer).valid);
    });

    await runTest('T3-14', 3, 'F01xF02xF04xF09', async () => {
      for (const r of ROUTES.filter((x) => x.kind !== 'privacy')) {
        const snap = desktopSnaps.get(r.route);
        assert.ok(snap.imgs.some((i) => i.fetchpriority === 'high' && i.loading !== 'lazy'), `${r.route} missing LCP hero img`);
        for (const img of snap.imgs) {
          assert.ok(img.complete && img.naturalWidth > 0, `${r.route} broken img ${img.src}`);
        }
      }
    });

    await runTest('T3-15', 3, 'F05xF06xF13', async () => {
      await openClean('/');
      await page.setEmulatedMedia({ features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await page.goto(`${server.baseUrl}/`);
      await page.pressKey('Tab');
      assert.ok(await page.evaluate(() => document.activeElement?.classList.contains('skip-link')));
      await page.focus('#submitBtn');
      await page.pressKey('Enter');
      const focusId = await page.evaluate(() => document.activeElement?.id);
      assert.equal(focusId, 'nome');
      assert.equal(await page.evaluate(() => document.querySelector('#nome')?.getAttribute('aria-invalid')), 'true');
      assert.ok(await page.evaluate(() => document.querySelector('#form-live-announcer')?.textContent.trim().length > 0));
    });

    await runTest('T3-16', 3, 'F06xF09xF03', async () => {
      await openClean('/servicos/perito-e-assistente-tecnico-judicial');
      assert.equal(await page.evaluate(() => document.querySelector('#servico')?.value), 'Perito e assistente técnico');
      await fillValidForm(page, { servico: null, telefone: '2125551234' });
      assert.equal(await page.evaluate(() => document.querySelector('#telefone')?.value), '(21) 2555-1234');
      await page.click('#submitBtn');
      await waitForFormSubmitSettled(page);
      if (!onlineSdk) {
        assert.equal(page.recordedRequests.firestore[0].parsedBody.telefone, '(21) 2555-1234');
      }
    });

    // =========================================================================
    // TIER 4 — REAL-WORLD RJ CLIENT JOURNEYS (8 TESTS: T4-01 .. T4-08)
    // =========================================================================

    await runTest('T4-01', 4, 'Journey-PMOC-Barra', async () => {
      await openClean('/');
      const homeText = await page.evaluate(() => document.body.innerText);
      assert.ok(homeText.includes(BUSINESS.crea) && /\bART\b/i.test(homeText));
      await page.waitForNavigation(() =>
        page.click('#servicos a[href="/servicos/refrigeracao-e-ar-condicionado"]')
      );
      const svcText = await page.evaluate(() => document.body.innerText);
      assert.match(svcText, /PMOC/i);
      assert.match(svcText, /13\.?589/);
      assert.match(svcText, /NBR\s*16401/i);
      assert.equal(await page.evaluate(() => document.querySelector('#servico')?.value), 'Refrigeração e ar condicionado');
      await fillValidForm(page, {
        nome: 'Roberto Almeida (Síndico Barra)',
        telefone: '21988881122',
        servico: null,
        mensagem: 'Condomínio comercial na Barra da Tijuca precisa de PMOC para 12 chillers.',
      });
      await page.click('#submitBtn');
      await page.waitFor(() => {
        const st = document.querySelector('#form-status');
        return st && !st.hasAttribute('hidden') && /sucesso|recebida|enviada|obrigado/i.test(st.textContent);
      });
      assert.equal(page.recordedRequests.firestore.length, 1);
      assert.equal(page.recordedRequests.emailjs.length, 1);
    });

    await runTest('T4-02', 4, 'Journey-NR12-NR13-Caxias', async () => {
      await openClean('/servicos/seguranca-de-maquinas-nr-12');
      const nr12Text = await page.evaluate(() => document.body.innerText);
      assert.match(nr12Text, /NR[-\s]?12/i);
      assert.match(nr12Text, /12100/);
      await page.click('#services-menu-btn');
      await page.waitForNavigation(() =>
        page.click('#services-menu a[href="/servicos/caldeiras-e-vasos-de-pressao-nr-13"]')
      );
      const nr13Text = await page.evaluate(() => document.body.innerText);
      assert.match(nr13Text, /NR[-\s]?13/i);
      assert.match(nr13Text, /ASME/i);
      await fillValidForm(page, {
        empresa: 'Metalúrgica Guanabara Ltda',
        servico: null,
        mensagem: 'Inspeção periódica NR-13 em duas caldeiras em Duque de Caxias.',
      });
      await page.click('#submitBtn');
      await waitForFormSubmitSettled(page);
      if (!onlineSdk) {
        assert.equal(page.recordedRequests.firestore[0].parsedBody.empresa, 'Metalúrgica Guanabara Ltda');
        assert.equal(page.recordedRequests.firestore[0].parsedBody.servico, 'Caldeiras e vasos de pressão NR 13');
      }
    });

    await runTest('T4-03', 4, 'Journey-CBMERJ-Exaustao', async () => {
      await openClean('/servicos/combate-a-incendio');
      const fireText = await page.evaluate(() => document.body.innerText);
      assert.match(fireText, /AVCB/i);
      assert.match(fireText, /CBMERJ/i);
      assert.match(fireText, /\bPET\b/);
      await page.waitForNavigation(() =>
        page.click('footer a[href="/servicos/ventilacao-e-exaustao"]')
      );
      assert.match(await page.evaluate(() => document.body.innerText), /NBR\s*14518/i);
      await page.waitForNavigation(() =>
        page.click('#contatoForm a[href="/politica-privacidade"]')
      );
      const hasNoindex = await page.evaluate(() =>
        Array.from(document.querySelectorAll('meta[name="robots"]')).some((m) => m.content.toLowerCase().includes('noindex'))
      );
      assert.equal(hasNoindex, false);
    });

    await runTest('T4-04', 4, 'Journey-Perito-CentroRJ', async () => {
      await openClean('/');
      await page.click('#services-menu-btn');
      await page.waitForNavigation(() =>
        page.click('#services-menu a[href="/servicos/perito-e-assistente-tecnico-judicial"]')
      );
      const txt = await page.evaluate(() => document.body.innerText);
      assert.match(txt, /\bCPC\b|13\.?105/i);
      assert.match(txt, /NBR\s*13752/i);
      await fillValidForm(page, {
        nome: 'Dra. Fernanda Costa',
        telefone: '2122445566',
        servico: null,
        mensagem: 'Assistência técnica judicial e elaboração de quesitos no TJRJ.',
      });
      await page.click('#submitBtn');
      await waitForFormSubmitSettled(page);
    });

    await runTest('T4-05', 4, 'Journey-Mobile-Playground-Elevadores', async () => {
      await openClean('/', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await page.click('#mobile-menu-btn');
      await page.waitForNavigation(() =>
        page.click('#mobile-nav-dialog a[href="/servicos/parque-de-diversao-e-playgrounds"]')
      );
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390));
      assert.match(await page.evaluate(() => document.body.innerText), /NBR\s*16071/i);
      await page.click('#mobile-menu-btn');
      await page.waitForNavigation(() =>
        page.click('#mobile-nav-dialog a[href="/servicos/elevadores-e-escadas-rolantes"]')
      );
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390));
      assert.match(await page.evaluate(() => document.body.innerText), /NBR\s*16858/i);
      await fillValidForm(page, { servico: null });
      await page.click('#submitBtn');
      await waitForFormSubmitSettled(page);
    });

    await runTest('T4-06', 4, 'Journey-Logistica-Pavuna', async () => {
      for (const routePath of [
        '/servicos/movimentacao-de-materiais-nr-11',
        '/servicos/andaimes-e-linha-de-vida',
        '/servicos/estruturas-metalicas',
      ]) {
        await openClean(routePath);
        const ok = await page.evaluate(() => ({
          hasBc: Boolean(document.querySelector('nav[aria-label="Breadcrumbs"]')),
          h1Count: document.querySelectorAll('h1').length,
          jsonLdCount: document.querySelectorAll('script[type="application/ld+json"]').length,
        }));
        assert.ok(ok.hasBc && ok.h1Count === 1 && ok.jsonLdCount >= 1);
      }
      await openClean('/servicos/movimentacao-de-materiais-nr-11');
      await fillValidForm(page, {
        empresa: 'Logística Pavuna Ltda',
        servico: null,
        mensagem: 'Laudo NR-11 de empilhadeiras e ponte rolante na Rodovia Washington Luís.',
      });
      await page.click('#submitBtn');
      await waitForFormSubmitSettled(page);
    });

    await runTest('T4-07', 4, 'Journey-Network-Recovery-CampoGrande', async () => {
      await openClean('/servicos/consultoria-em-manutencao');
      await page.fill('#nome', 'Jo');
      await page.pressKey('Tab');
      assert.equal(await page.evaluate(() => document.querySelector('#nome')?.getAttribute('aria-invalid')), 'true');

      page.setInterception({ firestoreMode: 'fail' });
      await fillValidForm(page, {
        nome: 'João Pedro Mendes',
        servico: null,
        mensagem: 'Plano PPCM e RCM para planta industrial em Campo Grande RJ.',
      });
      await page.click('#submitBtn');
      const errState = await page.waitFor(
        (waPrefix) => {
          const st = document.querySelector('#form-status');
          return st && !st.hasAttribute('hidden') && st.textContent.trim()
            ? { hasWa: Boolean(st.querySelector(`a[href^="${waPrefix}"]`)) }
            : null;
        },
        {},
        BUSINESS.whatsappPrefix
      );
      assert.ok(errState.hasWa);

      page.setInterception({ firestoreMode: 'ok' });
      await page.click('#submitBtn');
      await page.waitFor(() => {
        const st = document.querySelector('#form-status');
        return st && /sucesso|recebida|enviada|obrigado/i.test(st.textContent);
      });
    });

    await runTest('T4-08', 4, 'Journey-Keyboard-Only', async () => {
      await openClean('/');
      await page.pressKey('Tab');
      assert.ok(await page.evaluate(() => document.activeElement?.classList.contains('skip-link')));
      await page.pressKey('Enter');

      await page.focus('#services-menu-btn');
      await page.pressKey('Enter');
      assert.equal(await page.evaluate(() => document.querySelector('#services-menu-btn')?.getAttribute('aria-expanded')), 'true');
      await page.pressKey('Escape');
      assert.equal(await page.evaluate(() => document.querySelector('#services-menu-btn')?.getAttribute('aria-expanded')), 'false');

      await page.focus('#faq details:nth-of-type(1) summary');
      await page.pressKey('Enter');
      assert.equal(await page.evaluate(() => document.querySelector('#faq details:nth-of-type(1)')?.open), true);

      await page.focus('#nome');
      await page.pressKey('Tab');
      assert.equal(await page.evaluate(() => document.querySelector('#nome')?.getAttribute('aria-invalid')), 'false');

      await fillValidForm(page);
      await page.focus('#submitBtn');
      await page.pressKey('Enter');
      await page.waitFor(() => {
        const st = document.querySelector('#form-status');
        return st && !st.hasAttribute('hidden') && /sucesso|recebida|enviada|obrigado/i.test(st.textContent);
      });
    });
  } finally {
    await page?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await server?.close().catch(() => {});
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  return { total: results.length, passed, failed, results };
}

// CLI Entry
async function main() {
  const args = process.argv.slice(2);
  let rootDir = path.resolve(import.meta.dirname, '..');
  let tier = 'all';
  let onlineSdk = false;
  let selfTest = false;
  let jsonOut = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--root') {
      if (!args[i + 1]) {
        console.error('Missing value for --root');
        process.exit(1);
      }
      rootDir = path.resolve(args[++i]);
    } else if (a === '--tier') {
      if (!args[i + 1]) {
        console.error('Missing value for --tier. Expected one of: 1, 2, 3, 4, all.');
        process.exit(1);
      }
      tier = args[++i];
    } else if (a === '--online-sdk') onlineSdk = true;
    else if (a === '--self-test') selfTest = true;
    else if (a === '--json') jsonOut = true;
  }

  if (!VALID_TIERS.has(String(tier))) {
    console.error(`Invalid --tier value "${tier}". Expected one of: 1, 2, 3, 4, all.`);
    process.exit(1);
  }

  if (selfTest) {
    const { runSelfTest } = await import('./selftest.mjs');
    const ok = await runSelfTest({ quiet: jsonOut });
    if (jsonOut) console.log(JSON.stringify({ selfTestPassed: ok }));
    process.exit(ok ? 0 : 1);
  }

  const summary = await runE2E({ rootDir, tier, onlineSdk, quiet: jsonOut });
  if (jsonOut) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(
      `\nE2E Summary (tier=${tier}): ${summary.passed}/${summary.total} passed, ${summary.failed} failed.`
    );
  }
  process.exit(summary.failed === 0 ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
