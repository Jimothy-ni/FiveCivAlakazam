/**
 * Browse list: a general-purpose module, with none of 5CAM's own rules in it. Let someone move through a long list
 * by keyboard, see which row is open, and choose how tightly the rows sit.
 */
(function () {
  var ROW = '.rj-browse-row', KEY = 'rj-density:', keys = false;
  var rows = function (/** @type {any} */ l) { return Array.from(/** @type {any[]} */ (l.querySelectorAll(ROW))).filter(function (/** @type {any} */ x) { return x.checkVisibility(); }); }; // not the ones a search has hidden
  var NOW = '[aria-current]:not([aria-current="false"])';
  var q = function (/** @type {any} */ a, /** @type {any} */ k) { return document.querySelectorAll('[' + a + '="' + CSS.escape(k) + '"]'); };
  var OK = /^(comfortable|compact|dense)$/;
  function saved(/** @type {any} */ k) { try { return localStorage.getItem(KEY + k); } catch (e) { return null; } }
  function density(/** @type {any} */ k, /** @type {any} */ d, /** @type {any} */ keep) {
    q('data-rj-browse', k).forEach(function (/** @type {any} */ l) { if (l.dataset.density !== d) l.dataset.density = d; });
    q('data-rj-density-for', k).forEach(function (/** @type {any} */ g) { g.querySelectorAll('button').forEach(function (/** @type {any} */ b) { b.setAttribute('aria-pressed', String(b.value === d)); }); });
    if (keep) try { localStorage.setItem(KEY + k, d); } catch (e) { /* storage is off: the choice lasts for this page */ }
  }
  // one Tab stop: the current row, else the first
  function stop(/** @type {any} */ l, /** @type {any} */ to) {
    var r = rows(l); if (!r.length) r = Array.from(/** @type {any[]} */ (l.querySelectorAll(ROW))); // the list itself is hidden for now
    var s = to || r.find(function (/** @type {any} */ x) { return x.matches(NOW); }) || r[0];
    Array.prototype.forEach.call(l.querySelectorAll(ROW), function (/** @type {any} */ x) { var v = x === s ? 0 : -1; if (x.tabIndex !== v || !x.hasAttribute('tabindex')) x.tabIndex = v; });
  }
  function setUp() {
    document.querySelectorAll('[data-rj-browse]').forEach(function (/** @type {any} */ l) {
      var k = l.dataset.rjBrowse, d = l.rjDensity || saved(k) || l.dataset.density || 'comfortable';
      if (!OK.test(d)) d = 'comfortable';
      l.rjDensity = d; density(k, d, false); stop(l, null);
      // the first time it has rows, bring the current row into view inside its own box; the page does not move
      var c = !l.rjShown && l.querySelector(ROW + NOW); if (l.querySelector(ROW)) l.rjShown = true; if (c && l.scrollHeight > l.clientHeight) {
        // its group heading goes to the top when both fit, so no other heading stands there without its rows
        var g = /** @type {any} */ (c), y = function (/** @type {any} */ e) { return e.getBoundingClientRect().top - l.getBoundingClientRect().top + l.scrollTop; }, head = l.querySelector('.rj-browse-cols');
        while (g && !g.matches('.rj-browse-group')) g = g.previousElementSibling;
        var pos = g && getComputedStyle(g).position; if (g) g.style.position = 'static';
        l.scrollTop = g && y(c) + c.offsetHeight - y(g) < l.clientHeight - 60 ? y(g) - (head ? head.offsetHeight : 0) : y(c) - (l.clientHeight - c.offsetHeight) / 2;
        if (g) g.style.position = '';
      }
    });
  }
  document.addEventListener('click', function (/** @type {any} */ e) {
    var b = e.target.closest('[data-rj-density-for] button'), row = e.target.closest(ROW), back = e.target.closest('.rj-browse-back'), l = /** @type {any} */ (null);
    if (b && OK.test(b.value)) { var k = b.parentElement.closest('[data-rj-density-for]').dataset.rjDensityFor; q('data-rj-browse', k).forEach(function (/** @type {any} */ x) { x.rjDensity = b.value; }); density(k, b.value, true); }
    if (back) { l = back.closest('.rj-browse'); l = l && l.querySelector(ROW + NOW); if (l) l.focus(); }
    if (!row || !(l = row.closest('[data-rj-browse]'))) return;
    Array.prototype.forEach.call(l.querySelectorAll(ROW), function (/** @type {any} */ x) { if (x === row) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current'); }); stop(l, row);
    // stacked, as on a phone: a press leads to the details, which are out of sight below; arrow keys stay in the list
    var byKey = keys, d = l.closest('.rj-browse') && l.closest('.rj-browse').querySelector('.rj-browse-details');
    if (!byKey && d) requestAnimationFrame(function () {
      if (d.getBoundingClientRect().top < l.getBoundingClientRect().bottom - 1) return;
      var h = d.querySelector('h1, h2, h3, h4') || d; h.tabIndex = -1; h.focus({ preventScroll: true }); d.scrollIntoView({ block: 'start' });
    });
  });
  document.addEventListener('keydown', function (/** @type {any} */ e) {
    var row = e.target.closest && e.target.closest(ROW), l = row && row.closest('[data-rj-browse]'); if (!l || e.altKey || e.ctrlKey || e.metaKey) return;
    var r = rows(l), i = r.indexOf(row), n = r[{ ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: r.length - 1 }[/** @type {'Home'} */ (e.key)]];
    if (!/^(ArrowDown|ArrowUp|Home|End)$/.test(e.key)) return;
    e.preventDefault(); if (!n || n === row) return;
    n.focus(); keys = true; n.click(); keys = false;
  });
  var wait = false;
  new MutationObserver(function (/** @type {any} */ m) {
    // only changes in or around a list or its control matter, not every clock and counter on the page
    var near = '[data-rj-browse], [data-rj-density-for]';
    if (!m.some(function (/** @type {any} */ r) { return r.target.closest && r.target.closest(near) || Array.prototype.some.call(r.addedNodes, function (/** @type {any} */ n) { return n.nodeType === 1 && (n.matches(near) || n.querySelector(near)); }); })) return;
    if (!wait) { wait = true; queueMicrotask(function () { setUp(); wait = false; }); }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'style', 'aria-current'] });
  setUp();
})();
