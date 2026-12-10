let navInitialized = false;

function safeGetById(id) {
  if (typeof document === 'undefined' || !id) return null;
  return Document.prototype.getElementById.call(document, id);
}

function safeQuerySelector(root, selector) {
  if (!root) return null;
  if (root === document) {
    return Document.prototype.querySelector.call(document, selector);
  }
  return Element.prototype.querySelector.call(root, selector);
}

function safeQuerySelectorAll(root, selector) {
  if (!root) return [];
  if (root === document) {
    return Document.prototype.querySelectorAll.call(document, selector);
  }
  return Element.prototype.querySelectorAll.call(root, selector);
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

function safeHasAttr(el, name) {
  if (!el) return false;
  return Element.prototype.hasAttribute.call(el, name);
}

function safeAddListener(target, type, listener, options) {
  if (!target) return;
  EventTarget.prototype.addEventListener.call(target, type, listener, options);
}

function safeClosest(el, selector) {
  if (!el) return null;
  return Element.prototype.closest.call(el, selector);
}

function safeDocActiveElement() {
  if (typeof document === 'undefined') return null;
  return (
    Object.getOwnPropertyDescriptor(Document.prototype, 'activeElement')?.get?.call(document) ??
    document.activeElement
  );
}

function safeDocBody() {
  if (typeof document === 'undefined') return null;
  return (
    Object.getOwnPropertyDescriptor(Document.prototype, 'body')?.get?.call(document) ??
    document.body
  );
}

function safeDocElement() {
  if (typeof document === 'undefined') return null;
  return (
    Object.getOwnPropertyDescriptor(Document.prototype, 'documentElement')?.get?.call(document) ??
    document.documentElement
  );
}

function safeDocReadyState() {
  if (typeof document === 'undefined') return 'complete';
  return (
    Object.getOwnPropertyDescriptor(Document.prototype, 'readyState')?.get?.call(document) ??
    document.readyState
  );
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function initNav() {
  if (navInitialized || typeof document === 'undefined') return;
  navInitialized = true;

  const header = safeQuerySelector(document, '.site-header');
  const servicesBtn = safeGetById('services-menu-btn');
  const servicesMenu = safeGetById('services-menu');
  const mobileBtn = safeGetById('mobile-menu-btn');
  const mobileDialog = safeGetById('mobile-nav-dialog');
  const mobileCloseBtn = safeGetById('mobile-menu-close');
  const backToTopBtn = safeGetById('backToTop');

  const desktopMQ = window.matchMedia('(min-width: 62rem)');
  const supportsPopover =
    typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;
  const supportsAnchorPositioning =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('inset-block-start', 'anchor(bottom)');

  const positionServicesMenuFallback = () => {
    if (!servicesBtn || !servicesMenu || supportsAnchorPositioning) return;
    const btnRect = servicesBtn.getBoundingClientRect();
    const menuRect = servicesMenu.getBoundingClientRect();
    const maxAllowed = Math.max(240, window.innerWidth - 32);
    const menuWidth = menuRect.width || Math.min(424, maxAllowed);
    const top = Math.max(8, btnRect.bottom + 8);
    const containerGutter = Math.max(16, (window.innerWidth - 1180) / 2);
    const endAlignedLeft = Math.max(16, window.innerWidth - containerGutter - menuWidth);
    const btnAlignedLeft = Math.max(16, Math.min(btnRect.left, window.innerWidth - menuWidth - 16));
    const left = btnAlignedLeft >= window.innerWidth * 0.52 ? btnAlignedLeft : endAlignedLeft;
    servicesMenu.style.setProperty('--services-menu-top', `${Math.round(top)}px`);
    servicesMenu.style.setProperty('--services-menu-left', `${Math.round(left)}px`);
  };

  const closeFallbackServicesMenu = (restoreFocus = false) => {
    if (!servicesMenu || !servicesBtn) return;
    servicesMenu.hidden = true;
    servicesMenu.classList.remove('is-open');
    safeSetAttr(servicesBtn, 'aria-expanded', 'false');
    if (restoreFocus && safeDocActiveElement() !== servicesBtn) {
      servicesBtn.focus({ preventScroll: true });
    }
  };

  const isServicesMenuOpen = () => {
    if (!servicesMenu) return false;
    if (supportsPopover) {
      return servicesMenu.matches(':popover-open');
    }
    return !servicesMenu.hidden && servicesMenu.classList.contains('is-open');
  };

  const closeServicesMenu = (restoreFocus = false) => {
    if (!servicesMenu || !servicesBtn) return;
    if (supportsPopover) {
      if (servicesMenu.matches(':popover-open')) {
        servicesMenu.hidePopover();
      }
      safeSetAttr(servicesBtn, 'aria-expanded', 'false');
      servicesMenu.classList.remove('is-open');
      if (restoreFocus && safeDocActiveElement() !== servicesBtn) {
        servicesBtn.focus({ preventScroll: true });
      }
    } else {
      closeFallbackServicesMenu(restoreFocus);
    }
  };

  if (servicesBtn && servicesMenu) {
    let returnFocusOnEscape = false;

    if (supportsPopover) {
      if (!safeHasAttr(servicesMenu, 'popover')) {
        safeSetAttr(servicesMenu, 'popover', 'auto');
      }
      if (!safeHasAttr(servicesBtn, 'popovertarget') && servicesMenu.id) {
        safeSetAttr(servicesBtn, 'popovertarget', servicesMenu.id);
      }
      servicesMenu.hidden = false;

      safeAddListener(servicesMenu, 'toggle', (event) => {
        const isOpen = event.newState === 'open';
        safeSetAttr(servicesBtn, 'aria-expanded', String(isOpen));
        servicesMenu.classList.toggle('is-open', isOpen);

        if (isOpen) {
          positionServicesMenuFallback();
        } else if (returnFocusOnEscape) {
          returnFocusOnEscape = false;
          if (safeDocActiveElement() !== servicesBtn) {
            servicesBtn.focus({ preventScroll: true });
          }
        }
      });

      safeAddListener(document, 'keydown', (event) => {
        if (event.key === 'Escape' && servicesMenu.matches(':popover-open')) {
          returnFocusOnEscape = true;
          queueMicrotask(() => {
            if (servicesMenu.matches(':popover-open')) {
              servicesMenu.hidePopover();
            }
            if (safeDocActiveElement() !== servicesBtn) {
              servicesBtn.focus({ preventScroll: true });
            }
          });
        }
      });
    } else {
      safeRemoveAttr(servicesBtn, 'popovertarget');
      safeRemoveAttr(servicesMenu, 'popover');
      servicesMenu.hidden = true;
      servicesMenu.classList.remove('is-open');
      safeSetAttr(servicesBtn, 'aria-expanded', 'false');

      safeAddListener(servicesBtn, 'click', (event) => {
        event.stopPropagation();
        const shouldOpen = servicesMenu.hidden;
        if (shouldOpen) {
          servicesMenu.hidden = false;
          servicesMenu.classList.add('is-open');
          safeSetAttr(servicesBtn, 'aria-expanded', 'true');
          positionServicesMenuFallback();
        } else {
          closeFallbackServicesMenu(false);
        }
      });

      safeAddListener(document, 'click', (event) => {
        if (
          !servicesMenu.hidden &&
          !servicesMenu.contains(event.target) &&
          event.target !== servicesBtn &&
          !servicesBtn.contains(event.target)
        ) {
          closeFallbackServicesMenu(false);
        }
      });

      safeAddListener(document, 'keydown', (event) => {
        if (event.key === 'Escape' && !servicesMenu.hidden) {
          closeFallbackServicesMenu(true);
        }
      });
    }

    safeQuerySelectorAll(servicesMenu, 'a[href]').forEach((link) => {
      safeAddListener(link, 'click', () => {
        closeServicesMenu(false);
      });
    });

    const servicesItem = safeClosest(servicesBtn, 'li');
    const handleMenuFocusOut = (event) => {
      if (!isServicesMenuOpen()) return;
      const next = event.relatedTarget;
      if (
        next &&
        !servicesMenu.contains(next) &&
        next !== servicesBtn &&
        !servicesBtn.contains(next)
      ) {
        closeServicesMenu(false);
      }
    };
    if (servicesItem) {
      safeAddListener(servicesItem, 'focusout', handleMenuFocusOut);
    } else {
      safeAddListener(servicesMenu, 'focusout', handleMenuFocusOut);
    }
  }

  let closeMobileDialog = () => {};

  if (mobileBtn && mobileDialog) {
    let suppressNextDialogFocus = false;

    closeMobileDialog = (fromResize = false) => {
      if (!mobileDialog.open) return;
      suppressNextDialogFocus = fromResize;
      mobileDialog.close();
    };

    safeAddListener(mobileBtn, 'click', () => {
      if (mobileDialog.open) {
        closeMobileDialog(false);
      } else {
        mobileDialog.showModal();
        safeSetAttr(mobileBtn, 'aria-expanded', 'true');
      }
    });

    safeAddListener(mobileDialog, 'close', () => {
      safeSetAttr(mobileBtn, 'aria-expanded', 'false');
      const skipFocus = suppressNextDialogFocus;
      suppressNextDialogFocus = false;
      if (!skipFocus && !desktopMQ.matches && safeDocActiveElement() === safeDocBody()) {
        mobileBtn.focus({ preventScroll: true });
      }
    });

    if (mobileCloseBtn) {
      safeAddListener(mobileCloseBtn, 'click', () => {
        closeMobileDialog(false);
      });
    }

    safeAddListener(mobileDialog, 'click', (event) => {
      if (event.target !== mobileDialog) return;
      const rect = mobileDialog.getBoundingClientRect();
      const clickedBackdrop =
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom;
      if (clickedBackdrop) {
        closeMobileDialog(false);
      }
    });

    safeQuerySelectorAll(mobileDialog, 'a[href]').forEach((link) => {
      safeAddListener(link, 'click', () => {
        const rawHref = safeGetAttr(link, 'href') || '';
        let targetId = '';
        if (rawHref.startsWith('#') && rawHref.length > 1) {
          targetId = rawHref.slice(1);
        } else {
          try {
            const parsed = new URL(link.href, window.location.href);
            if (
              parsed.origin === window.location.origin &&
              parsed.pathname === window.location.pathname &&
              parsed.hash.length > 1
            ) {
              targetId = decodeURIComponent(parsed.hash.slice(1));
            }
          } catch {
            // ignore invalid URL
          }
        }

        if (targetId) {
          closeMobileDialog(true);
          const targetEl = safeGetById(targetId);
          if (targetEl) {
            const focusTarget =
              safeHasAttr(targetEl, 'tabindex')
                ? targetEl
                : safeQuerySelector(targetEl, 'h1, h2, h3') || targetEl;
            if (!safeHasAttr(focusTarget, 'tabindex')) {
              safeSetAttr(focusTarget, 'tabindex', '-1');
            }
            requestAnimationFrame(() => {
              focusTarget.focus({ preventScroll: true });
            });
          }
        } else {
          closeMobileDialog(false);
        }
      });
    });
  }

  const syncHeaderScrollOffset = () => {
    if (!header) return;
    const headerHeight = Math.ceil(header.getBoundingClientRect().height);
    const docEl = safeDocElement();
    if (headerHeight > 0 && docEl) {
      docEl.style.setProperty(
        '--header-scroll-offset',
        `${headerHeight + 16}px`
      );
    }
  };

  const syncViewportState = () => {
    if (desktopMQ.matches && mobileDialog && mobileDialog.open) {
      closeMobileDialog(true);
    }
    if (!desktopMQ.matches && isServicesMenuOpen()) {
      closeServicesMenu(false);
    } else if (desktopMQ.matches && isServicesMenuOpen()) {
      positionServicesMenuFallback();
    }
    syncHeaderScrollOffset();
  };

  syncViewportState();

  if (header && typeof ResizeObserver === 'function') {
    const headerResizeObserver = new ResizeObserver(() => {
      syncHeaderScrollOffset();
    });
    headerResizeObserver.observe(header);
  }

  if (typeof desktopMQ.addEventListener === 'function') {
    desktopMQ.addEventListener('change', syncViewportState);
  } else if (typeof desktopMQ.addListener === 'function') {
    desktopMQ.addListener(syncViewportState);
  }
  window.addEventListener('resize', syncViewportState, { passive: true });

  const updateScrollState = () => {
    const y = window.scrollY || window.pageYOffset || 0;
    if (header) {
      header.classList.toggle('is-scrolled', y > 24);
    }
    if (backToTopBtn) {
      backToTopBtn.classList.toggle('is-visible', y > 480);
    }
  };

  updateScrollState();
  window.addEventListener('scroll', updateScrollState, { passive: true });

  if (backToTopBtn) {
    safeAddListener(backToTopBtn, 'click', () => {
      window.scrollTo({
        top: 0,
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      });
    });
  }
}

if (typeof document !== 'undefined') {
  if (safeDocReadyState() === 'loading') {
    safeAddListener(document, 'DOMContentLoaded', initNav, { once: true });
  } else {
    initNav();
  }
}
