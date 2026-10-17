
/* ============================================================
   MSM Engenharia e Consultoria — Script principal
   ============================================================ */
import { salvarContato, firebaseAtivo } from './firebase.js';
import { emailConfig } from './firebase-config.js';

document.addEventListener('DOMContentLoaded', () => {
 window.__msmOk = true;
  /* ---------- Ano no rodapé ---------- */
  const yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  /* ---------- Header com fundo ao rolar ---------- */
  const header = document.getElementById('header');
  const backToTop = document.getElementById('backToTop');
  const onScroll = () => {
    const y = window.scrollY;
    header.classList.toggle('scrolled', y > 40);
    backToTop.classList.toggle('show', y > 500);
    marcarLinkAtivo();
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  backToTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  /* ---------- Menu mobile ---------- */
  const nav = document.getElementById('nav');
  const navToggle = document.getElementById('navToggle');
  const navClose = document.getElementById('navClose');
  const backdrop = document.createElement('div');
  backdrop.className = 'nav-backdrop';
  document.body.appendChild(backdrop);

  const abrirMenu = () => {
    nav.classList.add('open');
    backdrop.classList.add('show');
    navToggle.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
  };
  const fecharMenu = () => {
    nav.classList.remove('open');
    backdrop.classList.remove('show');
    navToggle.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
  };

  navToggle.addEventListener('click', abrirMenu);
  navClose.addEventListener('click', fecharMenu);
  backdrop.addEventListener('click', fecharMenu);
  nav.querySelectorAll('a').forEach(a => a.addEventListener('click', fecharMenu));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharMenu(); });

  /* ---------- Link da política de privacidade ---------- */
  const privacidade = document.getElementById('privacidadeLink');
  if (privacidade) {
    privacidade.setAttribute('href', 'politica-privacidade.html');
    privacidade.setAttribute('target', '_blank');
    privacidade.setAttribute('rel', 'noopener');
  }

  /* ---------- Link ativo conforme a seção visível ---------- */
  const secoes = document.querySelectorAll('main section[id]');
  const navLinks = document.querySelectorAll('.nav__link');
  function marcarLinkAtivo() {
    let atual = '';
    secoes.forEach(sec => { if (window.scrollY >= sec.offsetTop - 140) atual = sec.id; });
    navLinks.forEach(link => link.classList.toggle('active', link.getAttribute('href') === `#${atual}`));
  }

  /* ---------- Animações de entrada ---------- */
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  document.querySelectorAll('.reveal').forEach(el => revealObserver.observe(el));

  /* ---------- Contadores animados ---------- */
  const counterObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const el = entry.target;
      const alvo = parseInt(el.dataset.target, 10) || 0;
      const duracao = 1600;
      const inicio = performance.now();
      const step = (agora) => {
        const progresso = Math.min((agora - inicio) / duracao, 1);
        el.textContent = Math.floor(progresso * alvo);
        if (progresso < 1) requestAnimationFrame(step);
        else el.textContent = alvo;
      };
      requestAnimationFrame(step);
      counterObserver.unobserve(el);
    });
  }, { threshold: 0.5 });
  document.querySelectorAll('.stat__num').forEach(el => counterObserver.observe(el));

  /* ---------- FAQ (acordeão) ---------- */
  document.querySelectorAll('.accordion__item').forEach(item => {
    const btn = item.querySelector('.accordion__header');
    const body = item.querySelector('.accordion__body');
    btn.addEventListener('click', () => {
      const estavaAberto = item.classList.contains('active');
      document.querySelectorAll('.accordion__item').forEach(i => {
        i.classList.remove('active');
        i.querySelector('.accordion__body').style.maxHeight = null;
        i.querySelector('.accordion__header').setAttribute('aria-expanded', 'false');
      });
      if (!estavaAberto) {
        item.classList.add('active');
        body.style.maxHeight = body.scrollHeight + 'px';
        btn.setAttribute('aria-expanded', 'true');
      }
    });
  });

  /* ---------- Máscara de telefone ---------- */
  const telefone = document.getElementById('telefone');
  telefone.addEventListener('input', (e) => {
    let v = e.target.value.replace(/\D/g, '').slice(0, 11);
    if (v.length > 6) v = `(${v.slice(0, 2)}) ${v.slice(2, 7)}-${v.slice(7)}`;
    else if (v.length > 2) v = `(${v.slice(0, 2)}) ${v.slice(2)}`;
    else if (v.length > 0) v = `(${v}`;
    e.target.value = v;
  });

  /* ---------- Formulário de contato ---------- */
  const form = document.getElementById('contatoForm');
  const submitBtn = document.getElementById('submitBtn');
  const feedback = document.getElementById('formFeedback');

  const regras = {
    nome: v => v.trim().length >= 3 || 'Informe seu nome completo (mín. 3 caracteres).',
    email: v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) || 'Informe um e-mail válido.',
    telefone: v => v.replace(/\D/g, '').length >= 10 || 'Informe um telefone com DDD.',
    servico: v => v !== '' || 'Selecione o serviço de interesse.',
    mensagem: v => v.trim().length >= 10 || 'Descreva sua necessidade (mín. 10 caracteres).',
    lgpd: (v, dados) => dados.lgpd || 'É necessário autorizar o contato.'
  };

  const limparErros = () => {
    form.querySelectorAll('.invalid').forEach(el => el.classList.remove('invalid'));
    form.querySelectorAll('.form__error').forEach(el => el.textContent = '');
    feedback.textContent = '';
    feedback.className = 'form__feedback';
  };

  const exibirErros = (erros) => {
    Object.entries(erros).forEach(([campo, msg]) => {
      const input = form.querySelector(`[name="${campo}"]`);
      if (input && input.type !== 'checkbox') input.classList.add('invalid');
      const span = form.querySelector(`[data-error="${campo}"]`);
      if (span) span.textContent = msg;
    });
    feedback.textContent = 'Verifique os campos destacados.';
    feedback.classList.add('error');
  };

  // Remove o erro do campo assim que o usuário corrige
  form.querySelectorAll('input, select, textarea').forEach(campo => {
    campo.addEventListener('input', () => {
      campo.classList.remove('invalid');
      const span = form.querySelector(`[data-error="${campo.name}"]`);
      if (span) span.textContent = '';
    });
    campo.addEventListener('change', () => {
      campo.classList.remove('invalid');
      const span = form.querySelector(`[data-error="${campo.name}"]`);
      if (span) span.textContent = '';
    });
  });

  const setCarregando = (estado) => {
    submitBtn.disabled = estado;
    submitBtn.classList.toggle('is-loading', estado);
  };

  // Notificação por e-mail (EmailJS) — só roda se as chaves estiverem configuradas
  const enviarNotificacao = async (dados) => {
    if (!emailConfig.publicKey || !emailConfig.serviceId || !emailConfig.templateId) return;
    try {
      if (!window.emailjs) {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js';
          s.onload = resolve;
          s.onerror = reject;
          document.head.appendChild(s);
        });
      }
      window.emailjs.init({ publicKey: emailConfig.publicKey });
      await window.emailjs.send(emailConfig.serviceId, emailConfig.templateId, {
        from_name: dados.nome,
        from_email: dados.email,
        phone: dados.telefone,
        company: dados.empresa || '—',
        service: dados.servico,
        message: dados.mensagem
      });
    } catch (erro) {
      console.warn('Não foi possível enviar a notificação por e-mail:', erro);
    }
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    limparErros();

    const dados = {
      nome: form.nome.value,
      empresa: form.empresa.value,
      email: form.email.value,
      telefone: form.telefone.value,
      servico: form.servico.value,
      mensagem: form.mensagem.value,
      lgpd: form.lgpd.checked
    };

    // Anti-spam (honeypot): se preenchido, finge sucesso e descarta
    if (form.website.value.trim() !== '') {
      feedback.textContent = 'Mensagem recebida! Obrigado pelo contato.';
      feedback.classList.add('success');
      form.reset();
      return;
    }

    const erros = {};
    Object.keys(regras).forEach(campo => {
      const resultado = regras[campo](dados[campo], dados);
      if (resultado !== true) erros[campo] = resultado;
    });
    if (Object.keys(erros).length) { exibirErros(erros); return; }

    setCarregando(true);
    try {
      if (!firebaseAtivo) {
        // Modo demonstração: a página funciona, mas os dados ainda não são salvos
        await new Promise(r => setTimeout(r, 900));
        feedback.textContent = 'Mensagem recebida! (Modo demonstração — configure o Firebase para salvar os contatos.)';
        feedback.classList.add('success');
        form.reset();
        return;
      }

      await salvarContato(dados);
      await enviarNotificacao(dados);
      feedback.textContent = 'Mensagem enviada com sucesso! Retornaremos em breve.';
      feedback.classList.add('success');
      form.reset();
    } catch (erro) {
      console.error(erro);
      feedback.innerHTML = 'Não foi possível enviar agora. Tente pelo WhatsApp <a href="https://wa.me/5521976215799" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline">(21) 97621-5799</a>.';
      feedback.classList.add('error');
    } finally {
      setCarregando(false);
    }
  });

  // Aviso no console enquanto o Firebase não estiver configurado
  if (!firebaseAtivo) {
    console.warn('[MSM] Firebase ainda não configurado. Edite js/firebase-config.js com as chaves do seu projeto (veja o README). O formulário está em modo demonstração.');
  }
});
