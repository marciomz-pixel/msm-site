/* ============================================================
   MSM — Inicialização do Firebase (SDK modular v10+ via CDN)
   ============================================================ */
import { firebaseConfig } from './firebase-config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getFirestore, collection, addDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

// Considera "ativo" somente quando a chave real já foi inserida
export const firebaseAtivo =
  Boolean(firebaseConfig.apiKey) && !firebaseConfig.apiKey.startsWith('COLE_');

let db = null;

if (firebaseAtivo) {
  const app = initializeApp(firebaseConfig);
  db = getFirestore(app);
}

/**
 * Grava um novo contato na coleção "contatos" do Firestore.
 * @param {Object} dados - { nome, empresa, email, telefone, servico, mensagem }
 * @returns {Promise<string>} id do documento criado
 */
export async function salvarContato(dados) {
  if (!firebaseAtivo) throw new Error('FIREBASE_NAO_CONFIGURADO');

  const referencia = await addDoc(collection(db, 'contatos'), {
    nome: String(dados.nome).trim(),
    empresa: String(dados.empresa || '').trim(),
    email: String(dados.email).trim(),
    telefone: String(dados.telefone).trim(),
    servico: String(dados.servico).trim(),
    mensagem: String(dados.mensagem).trim(),
    status: 'novo',
    origem: 'site',
    criadoEm: serverTimestamp()
  });

  return referencia.id;
}
