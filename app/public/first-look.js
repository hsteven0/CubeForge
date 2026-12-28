// Runs before anything is drawn, so the page is never in the wrong theme, not even for a moment. The app does the same again once
// it has read the settings. What was chosen last comes from this window, from the Windows app, or from the website's own storage.
(function () {
  var name = 'io.github.hsteven0.cubeforge.look', look = '', page = document.documentElement;
  try {
    look = window.__cubeforgeLook ? sessionStorage.getItem(name) || window.__cubeforgeLook : localStorage.getItem(name) || '';
  } catch (e) { /* Then it's the usual one. */ }
  var parts = String(look).split(' ');
  var isLight = parts[0] === 'light' || (parts[0] === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
  page.dataset.theme = isLight ? 'light' : 'dark';
  if (/^[a-z-]+$/.test(parts[1] || '')) page.dataset.accent = parts[1];
})();
