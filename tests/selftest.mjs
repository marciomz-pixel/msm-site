// Ephemeral Self-Test for MSM E2E Suite (tests/server.mjs, tests/cdp.mjs, tests/runner.mjs)
// Builds a complete, spec-compliant 14-page fixture in os.tmpdir(), runs:
//   1) Server unit tests (200, 308, 404, 403, 400, 405, HEAD, MIME types)
//   2) Positive full E2E run (154/154 across Tiers 1–4)
//   3) Negative mutation tests (proving runner.mjs catches real defects)
// Cleans up all temporary directories in finally.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';

import {
  SITE_URL,
  BUSINESS,
  FIREBASE_CONFIG,
  EMAILJS_CONFIG,
  SERVICES,
  ROUTES,
  SELECT_OPTIONS,
} from './spec.mjs';
import { startServer } from './server.mjs';
import { runE2E } from './runner.mjs';

// CRC32 table for valid PNG generation
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createPngBuffer(width, height, { uncompressed = false } = {}) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < width; x++) {
      const idx = rowStart + 1 + x * 3;
      raw[idx] = 15;
      raw[idx + 1] = 65;
      raw[idx + 2] = 145;
    }
  }
  const idat = zlib.deflateSync(raw, { level: uncompressed ? 0 : 6 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const SERVICE_NORM_TEXT = {
  'consultoria-em-manutencao': 'Diagnóstico técnico, PPCM, RCM, NBR 5462 e gestão ISO 55000 de ativos.',
  'refrigeracao-e-ar-condicionado': 'Elaboração de PMOC conforme Lei 13.589/2018 e ABNT NBR 16401.',
  'ventilacao-e-exaustao': 'Projetos e laudos de exaustão conforme ABNT NBR 14518 e NBR 16401.',
  'parque-de-diversao-e-playgrounds': 'Inspeção e laudo técnico segundo ABNT NBR 16071 e NBR 15926.',
  'movimentacao-de-materiais-nr-11': 'Laudo de integridade física NR-11, NBR 8400 e procedimentos operacionais.',
  'seguranca-de-maquinas-nr-12': 'Adequação NR-12, apreciação de risco ISO 12100 e categorias NBR 14153.',
  'caldeiras-e-vasos-de-pressao-nr-13': 'Inspeção NR-13 por Profissional Habilitado, código ASME e NBR 15417.',
  'andaimes-e-linha-de-vida': 'Projetos e laudos NR-35, NR-18, sistemas de ancoragem NBR 16325 e NBR 6494.',
  'estruturas-metalicas': 'Cálculo e inspeção estrutural conforme ABNT NBR 8800 e NBR 6123.',
  'elevadores-e-escadas-rolantes': 'Inspeção e manutenção conforme ABNT NBR 16858, NBR 16083 e NBR 9050.',
  'combate-a-incendio': 'Documentação AVCB junto ao CBMERJ (COSCIP-RJ): PT, PTS e PET.',
  'perito-e-assistente-tecnico-judicial': 'Assistência técnica judicial conforme CPC (Lei 13.105), NBR 13752, laudo, parecer e quesitos.',
};

function renderHeader(activeRoute) {
  const isHome = activeRoute === '/';
  const isPrivacy = activeRoute === '/politica-privacidade';
  const menuItems = SERVICES.map((s) => {
    const cur = activeRoute === s.route ? ' aria-current="page"' : '';
    return `<li><a href="${s.route}"${cur}>${escapeHtml(s.selectValue)}</a></li>`;
  }).join('\n          ');

  return `<a href="#conteudo-principal" class="skip-link visually-hidden">Pular para o conteúdo principal</a>
<header class="site-header">
  <div class="container header-inner">
    <a href="/" class="brand" aria-label="MSM Engenharia e Consultoria - Início">
      <img src="/assets/logo.png" alt="Logotipo MSM Engenharia e Consultoria" width="180" height="45">
    </a>
    <nav aria-label="Navegação principal" class="main-nav">
      <a href="/"${isHome ? ' aria-current="page"' : ''}>Início</a>
      <div class="nav-dropdown">
        <button type="button" id="services-menu-btn" aria-expanded="false" aria-controls="services-menu" popovertarget="services-menu">Serviços</button>
        <ul id="services-menu" class="services-popover" hidden>
          ${menuItems}
        </ul>
      </div>
      <a href="/#contato">Orçamento</a>
      <a href="/politica-privacidade"${isPrivacy ? ' aria-current="page"' : ''}>Privacidade</a>
    </nav>
    <button type="button" id="mobile-menu-btn" aria-expanded="false" aria-controls="mobile-nav-dialog" aria-label="Abrir menu">Menu</button>
  </div>
  <dialog id="mobile-nav-dialog" aria-label="Menu de navegação">
    <div class="dialog-head">
      <span>MSM Engenharia</span>
      <button type="button" id="mobile-close-btn" aria-label="Fechar menu">Fechar</button>
    </div>
    <ul>
      <li><a href="/"${isHome ? ' aria-current="page"' : ''}>Início</a></li>
      ${menuItems}
      <li><a href="/politica-privacidade"${isPrivacy ? ' aria-current="page"' : ''}>Política de Privacidade</a></li>
    </ul>
  </dialog>
</header>`;
}

function renderBreadcrumbs(items) {
  const lis = items
    .map((it, idx) => {
      const isLast = idx === items.length - 1;
      return `<li><a href="${it.href}"${isLast ? ' aria-current="page"' : ''}>${escapeHtml(it.label)}</a></li>`;
    })
    .join('');
  return `<nav aria-label="Breadcrumbs" class="breadcrumbs"><ol>${lis}</ol></nav>`;
}

function renderContactForm(defaultService = '') {
  const options = SELECT_OPTIONS.map((opt) => {
    const sel = opt === defaultService ? ' selected' : '';
    return `<option value="${escapeHtml(opt)}"${sel}>${escapeHtml(opt)}</option>`;
  }).join('');

  return `<section id="contato" class="section">
  <div class="container">
    <h2>Solicite um Orçamento Técnico</h2>
    <p>Atendimento em todo o Rio de Janeiro — RJ com emissão de ART (${BUSINESS.crea}).</p>
    <div class="cta-row">
      <a class="btn btn-primary" href="${BUSINESS.whatsappPrefix}?text=Ol%C3%A1!%20Vim%20pelo%20site%20e%20gostaria%20de%20um%20or%C3%A7amento." target="_blank" rel="noopener noreferrer">Falar no WhatsApp</a>
      <a class="btn btn-secondary" href="mailto:${BUSINESS.email}">Enviar E-mail</a>
    </div>
    <form id="contatoForm" novalidate data-default-service="${escapeHtml(defaultService)}">
      <div class="field">
        <label for="nome">Nome completo *</label>
        <input id="nome" name="nome" type="text" required minlength="3" maxlength="120" aria-invalid="false" data-error="nome-error">
        <p id="nome-error" class="field-error" hidden></p>
      </div>
      <div class="field">
        <label for="empresa">Empresa / Condomínio</label>
        <input id="empresa" name="empresa" type="text" maxlength="120">
      </div>
      <div class="field">
        <label for="email">E-mail *</label>
        <input id="email" name="email" type="email" required minlength="5" maxlength="160" aria-invalid="false" data-error="email-error">
        <p id="email-error" class="field-error" hidden></p>
      </div>
      <div class="field">
        <label for="telefone">Telefone / WhatsApp *</label>
        <input id="telefone" name="telefone" type="tel" required maxlength="15" aria-invalid="false" data-error="telefone-error">
        <p id="telefone-error" class="field-error" hidden></p>
      </div>
      <div class="field">
        <label for="servico">Serviço desejado *</label>
        <select id="servico" name="servico" required aria-invalid="false" data-error="servico-error">
          <option value="">Selecione um serviço</option>
          ${options}
        </select>
        <p id="servico-error" class="field-error" hidden></p>
      </div>
      <div class="field">
        <label for="mensagem">Descrição técnica *</label>
        <textarea id="mensagem" name="mensagem" required minlength="10" maxlength="3000" aria-invalid="false" data-error="mensagem-error"></textarea>
        <p id="mensagem-error" class="field-error" hidden></p>
      </div>
      <input id="website" name="website" type="text" class="hp-field" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="field">
        <label for="lgpd">
          <input id="lgpd" name="lgpd" type="checkbox" required aria-invalid="false" data-error="lgpd-error">
          Li e concordo com a <a href="/politica-privacidade">Política de Privacidade</a> (LGPD).
        </label>
        <p id="lgpd-error" class="field-error" hidden></p>
      </div>
      <div id="form-live-announcer" aria-live="polite" class="visually-hidden"></div>
      <div id="form-status" role="status" aria-live="polite" hidden></div>
      <button type="submit" id="submitBtn" class="btn btn-primary">Enviar Solicitação</button>
    </form>
  </div>
</section>`;
}

function renderFooter() {
  const svcLinks = SERVICES.map((s) => `<li><a href="${s.route}">${escapeHtml(s.selectValue)}</a></li>`).join('');
  return `<footer class="site-footer">
  <div class="container">
    <p><strong>${BUSINESS.name}</strong> — ${BUSINESS.responsible} (${BUSINESS.role}) — ${BUSINESS.crea} — Emissão de ART obrigatória.</p>
    <p>Rio de Janeiro — RJ, Brasil | Tel/WhatsApp: ${BUSINESS.phoneDisplay} | E-mail: <a href="mailto:${BUSINESS.email}">${BUSINESS.email}</a> | Instagram: <a href="${BUSINESS.instagramUrl}" target="_blank" rel="noopener noreferrer">${BUSINESS.instagramHandle}</a></p>
    <ul class="footer-services">${svcLinks}</ul>
    <p><a href="/politica-privacidade">Política de Privacidade</a></p>
  </div>
</footer>`;
}

function renderHead({ title, description, canonical, ogImage, jsonLdObjects, includeFormScripts }) {
  const ldScripts = jsonLdObjects
    .map((obj) => `<script type="application/ld+json">${JSON.stringify(obj)}</script>`)
    .join('\n  ');
  const formCdns = includeFormScripts
    ? `\n  <script src="https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js" crossorigin="anonymous" referrerpolicy="no-referrer" defer></script>
  <script src="https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore-compat.js" crossorigin="anonymous" referrerpolicy="no-referrer" defer></script>
  <script src="https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js" crossorigin="anonymous" referrerpolicy="no-referrer" defer></script>
  <script type="module" src="/js/firebase-form.js"></script>`
    : '';
  return `<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${canonical}">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${canonical}">
  <meta property="og:image" content="${ogImage}">
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png">
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/apple-touch-icon.png">
  <link rel="stylesheet" href="/css/style.css">
  ${ldScripts}
  <script type="module" src="/js/nav.js"></script>${formCdns}
</head>`;
}

function buildFixture(fixtureDir) {
  // Directories
  fs.mkdirSync(path.join(fixtureDir, 'assets', 'servicos'), { recursive: true });
  fs.mkdirSync(path.join(fixtureDir, 'servicos'), { recursive: true });
  fs.mkdirSync(path.join(fixtureDir, 'css'), { recursive: true });
  fs.mkdirSync(path.join(fixtureDir, 'js'), { recursive: true });

  // Assets (valid PNGs via zlib)
  fs.writeFileSync(path.join(fixtureDir, 'assets', 'logo.png'), createPngBuffer(300, 75, { uncompressed: true }));
  fs.writeFileSync(path.join(fixtureDir, 'assets', 'hero.png'), createPngBuffer(320, 180, { uncompressed: true }));
  fs.writeFileSync(path.join(fixtureDir, 'assets', 'favicon.png'), createPngBuffer(128, 128));
  fs.writeFileSync(path.join(fixtureDir, 'assets', 'marcio.png'), createPngBuffer(256, 256));
  fs.writeFileSync(path.join(fixtureDir, 'assets', 'favicon-32.png'), createPngBuffer(32, 32));
  fs.writeFileSync(path.join(fixtureDir, 'assets', 'apple-touch-icon.png'), createPngBuffer(180, 180));
  for (const svc of SERVICES) {
    fs.writeFileSync(path.join(fixtureDir, svc.image.replace(/^\//, '')), createPngBuffer(1200, 675));
  }

  // Static config files
  fs.writeFileSync(
    path.join(fixtureDir, 'vercel.json'),
    JSON.stringify(
      {
        cleanUrls: true,
        trailingSlash: false,
        headers: [
          {
            source: '/assets/(.*)',
            headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
          },
          {
            source: '/(.*)',
            headers: [
              { key: 'X-Content-Type-Options', value: 'nosniff' },
              { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
              { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
              { key: 'Permissions-Policy', value: 'geolocation=(), microphone=(), camera=()' },
            ],
          },
        ],
      },
      null,
      2
    )
  );

  fs.writeFileSync(
    path.join(fixtureDir, 'robots.txt'),
    `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`
  );

  const sitemapUrls = ROUTES.map((r) => `  <url><loc>${r.canonical}</loc></url>`).join('\n');
  fs.writeFileSync(
    path.join(fixtureDir, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapUrls}\n</urlset>\n`
  );

  fs.writeFileSync(
    path.join(fixtureDir, 'firestore.rules'),
    `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /contatos/{contatoId} {
      allow create: if request.resource.data.keys().hasAll(['nome', 'email', 'telefone', 'servico', 'mensagem'])
        && request.resource.data.nome is string && request.resource.data.nome.size() >= 3 && request.resource.data.nome.size() <= 120
        && request.resource.data.email is string && request.resource.data.email.size() >= 5 && request.resource.data.email.size() <= 160
        && request.resource.data.telefone is string && request.resource.data.telefone.size() >= 10
        && request.resource.data.servico is string && request.resource.data.servico.size() >= 2
        && request.resource.data.mensagem is string && request.resource.data.mensagem.size() >= 10 && request.resource.data.mensagem.size() <= 3000
        && request.resource.data.status == 'novo';
      allow read, update, delete: if false;
    }
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
`
  );

  fs.writeFileSync(
    path.join(fixtureDir, '.gitignore'),
    `node_modules/\n.vercel\n.DS_Store\nThumbs.db\ndesktop.ini\n*.log\nnpm-debug.log*\n.env\n.env.local\n`
  );

  // CSS
  fs.writeFileSync(
    path.join(fixtureDir, 'css', 'style.css'),
    `@layer reset, base, theme, components, utilities;
@layer reset {
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; color: #0f172a; background: #ffffff; line-height: 1.5; }
  img { max-width: 100%; height: auto; display: block; }
}
@layer base {
  a { color: #0b3d91; }
  .container { max-width: 1120px; margin: 0 auto; padding: 0 16px; }
  .section { padding: 32px 0; }
}
@layer theme {
  .site-header { background: #0b3d91; color: #ffffff; padding: 12px 0; }
  .site-header a { color: #ffffff; text-decoration: none; }
  .btn { display: inline-block; padding: 10px 18px; border-radius: 6px; font-weight: 600; border: none; cursor: pointer; text-decoration: none; }
  .btn-primary { background: #0b3d91; color: #ffffff; }
  .btn-secondary { background: #1e293b; color: #ffffff; }
  .site-footer { background: #0f172a; color: #f8fafc; padding: 24px 0; overflow-wrap: anywhere; }
  .site-footer a { color: #93c5fd; }
}
@layer components {
  .header-inner { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .main-nav { display: flex; align-items: center; gap: 16px; }
  .nav-dropdown { position: relative; }
  .services-popover { position: absolute; top: 100%; left: 0; background: #ffffff; color: #0f172a; border: 1px solid #cbd5e1; padding: 12px; min-width: 280px; z-index: 20; list-style: none; }
  .services-popover a { color: #0b3d91; display: block; padding: 4px 0; }
  #mobile-menu-btn { display: none; background: #ffffff; color: #0b3d91; border: none; padding: 8px 12px; border-radius: 4px; }
  .breadcrumbs ol { display: flex; flex-wrap: wrap; gap: 8px; list-style: none; padding: 0; }
  .breadcrumbs li + li::before { content: "/"; margin-right: 8px; color: #475569; }
  .services-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
  .service-card { border: 1px solid #cbd5e1; padding: 12px; border-radius: 8px; }
  .field { margin-bottom: 12px; }
  .field input, .field select, .field textarea { width: 100%; padding: 8px; border: 1px solid #64748b; border-radius: 4px; }
  .field input[type="checkbox"] { width: auto; }
  .field-error { color: #b91c1c; font-size: 0.9rem; margin: 4px 0 0; }
  .hp-field { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }
  [hidden] { display: none !important; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .visually-hidden:focus { position: static; width: auto; height: auto; clip: auto; background: #fff; color: #0b3d91; padding: 8px; }
  @media (max-width: 768px) {
    .main-nav { display: none; }
    #mobile-menu-btn { display: inline-block; }
    .services-grid { grid-template-columns: 1fr; }
  }
}
`
  );

  // JS config.js
  fs.writeFileSync(
    path.join(fixtureDir, 'js', 'config.js'),
    `export const SITE_URL = '${SITE_URL}';
export const FIREBASE_CONFIG = ${JSON.stringify(FIREBASE_CONFIG, null, 2)};
export const EMAILJS_CONFIG = ${JSON.stringify(EMAILJS_CONFIG, null, 2)};
export const WHATSAPP_URL = '${BUSINESS.whatsappPrefix}';
`
  );

  // JS nav.js
  fs.writeFileSync(
    path.join(fixtureDir, 'js', 'nav.js'),
    `const servicesBtn = document.getElementById('services-menu-btn');
const servicesMenu = document.getElementById('services-menu');
const mobileBtn = document.getElementById('mobile-menu-btn');
const mobileDialog = document.getElementById('mobile-nav-dialog');
const mobileClose = document.getElementById('mobile-close-btn');

function setServicesOpen(open) {
  if (!servicesBtn || !servicesMenu) return;
  servicesBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) servicesMenu.removeAttribute('hidden');
  else servicesMenu.setAttribute('hidden', '');
}

if (servicesBtn && servicesMenu) {
  servicesBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = servicesBtn.getAttribute('aria-expanded') === 'true';
    setServicesOpen(!isOpen);
  });
  document.addEventListener('click', (e) => {
    if (!servicesMenu.contains(e.target) && e.target !== servicesBtn) {
      setServicesOpen(false);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && servicesBtn.getAttribute('aria-expanded') === 'true') {
      setServicesOpen(false);
      servicesBtn.focus();
    }
  });
}

if (mobileBtn && mobileDialog) {
  mobileBtn.addEventListener('click', () => {
    mobileBtn.setAttribute('aria-expanded', 'true');
    if (!mobileDialog.open) mobileDialog.showModal();
  });
  mobileDialog.addEventListener('close', () => {
    mobileBtn.setAttribute('aria-expanded', 'false');
  });
  if (mobileClose) {
    mobileClose.addEventListener('click', () => mobileDialog.close());
  }
  window.addEventListener('resize', () => {
    if (window.innerWidth >= 768 && mobileDialog.open) {
      mobileDialog.close();
    }
  });
}
`
  );

  // JS firebase-form.js
  fs.writeFileSync(
    path.join(fixtureDir, 'js', 'firebase-form.js'),
    `import { FIREBASE_CONFIG, EMAILJS_CONFIG, WHATSAPP_URL } from './config.js';

const form = document.getElementById('contatoForm');
if (form) {
  let db = null;
  function ensureInit() {
    if (!db && window.firebase && typeof window.firebase.initializeApp === 'function') {
      const app = window.firebase.apps?.length
        ? window.firebase.app()
        : window.firebase.initializeApp(FIREBASE_CONFIG);
      db = window.firebase.firestore(app);
    }
    if (window.emailjs && typeof window.emailjs.init === 'function') {
      window.emailjs.init({ publicKey: EMAILJS_CONFIG.publicKey });
    }
  }
  ensureInit();
  window.addEventListener('load', ensureInit, { once: true });

  const fields = {
    nome: document.getElementById('nome'),
    empresa: document.getElementById('empresa'),
    email: document.getElementById('email'),
    telefone: document.getElementById('telefone'),
    servico: document.getElementById('servico'),
    mensagem: document.getElementById('mensagem'),
    lgpd: document.getElementById('lgpd'),
  };
  const hp = document.getElementById('website');
  const announcer = document.getElementById('form-live-announcer');
  const statusEl = document.getElementById('form-status');
  const submitBtn = document.getElementById('submitBtn');
  const touched = new Set();
  const defaultService = form.getAttribute('data-default-service') || '';

  function formatPhone(raw) {
    const digits = raw.replace(/\\D/g, '').slice(0, 11);
    if (digits.length <= 2) return digits;
    if (digits.length <= 6) return '(' + digits.slice(0, 2) + ') ' + digits.slice(2);
    if (digits.length <= 10) return '(' + digits.slice(0, 2) + ') ' + digits.slice(2, 6) + '-' + digits.slice(6);
    return '(' + digits.slice(0, 2) + ') ' + digits.slice(2, 7) + '-' + digits.slice(7);
  }

  function validateField(name) {
    const el = fields[name];
    if (!el) return '';
    const v = el.type === 'checkbox' ? el.checked : el.value.trim();
    if (name === 'nome') return v.length >= 3 && v.length <= 120 ? '' : 'Informe seu nome (mínimo 3 caracteres).';
    if (name === 'email') return v.length >= 5 && v.length <= 160 && /^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(v) ? '' : 'Informe um e-mail válido.';
    if (name === 'telefone') {
      const digits = el.value.replace(/\\D/g, '');
      return digits.length >= 10 && digits.length <= 11 ? '' : 'Informe um telefone com DDD válido.';
    }
    if (name === 'servico') return v.length >= 2 ? '' : 'Selecione um serviço.';
    if (name === 'mensagem') return v.length >= 10 && v.length <= 3000 ? '' : 'Descreva sua necessidade (mínimo 10 caracteres).';
    if (name === 'lgpd') return v ? '' : 'Aceite a Política de Privacidade para continuar.';
    return '';
  }

  function applyFieldError(name, msg) {
    const el = fields[name];
    const errId = el?.getAttribute('data-error');
    const errEl = errId ? document.getElementById(errId) : null;
    if (!el || !errEl) return;
    if (msg) {
      el.setAttribute('aria-invalid', 'true');
      el.setAttribute('aria-describedby', errId);
      errEl.textContent = msg;
      errEl.removeAttribute('hidden');
      if (announcer) announcer.textContent = msg;
    } else {
      el.setAttribute('aria-invalid', 'false');
      el.removeAttribute('aria-describedby');
      errEl.textContent = '';
      errEl.setAttribute('hidden', '');
    }
  }

  for (const name of ['nome', 'email', 'telefone', 'servico', 'mensagem', 'lgpd']) {
    const el = fields[name];
    if (!el) continue;
    el.addEventListener('input', () => {
      if (name === 'telefone') el.value = formatPhone(el.value);
      touched.add(name);
      if (el.getAttribute('aria-invalid') === 'true' || !validateField(name)) {
        applyFieldError(name, validateField(name));
      }
    });
    el.addEventListener('blur', () => {
      if (touched.has(name)) {
        applyFieldError(name, validateField(name));
      }
    });
  }

  form.addEventListener('reset', () => {
    setTimeout(() => {
      if (defaultService && fields.servico) fields.servico.value = defaultService;
    }, 0);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submitBtn.disabled) return;

    if (hp && hp.value.trim() !== '') {
      form.reset();
      statusEl.textContent = 'Solicitação processada.';
      statusEl.removeAttribute('hidden');
      return;
    }

    let firstInvalid = null;
    for (const name of ['nome', 'email', 'telefone', 'servico', 'mensagem', 'lgpd']) {
      touched.add(name);
      const err = validateField(name);
      applyFieldError(name, err);
      if (err && !firstInvalid) firstInvalid = fields[name];
    }
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    submitBtn.disabled = true;
    statusEl.setAttribute('hidden', '');
    statusEl.textContent = '';

    const payload = {
      nome: fields.nome.value.trim(),
      empresa: fields.empresa?.value.trim() || '',
      email: fields.email.value.trim(),
      telefone: fields.telefone.value.trim(),
      servico: fields.servico.value,
      mensagem: fields.mensagem.value.trim(),
      status: 'novo',
    };

    try {
      ensureInit();
      await db.collection('contatos').add(payload);
      try {
        await window.emailjs.send(EMAILJS_CONFIG.serviceId, EMAILJS_CONFIG.templateId, payload);
      } catch {
        // Firestore persistence already succeeded
      }
      statusEl.textContent = 'Solicitação enviada com sucesso! Responderemos em breve.';
      statusEl.removeAttribute('hidden');
      form.reset();
    } catch {
      statusEl.innerHTML = 'Não foi possível enviar pelo formulário agora. Fale diretamente pelo <a href="' + WHATSAPP_URL + '" target="_blank" rel="noopener noreferrer">WhatsApp (21) 97621-5799</a>.';
      statusEl.removeAttribute('hidden');
    } finally {
      submitBtn.disabled = false;
    }
  });
}
`
  );

  // Home page
  const cardsHtml = SERVICES.map(
    (s) => `<article class="service-card">
      <picture>
        <img src="${s.image}" alt="Serviço técnico de ${escapeHtml(s.selectValue)} no Rio de Janeiro" width="1200" height="675" loading="lazy">
      </picture>
      <h3><a href="${s.route}">${escapeHtml(s.selectValue)}</a></h3>
    </article>`
  ).join('\n');

  const faqHtml = [
    ['Como solicitar orçamento?', 'Pelo formulário ou WhatsApp (21) 97621-5799.'],
    ['Atendem todo o Rio de Janeiro?', 'Sim, atendemos todo o estado do Rio de Janeiro — RJ.'],
    ['Emitimos ART no CREA-RJ?', 'Sim, todos os laudos contam com ART (CREA-RJ 1990105174).'],
    ['Quais normas ABNT e NRs são atendidas?', 'Atendemos NR-11, NR-12, NR-13, NR-18, NR-35, CBMERJ e normas ABNT.'],
    ['Qual o prazo de entrega?', 'Definido conforme escopo após análise técnica.'],
    ['Realizam visita técnica?', 'Sim, realizamos vistoria técnica presencial em todo o RJ.'],
  ]
    .map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`)
    .join('\n');

  const homeJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ProfessionalService',
    name: BUSINESS.name,
    url: `${SITE_URL}/`,
    telephone: '+55-21-97621-5799',
    email: BUSINESS.email,
    areaServed: 'Rio de Janeiro — RJ, Brasil',
    founder: {
      '@type': 'Person',
      name: BUSINESS.responsible,
      identifier: BUSINESS.crea,
    },
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: 'Serviços de Engenharia Mecânica',
      itemListElement: SERVICES.map((s) => ({
        '@type': 'Offer',
        itemOffered: { '@type': 'Service', name: s.selectValue, url: `${SITE_URL}${s.route}` },
      })),
    },
  };

  fs.writeFileSync(
    path.join(fixtureDir, 'index.html'),
    `<!doctype html>
<html lang="pt-BR">
${renderHead({
  title: 'MSM Engenharia e Consultoria | Engenharia Mecânica no Rio de Janeiro',
  description: 'Laudos técnicos, PMOC, NR-11, NR-12, NR-13, AVCB CBMERJ e perícias no Rio de Janeiro — RJ com emissão de ART (CREA-RJ 1990105174).',
  canonical: `${SITE_URL}/`,
  ogImage: `${SITE_URL}/assets/hero.png`,
  jsonLdObjects: [homeJsonLd],
  includeFormScripts: true,
})}
<body>
${renderHeader('/')}
<main id="conteudo-principal" tabindex="-1">
  <section class="hero section">
    <div class="container">
      <h1>Engenharia Mecânica, Laudos Técnicos e Consultoria no Rio de Janeiro</h1>
      <p>Responsável técnico ${BUSINESS.responsible} (${BUSINESS.crea}) com emissão obrigatória de ART.</p>
      <a class="btn btn-primary" href="#contato">Solicitar Orçamento</a>
      <a class="btn btn-secondary" href="${BUSINESS.whatsappPrefix}?text=Ol%C3%A1!" target="_blank" rel="noopener noreferrer">WhatsApp</a>
      <img src="/assets/hero.png" alt="Equipamentos industriais e inspeção mecânica no Rio de Janeiro" width="1200" height="675" fetchpriority="high">
    </div>
  </section>
  <section id="sobre" class="section container">
    <h2>Sobre Marcio Menezes</h2>
    <p>Mais de 30 anos de experiência em engenharia mecânica no Rio de Janeiro — RJ, ${BUSINESS.crea}, emissão de ART.</p>
    <img src="/assets/marcio.png" alt="Engenheiro Mecânico Marcio Menezes CREA-RJ 1990105174" width="256" height="256" loading="lazy">
  </section>
  <section id="servicos" class="section container">
    <h2>Nossos 12 Serviços Especializados</h2>
    <div class="services-grid">${cardsHtml}</div>
  </section>
  <section id="diferenciais" class="section container">
    <h2>Diferenciais Técnicos</h2>
    <p>30+ anos de atuação, 12 especialidades em engenharia mecânica, 4 etapas claras de atendimento.</p>
  </section>
  <section id="processo" class="section container">
    <h2>Processo em 4 Etapas</h2>
    <ol><li>Contato</li><li>Vistoria</li><li>Laudo e ART</li><li>Entrega</li></ol>
  </section>
  <section id="faq" class="section container">
    <h2>Perguntas Frequentes</h2>
    ${faqHtml}
  </section>
  ${renderContactForm('')}
</main>
${renderFooter()}
</body>
</html>`
  );

  // 12 Service Pages
  for (const svc of SERVICES) {
    const svcJsonLd = [
      {
        '@context': 'https://schema.org',
        '@type': 'Service',
        name: svc.selectValue,
        url: `${SITE_URL}${svc.route}`,
        image: `${SITE_URL}${svc.image}`,
        areaServed: 'Rio de Janeiro — RJ, Brasil',
        provider: { '@type': 'Organization', name: BUSINESS.name },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Início', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'Serviços', item: `${SITE_URL}/#servicos` },
          { '@type': 'ListItem', position: 3, name: svc.selectValue, item: `${SITE_URL}${svc.route}` },
        ],
      },
    ];

    fs.writeFileSync(
      path.join(fixtureDir, svc.file),
      `<!doctype html>
<html lang="pt-BR">
${renderHead({
  title: `${svc.selectValue} no Rio de Janeiro | MSM Engenharia`,
  description: `Serviços de ${svc.selectValue} no Rio de Janeiro — RJ com emissão de ART (${BUSINESS.crea}) pela MSM Engenharia e Consultoria.`,
  canonical: `${SITE_URL}${svc.route}`,
  ogImage: `${SITE_URL}${svc.image}`,
  jsonLdObjects: svcJsonLd,
  includeFormScripts: true,
})}
<body>
${renderHeader(svc.route)}
<main id="conteudo-principal" tabindex="-1">
  <div class="container">
    ${renderBreadcrumbs([
      { label: 'Início', href: '/' },
      { label: 'Serviços', href: '/#servicos' },
      { label: svc.selectValue, href: svc.route },
    ])}
    <section class="hero">
      <h1>${escapeHtml(svc.selectValue)} no Rio de Janeiro — RJ</h1>
      <a class="btn btn-primary" href="#contato">Solicitar Orçamento</a>
      <a class="btn btn-secondary" href="${BUSINESS.whatsappPrefix}?text=Ol%C3%A1!" target="_blank" rel="noopener noreferrer">WhatsApp</a>
      <picture>
        <img src="${svc.image}" alt="Ilustração técnica de ${escapeHtml(svc.selectValue)} no Rio de Janeiro" width="1200" height="675" fetchpriority="high">
      </picture>
    </section>
    <section class="section">
      <h2>Escopo Técnico e Normas Aplicáveis no RJ</h2>
      <p>${SERVICE_NORM_TEXT[svc.slug]}</p>
      <h2>Responsabilidade Técnica (${BUSINESS.crea}) e ART</h2>
      <p>Executado pelo Engenheiro Mecânico ${BUSINESS.responsible} (${BUSINESS.crea}) com emissão de ART em todo o Rio de Janeiro.</p>
    </section>
  </div>
  ${renderContactForm(svc.selectValue)}
</main>
${renderFooter()}
</body>
</html>`
    );
  }

  // Privacy Policy
  fs.writeFileSync(
    path.join(fixtureDir, 'politica-privacidade.html'),
    `<!doctype html>
<html lang="pt-BR">
${renderHead({
  title: 'Política de Privacidade | MSM Engenharia e Consultoria',
  description: 'Política de Privacidade e proteção de dados (LGPD) da MSM Engenharia e Consultoria no Rio de Janeiro — RJ.',
  canonical: `${SITE_URL}/politica-privacidade`,
  ogImage: `${SITE_URL}/assets/logo.png`,
  jsonLdObjects: [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Início', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Política de Privacidade', item: `${SITE_URL}/politica-privacidade` },
      ],
    },
  ],
  includeFormScripts: false,
})}
<body>
${renderHeader('/politica-privacidade')}
<main id="conteudo-principal" tabindex="-1" class="container section">
  ${renderBreadcrumbs([
    { label: 'Início', href: '/' },
    { label: 'Política de Privacidade', href: '/politica-privacidade' },
  ])}
  <h1>Política de Privacidade</h1>
  <h2>Armazenamento via Firebase Firestore e Envio por EmailJS</h2>
  <p>Os dados do formulário são armazenados com segurança no Google Firebase Firestore e notificados via EmailJS.</p>
  <h2>Métricas Vercel Speed Insights e Direitos LGPD (Art. 18)</h2>
  <p>Utilizamos Vercel Speed Insights sem rastreamento invasivo. Você pode exercer seus direitos previstos no Art. 18 da LGPD (Lei 13.709/2018) enviando e-mail para <a href="mailto:${BUSINESS.email}">${BUSINESS.email}</a> ou via <a href="${BUSINESS.whatsappPrefix}" target="_blank" rel="noopener noreferrer">WhatsApp</a>.</p>
</main>
${renderFooter()}
</body>
</html>`
  );

  // 404.html
  fs.writeFileSync(
    path.join(fixtureDir, '404.html'),
    `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><title>404 - Página não encontrada</title></head>
<body><h1>404</h1><p><a href="/">Voltar para o início</a></p></body>
</html>`
  );
}

async function verifyServerUnitTests(fixtureDir) {
  const srv = await startServer({ rootDir: fixtureDir, port: 0 });
  try {
    const get = (p, method = 'GET') => fetch(`${srv.baseUrl}${p}`, { method, redirect: 'manual' });

    assert.equal((await get('/')).status, 200);
    assert.equal((await get('/politica-privacidade')).status, 200);
    assert.equal((await get('/servicos/combate-a-incendio')).status, 200);
    assert.equal((await get('/?utm_source=selftest')).status, 200);

    const rIdx = await get('/index.html');
    assert.equal(rIdx.status, 308);
    assert.equal(rIdx.headers.get('location'), '/');

    const rPrivHtml = await get('/politica-privacidade.html');
    assert.equal(rPrivHtml.status, 308);
    assert.equal(rPrivHtml.headers.get('location'), '/politica-privacidade');

    const rPrivSlash = await get('/politica-privacidade/');
    assert.equal(rPrivSlash.status, 308);
    assert.equal(rPrivSlash.headers.get('location'), '/politica-privacidade');

    const rSvcSlash = await get('/servicos/combate-a-incendio/?ref=1');
    assert.equal(rSvcSlash.status, 308);
    assert.equal(rSvcSlash.headers.get('location'), '/servicos/combate-a-incendio?ref=1');

    const r404 = await get('/pagina-inexistente');
    assert.equal(r404.status, 404);
    assert.ok((await r404.text()).includes('404'));

    const rMissingHtml = await get('/nope.html');
    assert.equal(rMissingHtml.status, 404);
    assert.ok((await rMissingHtml.text()).includes('404'));

    const rMissingDirIdx = await get('/servicos/index.html');
    assert.equal(rMissingDirIdx.status, 404);
    assert.ok((await rMissingDirIdx.text()).includes('404'));

    // Raw socket HTTP request (WHATWG fetch normalizes '..' before sending on the wire)
    const rawStatus = (rawPath) =>
      new Promise((resolve, reject) => {
        const req = http.request(
          { host: srv.host, port: srv.port, path: rawPath, method: 'GET' },
          (res) => {
            res.resume();
            resolve(res.statusCode);
          }
        );
        req.on('error', reject);
        req.end();
      });

    assert.equal(await rawStatus('/../etc/passwd'), 403);
    assert.equal(await rawStatus('/servicos/../../secret'), 403);
    assert.equal((await get('/..%2Fetc%2Fpasswd')).status, 403);
    assert.equal((await get('/%E0%A4%A')).status, 400);
    assert.equal((await get('/', 'POST')).status, 405);

    const headRes = await get('/assets/logo.png', 'HEAD');
    assert.equal(headRes.status, 200);
    assert.ok(headRes.headers.get('content-type')?.includes('image/png'));
    assert.equal((await headRes.arrayBuffer()).byteLength, 0);

    assert.ok((await get('/css/style.css')).headers.get('content-type')?.includes('text/css'));
    assert.ok((await get('/js/config.js')).headers.get('content-type')?.includes('javascript'));
    assert.ok((await get('/sitemap.xml')).headers.get('content-type')?.includes('xml'));
  } finally {
    await srv.close();
  }
}

async function verifyNegativeMutations(fixtureDir, quiet) {
  const log = (msg) => {
    if (!quiet) console.log(`[SELFTEST-NEG] ${msg}`);
  };

  // Mutation 1: Inject noindex on /politica-privacidade
  const privPath = path.join(fixtureDir, 'politica-privacidade.html');
  const origPriv = fs.readFileSync(privPath, 'utf8');
  fs.writeFileSync(privPath, origPriv.replace('<head>', '<head>\n  <meta name="robots" content="noindex, nofollow">'));
  try {
    const res = await runE2E({ rootDir: fixtureDir, tier: 1, quiet: true });
    const t = res.results.find((r) => r.id === 'T1-F10-03');
    assert.equal(t?.status, 'FAIL', 'Mutation 1 (noindex) should have failed T1-F10-03');
    log('Caught Mutation 1 (noindex on /politica-privacidade -> T1-F10-03 FAIL)');
  } finally {
    fs.writeFileSync(privPath, origPriv);
  }

  // Mutation 2: Delete a service PNG image
  const imgPath = path.join(fixtureDir, 'assets', 'servicos', 'combate-a-incendio.png');
  const origImg = fs.readFileSync(imgPath);
  fs.unlinkSync(imgPath);
  try {
    const res = await runE2E({ rootDir: fixtureDir, tier: 1, quiet: true });
    assert.equal(res.results.find((r) => r.id === 'T1-F02-01')?.status, 'FAIL');
    assert.equal(res.results.find((r) => r.id === 'T1-F02-03')?.status, 'FAIL');
    log('Caught Mutation 2 (missing service PNG -> T1-F02-01 & T1-F02-03 FAIL)');
  } finally {
    fs.writeFileSync(imgPath, origImg);
  }

  // Mutation 3: Legacy fake-success catch bug in firebase-form.js
  const formJsPath = path.join(fixtureDir, 'js', 'firebase-form.js');
  const origFormJs = fs.readFileSync(formJsPath, 'utf8');
  fs.writeFileSync(
    formJsPath,
    origFormJs.replace(
      /statusEl\.innerHTML = 'Não foi possível enviar[^;]+;/,
      "statusEl.textContent = 'Mensagem enviada com sucesso!';"
    )
  );
  try {
    const res = await runE2E({ rootDir: fixtureDir, tier: 2, quiet: true });
    assert.equal(res.results.find((r) => r.id === 'T2-F13-01')?.status, 'FAIL');
    log('Caught Mutation 3 (fake success on Firestore error -> T2-F13-01 FAIL)');
  } finally {
    fs.writeFileSync(formJsPath, origFormJs);
  }

  // Mutation 4: Remove pre-selected option on NR-12 page
  const nr12Path = path.join(fixtureDir, 'servicos', 'seguranca-de-maquinas-nr-12.html');
  const origNr12 = fs.readFileSync(nr12Path, 'utf8');
  fs.writeFileSync(nr12Path, origNr12.replace('value="Segurança de máquinas NR 12" selected', 'value="Segurança de máquinas NR 12"'));
  try {
    const res = await runE2E({ rootDir: fixtureDir, tier: 1, quiet: true });
    assert.equal(res.results.find((r) => r.id === 'T1-F06-05')?.status, 'FAIL');
    log('Caught Mutation 4 (missing pre-selected #servico -> T1-F06-05 FAIL)');
  } finally {
    fs.writeFileSync(nr12Path, origNr12);
  }

  // Mutation 5: Remove norm keyword from NR-12 page
  fs.writeFileSync(nr12Path, origNr12.replace(/ISO 12100/g, 'norma genérica'));
  try {
    const res = await runE2E({ rootDir: fixtureDir, tier: 1, quiet: true });
    assert.equal(res.results.find((r) => r.id === 'T1-F09-03')?.status, 'FAIL');
    log('Caught Mutation 5 (missing ISO 12100 norm -> T1-F09-03 FAIL)');
  } finally {
    fs.writeFileSync(nr12Path, origNr12);
  }
}

export async function runSelfTest({ quiet = false } = {}) {
  const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'msm-e2e-selftest-'));
  try {
    if (!quiet) console.log(`[SELFTEST] Creating ephemeral fixture at ${fixtureDir}`);
    buildFixture(fixtureDir);

    if (!quiet) console.log('[SELFTEST] Step 1/3: Running server unit tests...');
    await verifyServerUnitTests(fixtureDir);
    if (!quiet) console.log('[SELFTEST] Step 1/3 PASSED (all server checks)');

    if (!quiet) console.log('[SELFTEST] Step 2/3: Running full 154-test E2E suite on positive fixture...');
    const positive = await runE2E({ rootDir: fixtureDir, tier: 'all', quiet: true });
    if (positive.failed > 0) {
      const failures = positive.results.filter((r) => r.status === 'FAIL');
      throw new Error(
        `Positive fixture failed ${positive.failed}/${positive.total} tests:\n` +
          failures.map((f) => `  - ${f.id}: ${f.error}`).join('\n')
      );
    }
    assert.equal(positive.total, 154, `Expected 154 tests, ran ${positive.total}`);
    assert.equal(positive.passed, 154);
    if (!quiet) {
      const counts = [1, 2, 3, 4].map(
        (t) => `T${t}:${positive.results.filter((r) => r.tier === t && r.status === 'PASS').length}`
      );
      console.log(`[SELFTEST] Step 2/3 PASSED (154/154 tests: ${counts.join(', ')})`);
    }

    if (!quiet) console.log('[SELFTEST] Step 3/3: Running negative mutation checks...');
    await verifyNegativeMutations(fixtureDir, quiet);
    if (!quiet) console.log('[SELFTEST] Step 3/3 PASSED (all 5 negative mutations caught)');

    return true;
  } finally {
    fs.rmSync(fixtureDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runSelfTest({ quiet: false })
    .then((ok) => process.exit(ok ? 0 : 1))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
