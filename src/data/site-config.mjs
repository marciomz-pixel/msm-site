export const SITE_URL = "https://msm-engenharia.vercel.app";

export function absoluteUrl(route = "/") {
  const clean = route.startsWith("/") ? route : `/${route}`;
  return clean === "/" ? `${SITE_URL}/` : `${SITE_URL}${clean}`;
}

export const SITE_META = {
  lang: "pt-BR",
  locale: "pt_BR",
  themeColor: "#0D1B3E",
  colorScheme: "light",
  robots: "index, follow",
  author: "MSM Engenharia e Consultoria",
  defaultOgImage: "/assets/hero.png",
  defaultOgImageAlt:
    "Máquina industrial com enclausuramento de segurança NR-12, painel de comando e sinalização técnica — MSM Engenharia e Consultoria",
};

export const BUSINESS = {
  name: "MSM Engenharia e Consultoria",
  shortName: "MSM",
  tagline: "Engenharia e Consultoria",
  homeSeoTitle:
    "MSM Engenharia e Consultoria | Engenharia Mecânica e Laudos com ART no RJ",
  homeMetaDescription:
    "Engenharia Mecânica no Rio de Janeiro (RJ): laudos, projetos, NR-11, NR-12, NR-13, PMOC, AVCB e perícias com ART (CREA-RJ 1990105174). 30 anos na indústria.",
  responsible: {
    name: "Marcio Menezes",
    title: "Engenheiro Mecânico",
    specialty: "Especialista em Engenharia de Manutenção",
    crea: "CREA-RJ 1990105174",
    creaCouncil: "CREA-RJ",
    creaNumber: "1990105174",
    artLabel: "Emissão de ART (Anotação de Responsabilidade Técnica) no CREA-RJ",
    experienceYears: 30,
  },
  contact: {
    phoneDisplay: "(21) 97621-5799",
    phoneE164: "+55-21-97621-5799",
    whatsappNumber: "5521976215799",
    whatsappUrl: "https://wa.me/5521976215799",
    whatsappPrefillText:
      "Olá! Vim pelo site e gostaria de um orçamento.",
    whatsappPrefillUrl:
      "https://wa.me/5521976215799?text=Ol%C3%A1!%20Vim%20pelo%20site%20e%20gostaria%20de%20um%20or%C3%A7amento.",
    email: "msmengenhariaeconsultoria@gmail.com",
    instagramHandle: "@msm_engenharia_e_consultoria",
    instagramUrl: "https://instagram.com/msm_engenharia_e_consultoria",
    city: "Rio de Janeiro",
    state: "RJ",
    country: "BR",
    serviceAreaDisplay: "Rio de Janeiro — RJ, Brasil",
    serviceAreaDetail: "Atendimento em todo o estado do Rio de Janeiro",
  },
  assets: {
    logo: "/assets/logo.png",
    logoAlt:
      "Logomarca MSM Engenharia e Consultoria com bigorna, engrenagem e espadas cruzadas em azul marinho",
    favicon: "/assets/favicon.png",
    favicon32: "/assets/favicon-32.png",
    appleTouchIcon: "/assets/apple-touch-icon.png",
    hero: "/assets/hero.png",
    heroAlt:
      "Máquina industrial protegida conforme NR-12 com grades amarelas, painel elétrico com parada de emergência e placa de atenção",
    marcio: "/assets/marcio.png",
    marcioAlt:
      "Engenheiro Mecânico Marcio Menezes, CREA-RJ 1990105174, com capacete branco de segurança e tablet de inspeção industrial",
  },
};

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAdviDj8fvKeJtnxQcEPjSwhW1aXxF_zyk",
  authDomain: "msm-engenharia.firebaseapp.com",
  projectId: "msm-engenharia",
  storageBucket: "msm-engenharia.firebasestorage.app",
  messagingSenderId: "240377068296",
  appId: "1:240377068296:web:99706345517328deb20abd",
};

export const EMAILJS_CONFIG = {
  serviceId: "service_c8481qo",
  templateId: "template_21kc9gr",
  publicKey: "9oUF3FQzzs0SF87Kv",
};

