/**
 * Tips: a general-purpose module, with none of 5CAM's own rules in it. Explain a word where it stands: a tip that
 * opens on hover or focus, can be kept open, can hold another tip, and never closes the menu around it.
 */
(function () {
  var OPEN = 300, CLOSE = 250, open = /** @type {any[]} */ ([]), timer = /** @type {any} */ (0), quiet = false, seq = 0, over = /** @type {any} */ (null);
  var press = matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'; // the word for what is being used now
  var byId = function (/** @type {any} */ id) { return /** @type {any} */ (id ? document.getElementById(id) : null); };
  var wordAt = function (/** @type {any} */ n) {
    var w = n && n.closest && n.closest('button[popovertarget]'), t = w && byId(w.getAttribute('popovertarget'));
    return t && t.classList.contains('rj-tip') ? w : null;
  };
  var tipOf = function (/** @type {any} */ w) { return byId(w.getAttribute('popovertarget')); };
  var outer = function (/** @type {any} */ t) { return t.parentElement && t.parentElement.closest('.rj-tip'); };
  var root = function (/** @type {any} */ t) { for (var p; (p = outer(t)); t = p); return t; };
  var pinned = function (/** @type {any} */ t) { return t.hasAttribute('data-rj-pinned'); };
  var wordOf = function (/** @type {any} */ t) { var o = open.find(function (/** @type {any} */ o) { return o.tip === t; }); return o && o.word; };
  function say(/** @type {any} */ t) {
    t.querySelector(':scope > .rj-tip-pin > :last-child').textContent = pinned(t) ? 'Pinned. ' + press + ' to close' : press + ' to keep open';
  }
  function using(/** @type {any} */ word) { if (word !== press) { press = word; live(); open.forEach(function (/** @type {any} */ o) { say(o.tip); }); } }
  // the word may have a description of its own: the tip's id is added to it and taken out again
  function describe(/** @type {any} */ w, /** @type {any} */ id, /** @type {any} */ on) { var a = (w.getAttribute('aria-describedby') || '').split(/\s+/).filter(function (/** @type {any} */ x) { return x && x !== id; }); if (on) a.push(id); if (a.length) w.setAttribute('aria-describedby', a.join(' ')); else w.removeAttribute('aria-describedby'); w.toggleAttribute('data-rj-open', on); }
  function shut(/** @type {any} */ o) { o.tip.removeAttribute('data-rj-pinned'); o.tip.style.positionArea = o.tip.style.marginTop = ''; describe(o.word, o.tip.id, false); if (o.tip.matches(':popover-open')) o.tip.hidePopover(); }
  // the app has redrawn the tip or its word: a tip with no word left closes, or nothing could close it
  function live() { open = open.filter(function (/** @type {any} */ o) { if (o.tip.isConnected && o.word.isConnected) return true; shut(o); return false; }); }
  function close(/** @type {any} */ t) {
    open.filter(function (/** @type {any} */ o) { return t.contains(o.tip); }).reverse().forEach(function (/** @type {any} */ o) {
      open.splice(open.indexOf(o), 1); shut(o);
    });
  }
  // Tips that nobody pinned and nobody is using. An open tip is in use while the pointer is in its tree, or the focus is in it or on its word.
  function settle(/** @type {any} */ at) {
    live();
    var f = /** @type {any} */ (document.activeElement);
    open.slice().forEach(function (/** @type {any} */ o) {
      var r = root(o.tip), has = function (/** @type {any} */ n) { return n && (r.contains(n) || (open.some(function (/** @type {any} */ q) { return q.tip === r && q.word.contains(n); }))); };
      if (!pinned(o.tip) && !has(at) && !(o.tip.contains(f) || (o.word === f && f.matches(':focus-visible')))) close(o.tip);
    });
  }
  function show(/** @type {any} */ w) {
    live();
    var t = tipOf(w), p = outer(t);
    if (open.some(function (/** @type {any} */ o) { return o.tip === t; })) {
      // back on the outer word: the tips inside its tip are done with, unless kept or in use
      open.slice().forEach(function (/** @type {any} */ o) { if (o.tip !== t && t.contains(o.tip) && !pinned(o.tip) && !o.tip.contains(document.activeElement)) close(o.tip); });
      return t;
    }
    open.slice().forEach(function (/** @type {any} */ o) { if (!pinned(o.tip) && !o.tip.contains(t)) close(o.tip); });
    if (t.popover !== 'manual') t.popover = 'manual'; // "auto" would close an open menu
    if (!t.querySelector(':scope > .rj-tip-pin')) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'rj-tip-pin';
      b.innerHTML = '<span class="rj-icon rj-i-pin" aria-hidden="true"></span><span></span>'; t.append(b);
    }
    // an inner tip sits against the whole outer tip, not its word, so it covers none of it
    if (p) { p.rjAnchor = p.rjAnchor || '--rj-tip-' + (++seq); p.style.anchorName = t.style.positionAnchor = p.rjAnchor; }
    t.showPopover({ source: w }); describe(w, t.id, true); open.push({ tip: t, word: w }); say(t);
    if (!p) place(t, w);
    return t;
  }
  // a new tip never covers one that is kept open: try the other sides
  function place(/** @type {any} */ t, /** @type {any} */ w) {
    var hit = function () { var a = t.getBoundingClientRect(); return open.some(function (/** @type {any} */ o) { if (!pinned(o.tip) || o.tip === t) return false; var c = o.tip.getBoundingClientRect(); return a.left < c.right && a.right > c.left && a.top < c.bottom && a.bottom > c.top; }); };
    var out = function () { var a = t.getBoundingClientRect(); return a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight; };
    if (!hit()) return;
    var sides = ['top span-right', 'top span-left', 'right span-bottom', 'left span-bottom', 'bottom span-right', 'bottom span-left'];
    for (var i = 0; i < sides.length; i++) { t.style.positionArea = sides[i]; if (!hit() && !out()) return; }
    // no side is free: sit just below the kept ones
    t.style.positionArea = 'bottom span-right';
    var low = Math.max.apply(null, open.filter(function (/** @type {any} */ o) { return pinned(o.tip) && o.tip !== t; }).map(function (/** @type {any} */ o) { return o.tip.getBoundingClientRect().bottom; }));
    t.style.marginTop = low - w.getBoundingClientRect().bottom + 4 + 'px';
    if (out()) t.style.positionArea = t.style.marginTop = '';
  }
  function pin(/** @type {any} */ t) { for (; t; t = outer(t)) { t.setAttribute('data-rj-pinned', ''); say(t); } }
  function back(/** @type {any} */ w) { quiet = true; w.focus({ preventScroll: true }); quiet = false; }

  document.addEventListener('pointerdown', function (/** @type {any} */ e) { using(e.pointerType === 'touch' ? 'Tap' : 'Click'); }, true);
  document.addEventListener('keydown', function (/** @type {any} */ e) { if (/^(Tab|Arrow|Home|End)/.test(e.key)) using('Press Enter'); }, true);
  document.addEventListener('pointerover', function (/** @type {any} */ e) {
    if (e.pointerType === 'touch') { over = null; return; }
    over = e.target;
    clearTimeout(timer); var w = wordAt(e.target); if (w) using('Click');
    timer = setTimeout(function () { if (w && w.isConnected) show(w); else settle(e.target); }, w ? OPEN : CLOSE);
  });
  document.addEventListener('focusin', function (/** @type {any} */ e) {
    if (quiet) return;
    var w = wordAt(e.target); if (w && w.matches(':focus-visible')) show(w); else settle(over);
  });
  document.addEventListener('click', function (/** @type {any} */ e) {
    clearTimeout(timer);
    live(); var w = wordAt(e.target), line = e.target.closest && e.target.closest('.rj-tip-pin'), t;
    if (w) { e.preventDefault(); t = tipOf(w); if (pinned(t)) close(t); else pin(show(w)); return; }
    if (line) { t = line.parentElement; if (pinned(t)) { w = wordOf(t); close(t); if (w) back(w); } else pin(t); return; }
    if (!open.some(function (/** @type {any} */ o) { return o.tip.contains(e.target); })) open.slice().forEach(function (/** @type {any} */ o) { close(o.tip); });
  }, true);
  // Escape closes one tip and nothing else: not the dialog or the menu around it
  document.addEventListener('keydown', function (/** @type {any} */ e) {
    live(); if (e.key !== 'Escape' || !open.length) return;
    // a dialog the app opened over the page comes first: the tip behind it is out of reach
    var top = document.activeElement && document.activeElement.closest('dialog:modal') || Array.from(document.querySelectorAll('dialog:modal')).pop(), mineToo = open.filter(function (/** @type {any} */ o) { return !top || top.contains(o.tip); });
    if (!mineToo.length) return;
    e.preventDefault(); e.stopPropagation(); clearTimeout(timer);
    var o = mineToo[mineToo.length - 1], f = document.activeElement, mine = o.tip.contains(f);
    close(o.tip); if (mine) back(o.word);
  }, true);
})();
