// The opening logo's pieces and its one movement (owner, 2026-12-11, picked from five: "ขอแบบ 2"): dots gather into the
// mark, the mark shrinks into the o of Krar●k, the letters slide out on both sides. The styles are in splash-logo.css.
// Used by boot-skeleton.js and src/app/splash.ts (the app) and liff-add.js (LINE's page), so every page shows the same
// logo. A separate file because the CSP allows no inline scripts. Only transform and opacity move.
(function () {
  // The logo mark on a 1000 × 1000 box, the same drawing as src/components/brand/logoMark.ts.
  var MARK = 'M462.2891 71.133 C634.9705 58.7986 816.0986 143.1701 886.4971 307.4335 C897.3079 332.6583 907.1436 358.7126 912.5548 385.7689 C920.9325 427.6565 923.5996 472.9793 918.867 515.5722 C905.5484 635.4416 835.3596 739.1615 746.659 816.7746 C668.3074 885.3322 565.9157 929.422 461.1561 929.422 C418.5151 929.422 358.5401 922.7653 350.4509 870.185 C349.3618 863.1059 350.0229 855.8166 351.422 848.8208 C361.2645 799.6082 414.5101 798.9129 453.8728 791.0405 C474.4152 786.932 494.9066 778.0173 512.9479 767.5722 C591.6984 721.9798 619.9668 620.2117 584.9711 538.5549 C565.5644 493.2728 518.8689 458.1077 474.2659 440.474 C407.4458 414.0567 327.7454 408.613 262.0809 441.4451 C228.6948 458.1383 197.2659 488.8157 205.4336 529.6531 C212.2983 563.9768 251.1019 578.0934 280.6937 585.4912 C296.1002 589.3431 311.9956 590.6752 327.792 591.8034 C338.9737 592.6021 350.4064 591.9653 361.6185 591.9653 C414.9505 591.9653 497.7971 591.2465 514.4045 657.6764 C516.8075 667.2878 518.5276 675.9879 518.1272 685.9999 C517.8095 693.9399 515.3149 701.5834 512.6243 708.9827 C494.0358 760.101 438.9823 761.9075 393.1792 761.9075 C375.1886 761.9075 353.6752 764.9772 336.6936 757.6995 C312.0255 747.1274 308.624 709.7501 329.7342 693.607 C341.905 684.2998 356.6295 684.2197 371.3295 684.2197 C386.7051 684.2197 402.081 684.2197 417.4566 684.2197 C429.6845 684.2197 446.2587 685.7037 455.977 676.6128 C473.0076 660.6807 453.9532 640.108 438.1733 634.37 C419.1027 627.4352 398.5829 628.3815 378.6127 628.3815 C357.4386 628.3815 336.6086 627.4621 315.4913 625.9538 C288.8679 624.0521 262.3965 620.1388 236.8324 612.3584 C167.6326 591.2977 109.5945 536.6032 88.4163 467.0173 C82.513 447.621 80 427.7057 80 407.4566 C80 276.3183 181.9107 173.2064 292.8325 117.7457 C316.3862 105.9688 340.4711 96.2803 365.6648 88.6128 C396.8589 79.1189 429.8085 73.453 462.2891 71.133 Z';
  var BIG = 96;           // px, the mark before it shrinks; the o is a third of it (splash-logo.css)
  var SHRINK_AT = 950;    // ms after the logo appears: the dots have become the mark
  var SHRINK_MS = 620;
  var FONT_WAIT = 1400;   // the word is measured in its own typeface, or in the fallback after this long

  function mark(cls) {
    return '<svg class="' + cls + '" viewBox="0 0 1000 1000"><path fill="#E65F2B" fill-rule="evenodd" d="' + MARK + '"/></svg>';
  }

  /** The logo's pieces, for the inside of a `.splash` element (before any caption). */
  function markup() {
    return '<div class="splash-stage" aria-hidden="true"><div class="splash-name">'
      + '<span class="splash-big"><span class="splash-dots"></span>' + mark('splash-mark') + '</span>'
      + '<span class="splash-clip"><span class="splash-l">Krar</span></span>'
      + '<span class="splash-slot">' + mark('splash-o') + '</span>'
      + '<span class="splash-clip is-end"><span class="splash-r">k</span></span>'
      + '</div><div class="splash-bar"><i></i></div></div>';
  }

  // Dots on a grid inside the mark, each flying in from its own place (the same places every time).
  function addDots(host) {
    var ctx = document.createElement('canvas').getContext('2d');
    if (!ctx || typeof Path2D === 'undefined') return;
    var path = new Path2D(MARK);
    var N = 17, pitch = BIG / N, size = 4.2, seed = 11;
    var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    var frag = document.createDocumentFragment();
    for (var r = 0; r < N; r++) for (var q = 0; q < N; q++) {
      if (!ctx.isPointInPath(path, (q + 0.5) * 1000 / N, (r + 0.5) * 1000 / N, 'evenodd')) continue;
      var a = rnd() * Math.PI * 2, d = BIG * 0.9 * (0.45 + rnd() * 0.9);
      var dot = document.createElement('i');
      dot.style.left = (q * pitch + (pitch - size) / 2).toFixed(2) + 'px';
      dot.style.top = (r * pitch + (pitch - size) / 2).toFixed(2) + 'px';
      dot.style.width = dot.style.height = size + 'px';
      dot.style.setProperty('--dx', (Math.cos(a) * d).toFixed(1) + 'px');
      dot.style.setProperty('--dy', (Math.sin(a) * d).toFixed(1) + 'px');
      dot.style.setProperty('--d', (0.04 + rnd() * 0.3).toFixed(3) + 's');
      frag.appendChild(dot);
    }
    host.appendChild(frag);
  }

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /**
   * Plays the entrance on a `.splash` element holding markup(). A settled logo (on screen moments ago) and reduced motion
   * show the word at once. Safe to call again: it plays once per element.
   */
  function play(el) {
    if (!el || el.getAttribute('data-played')) return;
    el.setAttribute('data-played', '1');
    if (el.classList.contains('is-settled') || reducedMotion()) { el.classList.add('is-word'); return; }
    var dots = el.querySelector('.splash-dots');
    if (dots) addDots(dots);
    var shownAt = Date.now();
    var fontIn = false, started = false;
    var shrink = function () {
      if (started || !el.isConnected) return;
      started = true;
      var big = el.querySelector('.splash-big'), slot = el.querySelector('.splash-slot'), row = el.querySelector('.splash-name');
      if (big && slot && row && big.animate) {
        var r = row.getBoundingClientRect(), s = slot.getBoundingClientRect();
        var dx = s.left + s.width / 2 - (r.left + r.width / 2), dy = s.top + s.height / 2 - (r.top + r.height / 2);
        big.animate([
          { transform: 'translateY(-32px) scale(1)' },
          { transform: 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + (1 / 3).toFixed(4) + ')' }
        ], { duration: SHRINK_MS, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' });
      }
      el.classList.add('is-word');
    };
    var when = function () {
      if (!fontIn) return;
      setTimeout(shrink, Math.max(0, SHRINK_AT - (Date.now() - shownAt)));
      // Then it rests as it ends, so a page that hides and shows it again (LINE's page) never replays part of it.
      setTimeout(function () { el.classList.add('is-done'); }, Math.max(0, SHRINK_AT - (Date.now() - shownAt)) + 1300);
    };
    var font = function () { if (!fontIn) { fontIn = true; when(); } };
    if (document.fonts && document.fonts.load) document.fonts.load('700 48px Prompt', 'Krarok').then(font, font);
    setTimeout(font, FONT_WAIT);
  }

  window.KrarokSplash = { markup: markup, play: play };

  // LINE's page (liff-add.html) loads this file right after its empty `.splash[data-splash-mount]`: it is filled and played
  // here, dark when the app is dark, and carried on as it ends when it was on screen moments ago in this tab (the app
  // before this page); the time is kept for the app after it (boot-skeleton.js, src/app/splash.ts).
  var host = document.querySelector('.splash[data-splash-mount]');
  if (host && !host.querySelector('.splash-stage')) {
    try { if (localStorage.getItem('cashflow_dark_mode') === 'true') host.classList.add('dark'); } catch (error) { /* light */ }
    try {
      var last = Number(sessionStorage.getItem('krarok:splash')) || 0;
      if (last && Date.now() - last < 20000) host.classList.add('is-settled');
      sessionStorage.setItem('krarok:splash', String(Date.now()));
    } catch (error) { /* it plays as usual */ }
    host.insertAdjacentHTML('afterbegin', markup());
    play(host);
  }
})();
