import {
  CONTACT_EMAIL,
  EMAILJS_CONFIG,
  FIREBASE_CONFIG,
  FORM_BOUNDS,
  FORM_MESSAGES,
  PHONE_DISPLAY,
  WHATSAPP_URL,
} from './config.js';

const EMAIL_RE = /^[^\s@]+@(?:[^\s@.][^\s@]*\.)+[^\s@.]{2,}$/;
const REQUIRED_FIELDS = ['nome', 'email', 'telefone', 'servico', 'mensagem', 'lgpd'];
const FIRESTORE_TIMEOUT_MS = 10000;
const EMAILJS_TIMEOUT_MS = 10000;

let formInitialized = false;

function withTimeout(promise, ms, errorCode = 'FIRESTORE_TIMEOUT') {
  let timerId = null;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      timerId = null;
      const err = new Error(errorCode);
      err.code = errorCode;
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  });
}

function safeResetForm(form) {
  if (!form) return;
  try {
    if (typeof HTMLFormElement !== 'undefined' && HTMLFormElement.prototype?.reset) {
      HTMLFormElement.prototype.reset.call(form);
    } else if (typeof form.reset === 'function') {
      form.reset();
    }
  } catch (err) {
    console.warn('[MSM] Falha ao limpar formulário:', err?.message || err);
  }
}

function safeGetById(id) {
  if (typeof document === 'undefined' || !id) return null;
  return Document.prototype.getElementById.call(document, id);
}

function safeGetAttr(el, name) {
  if (!el) return null;
  return Element.prototype.getAttribute.call(el, name);
}

function safeSetAttr(el, name, value) {
  if (!el) return;
  Element.prototype.setAttribute.call(el, name, value);
}

function safeRemoveAttr(el, name) {
  if (!el) return;
  Element.prototype.removeAttribute.call(el, name);
}

function safeAddListener(target, type, listener, options) {
  if (!target) return;
  EventTarget.prototype.addEventListener.call(target, type, listener, options);
}

function safeQuerySelector(root, selector) {
  if (!root) return null;
  if (root === document) {
    return Document.prototype.querySelector.call(document, selector);
  }
  return Element.prototype.querySelector.call(root, selector);
}

function safeDocActiveElement() {
  if (typeof document === 'undefined') return null;
  return (
    Object.getOwnPropertyDescriptor(Document.prototype, 'activeElement')?.get?.call(document) ??
    document.activeElement
  );
}

function safeDocReadyState() {
  if (typeof document === 'undefined') return 'complete';
  return (
    Object.getOwnPropertyDescriptor(Document.prototype, 'readyState')?.get?.call(document) ??
    document.readyState
  );
}

