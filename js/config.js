export const SITE_URL = "https://msm-engenharia.vercel.app";

export const WHATSAPP_URL = "https://wa.me/5521976215799";

export const WHATSAPP_PREFILL_URL =
  "https://wa.me/5521976215799?text=Ol%C3%A1!%20Vim%20pelo%20site%20e%20gostaria%20de%20um%20or%C3%A7amento.";

export const PHONE_DISPLAY = "(21) 97621-5799";

export const CONTACT_EMAIL = "msmengenhariaeconsultoria@gmail.com";

export const FIREBASE_CONFIG = Object.freeze({
  apiKey: "AIzaSyAdviDj8fvKeJtnxQcEPjSwhW1aXxF_zyk",
  authDomain: "msm-engenharia.firebaseapp.com",
  projectId: "msm-engenharia",
  storageBucket: "msm-engenharia.firebasestorage.app",
  messagingSenderId: "240377068296",
  appId: "1:240377068296:web:99706345517328deb20abd",
});

export const EMAILJS_CONFIG = Object.freeze({
  serviceId: "service_c8481qo",
  templateId: "template_21kc9gr",
  publicKey: "9oUF3FQzzs0SF87Kv",
});

export const FORM_BOUNDS = Object.freeze({
  collection: "contatos",
  defaultStatus: "novo",
  nome: Object.freeze({"min":3,"max":120}),
  empresa: Object.freeze({"max":120}),
  email: Object.freeze({"min":5,"max":160}),
  telefone: Object.freeze({"minDigits":10,"maxDigits":11,"minLength":10,"maxLength":20}),
  servico: Object.freeze({"min":2}),
  mensagem: Object.freeze({"min":10,"max":3000}),
});

export const FORM_MESSAGES = Object.freeze({
  honeypotSuccess: "Solicitação recebida! Obrigado pelo contato.",
  validationSummary: "Verifique os campos destacados antes de enviar.",
  submitLabel: "Solicitar Orçamento Técnico",
  submittingLabel: "Enviando solicitação...",
  submitSuccess:
    "Solicitação enviada com sucesso! O Eng. Marcio Menezes retornará em breve.",
  submitPartialEmailWarning:
    "Solicitação registrada com sucesso! Retornaremos em breve.",
  submitErrorPrefix:
    'Não foi possível enviar pelo formulário no momento. Fale diretamente pelo ',
  submitErrorMiddle: ' ou pelo e-mail ',
});
