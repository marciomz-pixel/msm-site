import {
  BUSINESS,
  FOOTER_CONFIG,
  FORM_CONFIG,
  NAV_LINKS,
  SITE_META,
  absoluteUrl,
} from "../data/site-config.mjs";
import { SERVICES } from "../data/services.mjs";

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeAttr(value) {
  return escapeHtml(value);
}

export function safeJsonLd(data) {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

const ICON_PATHS = {
  "chevron-down": '<path d="m6 9 6 6 6-6"/>',
  menu: '<line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  "arrow-up": '<path d="m18 15-6-6-6 6"/>',
  "arrow-left": '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  instagram:
    '<rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/>',
  "map-pin":
    '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/>',
  whatsapp:
    '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
  tools:
    '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  snowflake:
    '<line x1="2" x2="22" y1="12" y2="12"/><line x1="12" x2="12" y1="2" y2="22"/><path d="m20 16-4-4 4-4"/><path d="m4 8 4 4-4 4"/><path d="m16 4-4 4-4-4"/><path d="m8 20 4-4 4 4"/>',
  fan: '<path d="M10.827 16.379a6.082 6.082 0 0 1-8.618-7.002l5.412 1.45a6.082 6.082 0 0 1 7.002-8.618l-1.45 5.412a6.082 6.082 0 0 1 8.618 7.002l-5.412-1.45a6.082 6.082 0 0 1-7.002 8.618l1.45-5.412Z"/><circle cx="12" cy="12" r="1"/>',
  playground:
    '<path d="M4 20V8l8-4 8 4v12"/><path d="M9 20v-6h6v6"/><path d="M2 20h20"/><path d="M12 4v4"/>',
  forklift:
    '<path d="M12 12H5a2 2 0 0 0-2 2v5"/><circle cx="13" cy="19" r="2"/><circle cx="5" cy="19" r="2"/><path d="M8 19h3m5-17v17h6M6 12V7c0-1.1.9-2 2-2h3l5 5"/>',
  "shield-machine":
    '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/>',
  boiler:
    '<rect width="12" height="16" x="6" y="4" rx="4"/><path d="M10 4V2"/><path d="M14 4V2"/><path d="M6 12h12"/><path d="M12 16v4"/>',
  lifeline:
    '<path d="M3 12h4l3-7 4 14 3-7h4"/><circle cx="5" cy="19" r="1"/><circle cx="19" cy="19" r="1"/>',
  "steel-truss":
    '<path d="M3 18h18"/><path d="M3 6h18"/><path d="m3 18 6-12 6 12 6-12"/><path d="M3 6v12"/><path d="M21 6v12"/>',
  elevator:
    '<rect width="14" height="18" x="5" y="3" rx="2"/><path d="m9 10 3-3 3 3"/><path d="m9 14 3 3 3-3"/>',
  "fire-extinguisher":
    '<path d="M15 6.5V3a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3.5"/><path d="M9 18h8"/><path d="M18 3h-3"/><path d="M11 3a6 6 0 0 0-6 6v11"/><path d="M9 10a4 4 0 0 1 8 0v10H9V10Z"/>',
  scales:
    '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>',
};

export function getIconSvg(iconId, className = "") {
  const paths = ICON_PATHS[iconId] || ICON_PATHS.tools;
  const classAttr = className ? ` class="${escapeAttr(className)}"` : "";
  return `<svg${classAttr} viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}

export function renderBreadcrumbs(items) {
  if (!items || items.length === 0) return "";
  const listItems = items
    .map((item, idx) => {
      const isLast = idx === items.length - 1;
      const currentAttr = isLast ? ' aria-current="page"' : "";
      return `<li><a href="${escapeAttr(item.href)}"${currentAttr}>${escapeHtml(item.label)}</a></li>`;
    })
    .join("");
  return `<nav aria-label="Breadcrumbs" class="breadcrumbs"><div class="container"><ol>${listItems}</ol></div></nav>`;
}

export function renderContactSection({ tag, h2, lead, defaultService = "" }) {
  const serviceOptions = [
    `<option value="">${escapeHtml(FORM_CONFIG.placeholders.servico)}</option>`,
    ...SERVICES.map((service) => {
      const selected =
        defaultService && defaultService === service.selectOptionValue
          ? " selected"
          : "";
      return `<option value="${escapeAttr(service.selectOptionValue)}"${selected}>${escapeHtml(service.selectOptionLabel)}</option>`;
    }),
    `<option value="${escapeAttr(FORM_CONFIG.extraServiceOption.value)}"${defaultService === FORM_CONFIG.extraServiceOption.value ? " selected" : ""}>${escapeHtml(FORM_CONFIG.extraServiceOption.label)}</option>`,
  ].join("\n              ");

  const defaultServiceAttr = defaultService
    ? ` data-default-service="${escapeAttr(defaultService)}"`
    : "";

  return `
    <section id="contato" class="section section--alt" aria-labelledby="contato-heading">
      <div class="container contact-grid">
        <div class="contact-info">
          <div class="section__header">
            <p class="section__tag">${escapeHtml(tag)}</p>
            <h2 id="contato-heading" class="section__title">${escapeHtml(h2)}</h2>
            <p class="section__lead">${escapeHtml(lead)}</p>
          </div>
          <div class="contact-channels">
            <div class="contact-channel-card">
              <span class="contact-channel-card__label">WhatsApp Técnico</span>
              <a href="${escapeAttr(BUSINESS.contact.whatsappPrefillUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(BUSINESS.contact.phoneDisplay)} — Falar com o Engenheiro</a>
            </div>
            <div class="contact-channel-card">
              <span class="contact-channel-card__label">E-mail Comercial e Técnico</span>
              <a href="mailto:${escapeAttr(BUSINESS.contact.email)}">${escapeHtml(BUSINESS.contact.email)}</a>
            </div>
            <div class="contact-channel-card">
              <span class="contact-channel-card__label">Área de Atendimento</span>
              <p>${escapeHtml(BUSINESS.contact.serviceAreaDisplay)} — ${escapeHtml(BUSINESS.contact.serviceAreaDetail)}</p>
            </div>
            <div class="contact-channel-card">
              <span class="contact-channel-card__label">Responsável Técnico</span>
              <p>${escapeHtml(BUSINESS.responsible.name)} — ${escapeHtml(BUSINESS.responsible.title)} — ${escapeHtml(BUSINESS.responsible.crea)} (Emissão de ART)</p>
            </div>
          </div>
        </div>

        <div class="contact-form-card">
          <form id="contatoForm"${defaultServiceAttr} novalidate>
            <div id="form-live-announcer" aria-live="polite" class="visually-hidden"></div>
            <div class="form-grid">
              <div class="form-field">
                <label class="form-label" for="nome">${escapeHtml(FORM_CONFIG.labels.nome)}</label>
                <input type="text" id="nome" name="nome" class="form-control" autocomplete="name" required minlength="${FORM_CONFIG.bounds.nome.min}" maxlength="${FORM_CONFIG.bounds.nome.max}" placeholder="${escapeAttr(FORM_CONFIG.placeholders.nome)}" aria-invalid="false" data-error="nome-error">
                <p id="nome-error" class="field-error" hidden></p>
              </div>
              <div class="form-field">
                <label class="form-label" for="empresa">${escapeHtml(FORM_CONFIG.labels.empresa)}</label>
                <input type="text" id="empresa" name="empresa" class="form-control" autocomplete="organization" maxlength="120" placeholder="${escapeAttr(FORM_CONFIG.placeholders.empresa)}">
              </div>
              <div class="form-field">
                <label class="form-label" for="email">${escapeHtml(FORM_CONFIG.labels.email)}</label>
                <input type="email" id="email" name="email" class="form-control" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" required minlength="${FORM_CONFIG.bounds.email.min}" maxlength="${FORM_CONFIG.bounds.email.max}" placeholder="${escapeAttr(FORM_CONFIG.placeholders.email)}" aria-invalid="false" data-error="email-error">
                <p id="email-error" class="field-error" hidden></p>
              </div>
              <div class="form-field">
                <label class="form-label" for="telefone">${escapeHtml(FORM_CONFIG.labels.telefone)}</label>
                <input type="tel" id="telefone" name="telefone" class="form-control" autocomplete="tel" inputmode="tel" required maxlength="20" placeholder="${escapeAttr(FORM_CONFIG.placeholders.telefone)}" aria-invalid="false" data-error="telefone-error">
                <p id="telefone-error" class="field-error" hidden></p>
              </div>
              <div class="form-field form-field--full">
                <label class="form-label" for="servico">${escapeHtml(FORM_CONFIG.labels.servico)}</label>
                <select id="servico" name="servico" class="form-control" required aria-invalid="false" data-error="servico-error">
                  ${serviceOptions}
                </select>
                <p id="servico-error" class="field-error" hidden></p>
              </div>
              <div class="form-field form-field--full">
                <label class="form-label" for="mensagem">${escapeHtml(FORM_CONFIG.labels.mensagem)}</label>
                <textarea id="mensagem" name="mensagem" class="form-control" required minlength="${FORM_CONFIG.bounds.mensagem.min}" maxlength="${FORM_CONFIG.bounds.mensagem.max}" rows="4" placeholder="${escapeAttr(FORM_CONFIG.placeholders.mensagem)}" aria-invalid="false" data-error="mensagem-error"></textarea>
                <p id="mensagem-error" class="field-error" hidden></p>
              </div>
              <div class="hp-field" aria-hidden="true">
                <label for="website">Não preencha este campo</label>
                <input type="text" id="website" name="website" class="hp-field" tabindex="-1" autocomplete="off" aria-hidden="true" value="">
              </div>
              <div class="form-field form-field--full">
                <div class="form-checkbox">
                  <input type="checkbox" id="lgpd" name="lgpd" required aria-invalid="false" data-error="lgpd-error">
                  <label for="lgpd">${escapeHtml(FORM_CONFIG.labels.lgpdPrefix)}<a href="/politica-privacidade">${escapeHtml(FORM_CONFIG.labels.lgpdLinkText)}</a>${escapeHtml(FORM_CONFIG.labels.lgpdSuffix)}</label>
                </div>
                <p id="lgpd-error" class="field-error" hidden></p>
              </div>
            </div>
            <button type="submit" id="submitBtn" class="btn btn--primary btn--lg">${getIconSvg("send")}<span class="btn__label">${escapeHtml(FORM_CONFIG.labels.submit)}</span></button>
            <div id="form-status" role="status" aria-live="polite" hidden></div>
          </form>
        </div>
      </div>
    </section>`;
}

export function buildOrganizationJsonLd(includeOfferCatalog = false) {
  const org = {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    "@id": `${absoluteUrl("/")}#organization`,
    name: BUSINESS.name,
    url: absoluteUrl("/"),
    logo: absoluteUrl(BUSINESS.assets.logo),
    image: absoluteUrl(BUSINESS.assets.hero),
    description: BUSINESS.homeMetaDescription,
    telephone: BUSINESS.contact.phoneE164,
    email: BUSINESS.contact.email,
    sameAs: [BUSINESS.contact.instagramUrl, BUSINESS.contact.whatsappUrl],
    address: {
      "@type": "PostalAddress",
      addressLocality: BUSINESS.contact.city,
      addressRegion: BUSINESS.contact.state,
      addressCountry: BUSINESS.contact.country,
    },
    areaServed: {
      "@type": "State",
      name: "Rio de Janeiro",
      containedInPlace: {
        "@type": "Country",
        name: "Brasil",
      },
    },
    founder: {
      "@type": "Person",
      name: BUSINESS.responsible.name,
      jobTitle: BUSINESS.responsible.title,
      identifier: BUSINESS.responsible.crea,
    },
  };

  if (includeOfferCatalog) {
    org.hasOfferCatalog = {
      "@type": "OfferCatalog",
      name: "Serviços de Engenharia Mecânica no Rio de Janeiro",
      itemListElement: SERVICES.map((service) => ({
        "@type": "Offer",
        itemOffered: {
          "@type": "Service",
          name: service.name,
          serviceType: service.serviceType,
          url: absoluteUrl(service.route),
        },
      })),
    };
  }

  return org;
}