export const FORM_CONFIG = {
  firestoreCollection: "contatos",
  defaultStatus: "novo",
  bounds: {
    nome: { min: 3, max: 120 },
    email: { min: 5, max: 160 },
    telefone: { min: 10 },
    servico: { min: 2 },
    mensagem: { min: 10, max: 3000 },
  },
  extraServiceOption: {
    value: "Outro",
    label: "Outro / Não sei ainda",
  },
  labels: {
    nome: "Nome *",
    empresa: "Empresa (opcional)",
    email: "E-mail *",
    telefone: "Telefone / WhatsApp *",
    servico: "Serviço de interesse *",
    mensagem: "Mensagem *",
    lgpdPrefix: "Autorizo o contato e o tratamento dos meus dados conforme a ",
    lgpdLinkText: "Política de Privacidade",
    lgpdSuffix: ". *",
    submit: "Solicitar Orçamento Técnico",
    submitting: "Enviando solicitação...",
  },
  placeholders: {
    nome: "Seu nome completo",
    empresa: "Nome da empresa ou condomínio",
    email: "voce@empresa.com.br",
    telefone: "(21) 99999-9999",
    servico: "Selecione uma opção",
    mensagem:
      "Descreva brevemente sua necessidade, equipamentos envolvidos, prazo desejado e município no RJ.",
  },
  messages: {
    honeypotSuccess: "Solicitação recebida! Obrigado pelo contato.",
    validationSummary: "Verifique os campos destacados antes de enviar.",
    submitSuccess:
      "Solicitação enviada com sucesso! O Eng. Marcio Menezes retornará em breve.",
    submitPartialEmailWarning:
      "Solicitação registrada com sucesso! Retornaremos em breve.",
    submitNetworkError:
      "Não foi possível enviar pelo formulário no momento. Fale diretamente pelo WhatsApp (21) 97621-5799 ou e-mail msmengenhariaeconsultoria@gmail.com.",
  },
};

export const NAV_LINKS = [
  { label: "Início", href: "/" },
  { label: "Sobre", href: "/#sobre" },
  { label: "Serviços", href: "/#servicos", hasServicesMenu: true },
  { label: "Diferenciais", href: "/#diferenciais" },
  { label: "Como funciona", href: "/#processo" },
  { label: "Dúvidas", href: "/#faq" },
];

