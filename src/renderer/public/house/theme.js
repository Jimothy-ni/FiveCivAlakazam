// The theme switch. Load in <head> with a plain script element (src="theme.js"), before the stylesheets.
// Follows the system setting only while the app has not chosen: a data-theme set before this runs, or by anyone after it, is the app's and stays.
(function () {
  var el = document.documentElement, m = matchMedia('(prefers-color-scheme: dark)');
  if (el.hasAttribute('data-theme')) return;
  var watch = new MutationObserver(stop); // reports a write of the same value too
  function set() { if (watch.takeRecords().length) return stop(); el.dataset.theme = m.matches ? 'dark' : 'light'; watch.takeRecords(); }
  function stop() { watch.disconnect(); m.removeEventListener('change', set); }
  watch.observe(el, { attributes: true, attributeFilter: ['data-theme'] });
  set(); m.addEventListener('change', set);
})();