export function renderLayout({
  title,
  description,
  canonicalPath = null,
  ogType = "website",
  ogImage = SITE_META.defaultOgImage,
  ogImageAlt = SITE_META.defaultOgImageAlt,
  robots = SITE_META.robots,
  jsonLdList = [],
  currentRoute = "/",
  activeServiceSlug = null,
  breadcrumbs = null,
  hasForm = false,
  mainHtml,
}) {
  const canonicalUrl = canonicalPath ? absoluteUrl(canonicalPath) : null;
  const ogImageAbs = absoluteUrl(ogImage);
  const contactHref = hasForm ? "#contato" : "/#contato";

  const resolveNavHref = (href) => {
    if (currentRoute === "/" && href.startsWith("/#")) {
      return href.slice(1);
    }
    return href;
  };

  const servicePopoverItems = SERVICES.map((service) => {
    const isCurrent = activeServiceSlug === service.slug;
    return `<li><a class="services-popover__link" href="${escapeAttr(service.route)}"${isCurrent ? ' aria-current="page"' : ""}><span class="services-popover__num">${escapeHtml(service.number)}</span><span>${escapeHtml(service.shortName)}</span></a></li>`;
  }).join("\n              ");

  const desktopNavItems = NAV_LINKS.map((item) => {
    if (item.hasServicesMenu) {
      return `<li>
            <button type="button" id="services-menu-btn" class="nav-link" aria-expanded="false" aria-controls="services-menu" popovertarget="services-menu">
              <span>${escapeHtml(item.label)}</span>
              ${getIconSvg("chevron-down")}
            </button>
            <ul id="services-menu" class="services-popover" popover="auto" aria-label="Serviços de engenharia mecânica">
              ${servicePopoverItems}
            </ul>
          </li>`;
    }
    const isCurrent = item.href === "/" && currentRoute === "/";
    return `<li><a class="nav-link" href="${escapeAttr(resolveNavHref(item.href))}"${isCurrent ? ' aria-current="page"' : ""}>${escapeHtml(item.label)}</a></li>`;
  }).join("\n          ");

  const mobileNavTopItems = [
    ...NAV_LINKS.filter((item) => !item.hasServicesMenu),
    { label: "Serviços (visão geral)", href: "/#servicos" },
    { label: "Política de Privacidade", href: "/politica-privacidade" },
  ]
    .map((item) => {
      const isCurrent = item.href === currentRoute;
      return `<li><a class="mobile-nav__link" href="${escapeAttr(resolveNavHref(item.href))}"${isCurrent ? ' aria-current="page"' : ""}>${escapeHtml(item.label)}</a></li>`;
    })
    .join("\n        ");

  const mobileNavServiceItems = SERVICES.map((service) => {
    const isCurrent = activeServiceSlug === service.slug;
    return `<li><a class="mobile-nav__link" href="${escapeAttr(service.route)}"${isCurrent ? ' aria-current="page"' : ""}><span class="services-popover__num">${escapeHtml(service.number)}</span><span>${escapeHtml(service.shortName)}</span></a></li>`;
  }).join("\n        ");

  const footerServiceLinks = SERVICES.map(
    (service) =>
      `<li><a href="${escapeAttr(service.route)}">${escapeHtml(service.shortName)}</a></li>`
  ).join("\n            ");

  const footerInstitutionalLinks = FOOTER_CONFIG.institutionalLinks
    .map((item) => {
      const isCurrent = item.href === currentRoute;
      return `<li><a href="${escapeAttr(resolveNavHref(item.href))}"${isCurrent ? ' aria-current="page"' : ""}>${escapeHtml(item.label)}</a></li>`;
    })
    .join("\n            ");

  const jsonLdScripts = jsonLdList
    .map(
      (schema) =>
        `  <script type="application/ld+json">${safeJsonLd(schema)}</script>`
    )
    .join("\n");

  const headCanonicalAndOg = canonicalUrl
    ? `  <link rel="canonical" href="${escapeAttr(canonicalUrl)}">
  <meta property="og:type" content="${escapeAttr(ogType)}">
  <meta property="og:locale" content="${escapeAttr(SITE_META.locale)}">
  <meta property="og:site_name" content="${escapeAttr(BUSINESS.name)}">
  <meta property="og:title" content="${escapeAttr(title)}">
  <meta property="og:description" content="${escapeAttr(description)}">
  <meta property="og:url" content="${escapeAttr(canonicalUrl)}">
  <meta property="og:image" content="${escapeAttr(ogImageAbs)}">
  <meta property="og:image:alt" content="${escapeAttr(ogImageAlt)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeAttr(title)}">
  <meta name="twitter:description" content="${escapeAttr(description)}">
  <meta name="twitter:image" content="${escapeAttr(ogImageAbs)}">`
    : "";

  const formScripts = hasForm
    ? `
  <script defer src="https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js" crossorigin="anonymous" referrerpolicy="no-referrer"></script>
  <script defer src="https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore-compat.js" crossorigin="anonymous" referrerpolicy="no-referrer"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js" crossorigin="anonymous" referrerpolicy="no-referrer"></script>
  <script type="module" src="/js/firebase-form.js"></script>`
    : "";

  const breadcrumbsHtml = breadcrumbs ? renderBreadcrumbs(breadcrumbs) : "";

  return `<!DOCTYPE html>
<html lang="${escapeAttr(SITE_META.lang)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeAttr(description)}">
  <meta name="robots" content="${escapeAttr(robots)}">
  <meta name="author" content="${escapeAttr(SITE_META.author)}">
  <meta name="theme-color" content="${escapeAttr(SITE_META.themeColor)}">
  <meta name="color-scheme" content="${escapeAttr(SITE_META.colorScheme)}">
  <meta name="referrer" content="strict-origin-when-cross-origin">
${headCanonicalAndOg}
  <link rel="icon" type="image/png" sizes="32x32" href="${escapeAttr(BUSINESS.assets.favicon32)}">
  <link rel="icon" type="image/png" href="${escapeAttr(BUSINESS.assets.favicon)}">
  <link rel="apple-touch-icon" sizes="180x180" href="${escapeAttr(BUSINESS.assets.appleTouchIcon)}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Montserrat:wght@600;700;800&display=swap" referrerpolicy="no-referrer">
  <link rel="stylesheet" href="/css/style.css">
${jsonLdScripts}
</head>
<body>
  <a href="#conteudo-principal" class="skip-link visually-hidden">Pular para o conteúdo principal</a>

  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="/">
        <img class="brand__logo" src="${escapeAttr(BUSINESS.assets.logo)}" alt="${escapeAttr(BUSINESS.assets.logoAlt)}" width="48" height="48">
        <span class="brand__text">
          <span class="brand__title">${escapeHtml(BUSINESS.shortName)}</span>
          <span class="brand__sub">${escapeHtml(BUSINESS.tagline)}</span>
        </span>
      </a>

      <nav class="primary-nav" aria-label="Navegação principal">
        <ul class="nav-desktop-list">
          ${desktopNavItems}
        </ul>
        <button type="button" id="mobile-menu-btn" aria-expanded="false" aria-controls="mobile-nav-dialog" aria-label="Abrir menu">
          ${getIconSvg("menu")}
          <span>Menu</span>
        </button>
      </nav>

      <div class="header-actions">
        <a class="btn btn--primary btn--sm" href="${escapeAttr(contactHref)}">Solicitar Orçamento</a>
      </div>
    </div>
  </header>

  <dialog id="mobile-nav-dialog" aria-label="Menu de navegação">
    <div class="mobile-nav__header">
      <span class="mobile-nav__title">MSM Engenharia</span>
      <button type="button" id="mobile-menu-close" class="mobile-nav__close" aria-label="Fechar menu">
        ${getIconSvg("close")}
      </button>
    </div>
    <ul class="mobile-nav__list list-unstyled">
      ${mobileNavTopItems}
    </ul>
    <p class="mobile-nav__group-label">Serviços Especializados</p>
    <ul class="mobile-nav__services list-unstyled">
      ${mobileNavServiceItems}
    </ul>
    <div class="mobile-nav__cta">
      <a class="btn btn--primary" href="${escapeAttr(contactHref)}">Solicitar Orçamento Técnico</a>
      <a class="btn btn--whatsapp" href="${escapeAttr(BUSINESS.contact.whatsappPrefillUrl)}" target="_blank" rel="noopener noreferrer">${getIconSvg("whatsapp")}<span class="btn__label">Falar no WhatsApp</span></a>
    </div>
  </dialog>

  <main id="conteudo-principal" tabindex="-1">
    ${breadcrumbsHtml}
    ${mainHtml}
  </main>

  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div class="footer-brand">
          <a class="brand" href="/">
            <img class="brand__logo" src="${escapeAttr(BUSINESS.assets.logo)}" alt="${escapeAttr(BUSINESS.assets.logoAlt)}" width="48" height="48" loading="lazy" decoding="async">
            <span class="brand__text">
              <span class="brand__title">${escapeHtml(BUSINESS.shortName)}</span>
              <span class="brand__sub">${escapeHtml(BUSINESS.tagline)}</span>
            </span>
          </a>
          <p>${escapeHtml(FOOTER_CONFIG.description)}</p>
        </div>

        <div class="footer-services">
          <h2>Serviços</h2>
          <ul class="footer-services__list list-unstyled">
            ${footerServiceLinks}
          </ul>
        </div>

        <div class="footer-links">
          <h2>Institucional</h2>
          <ul class="list-unstyled">
            ${footerInstitutionalLinks}
          </ul>
        </div>

        <div class="footer-contact">
          <h2>Contato e CREA-RJ</h2>
          <ul class="list-unstyled">
            <li><a href="${escapeAttr(BUSINESS.contact.whatsappPrefillUrl)}" target="_blank" rel="noopener noreferrer">WhatsApp: ${escapeHtml(BUSINESS.contact.phoneDisplay)}</a></li>
            <li><a href="mailto:${escapeAttr(BUSINESS.contact.email)}">${escapeHtml(BUSINESS.contact.email)}</a></li>
            <li><a href="${escapeAttr(BUSINESS.contact.instagramUrl)}" target="_blank" rel="noopener noreferrer">Instagram: ${escapeHtml(BUSINESS.contact.instagramHandle)}</a></li>
            <li>${escapeHtml(BUSINESS.contact.serviceAreaDisplay)}</li>
            <li>${escapeHtml(BUSINESS.responsible.name)} — ${escapeHtml(BUSINESS.responsible.crea)}</li>
            <li>${escapeHtml(BUSINESS.responsible.artLabel)}</li>
          </ul>
        </div>
      </div>

      <div class="footer-bottom">
        <p>© 2026 ${escapeHtml(FOOTER_CONFIG.copyrightSuffix)}</p>
        <p class="footer-crea">${escapeHtml(FOOTER_CONFIG.credentialsLine)}</p>
      </div>
    </div>
  </footer>

  <button type="button" id="backToTop" aria-label="Voltar ao topo">
    ${getIconSvg("arrow-up")}
  </button>

  <script type="module" src="/js/nav.js"></script>${formScripts}
</body>
</html>
`;
}