export const HOME_CONTENT = {
  hero: {
    badge: "CREA-RJ 1990105174 • Atendimento com ART no RJ",
    h1: "Soluções em Engenharia Mecânica no Rio de Janeiro",
    subtitle:
      "Projetos, laudos técnicos, inspeções normativas e consultoria em engenharia de manutenção — com mais de 30 anos de experiência na indústria e emissão de ART.",
    primaryCta: "Solicitar Orçamento Técnico",
    secondaryCta: "Falar com Engenheiro no WhatsApp",
  },
  about: {
    tag: "Conheça o especialista",
    h2: "Engenharia de manutenção com quem entende do chão de fábrica",
    paragraphs: [
      "Marcio Menezes é Engenheiro Mecânico (CREA-RJ 1990105174) e fundador da MSM Engenharia e Consultoria. Conta com cerca de 30 anos de experiência na indústria, tendo atuado como gestor da área de manutenção em grandes empresas.",
      "É especialista em Engenharia de Manutenção e oferece soluções completas com emissão de ART (Anotação de Responsabilidade Técnica) para indústrias, comércios, condomínios e processos judiciais em todo o estado do Rio de Janeiro — abrangendo NR-11, NR-12, NR-13, refrigeração e PMOC, ventilação e exaustão, combate a incêndio (AVCB/CBMERJ), estruturas metálicas, elevadores, linha de vida e perícias.",
    ],
    highlights: [
      "Gestor de manutenção em grandes indústrias há cerca de 30 anos",
      "Especialista em Engenharia de Manutenção e Confiabilidade (RCM / PPCM)",
      "Laudos, projetos e inspeções com emissão de ART no CREA-RJ 1990105174",
      "Atendimento presencial em todo o estado do Rio de Janeiro — RJ",
    ],
    ctaLabel: "Falar com o Engenheiro",
    cardTitle: "Marcio Menezes",
    cardSubtitle: "Engenheiro Mecânico — CREA-RJ 1990105174",
  },
  servicesSection: {
    tag: "Áreas de atuação",
    h2: "Soluções completas em engenharia mecânica com ART",
    lead: "Da consultoria estratégica ao laudo técnico normativo: selecione uma frente de trabalho para conhecer escopo, normas aplicáveis e entregáveis no RJ.",
    cardCta: "Ver escopo e normas",
  },
  differentials: {
    tag: "Por que escolher a MSM",
    h2: "Confiança construída com técnica, norma e experiência",
    stats: [
      { value: "30", suffix: "+", label: "Anos de experiência na indústria" },
      { value: "12", suffix: "", label: "Áreas de atuação especializada" },
      {
        value: "4",
        suffix: "",
        label: "Frentes de entrega: projetos, laudos, inspeções e consultoria",
      },
    ],
    items: [
      {
        title: "Experiência comprovada",
        description:
          "Três décadas na indústria, incluindo a gestão de manutenção e ativos em grandes empresas.",
      },
      {
        title: "Conformidade normativa",
        description:
          "Laudos e projetos alinhados às NRs (11, 12, 13, 18, 35), PMOC, CBMERJ e normas ABNT/ASME com emissão de ART.",
      },
      {
        title: "Atendimento personalizado",
        description:
          "Cada cliente recebe diagnóstico objetivo, escopo claro e proposta técnica sob medida para sua planta ou edificação.",
      },
      {
        title: "Agilidade e confiança",
        description:
          "Comunicação direta com o engenheiro responsável (CREA-RJ 1990105174) e documentação técnica rastreável.",
      },
    ],
  },
  process: {
    tag: "Como funciona",
    h2: "Um caminho simples e transparente do diagnóstico à ART",
    lead: "Do primeiro contato ao suporte pós-entrega, você sabe exatamente o que esperar em cada etapa.",
    steps: [
      {
        step: "1",
        title: "Contato e diagnóstico",
        description:
          "Você explica a necessidade pelo formulário ou WhatsApp. Avaliamos o cenário, os equipamentos e os requisitos legais.",
      },
      {
        step: "2",
        title: "Proposta técnica",
        description:
          "Definimos escopo, normas aplicáveis, prazos e investimento com clareza — sem surpresas no meio do caminho.",
      },
      {
        step: "3",
        title: "Execução em campo",
        description:
          "Visita técnica no Rio de Janeiro, medições, ensaios e elaboração do projeto, laudo ou inspeção conforme as normas.",
      },
      {
        step: "4",
        title: "Entrega com ART e suporte",
        description:
          "Documentação técnica completa acompanhada de ART registrada no CREA-RJ e acompanhamento pós-entrega.",
      },
    ],
  },
  faq: {
    tag: "Dúvidas frequentes",
    h2: "Perguntas frequentes sobre laudos, ART e engenharia mecânica no RJ",
    items: [
      {
        question: "Como funciona o orçamento técnico?",
        answer:
          "O primeiro contato e a análise inicial da demanda são gratuitos e sem compromisso. Você descreve a necessidade pelo formulário ou WhatsApp, avaliamos os requisitos técnicos e normativos e apresentamos uma proposta formal com escopo, prazo e investimento definidos.",
      },
      {
        question: "Qual região a MSM Engenharia atende?",
        answer:
          "Atendemos presencialmente toda a Região Metropolitana e o interior do estado do Rio de Janeiro (Capital, Baixada Fluminense, Niterói, São Gonçalo, Região dos Lagos, Sul Fluminense e Norte Fluminense). Para demandas interestaduais, consulte nossa equipe para avaliação logística.",
      },
      {
        question: "Os laudos e projetos são emitidos com ART?",
        answer:
          "Sim. Todos os serviços técnicos que exigem responsabilidade civil e profissional são acompanhados da Anotação de Responsabilidade Técnica (ART) registrada no CREA-RJ (nº 1990105174 — Eng. Mecânico Marcio Menezes), garantindo validade jurídica e conformidade perante fiscalizações.",
      },
      {
        question: "Quais normas técnicas e legislações vocês atendem?",
        answer:
          "Atuamos com NR-11 (movimentação de materiais), NR-12 (segurança de máquinas), NR-13 (caldeiras e vasos de pressão), NR-18 e NR-35 (andaimes e linhas de vida), Lei 13.589/2018 (PMOC e climatização), COSCIP-RJ / NTs do CBMERJ (PT, PTS, PET e AVCB), normas ABNT aplicáveis, Código ASME e perícias pelo CPC.",
      },
      {
        question: "Vocês emitem PMOC e laudos para AVCB / CBMERJ no Rio de Janeiro?",
        answer:
          "Sim. Elaboramos e assinamos o PMOC (Plano de Manutenção, Operação e Controle) para sistemas de ar condicionado acima de 60.000 BTU/h com ART, além de Projetos Técnicos (PT, PTS, PET), laudos e documentação mecânica para obtenção ou renovação do Certificado de Aprovação / AVCB junto ao CBMERJ.",
      },
      {
        question: "Qual o prazo de entrega de laudos e projetos?",
        answer:
          "O prazo varia conforme o porte e a complexidade do ativo. Inspeções pontuais e laudos de conformidade costumam ter entrega ágil após a vistoria em campo; projetos executivos, adequações NR-12 e planos completos de manutenção têm cronograma detalhado previamente na proposta.",
      },
      {
        question: "Como agendo uma visita técnica ou perícia?",
        answer:
          "Envie uma mensagem pelo WhatsApp (21) 97621-5799, pelo e-mail msmengenhariaeconsultoria@gmail.com ou preencha o formulário abaixo indicando o serviço desejado e o município. Retornamos rapidamente para alinhar data, documentação necessária e local da vistoria.",
      },
    ],
  },
  contact: {
    tag: "Solicite seu orçamento",
    h2: "Vamos conversar sobre a sua demanda técnica",
    lead: "Preencha o formulário ou fale diretamente com o Eng. Marcio Menezes pelo WhatsApp. Primeiro contato e triagem técnica sem compromisso.",
  },
};

