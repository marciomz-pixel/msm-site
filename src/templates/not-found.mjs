import { BUSINESS, NOT_FOUND_PAGE } from "../data/site-config.mjs";
import {
  escapeAttr,
  escapeHtml,
  getIconSvg,
  renderLayout,
} from "./layout.mjs";

export function renderNotFoundPage() {
  const mainHtml = `
    <section class="section" aria-labelledby="not-found-heading">
      <div class="container container--narrow">
        <div class="not-found-card">
          <p class="section__tag">Erro 404</p>
          <h1 id="not-found-heading">${escapeHtml(NOT_FOUND_PAGE.h1)}</h1>
          <div class="prose">
            <p>${escapeHtml(NOT_FOUND_PAGE.message)}</p>
          </div>
          <div class="not-found-actions">
            <a class="btn btn--primary" href="/">${getIconSvg("arrow-left")}<span class="btn__label">Voltar para o início</span></a>
            <a class="btn btn--secondary" href="/#servicos">Ver os 12 serviços</a>
            <a class="btn btn--outline-dark" href="/#contato">Solicitar orçamento</a>
            <a class="btn btn--whatsapp" href="${escapeAttr(BUSINESS.contact.whatsappPrefillUrl)}" target="_blank" rel="noopener noreferrer">${getIconSvg("whatsapp")}<span class="btn__label">Falar no WhatsApp</span></a>
          </div>
        </div>
      </div>
    </section>
  `;

  return renderLayout({
    title: NOT_FOUND_PAGE.seoTitle,
    description: NOT_FOUND_PAGE.metaDescription,
    canonicalPath: null,
    robots: "noindex, nofollow",
    jsonLdList: [],
    currentRoute: NOT_FOUND_PAGE.route,
    activeServiceSlug: null,
    breadcrumbs: null,
    hasForm: false,
    mainHtml,
  });
}
