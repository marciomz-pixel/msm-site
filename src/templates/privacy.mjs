import {
  BUSINESS,
  PRIVACY_PAGE,
  SITE_META,
  absoluteUrl,
} from "../data/site-config.mjs";
import {
  escapeAttr,
  escapeHtml,
  getIconSvg,
  renderLayout,
} from "./layout.mjs";

export function renderPrivacyPage() {
  const canonicalUrl = absoluteUrl(PRIVACY_PAGE.route);

  const webPageSchema = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: PRIVACY_PAGE.seoTitle,
    description: PRIVACY_PAGE.metaDescription,
    url: canonicalUrl,
    isPartOf: {
      "@type": "WebSite",
      name: BUSINESS.name,
      url: absoluteUrl("/"),
    },
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Início",
        item: absoluteUrl("/"),
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Política de Privacidade",
        item: canonicalUrl,
      },
    ],
  };

  const mainHtml = `
    <section class="section" aria-labelledby="privacy-heading">
      <div class="container container--narrow">
        <article class="privacy-card">
          <div>
            <p class="section__tag">LGPD • Atualizada em ${escapeHtml(PRIVACY_PAGE.updatedAt)}</p>
            <h1 id="privacy-heading" class="mt-sm">${escapeHtml(PRIVACY_PAGE.h1)}</h1>
          </div>
          <div class="prose">
            <p>${escapeHtml(PRIVACY_PAGE.intro)}</p>
          </div>
          ${PRIVACY_PAGE.sections
            .map(
              (sec) => `<section class="privacy-section">
            <h2>${escapeHtml(sec.h2)}</h2>
            <div class="prose">
              ${sec.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("\n              ")}
            </div>
            ${
              sec.bullets?.length
                ? `<ul>
              ${sec.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("\n              ")}
            </ul>`
                : ""
            }
          </section>`
            )
            .join("\n          ")}
          <div class="not-found-actions mt-sm">
            <a class="btn btn--primary" href="/">${getIconSvg("arrow-left")}<span class="btn__label">Voltar à página inicial</span></a>
            <a class="btn btn--outline-dark" href="/#contato">Solicitar Orçamento Técnico</a>
            <a class="btn btn--whatsapp" href="${escapeAttr(BUSINESS.contact.whatsappPrefillUrl)}" target="_blank" rel="noopener noreferrer">${getIconSvg("whatsapp")}<span class="btn__label">Falar no WhatsApp</span></a>
          </div>
        </article>
      </div>
    </section>
  `;

  return renderLayout({
    title: PRIVACY_PAGE.seoTitle,
    description: PRIVACY_PAGE.metaDescription,
    canonicalPath: PRIVACY_PAGE.route,
    ogType: "website",
    ogImage: BUSINESS.assets.hero,
    ogImageAlt: SITE_META.defaultOgImageAlt,
    robots: SITE_META.robots,
    jsonLdList: [webPageSchema, breadcrumbSchema],
    currentRoute: PRIVACY_PAGE.route,
    activeServiceSlug: null,
    breadcrumbs: [
      { label: "Início", href: "/" },
      { label: "Política de Privacidade", href: PRIVACY_PAGE.route },
    ],
    hasForm: false,
    mainHtml,
  });
}