export const PRIVACY_PAGE = {
  route: "/politica-privacidade",
  outputFile: "politica-privacidade.html",
  seoTitle:
    "Política de Privacidade e Proteção de Dados (LGPD) | MSM Engenharia e Consultoria",
  metaDescription:
    "Política de Privacidade e LGPD da MSM Engenharia (Rio de Janeiro — RJ, CREA-RJ 1990105174). Tratamento de dados de orçamento via Firebase Firestore e EmailJS.",
  h1: "Política de Privacidade e Proteção de Dados (LGPD)",
  updatedAt: "novembro de 2026",
  intro:
    "A MSM Engenharia e Consultoria (responsável técnico Marcio Menezes — CREA-RJ 1990105174, Rio de Janeiro — RJ) respeita a sua privacidade e está comprometida com a proteção dos dados pessoais tratados neste site, em conformidade com a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018 — LGPD).",
  sections: [
    {
      h2: "1. Quais dados pessoais coletamos",
      paragraphs: [
        "Por meio do formulário de solicitação de orçamento e contato deste site, coletamos estritamente os dados necessários para identificar sua demanda técnica e retornar seu atendimento:",
      ],
      bullets: [
        "Nome completo;",
        "E-mail profissional ou pessoal;",
        "Telefone / WhatsApp com DDD;",
        "Nome da empresa ou condomínio (campo opcional);",
        "Serviço de engenharia mecânica de interesse;",
        "Descrição técnica da necessidade informada no campo de mensagem.",
      ],
    },
    {
      h2: "2. Finalidade e base legal do tratamento",
      paragraphs: [
        "Os dados coletados são tratados com fundamento nos incisos V (execução de contrato ou de procedimentos preliminares relacionados a contrato, a pedido do titular) e II/IX do art. 7º da LGPD, exclusivamente para:",
      ],
      bullets: [
        "Analisar tecnicamente sua solicitação e retornar o contato comercial/técnico;",
        "Elaborar propostas de engenharia, agendar vistorias no Rio de Janeiro e emitir Anotações de Responsabilidade Técnica (ART);",
        "Cumprir obrigações legais e regulatórias aplicáveis ao exercício da engenharia mecânica junto ao CREA-RJ e órgãos fiscalizadores.",
      ],
    },
    {
      h2: "3. Compartilhamento e operadores de dados (Firebase e EmailJS)",
      paragraphs: [
        "Seus dados pessoais não são vendidos, alugados ou cedidos a terceiros para fins de marketing ou prospecção comercial externa. Para viabilizar o recebimento seguro e a resposta ágil às solicitações de orçamento, o site utiliza os seguintes operadores técnicos sob cláusulas de confidencialidade e segurança:",
      ],
      bullets: [
        "Google Firebase (Cloud Firestore): armazenamento seguro dos registros de contato enviados pelo formulário;",
        "EmailJS: disparo automatizado da notificação do pedido de orçamento para o e-mail institucional da MSM Engenharia e Consultoria;",
        "Vercel: infraestrutura de hospedagem estática e entrega segura via HTTPS.",
      ],
    },
    {
      h2: "4. Armazenamento, retenção e segurança da informação",
      paragraphs: [
        "As informações enviadas pelo formulário são transmitidas por conexão criptografada (HTTPS/TLS) e armazenadas no Google Cloud Firestore com regras de segurança restritivas (`firestore.rules`) que permitem apenas a criação de novos registros e bloqueiam qualquer leitura, alteração ou exclusão pública pela internet.",
        "Os dados são mantidos apenas pelo período necessário ao atendimento da solicitação, à execução de eventual contrato de prestação de serviços ou ao cumprimento de prazos legais de guarda documental.",
      ],
    },
    {
      h2: "5. Direitos do titular dos dados (Art. 18 da LGPD)",
      paragraphs: [
        "Em conformidade com o artigo 18 da Lei nº 13.709/2018, você pode solicitar a qualquer momento:",
      ],
      bullets: [
        "Confirmação da existência de tratamento e acesso aos dados mantidos;",
        "Correção de dados incompletos, inexatos ou desatualizados;",
        "Anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desconformidade;",
        "Portabilidade dos dados e informação sobre entidades com as quais houve uso compartilhado;",
        "Revogação do consentimento e eliminação dos dados tratados com essa base legal.",
      ],
    },
    {
      h2: "6. Cookies e tecnologias de medição de desempenho",
      paragraphs: [
        "Este site não utiliza cookies de publicidade, rastreamento comportamental ou perfilamento de usuários. Utilizamos o Vercel Speed Insights exclusivamente para coleta agregada e anônima de métricas técnicas de velocidade e estabilidade de carregamento (Core Web Vitals), sem identificação pessoal do visitante, além de carregamento de tipografia técnica (Google Fonts).",
      ],
    },
    {
      h2: "7. Contato do Encarregado (DPO) e Controlador",
      paragraphs: [
        "Para exercer seus direitos previstos na LGPD ou esclarecer dúvidas sobre esta Política de Privacidade, entre em contato diretamente com o Controlador:",
      ],
      bullets: [
        "Controlador: MSM Engenharia e Consultoria — Eng. Mecânico Marcio Menezes (CREA-RJ 1990105174)",
        "Localidade: Rio de Janeiro — RJ, Brasil",
        "E-mail: msmengenhariaeconsultoria@gmail.com",
        "WhatsApp: (21) 97621-5799",
      ],
    },
  ],
};

