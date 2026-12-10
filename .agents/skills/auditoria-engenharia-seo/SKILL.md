---
name: auditoria-engenharia-seo
description: Audita o código-fonte de site de serviços de engenharia mecânica hospedado na Vercel, aplicando diretrizes do Google (SEO Técnico, Local, E-E-A-T e Conversão).
---

# Protocolo de Auditoria SEO & Captação — Engenharia Mecânica

Analise todos os arquivos de páginas, layouts, componentes e configurações da Vercel neste repositório e corrija os seguintes pontos:

## 1. Indexação e Infraestrutura Vercel (Crítico)
- **Bloqueio de Rastreamento**: Verifique se há tags `noindex` residuais ou se o `robots.txt` bloqueia robôs. Garanta que o domínio principal (e não a URL `.vercel.app`) seja a `canonical`.
- **Sitemap Dinâmico**: Confirme a existência de um `sitemap.xml` válido listando todas as páginas de serviços.
- **Renderização (SSR/SSG)**: Se o projeto usar React/Vite (Client-Side Rendering puro), aponte como risco de indexação e sugira pré-renderização ou migração de metadados para o HTML inicial.

## 2. Palavras-Chave de Intenção de Compra (Serviços Técnicos)
- Substitua títulos genéricos (ex: "Bem-vindo", "Nossos Serviços") por termos que empresas e indústrias buscam no Google:
  - Exemplos: *Laudo Técnico Mecânico*, *Projeto Mecânico Industrial*, *Adequação NR-12*, *ART Engenharia Mecânica*, *Consultoria em Manutenção Industrial*.
- Verifique se cada serviço principal tem uma seção dedicada ou página própria com `<h1>` único e subtítulos `<h2>` descrevendo problemas resolvidos e normas técnicas (ABNT, NRs, ASME).

## 3. Autoridade, Confiança (E-E-A-T) e Dados Estruturados
- **Registro Profissional**: Verifique se o número do **CREA** do engenheiro responsável e a emissão de **ART** estão visíveis no rodapé e na seção "Sobre".
- **Schema.org (JSON-LD)**: Implemente ou valide a marcação estruturada `ProfessionalService` ou `EngineeringBusiness` no `<head>` contendo nome da empresa, serviços, área de atendimento (cidade/estado) e telefone/WhatsApp.

## 4. Conversão e Contato Rápido
- Garanta botões de ação (CTA) claros acima da dobra e ao final de cada serviço (ex: *"Solicitar Orçamento Técnico"*, *"Falar com Engenheiro no WhatsApp"*).
- Verifique se todas as imagens de projetos, peças ou plantas possuem atributo `alt` descritivo com termos técnicos.

## Formato da Resposta
1. Liste os arquivos analisados e os problemas encontrados por ordem de impacto.
2. Gere os blocos de código prontos (meta tags, JSON-LD, `robots.txt` e textos otimizados) para aplicar diretamente no repositório.
