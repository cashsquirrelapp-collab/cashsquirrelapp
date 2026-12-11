// Shown by index.html before the app's code arrives: a signed-in user's refresh (or the installed app) opens on the
// logo instead of a blank page. Phones since 2026-10-22; computers and iPads since 2026-11-11 (owner: "ในคอมไม่เห็นขึ้นเลย"),
// replacing their grey skeleton. It sits outside #root, so React mounting does not remove it; the app removes it once
// the page under it is ready (frontend/src/app/splash.ts). A separate file because the CSP allows no
// inline scripts. Only reads non-personal flags the app keeps in localStorage.
(function () {
  try {
    var path = location.pathname;
    var dark = localStorage.getItem('cashflow_dark_mode') === 'true';
    var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
    var signedIn = localStorage.getItem('cashflow_signed_in') === '1';
    // The logo was on screen moments ago in this tab (LINE's page before the app, or the app before LINE's page,
    // liff-add.js and src/app/splash.ts keep the time): carry on from where it is, never its entrance a second time
    // (owner, 2026-11-14: "เด้งหน้าโหลดประมาณ 3 หน้า ... เอาหน้าเดียวไปเลย"). Opened from LINE, it shows for anyone.
    var last = 0;
    try { last = Number(sessionStorage.getItem('krarok:splash')) || 0; } catch (e) { /* none */ }
    var recent = last > 0 && Date.now() - last < 20000;
    if (!window.KrarokSplash) return; // splash-logo.js did not load: blank until the app loads
    if ((signedIn || standalone || recent) && !/^\/(login|recover|privacy|line-start|connect-sheets)/.test(path)) showSplash(dark, recent);
  } catch (e) { /* storage blocked: blank until the app loads */ }

  function showSplash(dark, settled) {
    var el = document.createElement('div');
    el.id = 'app-splash';
    el.className = 'splash' + (dark ? ' dark' : '') + (settled ? ' is-settled' : '');
    if (settled) el.setAttribute('data-settled', '1');
    // Seen once in this page: any later wait shows it as it ends (src/app/splash.ts); the next page in this tab too.
    document.documentElement.setAttribute('data-splash-seen', '1');
    try { sessionStorage.setItem('krarok:splash', String(Date.now())); } catch (e) { /* none */ }
    el.setAttribute('role', 'status');
    el.setAttribute('aria-label', 'กำลังเปิด Krarok');
    el.setAttribute('data-shown-at', String(Date.now()));
    // The logo's pieces and its movement are shared with the app and LINE's page (splash-logo.js, splash-logo.css).
    el.innerHTML = window.KrarokSplash.markup();
    document.body.appendChild(el);
    window.KrarokSplash.play(el);
    // Never cover the app for long, even if its code fails to start.
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 15000);
  }
})();