export const NOT_FOUND_PAGE = {
  route: "/404",
  outputFile: "404.html",
  seoTitle: "Página não encontrada | MSM Engenharia e Consultoria",
  metaDescription:
    "A página solicitada não foi encontrada. Acesse os serviços de engenharia mecânica da MSM Engenharia no Rio de Janeiro.",
  h1: "Página não encontrada (404)",
  message:
    "O endereço acessado pode ter sido alterado ou não existe mais. Utilize os atalhos abaixo para acessar nossos serviços de engenharia mecânica ou falar diretamente pelo WhatsApp.",
};

export const FOOTER_CONFIG = {
  description:
    "Soluções em engenharia mecânica com emissão de ART no CREA-RJ: projetos, laudos, inspeções e consultoria em manutenção no Rio de Janeiro — RJ.",
  institutionalLinks: [
    { label: "Início", href: "/" },
    { label: "Sobre o Engenheiro", href: "/#sobre" },
    { label: "Diferenciais", href: "/#diferenciais" },
    { label: "Como funciona", href: "/#processo" },
    { label: "Dúvidas frequentes", href: "/#faq" },
    { label: "Solicitar orçamento", href: "/#contato" },
    { label: "Política de Privacidade (LGPD)", href: "/politica-privacidade" },
  ],
  copyrightSuffix:
    "MSM Engenharia e Consultoria. Todos os direitos reservados.",
  credentialsLine:
    "Responsável Técnico: Marcio Menezes • Engenheiro Mecânico • CREA-RJ 1990105174 • Emissão de ART",
};
