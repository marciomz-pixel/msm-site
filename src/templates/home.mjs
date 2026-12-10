import {
  BUSINESS,
  HOME_CONTENT,
  SITE_META,
  absoluteUrl,
} from "../data/site-config.mjs";
import { SERVICES } from "../data/services.mjs";
import {
  buildOrganizationJsonLd,
  escapeAttr,
  escapeHtml,
  getIconSvg,
  renderContactSection,
  renderLayout,
} from "./layout.mjs";

export function renderHomePage() {
  const { hero, about, servicesSection, differentials, process, faq, contact } =
    HOME_CONTENT;

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faq.items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };

  const mainHtml = `
    <section class="hero" aria-labelledby="hero-heading">
      <div class="container hero__grid">
        <div class="hero__content">
          <p class="hero__badge">${escapeHtml(hero.badge)}</p>
          <h1 id="hero-heading" class="hero__title">${escapeHtml(hero.h1)}</h1>
          <p class="hero__subtitle">${escapeHtml(hero.subtitle)}</p>
          <div class="hero__actions">
            <a class="btn btn--primary btn--lg" href="#contato">${escapeHtml(hero.primaryCta)}</a>
            <a class="btn btn--whatsapp btn--lg" href="${escapeAttr(BUSINESS.contact.whatsappPrefillUrl)}" target="_blank" rel="noopener noreferrer">${getIconSvg("whatsapp")}<span class="btn__label">${escapeHtml(hero.secondaryCta)}</span></a>
          </div>
          <div class="hero__meta">
            <span>${escapeHtml(BUSINESS.responsible.name)} • ${escapeHtml(BUSINESS.responsible.crea)}</span>
            <span>${escapeHtml(BUSINESS.contact.serviceAreaDisplay)}</span>
          </div>
        </div>
        <div class="hero__media">
          <img src="${escapeAttr(BUSINESS.assets.hero)}" alt="${escapeAttr(BUSINESS.assets.heroAlt)}" width="1672" height="940" fetchpriority="high" loading="eager" decoding="async">
        </div>
      </div>
    </section>

    <section id="sobre" class="section" aria-labelledby="sobre-heading">
      <div class="container about__grid">
        <div class="about__card">
          <div class="about__media">
            <img src="${escapeAttr(BUSINESS.assets.marcio)}" alt="${escapeAttr(BUSINESS.assets.marcioAlt)}" width="1111" height="1416" loading="lazy" decoding="async">
          </div>
          <div class="about__card-caption">
            <p class="about__card-title">${escapeHtml(about.cardTitle)}</p>
            <p class="about__card-subtitle">${escapeHtml(about.cardSubtitle)}</p>
          </div>
        </div>
        <div class="about__content">
          <p class="section__tag">${escapeHtml(about.tag)}</p>
          <h2 id="sobre-heading" class="section__title">${escapeHtml(about.h2)}</h2>
          <div class="prose">
            ${about.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("\n            ")}
          </div>
          <ul class="about__highlights">
            ${about.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join("\n            ")}
          </ul>
          <div class="about__actions">
            <a class="btn btn--primary" href="#contato">${escapeHtml(about.ctaLabel)}</a>
            <a class="btn btn--whatsapp" href="${escapeAttr(BUSINESS.contact.whatsappPrefillUrl)}" target="_blank" rel="noopener noreferrer">${getIconSvg("whatsapp")}<span class="btn__label">WhatsApp ${escapeHtml(BUSINESS.contact.phoneDisplay)}</span></a>
          </div>
        </div>
      </div>
    </section>

    <section id="servicos" class="section section--alt" aria-labelledby="servicos-heading">
      <div class="container">
        <div class="section__header section__header--center">
          <p class="section__tag">${escapeHtml(servicesSection.tag)}</p>
          <h2 id="servicos-heading" class="section__title">${escapeHtml(servicesSection.h2)}</h2>
          <p class="section__lead">${escapeHtml(servicesSection.lead)}</p>
        </div>
        <div class="services-grid">
          ${SERVICES.map(
            (service) => `<article class="service-card">
            <div class="service-card__media">
              <img src="${escapeAttr(service.image)}" alt="${escapeAttr(service.imageAlt)}" width="${service.imageWidth}" height="${service.imageHeight}" loading="lazy" decoding="async">
            </div>
            <div class="service-card__body">
              <div class="service-card__header">
                <span class="service-card__number">${escapeHtml(service.number)}</span>
                ${getIconSvg(service.iconId, "service-card__icon")}
              </div>
              <h3 class="service-card__title">${escapeHtml(service.name)}</h3>
              <ul class="service-card__bullets">
                ${service.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("\n                ")}
              </ul>
            </div>
            <div class="service-card__footer">
              <a class="btn btn--outline-dark service-card__cta" href="${escapeAttr(service.route)}" aria-label="${escapeAttr(`${servicesSection.cardCta} — ${service.name}`)}">${escapeHtml(servicesSection.cardCta)}</a>
            </div>
          </article>`
          ).join("\n          ")}
        </div>
      </div>
    </section>

    <section id="diferenciais" class="section section--dark" aria-labelledby="diferenciais-heading">
      <div class="container">
        <div class="section__header section__header--center">
          <p class="section__tag">${escapeHtml(differentials.tag)}</p>
          <h2 id="diferenciais-heading" class="section__title">${escapeHtml(differentials.h2)}</h2>
        </div>
        <div class="stats-grid">
          ${differentials.stats
            .map(
              (stat) => `<div class="stat-card">
            <p class="stat-card__value">${escapeHtml(stat.value)}${escapeHtml(stat.suffix)}</p>
            <p class="stat-card__label">${escapeHtml(stat.label)}</p>
          </div>`
            )
            .join("\n          ")}
        </div>
        <div class="differentials-grid">
          ${differentials.items
            .map(
              (item) => `<article class="differential-card">
            <h3>${escapeHtml(item.title)}</h3>
            <p>${escapeHtml(item.description)}</p>
          </article>`
            )
            .join("\n          ")}
        </div>
      </div>
    </section>

    <section id="processo" class="section section--alt" aria-labelledby="processo-heading">
      <div class="container">
        <div class="section__header section__header--center">
          <p class="section__tag">${escapeHtml(process.tag)}</p>
          <h2 id="processo-heading" class="section__title">${escapeHtml(process.h2)}</h2>
          <p class="section__lead">${escapeHtml(process.lead)}</p>
        </div>
        <div class="process-grid">
          ${process.steps
            .map(
              (step) => `<article class="process-step">
            <span class="process-step__num" aria-hidden="true">${escapeHtml(step.step)}</span>
            <h3>${escapeHtml(step.title)}</h3>
            <p>${escapeHtml(step.description)}</p>
          </article>`
            )
            .join("\n          ")}
        </div>
      </div>
    </section>

    <section id="faq" class="section" aria-labelledby="faq-heading">
      <div class="container">
        <div class="section__header section__header--center">
          <p class="section__tag">${escapeHtml(faq.tag)}</p>
          <h2 id="faq-heading" class="section__title">${escapeHtml(faq.h2)}</h2>
        </div>
        <div class="faq-list">
          ${faq.items
            .map(
              (item) => `<details class="faq-item">
            <summary>${escapeHtml(item.question)}</summary>
            <div class="faq-answer">
              <p>${escapeHtml(item.answer)}</p>
            </div>
          </details>`
            )
            .join("\n          ")}
        </div>
      </div>
    </section>

    ${renderContactSection({
      tag: contact.tag,
      h2: contact.h2,
      lead: contact.lead,
      defaultService: "",
    })}
  `;

  return renderLayout({
    title: BUSINESS.homeSeoTitle,
    description: BUSINESS.homeMetaDescription,
    canonicalPath: "/",
    ogType: "website",
    ogImage: BUSINESS.assets.hero,
    ogImageAlt: SITE_META.defaultOgImageAlt,
    robots: SITE_META.robots,
    jsonLdList: [buildOrganizationJsonLd(true), faqSchema],
    currentRoute: "/",
    activeServiceSlug: null,
    breadcrumbs: null,
    hasForm: true,
    mainHtml,
  });
}