export function formatBrPhone(raw) {
  const rawStr = String(raw || '');
  const hasLocalParenPrefix = /^\s*\(\d{2}\)/.test(rawStr);
  let digits = rawStr.replace(/\D/g, '');
  if (!hasLocalParenPrefix) {
    if (digits.length >= 12 && digits.startsWith('55')) {
      digits = digits.slice(2);
    }
    if ((digits.length === 11 || digits.length === 12) && digits.startsWith('0')) {
      digits = digits.slice(1);
    }
  }
  digits = digits.slice(0, FORM_BOUNDS.telefone.maxDigits);

  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

function validateFieldValue(id, el) {
  if (!el) return '';

  if (id === 'nome') {
    const v = el.value.trim();
    if (!v) return 'Informe seu nome completo.';
    if (v.length < FORM_BOUNDS.nome.min) {
      return `Informe seu nome completo (mín. ${FORM_BOUNDS.nome.min} caracteres).`;
    }
    if (v.length > FORM_BOUNDS.nome.max) {
      return `O nome deve ter no máximo ${FORM_BOUNDS.nome.max} caracteres.`;
    }
    return '';
  }

  if (id === 'email') {
    const v = el.value.trim();
    const atIndex = v.indexOf('@');
    const domain = atIndex >= 0 ? v.slice(atIndex + 1) : '';
    const hasInvalidDomainDots =
      domain.startsWith('.') || domain.endsWith('.') || domain.includes('..');
    if (
      el.validity?.typeMismatch ||
      v.length < FORM_BOUNDS.email.min ||
      v.length > FORM_BOUNDS.email.max ||
      hasInvalidDomainDots ||
      !EMAIL_RE.test(v)
    ) {
      return 'Informe um e-mail válido (ex.: nome@empresa.com.br).';
    }
    return '';
  }

  if (id === 'telefone') {
    const digits = el.value.replace(/\D/g, '');
    if (
      digits.length < FORM_BOUNDS.telefone.minDigits ||
      digits.length > FORM_BOUNDS.telefone.maxDigits ||
      digits.startsWith('0') ||
      /^(\d)\1+$/.test(digits)
    ) {
      return 'Informe um telefone ou WhatsApp válido com DDD (10 ou 11 dígitos).';
    }
    return '';
  }

  if (id === 'servico') {
    const v = el.value.trim();
    if (v.length < FORM_BOUNDS.servico.min) {
      return 'Selecione o serviço de interesse.';
    }
    return '';
  }

  if (id === 'mensagem') {
    const v = el.value.trim();
    if (v.length < FORM_BOUNDS.mensagem.min) {
      return `Descreva sua necessidade técnica (mín. ${FORM_BOUNDS.mensagem.min} caracteres).`;
    }
    if (v.length > FORM_BOUNDS.mensagem.max) {
      return `A mensagem deve ter no máximo ${FORM_BOUNDS.mensagem.max} caracteres.`;
    }
    return '';
  }

  if (id === 'lgpd') {
    if (!el.checked) {
      return 'É necessário autorizar o contato conforme a Política de Privacidade.';
    }
    return '';
  }

  return '';
}

function updateDescribedBy(el, errId, include) {
  const existing = (safeGetAttr(el, 'aria-describedby') || '')
    .split(/\s+/)
    .filter(Boolean)
    .filter((token) => token !== errId);

  if (include && errId) {
    existing.push(errId);
  }

  if (existing.length > 0) {
    safeSetAttr(el, 'aria-describedby', existing.join(' '));
  } else {
    safeRemoveAttr(el, 'aria-describedby');
  }
}

function setFieldError(el, message) {
  if (!el) return;
  const errId = safeGetAttr(el, 'data-error') || (el.id ? `${el.id}-error` : '');
  const errEl = errId ? safeGetById(errId) : null;

  if (message) {
    safeSetAttr(el, 'aria-invalid', 'true');
    el.classList.add('user-invalid-fallback');
    updateDescribedBy(el, errId, true);
    if (errEl) {
      errEl.textContent = message;
      errEl.hidden = false;
    }
  } else {
    safeSetAttr(el, 'aria-invalid', 'false');
    el.classList.remove('user-invalid-fallback');
    updateDescribedBy(el, errId, false);
    if (errEl) {
      errEl.textContent = '';
      errEl.hidden = true;
    }
  }
}

function applyPhoneMaskWithCaret(telEl) {
  const raw = telEl.value;
  const selStart =
    typeof telEl.selectionStart === 'number' ? telEl.selectionStart : raw.length;
  const digitsBefore = raw.slice(0, selStart).replace(/\D/g, '').length;
  const formatted = formatBrPhone(raw);

  if (raw === formatted) return;
  telEl.value = formatted;

  if (
    safeDocActiveElement() === telEl &&
    typeof telEl.setSelectionRange === 'function'
  ) {
    if (digitsBefore === 0) {
      telEl.setSelectionRange(0, 0);
      return;
    }
    let seen = 0;
    let nextPos = formatted.length;
    for (let i = 0; i < formatted.length; i++) {
      if (/\d/.test(formatted[i])) {
        seen++;
        if (seen === digitsBefore) {
          nextPos = i + 1;
          break;
        }
      }
    }
    telEl.setSelectionRange(nextPos, nextPos);
  }
}

function resolveSubmitLabelControl(btn) {
  if (!btn) {
    return {
      setLabel: () => {},
      originalLabel: FORM_MESSAGES.submitLabel,
    };
  }

  const explicitSpan = safeQuerySelector(btn, '.btn__label');
  if (explicitSpan) {
    const originalLabel = explicitSpan.textContent;
    return {
      setLabel: (text) => {
        explicitSpan.textContent = text;
      },
      originalLabel,
    };
  }

  const TEXT_NODE = 3;
  const textNode = Array.from(btn.childNodes).find(
    (node) => node.nodeType === TEXT_NODE && node.nodeValue && node.nodeValue.trim() !== ''
  );
  if (textNode) {
    const originalLabel = textNode.nodeValue;
    const leadingMatch = originalLabel.match(/^\s+/);
    const trailingMatch = originalLabel.match(/\s+$/);
    const leading = leadingMatch ? leadingMatch[0] : '';
    const trailing = trailingMatch ? trailingMatch[0] : '';
    return {
      setLabel: (text) => {
        textNode.nodeValue =
          text === originalLabel ? originalLabel : `${leading}${text}${trailing}`;
      },
      originalLabel,
    };
  }

  const textChildEl = Array.from(btn.children).find(
    (child) =>
      child.tagName.toLowerCase() !== 'svg' &&
      !safeQuerySelector(child, 'svg') &&
      child.textContent &&
      child.textContent.trim() !== ''
  );
  if (textChildEl) {
    const originalLabel = textChildEl.textContent;
    return {
      setLabel: (text) => {
        textChildEl.textContent = text;
      },
      originalLabel,
    };
  }

  if (btn.children.length > 0) {
    const span = document.createElement('span');
    span.className = 'btn__label';
    span.textContent = FORM_MESSAGES.submitLabel;
    btn.append(document.createTextNode(' '), span);
    return {
      setLabel: (text) => {
        span.textContent = text;
      },
      originalLabel: FORM_MESSAGES.submitLabel,
    };
  }

  const originalLabel = btn.textContent || FORM_MESSAGES.submitLabel;
  return {
    setLabel: (text) => {
      btn.textContent = text;
    },
    originalLabel,
  };
}

export function initContactForm() {
  if (formInitialized || typeof document === 'undefined') return;
  const form = safeGetById('contatoForm');
  if (!form) return;
  formInitialized = true;

  safeSetAttr(form, 'novalidate', '');

  const fields = {
    nome: safeGetById('nome'),
    empresa: safeGetById('empresa'),
    email: safeGetById('email'),
    telefone: safeGetById('telefone'),
    servico: safeGetById('servico'),
    mensagem: safeGetById('mensagem'),
    website: safeGetById('website'),
    lgpd: safeGetById('lgpd'),
  };

  const submitBtn = safeGetById('submitBtn');
  const liveAnnouncer = safeGetById('form-live-announcer');
  const statusEl = safeGetById('form-status');

  const submitLabelControl = resolveSubmitLabelControl(submitBtn);

  const getFirebaseClient = () => {
    const fb = window.firebase;
    if (
      fb &&
      typeof fb.initializeApp === 'function' &&
      typeof fb.firestore === 'function'
    ) {
      return fb;
    }
    return null;
  };

  const getEmailJsClient = () => {
    const ej = window.emailjs;
    if (ej && typeof ej.send === 'function') {
      return ej;
    }
    return null;
  };

  let db = null;
  try {
    const fb = getFirebaseClient();
    if (fb && FIREBASE_CONFIG.apiKey) {
      if (!Array.isArray(fb.apps) || fb.apps.length === 0) {
        fb.initializeApp(FIREBASE_CONFIG);
      }
      db = fb.firestore();
    }
  } catch (err) {
    console.warn('[MSM] Firebase não inicializou:', err?.message || err);
  }

  const emailJsEnabled = Boolean(
    EMAILJS_CONFIG.serviceId && EMAILJS_CONFIG.templateId && EMAILJS_CONFIG.publicKey
  );
  let emailJsInitialized = false;
  const ejInitClient = getEmailJsClient();
  if (emailJsEnabled && ejInitClient && typeof ejInitClient.init === 'function') {
    try {
      ejInitClient.init({ publicKey: EMAILJS_CONFIG.publicKey });
      emailJsInitialized = true;
    } catch (err) {
      console.warn('[MSM] EmailJS não inicializou:', err?.message || err);
    }
  }

  const defaultService = (safeGetAttr(form, 'data-default-service') || '').trim();
  if (defaultService && fields.servico) {
    const matchingOption = Array.from(fields.servico.options).find(
      (opt) => opt.value === defaultService
    );
    if (matchingOption) {
      matchingOption.defaultSelected = true;
      if (!fields.servico.value) {
        fields.servico.value = defaultService;
      }
    }
  }

  let dirtyFields = new WeakSet();
  let submittedOnce = false;
  let isSubmitting = false;

  const announceLive = (message) => {
    if (!liveAnnouncer) return;
    if (!message) {
      liveAnnouncer.textContent = '';
      return;
    }
    if (liveAnnouncer.textContent === message) {
      liveAnnouncer.textContent = '';
      void liveAnnouncer.offsetHeight;
    }
    liveAnnouncer.textContent = message;
  };

  const clearAllErrors = () => {
    for (const id of REQUIRED_FIELDS) {
      if (fields[id]) setFieldError(fields[id], '');
    }
    announceLive('');
  };

  const clearStatus = () => {
    if (!statusEl) return;
    statusEl.hidden = true;
    safeRemoveAttr(statusEl, 'data-status');
    statusEl.classList.remove('form-status--success', 'form-status--error');
    statusEl.replaceChildren();
  };

  const showStatusSuccess = (message) => {
    if (!statusEl) return;
    safeSetAttr(statusEl, 'data-status', 'success');
    statusEl.classList.remove('form-status--error');
    statusEl.classList.add('form-status--success');
    statusEl.textContent = message;
    statusEl.hidden = false;
  };

  const showStatusError = () => {
    if (!statusEl) return;
    safeSetAttr(statusEl, 'data-status', 'error');
    statusEl.classList.remove('form-status--success');
    statusEl.classList.add('form-status--error');
    statusEl.replaceChildren();

    const prefix = document.createTextNode(FORM_MESSAGES.submitErrorPrefix);

    const waLink = document.createElement('a');
    waLink.href = WHATSAPP_URL;
    waLink.target = '_blank';
    waLink.rel = 'noopener noreferrer';
    waLink.textContent = `WhatsApp ${PHONE_DISPLAY}`;

    const middle = document.createTextNode(FORM_MESSAGES.submitErrorMiddle);

    const mailLink = document.createElement('a');
    mailLink.href = `mailto:${CONTACT_EMAIL}`;
    mailLink.textContent = CONTACT_EMAIL;

    const dot = document.createTextNode('.');

    statusEl.append(prefix, waLink, middle, mailLink, dot);
    statusEl.hidden = false;
  };

  clearAllErrors();

  for (const id of REQUIRED_FIELDS) {
    const el = fields[id];
    if (!el) continue;

    const handleLiveChange = () => {
      dirtyFields.add(el);
      if (id === 'telefone') {
        applyPhoneMaskWithCaret(el);
      }
      const err = validateFieldValue(id, el);
      if (!err) {
        setFieldError(el, '');
        if (
          liveAnnouncer &&
          liveAnnouncer.textContent &&
          !REQUIRED_FIELDS.some((fid) => safeGetAttr(fields[fid], 'aria-invalid') === 'true')
        ) {
          announceLive('');
        }
      } else if (submittedOnce && (el.tagName === 'SELECT' || el.type === 'checkbox')) {
        setFieldError(el, err);
      }
    };

    safeAddListener(el, 'input', handleLiveChange);
    safeAddListener(el, 'change', handleLiveChange);

    safeAddListener(el, 'blur', () => {
      const hasTypedNonEmpty = el.type !== 'checkbox' && el.value.trim() !== '';
      if (!dirtyFields.has(el) && !submittedOnce && !hasTypedNonEmpty) {
        return;
      }
      if (id === 'telefone') {
        applyPhoneMaskWithCaret(el);
      }
      const err = validateFieldValue(id, el);
      setFieldError(el, err);
      if (err) {
        announceLive(err);
      } else if (
        liveAnnouncer &&
        liveAnnouncer.textContent &&
        !REQUIRED_FIELDS.some((fid) => safeGetAttr(fields[fid], 'aria-invalid') === 'true')
      ) {
        announceLive('');
      }
    });
  }

  safeAddListener(form, 'reset', () => {
    submittedOnce = false;
    dirtyFields = new WeakSet();
    clearAllErrors();
  });

  safeAddListener(form, 'submit', async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    clearStatus();

    if (fields.website && fields.website.value.trim() !== '') {
      showStatusSuccess(FORM_MESSAGES.honeypotSuccess);
      safeResetForm(form);
      clearAllErrors();
      return;
    }

    submittedOnce = true;
    let firstInvalidEl = null;
    let firstErrorMsg = '';

    for (const id of REQUIRED_FIELDS) {
      const el = fields[id];
      if (!el) continue;
      if (id === 'telefone') {
        applyPhoneMaskWithCaret(el);
      }
      const err = validateFieldValue(id, el);
      setFieldError(el, err);
      if (err && !firstInvalidEl) {
        firstInvalidEl = el;
        firstErrorMsg = err;
      }
    }

    if (firstInvalidEl) {
      announceLive(`${FORM_MESSAGES.validationSummary} ${firstErrorMsg}`);
      firstInvalidEl.focus();
      return;
    }

    const payload = {
      nome: fields.nome.value.trim(),
      empresa: fields.empresa ? fields.empresa.value.trim() : '',
      email: fields.email.value.trim(),
      telefone: fields.telefone.value.trim(),
      servico: fields.servico.value.trim(),
      mensagem: fields.mensagem.value.trim(),
    };

    isSubmitting = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      safeSetAttr(submitBtn, 'aria-busy', 'true');
    }
    submitLabelControl.setLabel(FORM_MESSAGES.submittingLabel);

    try {
      const fb = getFirebaseClient();
      if (!db && fb && FIREBASE_CONFIG.apiKey) {
        if (!Array.isArray(fb.apps) || fb.apps.length === 0) {
          fb.initializeApp(FIREBASE_CONFIG);
        }
        db = fb.firestore();
      }
      if (!db || typeof db.collection !== 'function') {
        throw new Error('FIRESTORE_UNAVAILABLE');
      }

      const serverTimestamp =
        fb?.firestore?.FieldValue?.serverTimestamp?.() ?? new Date().toISOString();

      await withTimeout(
        db.collection(FORM_BOUNDS.collection).add({
          nome: payload.nome,
          empresa: payload.empresa,
          email: payload.email,
          telefone: payload.telefone,
          servico: payload.servico,
          mensagem: payload.mensagem,
          status: FORM_BOUNDS.defaultStatus,
          createdAt: serverTimestamp,
          pageUrl: window.location.pathname || '/',
        }),
        FIRESTORE_TIMEOUT_MS,
        'FIRESTORE_TIMEOUT'
      );

      let emailOk = true;
      const ej = getEmailJsClient();
      if (emailJsEnabled && ej) {
        try {
          if (!emailJsInitialized && typeof ej.init === 'function') {
            ej.init({ publicKey: EMAILJS_CONFIG.publicKey });
            emailJsInitialized = true;
          }
          await withTimeout(
            ej.send(
              EMAILJS_CONFIG.serviceId,
              EMAILJS_CONFIG.templateId,
              {
                from_name: payload.nome,
                from_email: payload.email,
                phone: payload.telefone,
                company: payload.empresa || '—',
                service: payload.servico,
                message: payload.mensagem,
              }
            ),
            EMAILJS_TIMEOUT_MS,
            'EMAILJS_TIMEOUT'
          );
        } catch (emailErr) {
          emailOk = false;
          console.warn('[MSM] Falha ao notificar via EmailJS:', emailErr?.message || emailErr);
        }
      }

      const successText = emailOk
        ? FORM_MESSAGES.submitSuccess
        : FORM_MESSAGES.submitPartialEmailWarning;
      showStatusSuccess(successText);
      safeResetForm(form);
      clearAllErrors();
    } catch (fsErr) {
      console.warn('[MSM] Erro ao salvar contato no Firestore:', fsErr?.message || fsErr);
      showStatusError();
      announceLive(
        `${FORM_MESSAGES.submitErrorPrefix}WhatsApp ${PHONE_DISPLAY}${FORM_MESSAGES.submitErrorMiddle}${CONTACT_EMAIL}.`
      );
    } finally {
      isSubmitting = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        safeRemoveAttr(submitBtn, 'aria-busy');
      }
      submitLabelControl.setLabel(submitLabelControl.originalLabel);
    }
  });
}

if (typeof document !== 'undefined') {
  if (safeDocReadyState() === 'loading') {
    safeAddListener(document, 'DOMContentLoaded', initContactForm, { once: true });
  } else {
    initContactForm();
  }
}
