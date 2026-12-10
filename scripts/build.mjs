import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BUSINESS,
  EMAILJS_CONFIG,
  FIREBASE_CONFIG,
  FORM_CONFIG,
  NOT_FOUND_PAGE,
  PRIVACY_PAGE,
  SITE_URL,
  absoluteUrl,
} from "../src/data/site-config.mjs";
import { SERVICES } from "../src/data/services.mjs";
import { renderHomePage } from "../src/templates/home.mjs";
import { renderNotFoundPage } from "../src/templates/not-found.mjs";
import { renderPrivacyPage } from "../src/templates/privacy.mjs";
import { renderServicePage } from "../src/templates/service.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

const SITEMAP_LASTMOD = "2026-12-03";

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function generateSitemapXml() {
  const entries = [
    { loc: absoluteUrl("/"), changefreq: "weekly", priority: "1.0" },
    ...SERVICES.map((service) => ({
      loc: absoluteUrl(service.route),
      changefreq: "monthly",
      priority: "0.9",
    })),
    {
      loc: absoluteUrl(PRIVACY_PAGE.route),
      changefreq: "yearly",
      priority: "0.4",
    },
  ];

  const urlsXml = entries
    .map(
      (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${SITEMAP_LASTMOD}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlsXml}
</urlset>
`;
}

function generateRobotsTxt() {
  return `User-agent: *
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`;
}

function generateVercelJson() {
  const csp = [
    "default-src 'self'",
    "script-src 'self' https://www.gstatic.com https://cdn.jsdelivr.net https://va.vercel-scripts.com",
    "style-src 'self' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data:",
    "connect-src 'self' https://firestore.googleapis.com https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://api.emailjs.com https://vitals.vercel-insights.com",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");

  const config = {
    $schema: "https://openapi.vercel.sh/vercel.json",
    cleanUrls: true,
    trailingSlash: false,
    headers: [
      {
        source: "/assets/(.*)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/(css|js)/(.*)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600, must-revalidate",
          },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), geolocation=(), microphone=()",
          },
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin-allow-popups",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          { key: "Content-Security-Policy", value: csp },
        ],
      },
    ],
  };

  return `${JSON.stringify(config, null, 2)}\n`;
}

function generateClientConfigJs() {
  const quote = (value) => JSON.stringify(String(value ?? ""));
  const clientBounds = {
    collection: FORM_CONFIG.firestoreCollection,
    defaultStatus: FORM_CONFIG.defaultStatus,
    nome: FORM_CONFIG.bounds.nome,
    empresa: { max: 120 },
    email: FORM_CONFIG.bounds.email,
    telefone: {
      minDigits: FORM_CONFIG.bounds.telefone.min,
      maxDigits: 11,
      minLength: FORM_CONFIG.bounds.telefone.min,
      maxLength: 20,
    },
    servico: FORM_CONFIG.bounds.servico,
    mensagem: FORM_CONFIG.bounds.mensagem,
  };

  return `export const SITE_URL = ${quote(SITE_URL)};

export const WHATSAPP_URL = ${quote(BUSINESS.contact.whatsappUrl)};

export const WHATSAPP_PREFILL_URL =
  ${quote(BUSINESS.contact.whatsappPrefillUrl)};

export const PHONE_DISPLAY = ${quote(BUSINESS.contact.phoneDisplay)};

export const CONTACT_EMAIL = ${quote(BUSINESS.contact.email)};

export const FIREBASE_CONFIG = Object.freeze({
  apiKey: ${quote(FIREBASE_CONFIG.apiKey)},
  authDomain: ${quote(FIREBASE_CONFIG.authDomain)},
  projectId: ${quote(FIREBASE_CONFIG.projectId)},
  storageBucket: ${quote(FIREBASE_CONFIG.storageBucket)},
  messagingSenderId: ${quote(FIREBASE_CONFIG.messagingSenderId)},
  appId: ${quote(FIREBASE_CONFIG.appId)},
});

export const EMAILJS_CONFIG = Object.freeze({
  serviceId: ${quote(EMAILJS_CONFIG.serviceId)},
  templateId: ${quote(EMAILJS_CONFIG.templateId)},
  publicKey: ${quote(EMAILJS_CONFIG.publicKey)},
});

export const FORM_BOUNDS = Object.freeze({
  collection: ${quote(clientBounds.collection)},
  defaultStatus: ${quote(clientBounds.defaultStatus)},
  nome: Object.freeze(${JSON.stringify(clientBounds.nome)}),
  empresa: Object.freeze(${JSON.stringify(clientBounds.empresa)}),
  email: Object.freeze(${JSON.stringify(clientBounds.email)}),
  telefone: Object.freeze(${JSON.stringify(clientBounds.telefone)}),
  servico: Object.freeze(${JSON.stringify(clientBounds.servico)}),
  mensagem: Object.freeze(${JSON.stringify(clientBounds.mensagem)}),
});

export const FORM_MESSAGES = Object.freeze({
  honeypotSuccess: ${quote(FORM_CONFIG.messages.honeypotSuccess)},
  validationSummary: ${quote(FORM_CONFIG.messages.validationSummary)},
  submitLabel: ${quote(FORM_CONFIG.labels.submit)},
  submittingLabel: ${quote(FORM_CONFIG.labels.submitting)},
  submitSuccess:
    ${quote(FORM_CONFIG.messages.submitSuccess)},
  submitPartialEmailWarning:
    ${quote(FORM_CONFIG.messages.submitPartialEmailWarning)},
  submitErrorPrefix:
    'Não foi possível enviar pelo formulário no momento. Fale diretamente pelo ',
  submitErrorMiddle: ' ou pelo e-mail ',
});
`;
}

async function writeOutput(relativePath, content) {
  const fullPath = path.join(ROOT_DIR, relativePath);
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, content, "utf8");
  return fullPath;
}

async function assertFileExists(relativeAssetPath) {
  const clean = relativeAssetPath.replace(/^\/+/, "");
  const fullPath = path.join(ROOT_DIR, clean);
  const info = await stat(fullPath);
  if (!info.isFile() || info.size === 0) {
    throw new Error(`Referenced local file missing or empty: ${relativeAssetPath}`);
  }
}

async function verifyGeneratedOutputs(pages) {
  const seenTitles = new Set();
  const seenCanonicals = new Set();

  for (const page of pages) {
    const html = await readFile(path.join(ROOT_DIR, page.outputFile), "utf8");
    const isNotFound = page.outputFile === NOT_FOUND_PAGE.outputFile;

    const titleMatch = html.match(/<title>([^<]+)<\/title>/);
    if (!titleMatch) {
      throw new Error(`Missing <title> in ${page.outputFile}`);
    }
    if (seenTitles.has(titleMatch[1])) {
      throw new Error(`Duplicate <title> in ${page.outputFile}: ${titleMatch[1]}`);
    }
    seenTitles.add(titleMatch[1]);

    const h1Count = (html.match(/<h1[\s>]/g) || []).length;
    if (h1Count !== 1) {
      throw new Error(`Expected exactly 1 <h1> in ${page.outputFile}, got ${h1Count}`);
    }

    if (isNotFound) {
      if (!html.includes('<meta name="robots" content="noindex, nofollow">')) {
        throw new Error("404.html must carry noindex, nofollow");
      }
      if (html.includes('<link rel="canonical"')) {
        throw new Error("404.html must not emit rel=canonical");
      }
    } else {
      if (/noindex/i.test(html)) {
        throw new Error(`Canonical page ${page.outputFile} contains noindex`);
      }
      const canonMatch = html.match(/<link rel="canonical" href="([^"]+)">/);
      if (!canonMatch) {
        throw new Error(`Missing canonical link in ${page.outputFile}`);
      }
      if (seenCanonicals.has(canonMatch[1])) {
        throw new Error(`Duplicate canonical URL: ${canonMatch[1]}`);
      }
      seenCanonicals.add(canonMatch[1]);
    }

    if (/\son(?:click|error|load|change|submit)\s*=/i.test(html)) {
      throw new Error(`Inline event handler detected in ${page.outputFile}`);
    }

    const scriptTags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    for (const [, attrs, body] of scriptTags) {
      const isJsonLd = /type="application\/ld\+json"/i.test(attrs);
      if (isJsonLd) {
        JSON.parse(body);
      } else {
        if (body.trim() !== "") {
          throw new Error(`Executable inline <script> detected in ${page.outputFile}`);
        }
        if (/\bintegrity\s*=/i.test(attrs)) {
          throw new Error(`Unexpected integrity attribute on <script> in ${page.outputFile}`);
        }
      }
    }

    const localRefs = [
      ...html.matchAll(/(?:src|href)="(\/(?:assets|css|js)\/[^"]+)"/g),
    ].map((m) => m[1]);
    for (const ref of localRefs) {
      await assertFileExists(ref);
    }
  }
}

async function build() {
  const htmlOutputs = [
    { outputFile: "index.html", html: renderHomePage() },
    ...SERVICES.map((service) => ({
      outputFile: service.outputFile,
      html: renderServicePage(service),
    })),
    { outputFile: PRIVACY_PAGE.outputFile, html: renderPrivacyPage() },
    { outputFile: NOT_FOUND_PAGE.outputFile, html: renderNotFoundPage() },
  ];

  for (const page of htmlOutputs) {
    await writeOutput(page.outputFile, page.html);
  }

  await writeOutput("js/config.js", generateClientConfigJs());
  await writeOutput("sitemap.xml", generateSitemapXml());
  await writeOutput("robots.txt", generateRobotsTxt());
  await writeOutput("vercel.json", generateVercelJson());

  await assertFileExists("js/config.js");
  await verifyGeneratedOutputs(htmlOutputs);

  console.log(
    `[build] Generated ${htmlOutputs.length} HTML pages (${htmlOutputs.length - 1} canonical + 404), js/config.js, sitemap.xml, robots.txt, and vercel.json.`
  );
}

build().catch((err) => {
  console.error("[build] Failed:", err);
  process.exitCode = 1;
});
