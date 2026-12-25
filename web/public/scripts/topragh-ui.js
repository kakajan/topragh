/* Topragh lightweight delegated UI script (zero framework overhead on 27k static pages) */
(() => {
  const SAVED_KEY = 'topragh-saved';
  const THEME_KEY = 'topragh-theme';
  const isFa = document.documentElement.lang === 'fa';

  const readSaved = () => {
    try {
      const raw = localStorage.getItem(SAVED_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const writeSaved = (list) => {
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); } catch {}
    window.dispatchEvent(new CustomEvent('topragh:saved-changed', { detail: { count: list.length, list } }));
  };

  const toast = (message) => {
    window.dispatchEvent(new CustomEvent('topragh:toast', { detail: { message } }));
  };

  const syncSavedUI = () => {
    const list = readSaved();
    const ids = new Set(list.map((w) => w.id));
    const badge = document.getElementById('saved-count-badge');
    if (badge) {
      badge.textContent = String(list.length);
      badge.hidden = list.length === 0;
    }
    document.querySelectorAll('[data-save-word]').forEach((btn) => {
      try {
        const payload = JSON.parse(btn.getAttribute('data-save-word') || '{}');
        const active = ids.has(payload.id);
        btn.classList.toggle('is-saved', active);
        btn.setAttribute('aria-pressed', String(active));
        const label = btn.querySelector('[data-save-label]');
        if (label) {
          label.textContent = active
            ? (btn.getAttribute('data-saved-label') || (isFa ? 'ذخیره شد' : 'Saved'))
            : (btn.getAttribute('data-unsaved-label') || (isFa ? 'ذخیره' : 'Save'));
        }
      } catch {}
    });
  };

  // Theme toggle
  const applyThemeMeta = (theme) => {
    const meta = document.getElementById('meta-theme-color');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0F1614' : '#1F6351');
  };

  const themeBtn = document.getElementById('theme-toggle');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      applyThemeMeta(next);
      try { localStorage.setItem(THEME_KEY, next); } catch {}
    });
  }

  // Mobile drawer
  const drawer = document.getElementById('mobile-nav-drawer');
  const scrim = document.getElementById('mobile-drawer-scrim');
  const menuBtn = document.getElementById('menu-toggle');
  const closeMenuBtn = document.getElementById('menu-close');

  const setDrawerOpen = (open) => {
    if (!drawer || !scrim) return;
    drawer.classList.toggle('is-open', open);
    scrim.classList.toggle('is-open', open);
    drawer.setAttribute('aria-hidden', String(!open));
    if (menuBtn) menuBtn.setAttribute('aria-expanded', String(open));
    document.body.style.overflow = open ? 'hidden' : '';
    if (open && closeMenuBtn) closeMenuBtn.focus();
    else if (!open && menuBtn) menuBtn.focus();
  };

  menuBtn?.addEventListener('click', () => setDrawerOpen(true));
  closeMenuBtn?.addEventListener('click', () => setDrawerOpen(false));
  scrim?.addEventListener('click', () => setDrawerOpen(false));

  // Header tool triggers
  document.querySelectorAll('[data-open-search]').forEach((btn) => {
    btn.addEventListener('click', () => window.dispatchEvent(new CustomEvent('topragh:open-search')));
  });
  document.querySelectorAll('[data-open-saved]').forEach((btn) => {
    btn.addEventListener('click', () => window.dispatchEvent(new CustomEvent('topragh:open-saved')));
  });

  // Global keyboard shortcuts: / or Cmd/Ctrl+K opens quick search; Escape closes mobile drawer
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer?.classList.contains('is-open')) {
      setDrawerOpen(false);
      return;
    }
    const target = e.target;
    const isInput =
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      window.dispatchEvent(new CustomEvent('topragh:open-search'));
    } else if (!isInput && e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      window.dispatchEvent(new CustomEvent('topragh:open-search'));
    }
  });

  // Early prefetch hint for Share studio on hover/touch
  let sharePrefetched = false;
  const triggerSharePrefetch = (e) => {
    if (sharePrefetched) return;
    if (e.target instanceof Element && e.target.closest('[data-share-card]')) {
      sharePrefetched = true;
      window.dispatchEvent(new CustomEvent('topragh:prefetch-share'));
    }
  };
  document.addEventListener('pointerenter', triggerSharePrefetch, { capture: true, passive: true });
  document.addEventListener('touchstart', triggerSharePrefetch, { capture: true, passive: true });

  const clearShareBusy = () => {
    document.querySelectorAll('[data-share-card].is-busy').forEach((btn) => {
      btn.classList.remove('is-busy');
      btn.removeAttribute('aria-busy');
    });
  };
  window.addEventListener('topragh:share-opened', clearShareBusy);

  const dispatchContribute = (detail) => {
    if (window.__topraghContributeReady) {
      window.dispatchEvent(new CustomEvent('topragh:open-contribute', { detail }));
    } else {
      window.__topraghPendingContribute = detail;
    }
  };

  // Delegated Copy / Share / Save / Contribute buttons & links
  document.addEventListener('click', async (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    const contribEl = target.closest('[data-report-word], [data-suggest-word], .entry-page .edit-link');
    if (contribEl && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      if (contribEl.hasAttribute('data-suggest-word')) {
        e.preventDefault();
        dispatchContribute({
          mode: 'new_word',
          initialQuery: contribEl.getAttribute('data-suggest-word') || '',
        });
        return;
      }
      let wordPayload = null;
      const rawReport = contribEl.getAttribute('data-report-word');
      if (rawReport) {
        try { wordPayload = JSON.parse(rawReport); } catch {}
      } else {
        const saveBtn = document.querySelector('.entry-page [data-save-word]');
        if (saveBtn) {
          try { wordPayload = JSON.parse(saveBtn.getAttribute('data-save-word') || '{}'); } catch {}
        }
      }
      if (wordPayload && wordPayload.tk) {
        e.preventDefault();
        dispatchContribute({ mode: 'report', word: wordPayload });
        return;
      }
    }

    const el = target.closest('button');
    if (!el) return;

    if (el.hasAttribute('data-copy-text')) {
      const text = el.getAttribute('data-copy-text') || '';
      const msg = el.getAttribute('data-done') || (isFa ? 'کپی شد' : 'Copied');
      try {
        await navigator.clipboard.writeText(text);
        toast(msg);
      } catch {}
      return;
    }

    if (el.hasAttribute('data-share-card')) {
      try {
        const payload = JSON.parse(el.getAttribute('data-share-card') || '{}');
        if (payload && payload.tk) {
          el.classList.add('is-busy');
          el.setAttribute('aria-busy', 'true');
          setTimeout(clearShareBusy, 4000);
          if (window.__topraghShareReady) {
            window.dispatchEvent(new CustomEvent('topragh:open-share-card', { detail: payload }));
          } else {
            window.__topraghPendingShare = payload;
          }
        }
      } catch {}
      return;
    }

    if (el.hasAttribute('data-share-url')) {
      const url = el.getAttribute('data-share-url') || location.href;
      const title = el.getAttribute('data-share-title') || document.title;
      const msg = el.getAttribute('data-done') || (isFa ? 'لینک کپی شد' : 'Link copied');
      if (navigator.share) {
        try { await navigator.share({ title, url }); return; } catch {}
      }
      try {
        await navigator.clipboard.writeText(url);
        toast(msg);
      } catch {}
      return;
    }

    if (el.hasAttribute('data-save-word')) {
      try {
        const payload = JSON.parse(el.getAttribute('data-save-word') || '{}');
        if (!payload.id) return;
        const list = readSaved();
        const idx = list.findIndex((w) => w.id === payload.id);
        let added = false;
        if (idx >= 0) {
          list.splice(idx, 1);
        } else {
          list.unshift({ ...payload, savedAt: Date.now() });
          added = true;
        }
        writeSaved(list);
        toast(
          added
            ? (isFa ? 'به دفترچه واژگان اضافه شد' : 'Saved to notebook')
            : (isFa ? 'از دفترچه واژگان حذف شد' : 'Removed from notebook'),
        );
      } catch {}
      return;
    }

    if (el.hasAttribute('data-letter-filter')) {
      const filter = el.getAttribute('data-letter-filter') || 'all';
      document.querySelectorAll('[data-letter-filter]').forEach((b) => {
        const active = b.getAttribute('data-letter-filter') === filter;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      document.querySelectorAll('[data-alpha-tile]').forEach((tile) => {
        if (filter === 'all') {
          tile.hidden = false;
        } else if (filter === 'vowel') {
          tile.hidden = tile.getAttribute('data-kind') !== 'vowel';
        } else if (filter === 'consonant') {
          tile.hidden = tile.getAttribute('data-kind') !== 'consonant';
        } else if (filter === 'special') {
          tile.hidden = tile.getAttribute('data-special') !== '1';
        }
      });
    }
  });

  // Progressive static list filter (loanwords page)
  document.querySelectorAll('[data-list-filter]').forEach((input) => {
    const sel = input.getAttribute('data-list-filter');
    const countSel = input.getAttribute('data-list-count');
    const list = sel ? document.querySelector(sel) : null;
    const countEl = countSel ? document.querySelector(countSel) : null;
    if (!list) return;
    const items = Array.from(list.children);
    input.addEventListener('input', () => {
      const q = (input.value || '').trim().toLowerCase();
      let shown = 0;
      for (const li of items) {
        const hay = (li.getAttribute('data-search') || li.textContent || '').toLowerCase();
        const match = !q || hay.includes(q);
        li.hidden = !match;
        if (match) shown++;
      }
      if (countEl) {
        const num = isFa ? shown.toLocaleString('fa-IR') : shown.toLocaleString('en-US');
        countEl.textContent = isFa ? `${num} واژه` : `${num} entries`;
      }
    });
  });

  window.addEventListener('topragh:saved-changed', syncSavedUI);
  syncSavedUI();
})();
