// Tier-5 White-Box Adversarial Regression & Hardening Suite for MSM Engenharia e Consultoria
// Zero external dependencies (Node v26.13.1 + Chrome 158 CDP).
// Reuses tests/server.mjs and tests/cdp.mjs without modifying Phase 1 test modules.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  BUSINESS,
  ROUTES,
} from './spec.mjs';
import { FORM_MESSAGES } from '../js/config.js';
import { startServer } from './server.mjs';
import { launchBrowser } from './cdp.mjs';

function makeResult(id, feature, status, durationMs, error = null) {
  return {
    id,
    tier: 5,
    feature,
    status,
    durationMs,
    error: error ? String(error.message || error) : null,
  };
}

function copyDirSync(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

async function startCspProxyServer({ targetBaseUrl, vercelJsonPath }) {
  const vj = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf8'));
  const globalRule = (vj.headers || []).find((h) => h.source === '/(.*)');
  const globalHeaders = {};
  for (const h of globalRule?.headers || []) {
    if (h.key.toLowerCase() === 'strict-transport-security') continue;
    if (h.key.toLowerCase() === 'content-security-policy') {
      globalHeaders[h.key] = h.value
        .replace(/;\s*upgrade-insecure-requests\b/gi, '')
        .replace(/\bupgrade-insecure-requests\s*;?/gi, '')
        .trim();
    } else {
      globalHeaders[h.key] = h.value;
    }
  }

  const proxy = http.createServer(async (req, res) => {
    try {
      const upstream = await fetch(`${targetBaseUrl}${req.url || '/'}`, {
        method: req.method || 'GET',
        redirect: 'manual',
      });
      const buf = Buffer.from(await upstream.arrayBuffer());
      const headers = { ...globalHeaders };
      for (const [k, v] of upstream.headers.entries()) {
        if (k.toLowerCase() === 'transfer-encoding') continue;
        headers[k] = v;
      }
      headers['Content-Length'] = String(buf.length);
      res.writeHead(upstream.status, headers);
      res.end(buf);
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(String(err.message || err));
    }
  });

  await new Promise((resolve, reject) => {
    proxy.once('error', reject);
    proxy.listen(0, '127.0.0.1', () => {
      proxy.off('error', reject);
      resolve();
    });
  });

  const addr = proxy.address();
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: async () => {
      proxy.closeAllConnections?.();
      await new Promise((resolve) => proxy.close(() => resolve()));
    },
  };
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

export async function runTier5({
  rootDir,
  quiet = false,
} = {}) {
  const absRoot = path.resolve(rootDir);
  const results = [];

  const log = (r) => {
    results.push(r);
    if (!quiet) {
      const tag = r.status === 'PASS' ? 'PASS' : 'FAIL';
      console.log(`[${tag}] ${r.id} (${r.durationMs}ms)${r.error ? ` -> ${r.error}` : ''}`);
    }
  };

  async function runTest(id, feature, fn) {
    const t0 = Date.now();
    try {
      await fn();
      log(makeResult(id, feature, 'PASS', Date.now() - t0));
    } catch (err) {
      log(makeResult(id, feature, 'FAIL', Date.now() - t0, err));
    }
  }

  let server = null;
  let browser = null;
  let page = null;

  try {
    server = await startServer({ rootDir: absRoot, port: 0 });
    browser = await launchBrowser();
    page = await browser.newPage({ onlineSdk: false });

    const openClean = async (
      routePath,
      viewport = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false },
      interception = {}
    ) => {
      await page.setEmulatedMedia({ media: '', features: [] });
      await page.setViewport(viewport);
      page.setInterception({
        onlineSdk: false,
        firestoreMode: 'ok',
        firestoreDelayMs: 0,
        emailJsMode: 'ok',
        emailJsDelayMs: 0,
        blockFonts: true,
        ...interception,
      });
      page.clearRecordedRequests();
      await page.goto(`${server.baseUrl}${routePath}`);
    };

    // -------------------------------------------------------------------------
    // T5-SEC-01 — XSS & HTML Injection Across All Fields & URL Params
    // -------------------------------------------------------------------------
    await runTest('T5-SEC-01', 'XSS-HTML-Injection', async () => {
      await openClean('/?q=%3Cscript%3Ealert(1)%3C/script%3E#%3Cimg%20src=x%20onerror=alert(2)%3E');
      assert.equal(page.dialogs.length, 0);
      assert.equal(page.pageErrors.length, 0);

      // Invalid submission with HTML-like snippets -> .field-error must remain pure text
      await page.fill('#nome', '<b>');
      await page.fill('#email', '<img/src=x>');
      await page.fill('#mensagem', '<script>');
      await page.click('#submitBtn');
      const errChildren = await page.evaluate(() =>
        Array.from(document.querySelectorAll('.field-error')).reduce(
          (acc, el) => acc + el.querySelectorAll('*').length,
          0
        )
      );
      assert.equal(errChildren, 0, '.field-error must never render injected HTML elements');

      // Valid submission with XSS payloads across all fields
      await fillValidForm(page, {
        nome: '<script>alert("xss1")</script> João',
        empresa: '<img src=x onerror=alert(2)> Empresa',
        email: 'xss+script@empresa.com.br',
        telefone: '21976215799',
        mensagem: 'javascript:alert(4) <svg onload=alert(5)> Solicito orçamento técnico.',
      });
      await page.click('#submitBtn');
      await page.waitFor(() => {
        const st = document.querySelector('#form-status');
        return st && !st.hasAttribute('hidden') && st.dataset.status === 'success';
      });
      const successChildCount = await page.evaluate(
        () => document.querySelector('#form-status')?.querySelectorAll('*').length ?? -1
      );
      assert.equal(successChildCount, 0, 'Success status must not inject HTML elements');

      // Failure fallback status -> only the two static fallback <a> links allowed
      page.setInterception({ firestoreMode: 'fail' });
      await fillValidForm(page, {
        nome: '<img src=x onerror=alert(9)> Maria',
        empresa: '<script>alert(10)</script>',
        email: 'maria@empresa.com.br',
        telefone: '21976215799',
        mensagem: '<iframe src="javascript:alert(11)"></iframe> Laudo técnico NR-12.',
      });
      await page.click('#submitBtn');
      await page.waitFor(() => {
        const st = document.querySelector('#form-status');
        return st && !st.hasAttribute('hidden') && st.dataset.status === 'error';
      });
      const statusEls = await page.evaluate(() =>
        Array.from(document.querySelectorAll('#form-status *')).map((el) => ({
          tag: el.tagName.toLowerCase(),
          href: el.getAttribute('href') || '',
        }))
      );
      assert.equal(statusEls.length, 2, `Expected exactly 2 static fallback links, got ${JSON.stringify(statusEls)}`);
      assert.ok(statusEls.every((x) => x.tag === 'a' && (x.href.startsWith('https://wa.me/') || x.href.startsWith('mailto:'))));
      assert.equal(page.dialogs.length, 0);
      assert.equal(page.pageErrors.length, 0);
    });

    // -------------------------------------------------------------------------
    // T5-SEC-02 — DOM Clobbering Resilience
    // -------------------------------------------------------------------------
    await runTest('T5-SEC-02', 'DOM-Clobbering', async () => {
      await openClean('/');
      await page.evaluate(() => {
        const form = document.getElementById('contatoForm');
        for (const n of ['reset', 'submit']) {
          const inp = document.createElement('input');
          inp.type = 'hidden';
          inp.name = n;
          inp.value = 'clobbered';
          form.appendChild(inp);
        }
        for (const id of ['firebase', 'emailjs']) {
          const d = document.createElement('div');
          d.id = id;
          document.body.appendChild(d);
        }
      });

      await fillValidForm(page);
      await page.click('#submitBtn');
      const outcome = await page.waitFor(() => {
        const st = document.querySelector('#form-status');
        if (!st || st.hasAttribute('hidden') || !st.textContent.trim()) return null;
        return {
          status: st.dataset.status || '',
          text: st.textContent.trim(),
          nomeAfter: document.querySelector('#nome')?.value ?? null,
        };
      });
      assert.equal(outcome.status, 'success', `Expected success under clobbering, got ${outcome.status}: ${outcome.text}`);
      assert.equal(outcome.nomeAfter, '', 'Form should reset #nome to "" even with name="reset" clobbering');
      assert.equal(page.recordedRequests.firestore.length, 1);
      assert.equal(page.recordedRequests.emailjs.length, 1);
      assert.equal(page.pageErrors.length, 0);

      // Early pre-module-init DOM clobbering (setAttribute, getAttribute, addEventListener, elements, document.getElementById)
      const clobberPage = await browser.newPage({
        onlineSdk: false,
        firestoreMode: 'ok',
        emailJsMode: 'ok',
        blockFonts: true,
      });
      try {
        await clobberPage.send('Page.addScriptToEvaluateOnNewDocument', {
          source: `
            document.addEventListener('readystatechange', function () {
              if (document.readyState === 'interactive') {
                var img = document.createElement('img');
                img.name = 'getElementById';
                img.alt = '';
                document.body.appendChild(img);

                var form = Document.prototype.getElementById.call(document, 'contatoForm');
                if (form) {
                  var names = ['setAttribute', 'getAttribute', 'addEventListener', 'elements', 'reset', 'submit'];
                  for (var i = 0; i < names.length; i++) {
                    var inp = document.createElement('input');
                    inp.type = 'hidden';
                    inp.name = names[i];
                    inp.value = 'clobbered';
                    form.appendChild(inp);
                  }
                }
              }
            }, { once: true });
          `,
        });

        await clobberPage.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
        await clobberPage.goto(`${server.baseUrl}/`);
        assert.equal(clobberPage.pageErrors.length, 0, `Pre-init clobbering threw pageErrors: ${clobberPage.pageErrors.join('; ')}`);

        const clobberTypes = await clobberPage.evaluate(() => {
          const form = Document.prototype.getElementById.call(document, 'contatoForm');
          return {
            docGetElType: typeof document.getElementById,
            formSetAttrType: typeof form?.setAttribute,
            formGetAttrType: typeof form?.getAttribute,
            formAddEvtType: typeof form?.addEventListener,
            formElementsTag: form?.elements?.tagName || '',
          };
        });
        assert.equal(clobberTypes.docGetElType, 'object', 'document.getElementById must be clobbered for regression test');
        assert.equal(clobberTypes.formSetAttrType, 'object', 'form.setAttribute must be clobbered for regression test');
        assert.equal(clobberTypes.formGetAttrType, 'object', 'form.getAttribute must be clobbered for regression test');
        assert.equal(clobberTypes.formAddEvtType, 'object', 'form.addEventListener must be clobbered for regression test');
        assert.equal(clobberTypes.formElementsTag, 'INPUT', 'form.elements must be clobbered for regression test');

        // Verify initNav() initialized cleanly under clobbering
        await clobberPage.click('#services-menu-btn');
        assert.equal(
          await clobberPage.evaluate(() => Document.prototype.getElementById.call(document, 'services-menu-btn')?.getAttribute('aria-expanded')),
          'true',
          'initNav() should toggle #services-menu-btn even with document.getElementById clobbered'
        );
        await clobberPage.click('#services-menu-btn');

        // Verify initContactForm() initialized and submits cleanly under early clobbering
        await fillValidForm(clobberPage);
        await clobberPage.click('#submitBtn');
        const earlyOutcome = await clobberPage.waitFor(() => {
          const st = Document.prototype.getElementById.call(document, 'form-status');
          if (!st || st.hasAttribute('hidden') || !st.textContent.trim()) return null;
          return {
            status: st.dataset.status || '',
            text: st.textContent.trim(),
            nomeAfter: Document.prototype.getElementById.call(document, 'nome')?.value ?? null,
          };
        });
        assert.equal(earlyOutcome.status, 'success');
        assert.equal(earlyOutcome.nomeAfter, '');
        assert.equal(clobberPage.recordedRequests.firestore.length, 1);
        assert.equal(clobberPage.recordedRequests.emailjs.length, 1);
        assert.equal(clobberPage.pageErrors.length, 0);
      } finally {
        await clobberPage.close();
      }
    });

    // -------------------------------------------------------------------------
    // T5-FS-01 — Firestore Boundary & Timeout Recovery Parity
    // -------------------------------------------------------------------------
    await runTest('T5-FS-01', 'Firestore-Boundary-Timeout', async () => {
      await openClean('/');

      // 1. Whitespace-only & boundary rejections
      const invalidCases = [
        ['#nome', '   '],
        ['#nome', 'Ab'],
        ['#mensagem', '          '],
        ['#mensagem', '123456789'],
        ['#email', 'user@domain..com'],
        ['#email', 'user@.domain.com'],
        ['#email', 'user@domain.com.'],
        ['#telefone', '0000000000'],
        ['#telefone', '11111111111'],
        ['#telefone', '0219762157'],
      ];
      for (const [sel, val] of invalidCases) {
        await page.fill(sel, val);
        await page.pressKey('Tab');
        const ariaInvalid = await page.evaluate(
          (s) => document.querySelector(s)?.getAttribute('aria-invalid'),
          sel
        );
        assert.equal(ariaInvalid, 'true', `Expected ${sel}="${val}" to be invalid`);
      }

      const maxCheck = await page.evaluate(() => ({
        nomeMax: document.querySelector('#nome')?.getAttribute('maxlength'),
        msgMax: document.querySelector('#mensagem')?.getAttribute('maxlength'),
      }));
      assert.equal(maxCheck.nomeMax, '120');
      assert.equal(maxCheck.msgMax, '3000');

      await page.fill('#nome', 'A'.repeat(130));
      assert.equal(await page.evaluate(() => document.querySelector('#nome')?.value.length), 120);
      await page.fill('#mensagem', 'B'.repeat(3010));
      assert.equal(await page.evaluate(() => document.querySelector('#mensagem')?.value.length), 3000);

      await page.click('#submitBtn');
      assert.equal(page.recordedRequests.firestore.length, 0, 'Invalid form must trigger 0 Firestore writes');

      // 2. Paste normalization (+55 and trunk 0)
      await page.fill('#telefone', '+55 (21) 97621-5799');
      await page.pressKey('Tab');
      const plus55State = await page.evaluate(() => ({
        val: document.querySelector('#telefone')?.value,
        inv: document.querySelector('#telefone')?.getAttribute('aria-invalid'),
      }));
      assert.equal(plus55State.val, '(21) 97621-5799');
      assert.equal(plus55State.inv, 'false');

      await page.fill('#telefone', '021976215799');
      await page.pressKey('Tab');
      const trunk0State = await page.evaluate(() => ({
        val: document.querySelector('#telefone')?.value,
        inv: document.querySelector('#telefone')?.getAttribute('aria-invalid'),
      }));
      assert.equal(trunk0State.val, '(21) 97621-5799');
      assert.equal(trunk0State.inv, 'false');

      // 2b. R2-G-01 regression: DDD 55 per-char typing + extra digit must preserve DDD 55; +55 (55) & 5555... still normalize
      await page.fill('#telefone', '55999991234', { perChar: true });
      assert.equal(await page.evaluate(() => document.querySelector('#telefone')?.value), '(55) 99999-1234');
      await page.fill('#telefone', '8', { perChar: true, clear: false });
      await page.pressKey('Tab');
      const ddd55ExtraState = await page.evaluate(() => ({
        val: document.querySelector('#telefone')?.value,
        inv: document.querySelector('#telefone')?.getAttribute('aria-invalid'),
      }));
      assert.equal(ddd55ExtraState.val, '(55) 99999-1234', 'Extra digit on (55) 99999-1234 must not strip DDD 55');
      assert.equal(ddd55ExtraState.inv, 'false');

      for (const [rawPhone, expectedPhone] of [
        ['+55 (55) 99999-1234', '(55) 99999-1234'],
        ['5555999991234', '(55) 99999-1234'],
        ['5521976215799', '(21) 97621-5799'],
      ]) {
        await page.fill('#telefone', rawPhone);
        await page.pressKey('Tab');
        const normState = await page.evaluate(() => ({
          val: document.querySelector('#telefone')?.value,
          inv: document.querySelector('#telefone')?.getAttribute('aria-invalid'),
        }));
        assert.equal(normState.val, expectedPhone, `Expected "${rawPhone}" to normalize to "${expectedPhone}"`);
        assert.equal(normState.inv, 'false');
      }

      // Already-parenthesized (01) input must not strip trunk '0' when typing an extra digit
      await page.fill('#telefone', '01999991234', { perChar: true });
      await page.fill('#telefone', '8', { perChar: true, clear: false });
      await page.pressKey('Tab');
      const paren01State = await page.evaluate(() => ({
        val: document.querySelector('#telefone')?.value,
        inv: document.querySelector('#telefone')?.getAttribute('aria-invalid'),
      }));
      assert.equal(paren01State.val, '(01) 99999-1234');
      assert.equal(paren01State.inv, 'true');

      // 3. Hanging Firestore write -> 10s FIRESTORE_TIMEOUT recovery
      // Use a dedicated page so closing it aborts the 15s delayed fetch cleanly
      const hangPage = await browser.newPage({
        onlineSdk: false,
        firestoreMode: 'ok',
        firestoreDelayMs: 15000,
        blockFonts: true,
      });
      try {
        await hangPage.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
        await hangPage.goto(`${server.baseUrl}/`);
        await fillValidForm(hangPage);
        await hangPage.click('#submitBtn');
        const disabledDuringFlight = await hangPage.evaluate(
          () => Boolean(document.querySelector('#submitBtn')?.disabled)
        );
        assert.equal(disabledDuringFlight, true, '#submitBtn must disable while Firestore is in flight');

        const recovery = await hangPage.waitFor(
          (waPrefix) => {
            const btn = document.querySelector('#submitBtn');
            const st = document.querySelector('#form-status');
            if (!btn || btn.disabled || !st || st.hasAttribute('hidden')) return null;
            return {
              status: st.dataset.status || '',
              hasWa: Boolean(st.querySelector(`a[href^="${waPrefix}"]`)),
              hasMail: Boolean(st.querySelector('a[href^="mailto:"]')),
            };
          },
          { timeoutMs: 13000, intervalMs: 100 },
          BUSINESS.whatsappPrefix
        );
        assert.equal(recovery.status, 'error');
        assert.equal(recovery.hasWa, true);
        assert.equal(recovery.hasMail, true);
        assert.equal(hangPage.recordedRequests.emailjs.length, 0);
        assert.equal(hangPage.pageErrors.length, 0);
      } finally {
        await hangPage.close();
      }

      // 4. R2-G-02 regression: Hanging EmailJS send() after Firestore succeeds -> 10s EMAILJS_TIMEOUT partial warning + unlocked #submitBtn
      const emailHangPage = await browser.newPage({
        onlineSdk: false,
        firestoreMode: 'ok',
        firestoreDelayMs: 0,
        emailJsMode: 'ok',
        emailJsDelayMs: 14000,
        blockFonts: true,
      });
      try {
        await emailHangPage.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
        await emailHangPage.goto(`${server.baseUrl}/`);
        await fillValidForm(emailHangPage);
        await emailHangPage.click('#submitBtn');

        const emailRecovery = await emailHangPage.waitFor(
          () => {
            const btn = document.querySelector('#submitBtn');
            const st = document.querySelector('#form-status');
            if (!btn || btn.disabled || !st || st.hasAttribute('hidden')) return null;
            return {
              status: st.dataset.status || '',
              text: st.textContent.trim(),
              btnDisabled: btn.disabled,
              btnBusy: btn.getAttribute('aria-busy'),
              nomeAfter: document.querySelector('#nome')?.value ?? null,
            };
          },
          { timeoutMs: 13000, intervalMs: 100 }
        );
        assert.equal(emailRecovery.status, 'success');
        assert.equal(emailRecovery.text, FORM_MESSAGES.submitPartialEmailWarning);
        assert.equal(emailRecovery.btnDisabled, false);
        assert.equal(emailRecovery.btnBusy, null);
        assert.equal(emailRecovery.nomeAfter, '');
        assert.equal(emailHangPage.recordedRequests.firestore.length, 1);
        assert.equal(emailHangPage.recordedRequests.emailjs.length, 1);
        assert.equal(emailHangPage.pageErrors.length, 0);
      } finally {
        await emailHangPage.close();
      }
    });

    // -------------------------------------------------------------------------
    // T5-A11Y-01 — Breadcrumb AXTree Alt-Text & forced-colors: active Parity
    // -------------------------------------------------------------------------
    await runTest('T5-A11Y-01', 'Breadcrumb-AXTree-ForcedColors', async () => {
      await page.send('Accessibility.enable');
      for (const routePath of ['/servicos/combate-a-incendio', '/politica-privacidade']) {
        await openClean(routePath);
        const ax = await page.send('Accessibility.getFullAXTree');
        const slashNodes = (ax.nodes || []).filter((n) => {
          const role = n.role?.value || '';
          const name = n.name?.value ?? '';
          return (role === 'StaticText' || role === 'InlineTextBox') && name.trim() === '/';
        });
        assert.equal(
          slashNodes.length,
          0,
          `${routePath} exposed ${slashNodes.length} "/" text nodes in AXTree`
        );
      }

      // forced-colors: active check on desktop (/)
      await openClean('/');
      await page.setEmulatedMedia({ features: [{ name: 'forced-colors', value: 'active' }] });
      await page.goto(`${server.baseUrl}/`);
      page.setInterception({ firestoreMode: 'fail' });
      await page.fill('#email', 'invalido');
      await page.pressKey('Tab');
      await fillValidForm(page, { email: 'carlos@empresa.com.br' });
      // Also make #email invalid again for selector check
      await page.click('#submitBtn');
      await page.waitFor(() => {
        const st = document.querySelector('#form-status');
        return st && !st.hasAttribute('hidden');
      });
      await page.fill('#email', 'invalido');
      await page.pressKey('Tab');
      await page.evaluate(() => {
        window.scrollTo(0, 800);
        window.dispatchEvent(new Event('scroll'));
      });
      await page.click('#services-menu-btn');

      const fcDesktop = await page.evaluate(() => {
        const hasBorder = (el) => {
          if (!el) return false;
          const st = getComputedStyle(el);
          return (
            parseFloat(st.borderTopWidth) > 0 ||
            parseFloat(st.borderBottomWidth) > 0 ||
            parseFloat(st.borderLeftWidth) > 0 ||
            parseFloat(st.borderRightWidth) > 0 ||
            parseFloat(st.outlineWidth) > 0
          );
        };
        const svg = document.querySelector('#submitBtn svg');
        const svgStyle = svg ? getComputedStyle(svg) : null;
        return {
          card: hasBorder(document.querySelector('.service-card')),
          btn: hasBorder(document.querySelector('.btn')),
          invalidControl: hasBorder(document.querySelector('.form-control[aria-invalid="true"]')),
          formStatus: hasBorder(document.querySelector('#form-status')),
          backToTop: hasBorder(document.querySelector('#backToTop')),
          popover: hasBorder(document.querySelector('.services-popover')),
          svgVisible: Boolean(svgStyle && svgStyle.stroke !== 'none' && svgStyle.color),
        };
      });
      assert.ok(fcDesktop.card, 'forced-colors: .service-card missing border');
      assert.ok(fcDesktop.btn, 'forced-colors: .btn missing border');
      assert.ok(fcDesktop.invalidControl, 'forced-colors: invalid .form-control missing border/outline');
      assert.ok(fcDesktop.formStatus, 'forced-colors: #form-status missing border');
      assert.ok(fcDesktop.backToTop, 'forced-colors: #backToTop missing border');
      assert.ok(fcDesktop.popover, 'forced-colors: .services-popover missing border');
      assert.ok(fcDesktop.svgVisible, 'forced-colors: SVG icon stroke/color missing');

      // forced-colors: active check on mobile #mobile-nav-dialog (390x844)
      await openClean('/', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await page.setEmulatedMedia({ features: [{ name: 'forced-colors', value: 'active' }] });
      await page.goto(`${server.baseUrl}/`);
      await page.click('#mobile-menu-btn');
      const dlgHasBorder = await page.evaluate(() => {
        const dlg = document.querySelector('#mobile-nav-dialog');
        if (!dlg || !dlg.open) return false;
        const st = getComputedStyle(dlg);
        return (
          parseFloat(st.borderTopWidth) > 0 ||
          parseFloat(st.borderLeftWidth) > 0 ||
          parseFloat(st.borderRightWidth) > 0 ||
          parseFloat(st.borderBottomWidth) > 0
        );
      });
      assert.ok(dlgHasBorder, 'forced-colors: #mobile-nav-dialog missing border');
    });

    // -------------------------------------------------------------------------
    // T5-A11Y-02 — prefers-reduced-motion: reduce Per-Component Gating
    // -------------------------------------------------------------------------
    await runTest('T5-A11Y-02', 'Reduced-Motion-Gating', async () => {
      const cssText = fs.readFileSync(path.join(absRoot, 'css', 'style.css'), 'utf8');
      assert.ok(!/0\.01ms/i.test(cssText), 'css/style.css must NOT contain 0.01ms wildcard hack');

      await openClean('/');
      await page.setEmulatedMedia({ features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await page.goto(`${server.baseUrl}/`);

      // Hover over .service-card
      const cardBox = await page.getCenter('.service-card');
      await page.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: cardBox.x,
        y: cardBox.y,
        button: 'none',
      });
      await page.click('#services-menu-btn');
      await page.click('#faq details:nth-of-type(1) summary');
      await page.evaluate(() => {
        window.scrollTo(0, 800);
        window.dispatchEvent(new Event('scroll'));
      });

      const motionCheck = await page.evaluate(() => {
        const btn = document.querySelector('.btn--primary');
        const card = document.querySelector('.service-card');
        const menuSvg = document.querySelector('#services-menu-btn svg');
        const faqSummary = document.querySelector('#faq details:nth-of-type(1) summary');
        const faqAfter = faqSummary ? getComputedStyle(faqSummary, '::after') : null;
        const backToTop = document.querySelector('#backToTop');
        return {
          btnTransitionDuration: btn ? getComputedStyle(btn).transitionDuration : '',
          cardTransform: card ? getComputedStyle(card).transform : '',
          menuSvgTransform: menuSvg ? getComputedStyle(menuSvg).transform : '',
          menuSvgTransitionDuration: menuSvg ? getComputedStyle(menuSvg).transitionDuration : '',
          faqAfterTransform: faqAfter ? faqAfter.transform : '',
          faqAfterContent: faqAfter ? faqAfter.content : '',
          backToTopTransform: backToTop ? getComputedStyle(backToTop).transform : '',
        };
      });

      assert.ok(
        !motionCheck.btnTransitionDuration.includes('1e-05') &&
          !motionCheck.btnTransitionDuration.includes('0.01ms'),
        `Non-motion .btn transition should stay enabled, got ${motionCheck.btnTransitionDuration}`
      );
      assert.equal(motionCheck.cardTransform, 'none');
      assert.equal(motionCheck.menuSvgTransform, 'none');
      assert.equal(motionCheck.menuSvgTransitionDuration, '0s');
      assert.equal(motionCheck.faqAfterTransform, 'none');
      assert.equal(motionCheck.backToTopTransform, 'none');

      // Mobile dialog under reduced-motion
      await openClean('/', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await page.setEmulatedMedia({ features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await page.goto(`${server.baseUrl}/`);
      await page.click('#mobile-menu-btn');
      const dlgTransition = await page.evaluate(() => {
        const dlg = document.querySelector('#mobile-nav-dialog');
        return dlg ? getComputedStyle(dlg).transitionDuration : '';
      });
      assert.equal(dlgTransition, '0s');
    });

    // -------------------------------------------------------------------------
    // T5-A11Y-03 — Keyboard Traps, Tab-Out, Hash Focus & 200% Zoom Reflow
    // -------------------------------------------------------------------------
    await runTest('T5-A11Y-03', 'Keyboard-Focus-Zoom-Reflow', async () => {
      // 1. #services-menu Tab-out + Escape focus return
      await openClean('/');
      await page.focus('#services-menu-btn');
      await page.pressKey('Enter');
      assert.equal(
        await page.evaluate(() => document.querySelector('#services-menu-btn')?.getAttribute('aria-expanded')),
        'true'
      );

      // Tab through all 12 links and 1 extra Tab onto "Diferenciais"
      for (let i = 0; i < 13; i++) {
        await page.pressKey('Tab');
      }
      const afterTabOut = await page.evaluate(() => ({
        expanded: document.querySelector('#services-menu-btn')?.getAttribute('aria-expanded'),
        popoverOpen: document.querySelector('#services-menu')?.matches(':popover-open'),
        activeHref: document.activeElement?.getAttribute('href') || '',
      }));
      assert.equal(afterTabOut.expanded, 'false', '#services-menu must close when Tabbing past link 12');
      assert.equal(afterTabOut.popoverOpen, false);
      assert.ok(
        afterTabOut.activeHref.includes('#diferenciais'),
        `Expected focus on Diferenciais link, got "${afterTabOut.activeHref}"`
      );

      // Reopen and test Escape
      await page.focus('#services-menu-btn');
      await page.pressKey('Enter');
      assert.equal(
        await page.evaluate(() => document.querySelector('#services-menu-btn')?.getAttribute('aria-expanded')),
        'true'
      );
      await page.pressKey('Escape');
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'services-menu-btn');

      // 2. Mobile <dialog> hash focus, scroll lock, Escape & backdrop click
      await openClean('/', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await page.click('#mobile-menu-btn');
      const lockOverflow = await page.evaluate(
        () => getComputedStyle(document.documentElement).overflow
      );
      assert.equal(lockOverflow, 'hidden', 'html must lock overflow while #mobile-nav-dialog[open]');

      await page.click('#mobile-nav-dialog a[href="#contato"]');
      await page.waitFor(() => !document.querySelector('#mobile-nav-dialog')?.open);
      const afterHashClick = await page.evaluate(() => ({
        open: Boolean(document.querySelector('#mobile-nav-dialog')?.open),
        scrollY: window.scrollY,
        hash: window.location.hash,
        activeId: document.activeElement?.id || '',
        inContato: Boolean(document.querySelector('#contato')?.contains(document.activeElement)),
        htmlOverflow: getComputedStyle(document.documentElement).overflow,
      }));
      assert.equal(afterHashClick.open, false);
      assert.ok(afterHashClick.scrollY > 1000, `Expected page to scroll to #contato, got scrollY=${afterHashClick.scrollY}`);
      assert.equal(afterHashClick.hash, '#contato');
      assert.notEqual(afterHashClick.activeId, 'mobile-menu-btn', 'Focus must not snap back to #mobile-menu-btn');
      assert.ok(afterHashClick.inContato, 'Focus must move into #contato region');
      assert.notEqual(afterHashClick.htmlOverflow, 'hidden');

      // Reopen, Escape -> focus back to #mobile-menu-btn
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.click('#mobile-menu-btn');
      await page.pressKey('Escape');
      assert.equal(await page.evaluate(() => document.querySelector('#mobile-nav-dialog')?.open), false);
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'mobile-menu-btn');

      // Reopen, backdrop click -> focus back to #mobile-menu-btn
      await page.click('#mobile-menu-btn');
      await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 5, y: 400, button: 'left', clickCount: 1 });
      await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 5, y: 400, button: 'left', clickCount: 1 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
      assert.equal(await page.evaluate(() => document.querySelector('#mobile-nav-dialog')?.open), false);
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'mobile-menu-btn');

      // 3. Viewports + 200% text zoom + skip-link clearance + popover bounds
      for (const vp of [
        { width: 320, height: 568, deviceScaleFactor: 2, mobile: true, zoom: false },
        { width: 320, height: 568, deviceScaleFactor: 2, mobile: true, zoom: true },
        { width: 992, height: 768, deviceScaleFactor: 1, mobile: false, zoom: false },
        { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false, zoom: false },
        { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false, zoom: true },
      ]) {
        await openClean('/servicos/combate-a-incendio', {
          width: vp.width,
          height: vp.height,
          deviceScaleFactor: vp.deviceScaleFactor,
          mobile: vp.mobile,
        });
        if (vp.zoom) {
          await page.evaluate(() => {
            document.documentElement.style.fontSize = '32px';
          });
        }
        await page.focus('.skip-link');
        const layout = await page.evaluate(() => {
          const hdr = document.querySelector('.site-header')?.getBoundingClientRect();
          const main = document.querySelector('main')?.getBoundingClientRect();
          return {
            innerWidth: window.innerWidth,
            scrollWidth: document.documentElement.scrollWidth,
            headerBottom: hdr ? hdr.bottom : 0,
            mainTop: main ? main.top : 0,
          };
        });
        assert.ok(
          layout.scrollWidth <= layout.innerWidth,
          `Overflow at ${vp.width}x${vp.height} zoom=${vp.zoom}: ${layout.scrollWidth} > ${layout.innerWidth}`
        );
        assert.ok(
          layout.headerBottom <= layout.mainTop + 1,
          `Header overlaps main at ${vp.width}x${vp.height} zoom=${vp.zoom}: ${layout.headerBottom} > ${layout.mainTop}`
        );

        if (vp.width >= 992) {
          await page.click('#services-menu-btn');
          const menuBox = await page.evaluate(() => {
            const m = document.querySelector('#services-menu');
            const r = m.getBoundingClientRect();
            return {
              left: r.left,
              right: r.right,
              innerWidth: window.innerWidth,
              scrollWidth: m.scrollWidth,
              clientWidth: m.clientWidth,
            };
          });
          assert.ok(menuBox.left >= 0, `Popover left < 0 at ${vp.width} zoom=${vp.zoom}`);
          assert.ok(menuBox.right <= menuBox.innerWidth + 1, `Popover clipped right at ${vp.width} zoom=${vp.zoom}`);
          assert.ok(menuBox.scrollWidth <= menuBox.clientWidth + 1, `Popover internal overflow at ${vp.width} zoom=${vp.zoom}`);
        }
      }

      // 4. Live announcer clears on fix and on form.reset()
      await openClean('/');
      await page.fill('#email', 'invalido');
      await page.pressKey('Tab');
      assert.ok(
        (await page.evaluate(() => document.querySelector('#form-live-announcer')?.textContent.trim()))
          .length > 0
      );
      await page.fill('#email', 'valido@empresa.com.br');
      assert.equal(
        await page.evaluate(() => document.querySelector('#form-live-announcer')?.textContent.trim()),
        ''
      );
      await page.fill('#email', 'invalido');
      await page.pressKey('Tab');
      assert.ok(
        (await page.evaluate(() => document.querySelector('#form-live-announcer')?.textContent.trim()))
          .length > 0
      );
      await page.evaluate(() => document.querySelector('#contatoForm')?.reset());
      assert.equal(
        await page.evaluate(() => document.querySelector('#form-live-announcer')?.textContent.trim()),
        ''
      );
    });

    // -------------------------------------------------------------------------
    // T5-INFRA-01 — 404.html Full Render Audit & 1-Line SITE_URL Migration Dry-Run
    // -------------------------------------------------------------------------
    await runTest('T5-INFRA-01', '404-Render-And-SiteUrl-Migration', async () => {
      const notFoundPath = '/rota-inexistente-tier5';
      const httpRes = await fetch(`${server.baseUrl}${notFoundPath}`);
      assert.equal(httpRes.status, 404);

      for (const vp of [
        { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false },
        { width: 390, height: 844, deviceScaleFactor: 2, mobile: true },
        { width: 320, height: 568, deviceScaleFactor: 2, mobile: true },
      ]) {
        await openClean(notFoundPath, vp);
        const snap = await page.evaluate(() => ({
          h1Count: document.querySelectorAll('h1').length,
          robots: document.querySelector('meta[name="robots"]')?.getAttribute('content') || '',
          hasCanonical: Boolean(document.querySelector('link[rel="canonical"]')),
          innerWidth: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
        }));
        assert.equal(snap.h1Count, 1);
        assert.equal(snap.robots, 'noindex, nofollow');
        assert.equal(snap.hasCanonical, false);
        assert.ok(snap.scrollWidth <= snap.innerWidth, `404.html overflow at ${vp.width}px`);
        assert.equal(page.consoleErrors.length, 0);
        assert.equal(page.pageErrors.length, 0);
        const unexpectedFails = page.failedRequests.filter(
          (f) => !(f.status === 404 && f.url.endsWith(notFoundPath))
        );
        assert.equal(unexpectedFails.length, 0, `404.html asset failures: ${JSON.stringify(unexpectedFails)}`);
      }

      // Isolated os.tmpdir() 1-line SITE_URL migration dry-run
      const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'msm-tier5-siteurl-'));
      try {
        for (const sub of ['src', 'scripts', 'assets', 'css', 'js']) {
          copyDirSync(path.join(absRoot, sub), path.join(tmpRepo, sub));
        }
        for (const rootFile of ['firestore.rules', '.gitignore']) {
          fs.copyFileSync(path.join(absRoot, rootFile), path.join(tmpRepo, rootFile));
        }
        const siteCfgPath = path.join(tmpRepo, 'src', 'data', 'site-config.mjs');
        const origCfg = fs.readFileSync(siteCfgPath, 'utf8');
        const newDomain = 'https://www.msm-engenharia.com.br';
        fs.writeFileSync(
          siteCfgPath,
          origCfg.replace('https://msm-engenharia.vercel.app', newDomain),
          'utf8'
        );

        execFileSync(process.execPath, [path.join(tmpRepo, 'scripts', 'build.mjs')], {
          cwd: tmpRepo,
          stdio: 'pipe',
        });

        const filesToCheck = [
          ...ROUTES.map((r) => r.file),
          '404.html',
          'sitemap.xml',
          'robots.txt',
          path.join('js', 'config.js'),
        ];
        for (const rel of filesToCheck) {
          const txt = fs.readFileSync(path.join(tmpRepo, rel), 'utf8');
          assert.ok(
            !txt.includes('msm-engenharia.vercel.app'),
            `Migration left residual msm-engenharia.vercel.app in ${rel}`
          );
        }
        assert.ok(fs.readFileSync(path.join(tmpRepo, 'js', 'config.js'), 'utf8').includes(newDomain));
        assert.ok(fs.readFileSync(path.join(tmpRepo, 'sitemap.xml'), 'utf8').includes(newDomain));
        assert.ok(fs.readFileSync(path.join(tmpRepo, 'robots.txt'), 'utf8').includes(newDomain));
      } finally {
        fs.rmSync(tmpRepo, { recursive: true, force: true });
      }
    });

    // -------------------------------------------------------------------------
    // T5-ONLINE-01 — Read-Only --online-sdk Live CDN + vercel.json CSP Compatibility
    // -------------------------------------------------------------------------
    await runTest('T5-ONLINE-01', 'Online-SDK-Live-CDN-CSP', async () => {
      const cspProxy = await startCspProxyServer({
        targetBaseUrl: server.baseUrl,
        vercelJsonPath: path.join(absRoot, 'vercel.json'),
      });
      const onlinePage = await browser.newPage({
        onlineSdk: true,
        blockFonts: false,
      });
      const cdnStatuses = new Map();
      const unsub = onlinePage.conn.onEvent((msg) => {
        if (msg.sessionId !== onlinePage.sessionId) return;
        if (msg.method === 'Network.responseReceived') {
          const u = msg.params?.response?.url || '';
          if (
            u.includes('firebase-app-compat.js') ||
            u.includes('firebase-firestore-compat.js') ||
            u.includes('@emailjs/browser')
          ) {
            cdnStatuses.set(u, msg.params.response.status);
          }
        }
      });

      try {
        await onlinePage.send('Page.addScriptToEvaluateOnNewDocument', {
          source: `
            window.__cspViolations = [];
            document.addEventListener('securitypolicyviolation', function (e) {
              window.__cspViolations.push({
                violatedDirective: e.violatedDirective,
                blockedURI: e.blockedURI
              });
            });
          `,
        });

        await onlinePage.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
        await onlinePage.goto(`${cspProxy.baseUrl}/`);
        await onlinePage.waitFor(
          () =>
            Boolean(
              window.firebase &&
                Array.isArray(window.firebase.apps) &&
                window.firebase.apps.length === 1 &&
                window.emailjs &&
                typeof window.emailjs.send === 'function'
            ),
          { timeoutMs: 12000, intervalMs: 100 }
        );

        const state = await onlinePage.evaluate(() => ({
          firebaseApps: window.firebase?.apps?.length || 0,
          emailJsSendType: typeof window.emailjs?.send,
          cspViolations: window.__cspViolations || [],
        }));

        assert.equal(state.firebaseApps, 1);
        assert.equal(state.emailJsSendType, 'function');
        assert.equal(state.cspViolations.length, 0, `CSP violations: ${JSON.stringify(state.cspViolations)}`);
        assert.equal(onlinePage.consoleErrors.length, 0, `Console errors: ${onlinePage.consoleErrors.join('; ')}`);
        assert.equal(onlinePage.pageErrors.length, 0, `Page errors: ${onlinePage.pageErrors.join('; ')}`);
        assert.equal(onlinePage.recordedRequests.firestore.length, 0, 'T5-ONLINE-01 must remain read-only');
        assert.equal(onlinePage.recordedRequests.emailjs.length, 0, 'T5-ONLINE-01 must remain read-only');

        const statuses = Array.from(cdnStatuses.entries());
        assert.ok(
          statuses.some(([u, s]) => u.includes('firebase-app-compat.js') && u.includes('10.12.0') && s === 200),
          `Missing 200 for firebase-app-compat.js: ${JSON.stringify(statuses)}`
        );
        assert.ok(
          statuses.some(([u, s]) => u.includes('firebase-firestore-compat.js') && u.includes('10.12.0') && s === 200),
          `Missing 200 for firebase-firestore-compat.js: ${JSON.stringify(statuses)}`
        );
        assert.ok(
          statuses.some(([u, s]) => u.includes('@emailjs/browser@4') && s === 200),
          `Missing 200 for @emailjs/browser@4: ${JSON.stringify(statuses)}`
        );
      } finally {
        unsub();
        await onlinePage.close();
        await cspProxy.close();
      }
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

async function main() {
  const args = process.argv.slice(2);
  let rootDir = path.resolve(import.meta.dirname, '..');
  let jsonOut = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--root' && args[i + 1]) {
      rootDir = path.resolve(args[++i]);
    } else if (a === '--json') {
      jsonOut = true;
    }
  }

  const summary = await runTier5({ rootDir, quiet: jsonOut });
  if (jsonOut) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`\nTier-5 Summary: ${summary.passed}/${summary.total} passed, ${summary.failed} failed.`);
  }
  process.exit(summary.failed === 0 ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
