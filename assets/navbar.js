/* Unified navbar: sprite toggle preference, shared by every page. */
(() => {
  'use strict';
  const toggle = document.querySelector('.site-header .sprite-toggle');
  if (!toggle) return;
  const KEY = 'sprite-mascots';
  let enabled = true;
  try { enabled = localStorage.getItem(KEY) !== 'off'; } catch (e) { /* private mode */ }
  const apply = () => {
    toggle.setAttribute('aria-pressed', String(enabled));
    document.dispatchEvent(new CustomEvent('sprite-mascots-toggle', { detail: { enabled } }));
  };
  toggle.addEventListener('click', () => {
    enabled = !enabled;
    try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch (e) { /* ignore */ }
    apply();
  });
  apply();
})();
