/* ============================================================
   CONFIGURAÇÃO DO FIREBASE — MSM ENGENHARIA E CONSULTORIA
   (arquivo js/firebase-config.js — já preenchido com as chaves
    do projeto msm-engenharia)
   ============================================================ */

export const firebaseConfig = {
  apiKey: "AIzaSyAdviDj8fvKeJtnxQcEPjSwhW1aXxF_zyk",
  authDomain: "msm-engenharia.firebaseapp.com",
  projectId: "msm-engenharia",
  storageBucket: "msm-engenharia.firebasestorage.app",
  messagingSenderId: "240377068296",
  appId: "1:240377068296:web:99706345517328deb20abd"
};

/* ============================================================
   CONFIGURAÇÃO DO EMAILJS (notificação por e-mail — OPCIONAL)
   Plano gratuito: 200 e-mails/mês. Enquanto os campos estiverem
   vazios, o site funciona normalmente sem enviar e-mail.
   ============================================================ */
export const emailConfig = {
  serviceId: "",   // Ex.: "service_xxxxxxx"
  templateId: "",  // Ex.: "template_xxxxxxx"
  publicKey: ""    // Ex.: "aBcDeFgHiJkLmNoPqR"
};
