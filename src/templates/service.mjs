import { BUSINESS, SITE_META, absoluteUrl } from "../data/site-config.mjs";
import {
  escapeAttr,
  escapeHtml,
  getIconSvg,
  renderContactSection,
  renderLayout,
} from "./layout.mjs";

export function renderServicePage(service) {
  const canonicalUrl = absoluteUrl(service.route);
  const { problems, scope, norms, responsibility, cta } = service.sections;

  const serviceSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": `${canonicalUrl}#service`,
    name: service.name,
    serviceType: service.serviceType,
    description: service.metaDescription,
    url: canonicalUrl,
    image: absoluteUrl(service.image),
    provider: {
      "@type": "ProfessionalService",
      "@id": `${absoluteUrl("/")}#organization`,
      name: BUSINESS.name,
      url: absoluteUrl("/"),
      telephone: BUSINESS.contact.phoneE164,
      email: BUSINESS.contact.email,
      address: {
        "@type": "PostalAddress",
        addressLocality: BUSINESS.contact.city,
        addressRegion: BUSINESS.contact.state,
        addressCountry: BUSINESS.contact.country,
      },
      founder: {
        "@type": "Person",
        name: BUSINESS.responsible.name,
        jobTitle: BUSINESS.responsible.title,
        identifier: BUSINESS.responsible.crea,
      },
    },
    areaServed: {
      "@type": "State",
      name: "Rio de Janeiro",
      containedInPlace: {
        "@type": "Country",
        name: "Brasil",
      },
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
        name: "Serviços",
        item: `${absoluteUrl("/")}#servicos`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: service.name,
        item: canonicalUrl,
      },
    ],
  };

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: service.faqs.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };

  const mainHtml = `
    <section class="service-hero" aria-labelledby="service-hero-heading">
      <div class="container service-hero__grid">
        <div class="service-hero__content">
          <p class="hero__badge">Serviço ${escapeHtml(service.number)} • ${escapeHtml(BUSINESS.responsible.crea)} • ART</p>
          <h1 id="service-hero-heading">${escapeHtml(service.h1)}</h1>
          <p class="service-hero__lead">${escapeHtml(service.heroLead)}</p>
          <ul class="service-hero__bullets">
            ${service.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("\n            ")}
          </ul>
          <div class="hero__actions">
            <a class="btn btn--primary btn--lg" href="#contato">${escapeHtml(cta.primaryLabel)}</a>
            <a class="btn btn--whatsapp btn--lg" href="${escapeAttr(BUSINESS.contact.whatsappPrefillUrl)}" target="_blank" rel="noopener noreferrer">${getIconSvg("whatsapp")}<span class="btn__label">${escapeHtml(cta.whatsappLabel)}</span></a>
          </div>
        </div>
        <div class="service-hero__media">
          <img src="${escapeAttr(service.image)}" alt="${escapeAttr(service.imageAlt)}" width="${service.imageWidth}" height="${service.imageHeight}" fetchpriority="high" loading="eager" decoding="async">
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="problems-heading">
      <div class="container service-two-col">
        <div class="prose">
          <p class="section__tag">Diagnóstico e demandas</p>
          <h2 id="problems-heading" class="section__title">${escapeHtml(problems.h2)}</h2>
          <p class="mt-sm">${escapeHtml(problems.intro)}</p>
          <ul class="problem-list mt-md">
            ${problems.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("\n            ")}
          </ul>
        </div>
        <aside class="responsibility-box" aria-labelledby="responsibility-heading">
          <p class="section__tag">${escapeHtml(BUSINESS.responsible.crea)}</p>
          <h2 id="responsibility-heading" class="section__title">${escapeHtml(responsibility.h2)}</h2>
          <p>${escapeHtml(responsibility.summary)}</p>
          <ul>
            ${responsibility.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join("\n            ")}
          </ul>
        </aside>
      </div>
    </section>

    <section class="section section--alt" aria-labelledby="scope-heading">
      <div class="container">
        <div class="section__header">
          <p class="section__tag">Entregáveis de engenharia</p>
          <h2 id="scope-heading" class="section__title">${escapeHtml(scope.h2)}</h2>
          <p class="section__lead">${escapeHtml(scope.intro)}</p>
        </div>
        <div class="deliverables-grid">
          ${scope.deliverables
            .map(
              (item) => `<article class="deliverable-card">
            <h3>${escapeHtml(item.title)}</h3>
            <p>${escapeHtml(item.detail)}</p>
          </article>`
            )
            .join("\n          ")}
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="norms-heading">
      <div class="container">
        <div class="section__header">
          <p class="section__tag">Base normativa e legal</p>
          <h2 id="norms-heading" class="section__title">${escapeHtml(norms.h2)}</h2>
          <p class="section__lead">${escapeHtml(norms.intro)}</p>
        </div>
        <div class="norm-list">
          ${service.norms
            .map(
              (norm) => `<article class="norm-card">
            <p class="norm-card__code">${escapeHtml(norm.code)}</p>
            <p>${escapeHtml(norm.title)}</p>
          </article>`
            )
            .join("\n          ")}
        </div>
      </div>
    </section>

    <section class="section section--alt" aria-labelledby="service-faq-heading">
      <div class="container">
        <div class="section__header section__header--center">
          <p class="section__tag">Dúvidas sobre este serviço</p>
          <h2 id="service-faq-heading" class="section__title">Perguntas frequentes — ${escapeHtml(service.shortName)}</h2>
        </div>
        <div class="faq-list">
          ${service.faqs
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

    <section class="section" aria-labelledby="cta-band-heading">
      <div class="container">
        <div class="cta-band">
          <h2 id="cta-band-heading">${escapeHtml(cta.h2)}</h2>
          <p>${escapeHtml(cta.text)}</p>
          <div class="cta-band__actions">
            <a class="btn btn--primary btn--lg" href="#contato">${escapeHtml(cta.primaryLabel)}</a>
            <a class="btn btn--whatsapp btn--lg" href="${escapeAttr(BUSINESS.contact.whatsappPrefillUrl)}" target="_blank" rel="noopener noreferrer">${getIconSvg("whatsapp")}<span class="btn__label">${escapeHtml(cta.whatsappLabel)}</span></a>
            <a class="btn btn--outline btn--lg" href="mailto:${escapeAttr(BUSINESS.contact.email)}">${getIconSvg("mail")}<span class="btn__label">Enviar E-mail</span></a>
          </div>
        </div>
      </div>
    </section>

    ${renderContactSection({
      tag: "Orçamento técnico no RJ",
      h2: `Solicite atendimento para ${service.shortName}`,
      lead: "Preencha os dados abaixo para receber retorno técnico do Eng. Marcio Menezes (CREA-RJ 1990105174) ou utilize nossos canais diretos.",
      defaultService: service.selectOptionValue,
    })}
  `;

  return renderLayout({
    title: service.seoTitle,
    description: service.metaDescription,
    canonicalPath: service.route,
    ogType: "website",
    ogImage: service.image,
    ogImageAlt: service.imageAlt,
    robots: SITE_META.robots,
    jsonLdList: [serviceSchema, breadcrumbSchema, faqSchema],
    currentRoute: service.route,
    activeServiceSlug: service.slug,
    breadcrumbs: [
      { label: "Início", href: "/" },
      { label: "Serviços", href: "/#servicos" },
      { label: service.name, href: service.route },
    ],
    hasForm: true,
    mainHtml,
  });
}
