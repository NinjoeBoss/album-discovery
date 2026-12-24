var AVATARS = {};
var FACES = {};
var COLORS = { Brennan: '#dbe8fa', Jonathan: '#e6ddf6', William: '#fae3d1', Luke: '#d8f0e3', Nathan: '#fadfec' };
var FALLBACK = ['#e3f2fd', '#fff3e0', '#e8f5e9', '#fce4ec', '#ede7f6', '#e0f7fa'];
var COLORS_DARK = { Brennan: '#2a3b57', Jonathan: '#3b3159', William: '#523a28', Luke: '#22463a', Nathan: '#55293f' };
var FALLBACK_DARK = ['#22384f', '#4d3a22', '#24432c', '#4f2737', '#362d55', '#1f4448'];
var D = null, ranked = [], seasonRanks = {}, seasonSel = null, seasonPicked = false, view = 'home';
var rateState = { member: null, row: null, score: 7, fav: '', least: '', comment: '' };
var addState = { query: '', results: null, searching: false, picked: null, changeRow: null, flash: null };
var shareState = { open: false, query: '', results: null, searching: false, picked: null, changeRow: null, flash: null };

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function jsq(s) { return esc(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'"); }
function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
/* A member's color. pastel=true always gives the light version (used for glows and confetti). */
function color(name, pastel) {
  var dark = isDark() && !pastel, set = dark ? COLORS_DARK : COLORS, fb = dark ? FALLBACK_DARK : FALLBACK;
  if (set[name]) return set[name]; var i = D ? D.members.indexOf(name) : -1; return fb[(i < 0 ? 0 : i) % fb.length];
}
function stars(v) { if (v == null) return ''; var h = Math.round(v); return '★'.repeat(Math.floor(h / 2)) + (h % 2 ? '½' : ''); }
function fmt(v) { return v == null ? '' : v.toFixed(2); }
function num(v) { return v == null ? '' : String(Math.round(v * 100) / 100); }
function fmtDate(s, long) { if (!s) return ''; var p = s.split('-'); var d = new Date(+p[0], +p[1] - 1, +p[2]); return d.toLocaleDateString('en-US', long ? { weekday: 'long', month: 'long', day: 'numeric' } : { month: 'short', day: 'numeric' }); }
/* Loading placeholders (gray shapes that sweep) and the shared "couldn't load" card. */
function skChat() {
  return '<div class="skchat" aria-busy="true" aria-label="Loading the chat"><div class="sk b"></div><div class="sk b short"></div>' +
    '<div class="sk b me"></div><div class="sk b"></div><div class="sk b me short"></div></div>';
}
function skGifs() { var h = ''; for (var i = 0; i < 9; i++) h += '<div class="sk"></div>'; return h; }
function skWho(n) { var h = '<div class="skwho" aria-busy="true" aria-label="Loading the club">'; for (var i = 0; i < (n || 5); i++) h += '<div class="sk"></div>'; return h + '</div>'; }
var OOPS_ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5"/><path d="M12 16.5v.01"/><circle cx="12" cy="12" r="9"/></svg>';
/* title: what failed; e: the error (or its text); retry: code for the Try again button (optional). */
function oops(title, e, retry) {
  return '<div class="oops" role="alert"><div class="ico">' + OOPS_ICO + '</div><div class="t1">' + esc(title) + '</div>' +
    '<div class="t2 muted">' + esc(errText(e)) + '</div>' +
    (retry ? '<button class="btn primary" onclick="' + retry + '">Try again</button>' : '') + '</div>';
}
/* An error's text for people: always ends in a full stop and a "Try again", never two of them. */
function errText(e, lead) {
  var t = String(e && e.message || e || '').trim() || 'Something went wrong.';
  if (!/[.!?]$/.test(t)) t += '.';
  if (lead) t = lead + ' ' + t.charAt(0).toLowerCase() + t.slice(1);
  return /try again/i.test(t) ? t : t + ' Try again.';
}
/* Apple covers come at 600px. Small spots (thumbs are 72px at most, so 216 real pixels on a 3x phone) ask Apple
   for a 240px copy: about a tenth of the bytes. One small size for everything, so each cover downloads once.
   Covers from anywhere else are left as they are. */
var THUMB_PX = 240;
function artAt(url, px) {
  if (!url || !/mzstatic\.com\//.test(url)) return url;
  return url.replace(/\/\d+x\d+([a-z-]*)\.(jpg|jpeg|png|webp)$/i, '/' + px + 'x' + px + '$1.$2');
}
function img(a, cls) {
  if (!a.cover) return '<div class="' + cls + '"></div>';
  var src = cls === 'thumb' ? artAt(a.cover, THUMB_PX) : a.cover;
  return '<img class="' + cls + '" src="' + esc(src) + '" alt=""' + (cls === 'thumb' ? ' decoding="async"' : '') + '>';
}
/* A member's club photo, or their initial on their color if there's no photo. */
function face(name, cls) {
  var url = AVATARS[name];
  var bg = 'background:' + color(name);
  if (!url) return '<span class="' + cls + '" style="' + bg + '">' + esc(name.charAt(0)) + '</span>';
  return '<span class="' + cls + '" style="' + bg + '"><img src="' + esc(url) + '" alt="" onerror="this.parentNode.textContent=\'' + jsq(name.charAt(0)) + '\'"></span>';
}
function toast(text) {
  var t = document.createElement('div'); t.className = 'toast'; t.textContent = text;
  document.body.appendChild(t); setTimeout(function () { t.remove(); }, 3500);
}
function canRemove(a) {
  return a && !a.shared && rateState.member && a.count === 0 && a.date && a.date >= D.today && (a.pickedBy === rateState.member || (D.me && D.me.admin));
}
function chip(name) { return '<span class="chip" style="background:' + color(name) + '">' + face(name, 'tiny') + esc(name) + '</span>'; }
/* Rank inside the album's own season (each season has its own medals). */
/* Ranks and medals only start once a board has at least MIN_RANKED rated albums (one album alone isn't "#1"). */
var MIN_RANKED = 2;
function isRanking(list) { return list.length >= MIN_RANKED; }
function rankOf(a) { var list = seasonRanks[a.season] || []; var i = list.indexOf(a); return i < 0 || !isRanking(list) ? null : i + 1; }
function medalClass(a) { var r = rankOf(a); return r && r <= 3 ? 'm' + r : ''; }
function storeGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function storeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function isQuiet(s) { return !s || s === 'No agreement yet'; }

/* ---------- light / dark mode ---------- */

function themePref() { var t = storeGet('ad.theme'); return t === 'light' || t === 'dark' ? t : 'auto'; }
function systemDark() { return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches); }
function applyTheme(animate) {
  var t = themePref(), dark = t === 'dark' || (t === 'auto' && systemDark()), root = document.documentElement;
  if (root.getAttribute('data-theme') === (dark ? 'dark' : 'light')) return;
  if (animate && !calm()) { root.classList.add('theming'); setTimeout(function () { root.classList.remove('theming'); }, 350); }
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  themeMeta();
  // redraw what's on screen so member colors switch too
  if (!D || !storeGet('ad.session')) { if (typeof signState !== 'undefined' && document.querySelector('.signin .who, .signin .codebox')) renderSignIn(); return; }
  var av = document.getElementById('avatar'); if (rateState.member) av.style.background = color(rateState.member);
  if (view) show(view);
  var sc = document.getElementById('scrim');
  if (sc.classList.contains('on') && document.querySelector('#modal .phead, #modal .shead')) { var y = sc.scrollTop; if (memberOpen) openMember(memberOpen); else if (document.querySelector('#modal .shead')) openSettings(); else openProfile(); sc.scrollTop = y; }
}
function setTheme(t) { storeSet('ad.theme', t); applyTheme(true); refreshThemeSeg(); }
function themeSeg() {
  var t = themePref();
  return '<div class="seg" id="themeSeg">' + [['auto', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']].map(function (o) {
    return '<button data-t="' + o[0] + '" class="' + (t === o[0] ? 'on' : '') + '" onclick="setTheme(\'' + o[0] + '\')">' + o[1] + '</button>';
  }).join('') + '</div>';
}
function refreshThemeSeg() {
  var t = themePref();
  Array.prototype.forEach.call(document.querySelectorAll('#themeSeg button'), function (b) { b.classList.toggle('on', b.dataset.t === t); });
}
if (window.matchMedia) {
  var mq = matchMedia('(prefers-color-scheme: dark)'), onSys = function () { if (themePref() === 'auto') applyTheme(true); };
  if (mq.addEventListener) mq.addEventListener('change', onSys); else if (mq.addListener) mq.addListener(onSys);
}

/* ---------- album colors ----------
 * Each member can color the app from an album cover, saved to their account (me.theme):
 *   week:  follow this week's club pick, so the look changes every Thursday
 *   album: an album they chose themselves; when set it overrides the weekly pick
 * Only the club purples change (accent, header bar, page tint). Member colors, medals, gold stars and the
 * score scale keep their meaning. Every color is nudged until text on it passes WCAG AA contrast, so pale or
 * muddy covers still read well. The finished CSS is kept on this phone so the next launch draws it at once. */
function rgbHsl(c) {
  var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0;
  if (mx !== mn) {
    var d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6;
  }
  return [h, s, l];
}
function hslRgb(h, s, l) {
  var f = function (p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  if (!s) return [l * 255, l * 255, l * 255].map(Math.round);
  var q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  return [f(p, q, h + 1 / 3), f(p, q, h), f(p, q, h - 1 / 3)].map(function (x) { return Math.round(x * 255); });
}
function relLum(c) { return c.map(function (v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }).reduce(function (t, v, i) { return t + v * [.2126, .7152, .0722][i]; }, 0); }
function contrast(a, b) { var x = relLum(a), y = relLum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
/* Steps the lightness (dir -1 darker, +1 lighter) from L until the color reaches the contrast target against bg. */
function fitL(h, s, L, dir, bg, target) {
  var c = hslRgb(h, s, L);
  while (contrast(c, bg) < target && L > .02 && L < .98) { L += dir * .015; c = hslRgb(h, s, L); }
  return c;
}
function hex(c) { return '#' + c.map(function (v) { return ('0' + Math.max(0, Math.min(255, v)).toString(16)).slice(-2); }).join(''); }
function buildAlbumTheme(rgb) {
  var hs = rgbHsl(rgb.split(' ').map(Number)), h = hs[0], s = hs[1] < .1 ? .05 : hs[1]; // nearly gray covers stay a calm gray
  var S = function (cap) { return Math.min(s, cap); }, W = [255, 255, 255], C = function (c, a) { return 'rgba(' + c.join(',') + ',' + a + ')'; };
  // light mode
  var bar = hslRgb(h, S(.5), .12), canvas = hslRgb(h, S(.32), .935), deep2 = fitL(h, S(.55), .3, -1, W, 8);
  var L = {
    '--ink': hex(hslRgb(h, S(.3), .13)), '--plum': hex(deep2), '--plum2': hex(fitL(h, S(.8), .48, -1, W, 4.8)),
    '--canvas': hex(canvas), '--band': hex(hslRgb(h, S(.32), .965)), '--line': hex(hslRgb(h, S(.25), .86)),
    '--muted': hex(fitL(h, S(.15), .4, -1, canvas, 4.8)), '--bar': hex(bar), '--plum-text': hex(deep2),
    '--plum2-bg': hex(fitL(h, S(.7), .46, -1, W, 4.6)), '--shadow': C(bar, .14), '--scrim': C(bar, .6), '--lift': C(bar, .26),
    '--deep': hex(bar), '--deep2': hex(deep2), '--hglow': hslRgb(h, S(.6), .5).join(' ')
  };
  // dark mode
  var card = hslRgb(h, S(.25), .13), dbar = hslRgb(h, S(.4), .085);
  var Dk = {
    '--ink': hex(hslRgb(h, S(.25), .93)), '--plum': hex(fitL(h, S(.5), .36, -1, W, 4.8)), '--plum2': hex(fitL(h, S(.75), .7, 1, card, 5)),
    '--canvas': hex(hslRgb(h, S(.3), .065)), '--card': hex(card), '--band': hex(hslRgb(h, S(.25), .17)), '--line': hex(hslRgb(h, S(.22), .24)),
    '--muted': hex(fitL(h, S(.18), .66, 1, card, 5)), '--bar': hex(dbar), '--plum-text': hex(fitL(h, S(.6), .82, 1, card, 9)),
    '--plum2-bg': hex(fitL(h, S(.6), .44, -1, W, 4.6)), '--shadow': 'rgba(0,0,0,.45)', '--scrim': C(hslRgb(h, S(.3), .04), .7)
  };
  var css = function (o) { return Object.keys(o).map(function (k) { return k + ':' + o[k]; }).join(';'); };
  return { css: 'html.albumtheme{' + css(L) + '}html.albumtheme[data-theme="dark"]{' + css(Dk) + '}', bar: [hex(bar), hex(dbar)], accent: L['--plum2'] };
}

var themePending; // a choice not yet confirmed by the server (a load already on its way can't undo it)
var themeMsg = '';
function themeConf() { return (D && D.me && D.me.theme) || null; }
/* The album the colors come from right now, and why: 'own' or 'week'. */
function themeSource() {
  var t = themeConf(); if (!t) return null;
  if (t.album && t.album.cover) return { a: t.album, why: 'own' };
  if (t.week) { var w = thisWeek(); if (w && w.cover) return { a: w, why: 'week' }; }
  return null;
}
function themeCached() { try { return JSON.parse(storeGet('ad.albumTheme') || 'null'); } catch (e) { return null; } }
var themeSeq = 0;
function applyAlbumTheme() {
  var src = themeSource(), seq = ++themeSeq;
  if (!src) { setThemeCss(null); return; }
  var have = themeCached();
  if (have && have.cover === src.a.cover && have.v === 1) { setThemeCss(have); return; }
  coverRgb(src.a.cover, function (rgb) {
    if (seq !== themeSeq) return; // changed again meanwhile
    if (!rgb) { themeMsg = 'Couldn\'t read the colors of that cover, so the usual purple is showing.'; setThemeCss(null); refreshThemeNote(); return; }
    var t = buildAlbumTheme(rgb); t.cover = src.a.cover; t.v = 1;
    storeSet('ad.albumTheme', JSON.stringify(t));
    setThemeCss(t); refreshThemeNote();
  });
}
function setThemeCss(t) {
  var root = document.documentElement, el = document.getElementById('albumTheme'), css = t ? t.css : '';
  if (!(el ? el.textContent === css : !t)) {
    if (!calm()) { root.classList.add('theming'); setTimeout(function () { root.classList.remove('theming'); }, 350); }
    if (!t) { if (el) el.remove(); storeDel('ad.albumTheme'); }
    else { if (!el) { el = document.createElement('style'); el.id = 'albumTheme'; document.head.appendChild(el); } el.textContent = css; }
  }
  root.classList.toggle('albumtheme', !!t && !xmasOn()); // resting while the Christmas look is on
  themeMeta();
}
/* The phone's status bar color follows the header bar. */
function themeMeta() {
  var dark = document.documentElement.getAttribute('data-theme') === 'dark', t = document.documentElement.classList.contains('albumtheme') && themeCached();
  var meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.setAttribute('content', xmasOn() ? AD_XMAS_BAR[dark ? 1 : 0] : t ? t.bar[dark ? 1 : 0] : dark ? '#181524' : '#1e1b2e');
}

/* ---------- Christmas look ----------
 * On between the two AD_XMAS dates (index.html, which also sets html.xmas before the page draws), unless this phone
 * turned it off. While it's on, album colors rest and come back by themselves afterwards. */
function xmasOn() { return document.documentElement.classList.contains('xmas'); }
function applyXmas() {
  var root = document.documentElement, on = adXmas();
  if (on === xmasOn()) return;
  if (!calm()) { root.classList.add('theming'); setTimeout(function () { root.classList.remove('theming'); }, 350); }
  root.classList.toggle('xmas', on);
  if (D) applyAlbumTheme(); else themeMeta();
}
function toggleXmas() {
  if (xmasOn()) storeSet('ad.xmas', 'off'); else storeDel('ad.xmas');
  applyXmas();
  var el = document.getElementById('xmasBox'); if (el) el.outerHTML = xmasBox();
  refreshThemeNote();
}
function xmasBox() {
  if (!adXmasDay()) return '';
  var on = xmasOn();
  return '<div class="mt12 pushlist" id="xmasBox"><button class="pushrow" role="switch" aria-checked="' + on + '" onclick="toggleXmas()">' +
    '<span><b>Christmas look</b><small>Lights, snow and holiday colors through ' + esc(fmtDate(AD_XMAS[1])) + '</small></span><i class="tgl' + (on ? ' on' : '') + '"></i></button></div>';
}
// The app can stay open past the last day: check again whenever it comes back to the front.
document.addEventListener('visibilitychange', function () { if (!document.hidden) applyXmas(); });
/* A few seconds of snow over the whole screen, the first time the app opens each day. Taps go straight through it. */
function flurry() {
  if (!xmasOn() || calm() || storeGet('ad.snowDay') === localToday()) return;
  storeSet('ad.snowDay', localToday());
  var W = window.innerWidth, H = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1), LAST = 7500;
  var c = document.createElement('canvas'); c.className = 'confetti'; c.width = W * dpr; c.height = H * dpr;
  var x = c.getContext('2d'); x.scale(dpr, dpr); document.body.appendChild(c);
  var P = [];
  for (var i = 0; i < 80; i++) {
    var near = Math.random(); // nearer flakes are bigger and fall faster
    P.push({ x: Math.random() * W, y: -10 - Math.random() * H, r: 1.4 + near * 2.4, v: 70 + near * 90, sway: 8 + Math.random() * 18, p: Math.random() * 6.28 });
  }
  x.fillStyle = isDark() ? '#ffffff' : '#a9cbdc'; // white on dark, icy blue on white cards
  var t0 = null, tl = null;
  requestAnimationFrame(function f(t) {
    if (t0 === null) t0 = tl = t;
    var e = t - t0, dt = Math.min(.05, (t - tl) / 1000); tl = t;
    x.clearRect(0, 0, W, H);
    x.globalAlpha = .85 * Math.min(1, Math.max(0, (LAST - e) / 1500));
    P.forEach(function (p) {
      p.y += p.v * dt; if (p.y > H + 10) p.y = -10;
      x.beginPath(); x.arc(p.x + Math.sin(e / 900 + p.p) * p.sway, p.y, p.r, 0, 6.28); x.fill();
    });
    if (e < LAST) requestAnimationFrame(f); else c.remove();
  });
}
/* Saves right away on screen, then to the account. Goes back if the server says no. */
function saveAlbumTheme(next) {
  if (!D || !D.me) return;
  var before = D.me.theme || null;
  themePending = next; themeMsg = '';
  D.me.theme = next; storeSet('ad.data', JSON.stringify(D));
  applyAlbumTheme(); refreshProfileTheme();
  api('setAlbumTheme', [next || { week: false, album: null }]).then(function (saved) {
    if (themePending === next) { themePending = undefined; D.me.theme = saved; storeSet('ad.data', JSON.stringify(D)); }
  }, function (e) {
    if (themePending !== next) return;
    themePending = undefined;
    D.me.theme = before; storeSet('ad.data', JSON.stringify(D));
    applyAlbumTheme(); themeMsg = 'Couldn\'t save: ' + errText(e); refreshProfileTheme();
  });
}
function themeWeekToggle() {
  var t = themeConf() || { week: false, album: null }, next = { week: !t.week, album: t.album || null };
  saveAlbumTheme(next.week || next.album ? next : null);
}
function themeClear() {
  var t = themeConf() || {};
  saveAlbumTheme(t.week ? { week: true, album: null } : null);
}
function themeNowText() {
  var src = themeSource(), t = themeConf() || {};
  if (themeMsg) return themeMsg;
  if (xmasOn()) return 'The Christmas look is on through ' + fmtDate(AD_XMAS[1]) + (themeSource() ? ', so your album colors are resting until then. Turn it off above to see them now.' : '.');
  if (!src) return t.week ? 'This week\'s pick has no cover yet, so the usual purple is showing.' : 'Showing the club\'s usual purple.';
  return 'Showing the colors of ' + src.a.album + (src.why === 'week' ? ', this week\'s pick.' : '.');
}
function albumThemeBox() {
  var t = themeConf() || {}, own = t.album;
  var h = '<div class="pushlist"><button class="pushrow" role="switch" aria-checked="' + !!t.week + '" onclick="themeWeekToggle()">' +
    '<span><b>Match this week\'s pick</b><small>' + (own ? 'On hold while your own album below is set' : 'Colors change every Thursday with the new album') + '</small></span>' +
    '<i class="tgl' + (t.week ? ' on' : '') + '"></i></button></div>';
  if (own) h += '<div class="mt12 next themeown">' + img(own, 'thumb') + '<div><div class="eyebrow">Your own album</div><div class="t1">' + esc(own.album) + '</div>' +
    '<div class="t2">' + esc(own.artist) + '</div></div><div class="vstack"><button class="btn ghost" onclick="openThemePick()">Change</button>' +
    '<button class="btn ghost" onclick="themeClear()">Clear</button></div></div>';
  else h += '<div class="mt12"><button class="btn ghost" onclick="openThemePick()">Pick your own album</button><div class="mt8 t2">Any album you like. It overrides this week\'s pick until you clear it.</div></div>';
  return '<div id="themeBox">' + h + '<div class="mt8 t2" id="themeNote">' + esc(themeNowText()) + '</div></div>';
}
function refreshThemeNote() { var el = document.getElementById('themeNote'); if (el) el.textContent = themeNowText(); }
function refreshProfileTheme() { var el = document.getElementById('themeBox'); if (el) el.outerHTML = albumThemeBox(); }

/* Picking your own album: search Apple's catalog (same search as Add Album), or one tap on this week's pick or your Top 4. */
var themePick = { query: '', results: null, busy: false, err: '' };
function openThemePick() {
  if (!rateState.member) return;
  memberOpen = null;
  var P = themePick, me = rateState.member, quick = [], seen = {};
  var add = function (a) { var k = favKey(a.album, a.artist); if (a.cover && !seen[k]) { seen[k] = 1; quick.push(a); } };
  var w = thisWeek(); if (w) add(w);
  favsOf(me).forEach(add);
  var h = '<button class="close" onclick="closeAlbum()" aria-label="Close">×</button><div class="pr40"><div class="eyebrow">Appearance</div>' +
    '<h2 class="mt4 mb8">Album colors</h2><div class="t2">Pick any album and the app takes its colors from the cover. It overrides this week\'s pick until you clear it.</div></div>';
  if (quick.length) h += '<div class="mt16 section-title ml0">Quick picks</div><div class="results">' + quick.map(function (a, i) {
    return '<button class="res" onclick="themeChooseQuick(' + i + ')">' + img(a, 'cover') + '<div class="info"><div class="t1">' + esc(a.album) + '</div><div class="t2">' + esc(a.artist) + '</div>' +
      '<span class="tag">' + (a === w ? 'This week\'s pick' : 'In your Top 4') + '</span></div></button>';
  }).join('') + '</div>';
  P.quick = quick;
  h += '<div class="mt16 section-title ml0">Search</div><form class="searchrow" onsubmit="themeSearch();return false">' +
    '<input type="search" id="themeQ" placeholder="Album or artist" value="' + esc(P.query) + '" autocomplete="off">' +
    '<button class="btn primary"' + (P.busy ? ' disabled' : '') + '>' + (P.busy ? 'Searching…' : 'Search') + '</button></form>';
  if (P.err) h += '<div class="msg err">' + esc(P.err) + '</div>';
  if (P.results) h += P.results.length ? '<div class="results">' + P.results.map(function (r, i) {
    return '<button class="res" onclick="themeChooseResult(' + i + ')"' + (r.cover ? '' : ' disabled') + '>' + img(r, 'cover') + '<div class="info"><div class="t1">' + esc(r.album) + '</div>' +
      '<div class="t2">' + esc(r.artist) + (r.year ? ' · ' + esc(r.year) : '') + '</div>' + (r.cover ? '' : '<span class="tag">No cover</span>') + '</div></button>';
  }).join('') + '</div>' : '<div class="note">Nothing found. Try fewer words.</div>';
  h += '<div class="mt16 actions"><button class="btn ghost" onclick="themePickDone()">Back</button></div>';
  var sc = document.getElementById('scrim'), was = sc.classList.contains('on'), y = sc.scrollTop;
  document.getElementById('modal').innerHTML = h;
  openScrim();
  if (was) sc.scrollTop = y;
}
function themePickDone() { themePick = { query: '', results: null, busy: false, err: '' }; openSettings(); }
function themeSearch() {
  var q = ((document.getElementById('themeQ') || {}).value || '').trim();
  themePick.query = q; themePick.err = '';
  if (q.length < 2) { themePick.err = 'Type at least two letters.'; openThemePick(); return; }
  themePick.busy = true; openThemePick();
  api('searchAlbums', [q]).then(function (list) {
    themePick.busy = false; themePick.results = list || [];
    if (document.getElementById('themeQ')) openThemePick();
  }, function (e) {
    themePick.busy = false; themePick.err = errText(e);
    if (document.getElementById('themeQ')) openThemePick();
  });
}
function themeChoose(a) {
  var t = themeConf() || {};
  saveAlbumTheme({ week: !!t.week, album: { album: a.album, artist: a.artist || '', year: String(a.year || ''), cover: a.cover } });
  themePickDone();
}
function themeChooseQuick(i) { var a = themePick.quick && themePick.quick[i]; if (a) themeChoose(a); }
function themeChooseResult(i) { var a = themePick.results && themePick.results[i]; if (a && a.cover) themeChoose(a); }

/* ---------- preferred streaming platform ---------- */

/* Each member picks Spotify or Apple Music under their profile (saved on this phone).
   Album names, artist names and songs then open there. Before they pick, the first tap asks. */
var PLATFORMS = { spotify: 'Spotify', apple: 'Apple Music' };
function platformPref() {
  var p = storeGet('ad.platform');
  if (!PLATFORMS[p]) p = D && D.me && D.me.platform;
  return PLATFORMS[p] ? p : '';
}
/* Saves the choice on this phone AND to the member's account on the server, so it sticks
   even if iOS drops the phone copy, and follows them to other devices. */
function savePlatform(p) {
  storeSet('ad.platform', p);
  storeSet('ad.platformSync', '1'); // cleared once the server has it
  if (D && D.me) { D.me.platform = p; storeSet('ad.data', JSON.stringify(D)); }
  if (!storeGet('ad.session')) return;
  platformStatus = 'saving';
  api('setPlatform', [p]).then(function () {
    // The flag stays until a later load confirms the account has it (a load that was
    // already on its way could still carry the old choice).
    if (storeGet('ad.platform') === p) platformStatus = 'saved';
    refreshPlatformNote();
  }, function (e) {
    platformStatus = 'Couldn\'t save to your account: ' + ((e && e.message) || e) + ' It\'s kept on this phone and will try again.';
    refreshPlatformNote();
  });
}
var platformStatus = '';
function refreshPlatformNote() {
  var el = document.getElementById('platNote');
  if (el) el.textContent = platformNote();
}
function platformNote() {
  var p = platformPref();
  if (!p) return 'Not picked yet. Choose where album names, artist names and songs should open.';
  if (platformStatus === 'saving') return 'Saving ' + PLATFORMS[p] + ' to your account…';
  if (platformStatus === 'saved') return 'Saved to your account: ' + PLATFORMS[p] + '.';
  if (platformStatus) return platformStatus;
  return 'Album names, artist names and songs open in ' + PLATFORMS[p] + '.';
}
/* On each data load: the account's choice wins, unless this phone has a change the server hasn't got yet. */
function syncPlatform(data) {
  var me = data.me || {}, local = storeGet('ad.platform');
  if (!me.name) return;
  var pending = storeGet('ad.platformSync');
  if (pending && PLATFORMS[local] && me.platform === local) {
    storeDel('ad.platformSync'); // the account has it now
  } else if (PLATFORMS[local] && (pending || !PLATFORMS[me.platform])) {
    me.platform = local; // this phone's newer choice wins over a load that started before it was saved
    if (!pending || platformStatus !== 'saving') savePlatform(local);
  } else if (PLATFORMS[me.platform]) {
    storeSet('ad.platform', me.platform);
  }
}
function albumUrl(a, p) { return p === 'apple' ? a.apple : a.spotify; }
function artistUrl(a, p) {
  var u = p === 'apple' ? a.appleArtist : a.spotifyArtist;
  if (u) return u;
  var q = encodeURIComponent(a.artist || '');
  return p === 'apple' ? 'https://music.apple.com/us/search?term=' + q : 'https://open.spotify.com/search/' + q + '/artists';
}
/* Album name that opens the album on the member's platform (stops the tap from also opening the popup). */
function albumLink(a, cls) {
  if (!a.album) return '';
  var p = platformPref(), c = 'alblink' + (cls ? ' ' + cls : '');
  if (!p) return '<a class="' + c + '" href="#" onclick="event.stopPropagation();askPlatform(\'album\',' + a.row + ');return false" title="Listen">' + esc(a.album) + '</a>';
  var u = albumUrl(a, p);
  if (!u) return esc(a.album);
  return '<a class="' + c + '" href="' + esc(u) + '" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="' + esc('Listen on ' + PLATFORMS[p]) + '">' + esc(a.album) + '</a>';
}
/* Artist name that opens the artist's page (stops the tap from also opening the album popup). */
function artistLink(a, cls) {
  if (!a.artist) return '';
  var p = platformPref(), c = 'artlink' + (cls ? ' ' + cls : '');
  if (!p) return '<a class="' + c + '" href="#" onclick="event.stopPropagation();askPlatform(\'artist\',' + a.row + ');return false">' + esc(a.artist) + '</a>';
  return '<a class="' + c + '" href="' + esc(artistUrl(a, p)) + '" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="' + esc(a.artist + ' on ' + PLATFORMS[p]) + '">' + esc(a.artist) + '</a>';
}
var askFor = null;
function askPlatform(kind, row, song) {
  var fromAlbum = document.getElementById('scrim').classList.contains('on') && !!document.querySelector('#modal .mhead');
  askFor = { kind: kind, row: row, song: song, back: fromAlbum };
  document.getElementById('modal').innerHTML = '<button class="close" onclick="closeAlbum()" aria-label="Close">×</button>' +
    '<div class="pr40"><div class="eyebrow">Listen on</div><h2 class="mt4 mb8">Where do you listen?</h2>' +
    '<div class="t2">Pick once and every album name, artist name and song opens there. You can change it anytime under your profile.</div></div>' +
    '<div class="pickplat"><button class="btn spotify" onclick="choosePlatform(\'spotify\')">Spotify</button>' +
    '<button class="btn apple" onclick="choosePlatform(\'apple\')">Apple Music</button></div>';
  openScrim();
}
function choosePlatform(p) {
  var f = askFor, a = f && albumByRow(f.row);
  askFor = null;
  savePlatform(p);
  if (a && f.kind === 'song') openSong(a, f.song, p);
  else if (a) window.open(f.kind === 'artist' ? artistUrl(a, p) : albumUrl(a, p), '_blank', 'noopener');
  if (view) show(view);
  if (a && f.back) openAlbum(a.row); else closeAlbum();
}
/* ---------- songs that play on tap ---------- */

/* Direct song links, looked up by the server once and remembered on this phone
   (ad.songLinks2, keyed "platform|row|album|song"; was ad.songLinks until the Nov 12, 2026 explicit version fix, which drops the old store). Until one is known, a tap searches for the song. */
var songMemo = null, songLoading = {};
function songMemoGet() {
  if (!songMemo) { storeDel('ad.songLinks'); try { songMemo = JSON.parse(storeGet('ad.songLinks2') || '{}') || {}; } catch (e) { songMemo = {}; } }
  return songMemo;
}
function songKey(p, a, song) { return p + '|' + a.row + '|' + a.album + '|' + song; }
/* "Song Name (2 votes)" from the server's group picks -> "Song Name" */
function songName(s) { return String(s || '').replace(/\s*\(\d+ votes?\)\s*$/i, '').trim(); }
function songSearchUrl(a, song, p) {
  var q = encodeURIComponent(song + ' ' + (a.artist || ''));
  return p === 'apple' ? 'https://music.apple.com/us/search?term=' + q : 'https://open.spotify.com/search/' + q;
}
function songUrl(a, song, p) { return songMemoGet()[songKey(p, a, song)] || ''; }
/* A song title that plays the song. label = what to show (defaults to the song). */
function songLink(a, song, label) {
  song = songName(song);
  if (!song) return esc(label || '');
  var p = platformPref(), text = '<span class="play ' + (p || 'none') + '" aria-hidden="true"></span>' + esc(label || song);
  var data = ' data-row="' + a.row + '" data-song="' + esc(song) + '"';
  if (!p) return '<a class="songlink" href="#"' + data + ' onclick="event.stopPropagation();askPlatform(\'song\',' + a.row + ',this.dataset.song);return false">' + text + '</a>';
  var u = songUrl(a, song, p);
  return '<a class="songlink" href="' + esc(u || songSearchUrl(a, song, p)) + '"' + data + (u ? ' data-ok="1"' : '') +
    ' target="_blank" rel="noopener" title="' + esc('Play on ' + PLATFORMS[p]) + '" onclick="return songTap(event, this)">' + text + '</a>';
}
/* Every song shown in an album's popup: group picks plus each member's favorite and least favorite. */
function albumSongs(a) {
  var list = [songName(a.groupLeast), songName(a.groupFav)];
  D.members.forEach(function (m) { list.push(a.least[m], a.fav[m]); });
  return list.filter(function (x, i) { return x && !isQuiet(x) && list.indexOf(x) === i; });
}
/* Asks the server for the songs this phone doesn't have links for yet, then fixes up the links on screen. */
function loadSongLinks(a, p, songs) {
  p = p || platformPref();
  if (!a || !p || !storeGet('ad.session')) return Promise.resolve();
  var memo = songMemoGet();
  var need = (songs || albumSongs(a)).filter(function (x) { return !memo[songKey(p, a, x)]; });
  if (!need.length) return Promise.resolve();
  var lk = p + '|' + a.row + '|' + need.join('\n');
  if (songLoading[lk]) return songLoading[lk];
  songLoading[lk] = api('songLinks', [a.row, p, need]).then(function (res) {
    Object.keys(res || {}).forEach(function (song) {
      // Search links aren't saved, so a later tap can try again once the song turns up.
      if (/\/search/.test(res[song])) return;
      memo[songKey(p, a, song)] = res[song];
    });
    storeSet('ad.songLinks2', JSON.stringify(memo));
    Array.prototype.forEach.call(document.querySelectorAll('a.songlink[data-row="' + a.row + '"]'), function (el) {
      var u = memo[songKey(p, a, el.dataset.song)];
      if (u) { el.href = u; el.dataset.ok = '1'; }
    });
  }).catch(function () { /* the search link stays */ }).then(function () { delete songLoading[lk]; });
  return songLoading[lk];
}
/* Tap on a song. Known link: let it open normally (so Spotify / Apple Music can take over).
   Not known yet: open a tab right away (phones block tabs opened later), then point it at the song. */
function songTap(ev, el) {
  ev.stopPropagation();
  if (el.dataset.ok) return true;
  var a = albumByRow(Number(el.dataset.row));
  if (!a) return true;
  ev.preventDefault();
  openSong(a, el.dataset.song, platformPref());
  return false;
}
function openSong(a, song, p) {
  var known = songUrl(a, song, p);
  if (known) { window.open(known, '_blank', 'noopener'); return; }
  var w = null;
  try { w = window.open('', '_blank'); } catch (e) {}
  if (w) { try { w.document.title = 'Finding ' + song + '…'; w.document.body.style.cssText = 'font:16px -apple-system,BlinkMacSystemFont,Roboto,system-ui,sans-serif;padding:24px;color:#6C5C9D'; w.document.body.textContent = 'Finding ' + song + ' on ' + PLATFORMS[p] + '…'; } catch (e) {} }
  else toast('Finding ' + song + '…');
  loadSongLinks(a, p, [song]).then(function () {
    var u = songUrl(a, song, p) || songSearchUrl(a, song, p);
    if (w && !w.closed) { try { w.location.replace(u); return; } catch (e) { try { w.close(); } catch (e2) {} } }
    window.open(u, '_blank', 'noopener');
  });
}

function platformSeg() {
  var p = platformPref();
  return '<div class="seg" id="platSeg">' + [['spotify', 'Spotify'], ['apple', 'Apple Music']].map(function (o) {
    return '<button class="' + (p === o[0] ? 'on' : '') + '" onclick="setPlatform(\'' + o[0] + '\')">' + o[1] + '</button>';
  }).join('') + '</div><div class="mt8 t2" id="platNote">' + esc(platformNote()) + '</div>';
}
function setPlatform(p) {
  savePlatform(p);
  if (view) show(view);
  var sc = document.getElementById('scrim'), y = sc.scrollTop;
  openSettings(); sc.scrollTop = y;
}

/* ---------- phone notifications ---------- */

/* Web Push: works in the home screen app on iPhone (iOS 16.4+), on Android and in desktop browsers.
   Each phone turns it on once (the phone asks permission). Which kinds come is saved to the member's
   account on the server, so the switches are the same on every phone they use. */
var PUSH_KINDS = [
  ['chat', 'Club chat', 'New messages'],
  ['picks', 'New albums', 'Picks, shares and New Album Thursday'],
  ['ratings', 'Ratings', 'When someone rates (scores stay hidden until everyone is in)'],
  ['reminders', 'Reminders', 'Tuesday nudge to rate, your turn to pick, and nudges from the club']
];
var pushState = { sub: null, checked: false, busy: false, msg: '' };
function pushSupported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && location.protocol === 'https:'; }
function pushReg() { return navigator.serviceWorker.ready; }
function pushPrefsNow() { return (D && D.me && D.me.push) || { chat: true, picks: true, ratings: true, reminders: true }; }
function pushRedraw() { var box = document.getElementById('pushBox'); if (box) box.innerHTML = pushBox(); }
function pushCheck() {
  if (!pushSupported()) return;
  pushReg().then(function (reg) { return reg.pushManager.getSubscription(); })
    .then(function (sub) { pushState.sub = sub; }, function () {})
    .then(function () { pushState.checked = true; pushRedraw(); });
}
function pushBox() {
  var note = function (t) { return '<div class="t2">' + t + '</div>'; };
  if (AD_IOS && !adStandalone()) return note('On iPhone, notifications only work in the home screen app. Add Club Music to your home screen, open it from there, and turn them on here.');
  if (!pushSupported()) return note('This browser can\'t show notifications.');
  if (Notification.permission === 'denied') return note(AD_IOS ? 'Notifications are blocked. Turn them on in Settings › Notifications › Club Music, then come back here.' : 'Notifications are blocked for this site. Allow them in your browser\'s site settings, then come back here.');
  if (!pushState.checked) return note('Checking…');
  var msg = pushState.msg ? '<div class="t2 pushmsg">' + esc(pushState.msg) + '</div>' : '';
  if (!pushState.sub) return '<div class="mb12 t2">Get notified on this phone about chat messages, new picks, ratings and reminders. You choose which.</div>' +
    '<button class="btn primary"' + (pushState.busy ? ' disabled' : '') + ' onclick="pushOn()">' + (pushState.busy ? 'Turning on…' : 'Turn on notifications') + '</button>' + msg;
  var p = pushPrefsNow();
  return '<div class="pushlist">' + PUSH_KINDS.map(function (k) {
    return '<button class="pushrow" role="switch" aria-checked="' + !!p[k[0]] + '" onclick="pushToggle(\'' + k[0] + '\')"><span><b>' + k[1] + '</b><small>' + k[2] + '</small></span>' +
      '<i class="tgl' + (p[k[0]] ? ' on' : '') + '"></i></button>';
  }).join('') + '</div>' +
    '<div class="pushfoot"><button class="linkish" onclick="pushTest()">Send a test</button><button class="linkish" onclick="pushOff()">Turn off on this phone</button></div>' + msg;
}
function pushKeyBytes(b64) {
  var t = b64.replace(/-/g, '+').replace(/_/g, '/'), s = atob(t + '==='.slice((t.length + 3) % 4)), out = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
function pushSubscribe(reg) {
  return api('pushKey').then(function (key) {
    var opts = { userVisibleOnly: true, applicationServerKey: pushKeyBytes(key) };
    return reg.pushManager.subscribe(opts).catch(function () {
      // An old subscription made with another key blocks a new one: drop it and try again.
      return reg.pushManager.getSubscription().then(function (old) { return old && old.unsubscribe(); }).then(function () { return reg.pushManager.subscribe(opts); });
    });
  }).then(function (sub) {
    return api('pushSubscribe', [sub.toJSON()]).then(function () { storeSet('ad.pushSync', String(Date.now())); return sub; });
  });
}
function pushOn() {
  if (pushState.busy) return;
  pushState.busy = true; pushState.msg = ''; pushRedraw();
  // Asked straight from the tap: iPhone only shows the permission question then.
  Promise.resolve(Notification.requestPermission()).then(function (perm) {
    if (perm !== 'granted') throw new Error(perm === 'denied' ? '' : 'Notifications weren\'t allowed. Tap the button to try again.');
    return pushReg();
  }).then(pushSubscribe).then(function (sub) {
    pushState.sub = sub; pushState.busy = false; pushState.msg = 'Notifications are on for this phone.'; pushRedraw();
  }, function (e) { pushState.busy = false; pushState.msg = e.message; pushRedraw(); });
}
function pushToggle(k) {
  var p = pushPrefsNow(), ch = {}, v = !p[k];
  ch[k] = v;
  if (D && D.me) { D.me.push = Object.assign({}, p, ch); storeSet('ad.data', JSON.stringify(D)); }
  pushState.msg = ''; pushRedraw();
  api('pushPrefs', [ch]).then(function (prefs) {
    if (D && D.me) { D.me.push = prefs; storeSet('ad.data', JSON.stringify(D)); }
    pushRedraw();
  }, function (e) {
    if (D && D.me && D.me.push) D.me.push[k] = !v;
    pushState.msg = e.message; pushRedraw();
  });
}
function pushTest() {
  pushState.msg = 'Sending…'; pushRedraw();
  api('pushTest').then(function () { pushState.msg = 'Sent. It should show up in a few seconds (check Notification Center if the app is open).'; pushRedraw(); },
    function (e) { pushState.msg = e.message; pushRedraw(); });
}
function pushOff() {
  var sub = pushState.sub; if (!sub) return;
  api('pushUnsubscribe', [sub.endpoint]).catch(function () {});
  Promise.resolve(sub.unsubscribe()).catch(function () {}).then(function () {
    pushState.sub = null; pushState.msg = 'Notifications are off for this phone.'; storeDel('ad.pushSync'); pushRedraw();
  });
}
/* Once a day, remind the server of this phone's subscription (phones sometimes renew it). */
function pushSync() {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  if (Date.now() - Number(storeGet('ad.pushSync') || 0) < 864e5) return;
  pushReg().then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) {
    if (sub) return api('pushSubscribe', [sub.toJSON()]).then(function () { storeSet('ad.pushSync', String(Date.now())); });
  }).catch(function () {});
}
/* Signing out: this phone stops getting the old member's notifications (the server drops them too). */
function pushDropLocal() {
  storeDel('ad.pushSync'); pushState.sub = null; pushState.checked = false; pushState.msg = '';
  if (!pushSupported()) return;
  navigator.serviceWorker.getRegistration().then(function (reg) { return reg && reg.pushManager.getSubscription(); })
    .then(function (sub) { return sub && sub.unsubscribe(); }).catch(function () {});
}

/* Tapping a notification opens the app at ?go=chat, ?go=album&row=12, ?go=rate&row=12 or ?go=add
   (or, if the app is already open, the service worker passes the same address along). */
function parseGo(u) { var m = /[?&]go=([a-z]+)(?:&row=(\d+))?/.exec(u || ''); return m ? { go: m[1], row: m[2] ? Number(m[2]) : 0 } : null; }
var pendingGo = parseGo(location.search);
if (pendingGo) {
  try { history.replaceState(history.state, '', location.pathname + location.search.replace(/[?&](go|row)=[^&]*/g, '').replace(/^&/, '?') + location.hash); } catch (e) {}
}
function runPendingGo() {
  var g = pendingGo;
  if (!g || !D || !storeGet('ad.session')) return;
  if (g.go === 'album' || g.go === 'rate') {
    if (!albumByRow(g.row)) return;            // not in this copy yet: try again after the refresh
    if (g.go === 'rate') { closeAlbum(); goRate(g.row); } else openAlbum(g.row);
  } else if (g.go === 'chat' || g.go === 'add') { closeAlbum(); show(g.go); }
  pendingGo = null;
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) {
  var d = e.data || {};
  if (d.type === 'chat') { liveNudge(); return; }
  if (d.type === 'update') { updateNote(); return; }
  if (d.type === 'data') { // a rating, pick or reminder notification arrived: the numbers on this phone are behind
    if (document.hidden || !D || !storeGet('ad.session')) dataStale = true; else refresh(false);
    return;
  }
  if (d.type !== 'go') return;
  pendingGo = parseGo(d.url);
  runPendingGo();
  if (D && storeGet('ad.session')) refresh(false);
});
// A "new version" note the service worker sent while this page was still loading can be dropped, so ask for it.
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ type: 'ask' });

/* ---------- seasons ---------- */

function seasonNames() { return (D.seasons || []).map(function (s) { return s.name; }); }
function seasonObj(name) { return (D.seasons || []).filter(function (s) { return s.name === name; })[0] || null; }
function isAll() { return seasonSel === 'all'; }
function seasonLabel() { return isAll() ? 'All seasons' : seasonSel; }
/* Albums in the season picked with the season switch. */
function sAlbums() { return isAll() ? D.albums : D.albums.filter(function (a) { return a.season === seasonSel; }); }
function prevSeason(name) { var n = seasonNames(), i = n.indexOf(name); return i > 0 ? n[i - 1] : null; }
/* "Jul 16 to Nov 5" or "Nov 12 onward". A season ends the Thursday before the next one starts. */
function seasonRange(name) {
  var n = seasonNames(), i = n.indexOf(name), s = seasonObj(name);
  if (!s) return '';
  var next = n[i + 1] ? seasonObj(n[i + 1]) : null;
  if (!next) return fmtDate(s.start) + ' onward';
  var p = next.start.split('-'), end = new Date(+p[0], +p[1] - 1, +p[2] - 7);
  var endYmd = end.getFullYear() + '-' + ('0' + (end.getMonth() + 1)).slice(-2) + '-' + ('0' + end.getDate()).slice(-2);
  return fmtDate(s.start) + ' to ' + fmtDate(endYmd);
}
function rankList(list) {
  return list.filter(function (a) { return a.avg != null && !veiled(a); }).sort(function (x, y) {
    return (y.avg - x.avg) || (y.count - x.count) || (x.row - y.row);
  });
}
function buildRanks() {
  seasonRanks = {};
  seasonNames().forEach(function (n) { seasonRanks[n] = rankList(D.albums.filter(function (a) { return a.season === n; })); });
  ranked = isAll() ? rankList(D.albums) : (seasonRanks[seasonSel] || []);
}
function renderSeasonSelect() {
  var sel = document.getElementById('season');
  if (!sel) return; // the header dropdown was removed Nov 19; the season switch lives on each page now
  var h = '';
  seasonNames().slice().reverse().forEach(function (n) {
    h += '<option value="' + esc(n) + '"' + (n === seasonSel ? ' selected' : '') + '>' + esc(n) + (n === D.currentSeason ? ' (now)' : '') + '</option>';
  });
  h += '<option value="all"' + (isAll() ? ' selected' : '') + '>All seasons</option>';
  sel.innerHTML = h;
}
function pickSeason(v) {
  var app = document.getElementById('app');
  var order = seasonNames().concat('all'), dir = order.indexOf(v) < order.indexOf(seasonSel) ? -1 : 1;
  function swap() { seasonSel = v; seasonPicked = true; buildRanks(); renderSeasonSelect(); show(view); }
  clearTimeout(SEASON_FX.timer);
  if (calm() || v === seasonSel || !app.querySelector('.sswap')) { swap(); return; }
  /* 1. In the page as it is: the pill starts gliding to the new choice, and the old season's content slides away
        (opposite to the way you're heading). */
  var GLIDE = 340, OUT = 150, t0 = performance.now();
  segGlide(app, v, null, GLIDE);
  app.style.setProperty('--sdir', dir);
  var olds = Array.prototype.slice.call(app.querySelectorAll('.sswap'));
  var heights = olds.map(function (el) { return el.getBoundingClientRect().height; });
  olds.forEach(function (el) { el.classList.remove('s-in', 'tween'); el.style.height = ''; el.classList.add('s-out'); });
  SEASON_FX.timer = setTimeout(function () {
    // where each pill is right now, mid glide, so the redrawn one carries on from the same spot
    var from = Array.prototype.map.call(app.querySelectorAll('.seg-pill'), function (p) { return p.getBoundingClientRect(); });
    swap();
    /* 2. The new season: the pill finishes its glide, the area grows or shrinks to its new size, and the
          content slides in from the side you tapped toward, one item after another. */
    segGlide(app, v, from, Math.max(160, GLIDE - (performance.now() - t0)));
    Array.prototype.forEach.call(app.querySelectorAll('.sswap'), function (el, k) {
      seasonIn(el);
      var to = el.getBoundingClientRect().height, h0 = heights[k];
      if (h0 == null || Math.abs(to - h0) < 2) return;
      el.style.height = h0 + 'px'; el.classList.add('tween');
      void el.offsetHeight;
      el.style.height = to + 'px';
      setTimeout(function () { el.classList.remove('tween'); el.style.height = ''; }, 420);
    });
  }, OUT);
}
var SEASON_FX = { timer: 0 };
/* Slide the new season's content in: list rows and album cards one by one, other blocks as a whole. Numbers count up. */
function seasonIn(el) {
  el.classList.add('s-in');
  var rows = el.querySelectorAll('.board li, .grid .gcard, .mgrid > .card'); // a bar chart card moves whole; its bars grow
  var parts = Array.prototype.filter.call(el.children, function (c) {
    for (var i = 0; i < rows.length; i++) if (c.contains(rows[i]) && c !== rows[i]) return false; // its rows move instead
    return true;
  }).concat(Array.prototype.filter.call(rows, function (r) {
    for (var i = 0; i < rows.length; i++) if (r !== rows[i] && r.contains(rows[i])) return false;
    return true;
  }));
  parts.sort(function (a, b) { return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1; });
  parts.forEach(function (p, i) { p.style.setProperty('--i', Math.min(i, 12)); p.classList.add('s-in-item'); });
  // .bars rows also drive the bar grow delay
  Array.prototype.forEach.call(el.querySelectorAll('.bars .row'), function (r, i) { r.style.setProperty('--i', Math.min(i, 12)); });
  runCounts(el);
  setTimeout(function () {
    if (!el.isConnected) return;
    el.classList.remove('s-in');
    parts.forEach(function (p) { p.classList.remove('s-in-item'); });
  }, 1100);
}
/* Season buttons: a plum pill glides to the chosen one. from: where the pills are now (rects), or null to start
   at the current choice. Once it lands, the pill goes away and the button's own color takes over (looks the same). */
function segGlide(root, v, from, ms) {
  Array.prototype.forEach.call(root.querySelectorAll('.seg'), function (seg, k) {
    var target = seg.querySelector('button[data-s="' + (window.CSS && CSS.escape ? CSS.escape(v) : v) + '"]'); if (!target) return;
    var cur = seg.querySelector('button.on') || target;
    var box = seg.getBoundingClientRect(), b = seg.clientLeft, bt = seg.clientTop;
    var pill = seg.querySelector('.seg-pill');
    if (!pill) { pill = document.createElement('span'); pill.className = 'seg-pill'; seg.insertBefore(pill, seg.firstChild); }
    var place = function (r) { pill.style.width = r.width + 'px'; pill.style.height = r.height + 'px'; pill.style.transform = 'translate(' + (r.left - box.left - b) + 'px,' + (r.top - box.top - bt) + 'px)'; };
    pill.style.transition = 'none';
    place(from && from[k] ? from[k] : cur.getBoundingClientRect());
    seg.classList.add('pilled');
    Array.prototype.forEach.call(seg.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === target); });
    void pill.offsetWidth;
    var ease = 'cubic-bezier(.3,1.25,.4,1)'; // a touch of overshoot so it settles
    pill.style.transition = 'transform ' + ms + 'ms ' + ease + ', width ' + ms + 'ms ' + ease + ', height ' + ms + 'ms ' + ease;
    place(target.getBoundingClientRect());
    clearTimeout(seg._pt);
    seg._pt = setTimeout(function () { pill.remove(); seg.classList.remove('pilled'); }, ms + 40);
  });
}
/* Season 1 / Season 2 / All buttons. One choice for the whole app (Home leaderboard, Albums, Stats). */
function seasonSeg(cls) {
  var h = '<div class="seg' + (cls ? ' ' + cls : '') + '">';
  seasonNames().forEach(function (n) {
    h += '<button data-s="' + esc(n) + '" class="' + (n === seasonSel ? 'on' : '') + '" onclick="pickSeason(\'' + jsq(n) + '\')">' + esc(n) + (n === D.currentSeason ? '<span class="now">Now</span>' : '') + '</button>';
  });
  return h + '<button data-s="all" class="' + (isAll() ? 'on' : '') + '" onclick="pickSeason(\'all\')">All</button></div>';
}
/* Top of Albums and Stats: which season you're looking at, and the switch. */
function seasonBar(extra) {
  return '<div class="sbar"><div class="sswap"><div class="t1">' + esc(seasonLabel()) + '</div>' +
    '<div class="t2">' + (isAll() ? D.albums.length + ' albums across ' + seasonNames().length + ' seasons' : esc(seasonRange(seasonSel)) + ' · ' + sAlbums().length + (sAlbums().length === 1 ? ' album' : ' albums')) +
    (extra ? ' · ' + extra : '') + '</div></div>' + seasonSeg() + '</div>';
}
/* Shown when the chosen season has nothing yet. */
function emptySeason(name) {
  var s = seasonObj(name), first = D.slots.filter(function (x) { return x.season === name; })[0];
  return '<div class="card empty-season"><div class="t1">Nothing picked for ' + esc(name) + ' yet</div>' +
    '<div class="t2">' + (s && s.start > D.today ? 'It kicks off ' + esc(fmtDate(s.start, true)) + '. ' : '') +
    (first && first.turn ? first.turn + ' is up first.' : '') + '</div></div>';
}

function prep(data) {
  D = data;
  syncPlatform(data);
  storeSet('ad.data', JSON.stringify(data));
  D.slots = D.slots || [];
  D.shared = D.shared || [];
  if (!D.seasons || !D.seasons.length) D.seasons = [{ name: D.season || 'Season 1', start: '', count: D.albums.length }];
  D.albums.forEach(function (a) { if (!a.season) a.season = D.seasons[D.seasons.length - 1].name; });
  // A saved copy can be from last week: never let "today" go backwards from the phone's own date.
  if (!D.today || localToday() > D.today) D.today = localToday();
  D.currentSeason = seasonOfDate(D.today) || D.currentSeason || D.seasons[D.seasons.length - 1].name;
  // The app always opens on the active season. A season picked in the dropdown sticks until the app is closed.
  if (!seasonPicked || (!isAll() && seasonNames().indexOf(seasonSel) < 0)) seasonSel = D.currentSeason;
  D.me = D.me || { email: '', name: '' };
  if (themePending !== undefined) D.me.theme = themePending; // this phone's newer choice wins over a load that started before it
  if (formatPending && D.me.name) { D.formats = D.formats || {}; D.formats[D.me.name] = formatPending; }
  rateState.member = D.members.indexOf(D.me.name) >= 0 ? D.me.name : null;
  buildRanks();
  renderSeasonSelect();
  var av = document.getElementById('avatar');
  av.style.display = 'flex';
  document.getElementById('cog').style.display = 'flex';
  document.getElementById('mega').style.display = 'flex'; newsDot();
  av.className = 'avatar' + (rateState.member ? '' : ' guest');
  av.style.background = rateState.member ? color(rateState.member) : '';
  var pic = rateState.member && AVATARS[rateState.member];
  if (pic) av.innerHTML = '<img src="' + esc(pic) + '" alt="" onerror="this.parentNode.textContent=\'' + jsq(rateState.member.charAt(0)) + '\'">';
  else av.textContent = rateState.member ? rateState.member.charAt(0) : '?';
  av.title = rateState.member ? rateState.member + ' · ' + D.me.email : 'Not signed in as a member';
  applyAlbumTheme();
}

/* Shown on Rate and Add Album when this Google account isn't one of the members. */
function notMember() {
  return '<div class="card"><div class="eyebrow">Not on the club list</div><h2 class="mt8 mb8">Who\'s this?</h2>' +
    '<div class="muted">' + (D.me.email ? 'You\'re signed in to Google as <b>' + esc(D.me.email) + '</b>, which isn\'t linked to a member.'
      : 'The site couldn\'t tell which Google account you\'re using.') +
    ' Sign out from your profile and sign in again, or ask Jonathan to check the member list.</div></div>';
}

function thisWeek() {
  var past = D.albums.filter(function (a) { return a.date && a.date <= D.today; });
  if (!past.length) return D.albums[D.albums.length - 1] || null;
  return past.reduce(function (best, a) { return a.date > best.date ? a : best; });
}

/* Albums already lined up for a future Thursday, soonest first. */
function upcoming() {
  return D.albums.filter(function (a) { return a.date && a.date > D.today; }).sort(function (x, y) { return x.date < y.date ? -1 : 1; });
}
/* This member's next open Thursday in the rotation. */
function slotFor(m) {
  return D.slots.filter(function (s) { return s.turn === m; })[0] || null;
}
/* This member's own pick that's lined up and still unrated (can be changed). */
function myPending(m) {
  return D.albums.filter(function (a) { return a.pickedBy === m && a.count === 0 && a.date && a.date >= D.today; })
    .sort(function (x, y) { return x.date < y.date ? -1 : 1; })[0] || null;
}
/* True when this date is the very first Thursday of a season after the first. */
function isKickoff(date) {
  var n = seasonNames();
  return n.some(function (name, i) { return i > 0 && seasonObj(name).start === date; });
}
function seasonOfDate(date) {
  var name = seasonNames()[0];
  (D.seasons || []).forEach(function (s) { if (date && s.start && date >= s.start) name = s.name; });
  return name;
}

/* What a member still owes on an album: a score, song picks, a comment. */
function missingFor(a, m) {
  var out = [];
  if (a.ratings[m] == null) out.push('score');
  if (!a.fav[m] || !a.least[m]) out.push('songs');
  if (!a.comments[m]) out.push('comment');
  return out;
}

/* ---------- views ---------- */

var BOARD_TOP = 10, boardAll = false;

/* This week's open Thursday: on or before today, later than the newest album, and nobody has picked for it yet. */
function waitingSlot() {
  var past = D.albums.filter(function (a) { return a.date && a.date <= D.today; }).map(function (a) { return a.date; }).sort();
  var last = past[past.length - 1] || '';
  return D.slots.filter(function (s) { return s.date && s.date <= D.today && s.date > last; })
    .sort(function (x, y) { return x.date < y.date ? 1 : -1; })[0] || null;
}
/* Home hero while this week's album hasn't been picked. */
function waitingHero(s) {
  var who = s.reserved || s.turn, me = !!who && who === rateState.member, kick = isKickoff(s.date);
  var n = nudgeFor(s.row); if (n && n.turn !== who) n = null;
  var sub = me ? 'Your pick ' + (kick ? 'starts ' + esc(s.season) + '.' : 'is this week\'s album.')
    : 'No album picked yet.';
  return '<div class="card hero waiting' + (n && nudgeFx === n.row ? ' poked' : '') + '" style="--glow:' + (who ? hexRgb(color(who, true)) : '108 92 157') + '"><div class="hart">' +
    (who ? face(who, 'wface') : '<div class="cover"></div>') + '</div><div>' +
    '<div class="eyebrow">This week\'s pick · ' + esc(fmtDate(s.date, true)) + '</div>' +
    (kick ? '<div class="wkick"><span class="kickoff">' + esc(s.season) + ' kicks off</span></div>' : '') +
    '<h2>' + (me ? 'You\'re up!' : who ? 'Waiting on ' + esc(who) : 'No album picked yet') + '</h2>' +
    '<div class="by">' + sub + '</div>' + nudgedBy(n) +
    (me ? '<div class="listen"><button class="btn primary" onclick="show(\'add\')">Pick your album</button></div>'
      : n && rateState.member ? '<div class="listen">' + nudgeBtn(n) + '</div>' : '') +
    waitAlbumBox() + '</div></div>';
}
/* "While you wait" stand in album from the server (WAIT_ALBUM). Listen only. */
function waitAlbumBox() {
  var w = D.waitAlbum; if (!w || !w.album) return '';
  var p = platformPref() || 'spotify', u = albumUrl(w, p);
  var name = u ? '<a class="alblink" href="' + esc(u) + '" target="_blank" rel="noopener" title="' + esc('Listen on ' + PLATFORMS[p]) + '">' + esc(w.album) + '</a>' : esc(w.album);
  var by = w.artist ? '<a class="artlink" href="' + esc(artistUrl(w, p)) + '" target="_blank" rel="noopener">' + esc(w.artist) + '</a>' : '';
  return '<div class="wwait">' + img(w, 'thumb') + '<div><div class="eyebrow">While you wait</div><div class="t1">' + name + '</div>' +
    '<div class="t2">' + by + (w.year ? ' · ' + esc(w.year) : '') + '</div></div></div>';
}
/* Small card for last week's album while this week's is still open, so people can finish rating it. */
function lastWeekCard(a) {
  var m = rateState.member, owe = m && a.ratings[m] == null;
  return '<div class="card next tap" onclick="openAlbum(' + a.row + ')">' + img(a, 'thumb') + '<div><div class="eyebrow">Last week · ' + esc(fmtDate(a.date, true)) + '</div>' +
    '<div class="t1">' + esc(a.album) + '</div><div class="t2">' + esc(a.artist) + ' · ' +
    (owe ? 'you haven\'t rated it yet' : a.count + ' of ' + D.members.length + ' rated') + '</div></div><span class="chev">›</span></div>';
}

function renderHome() {
  var wait = waitingSlot();
  if (wait) {
    var prev = thisWeek();
    var oweLast = prev && prev.date && prev.date <= D.today && rateState.member && prev.ratings[rateState.member] == null;
    return installCard() + waitingHero(wait) + nextCard() + turnCard() + nudgeCard() + (oweLast ? lastWeekCard(prev) : '') + homeBoard();
  }
  var a = thisWeek();
  if (!a) return '<div class="card">No albums yet.</div>' + nextCard();
  var mine = rateState.member ? a.ratings[rateState.member] : null;
  var glow = (ART && a.cover && ART[a.cover]) || hexRgb(color(a.pickedBy, true));
  // Tapping the cover (or the row of faces) opens the full album popup: everyone's scores, songs and comments.
  var open = ' onclick="openAlbum(' + a.row + ')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();openAlbum(' + a.row + ')}" role="button" tabindex="0"';
  var h = installCard() + '<div class="card hero" data-row="' + a.row + '" style="--glow:' + glow + '"><div class="hart open"' + open + ' aria-label="See everyone\'s ratings for ' + esc(a.album) + '">' +
    (a.cover ? '<img class="amb" src="' + esc(a.cover) + '" alt="" aria-hidden="true">' : '') + img(a, 'cover') + movTag(a) + '</div><div>' +
    '<div class="htop"><div><div class="eyebrow">This week\'s pick · ' + esc(fmtDate(a.date, true)) + '</div>' +
    '<h2>' + albumLink(a) + '</h2><div class="by">' + artistLink(a) + (a.year ? ' · ' + esc(a.year) : '') + '</div></div></div>' +
    (a.avg == null ? '' : veiled(a) ? '<div class="bigavg hid"><b>?</b><small>group avg shows after you rate</small></div>'
      : '<div class="bigavg"><b>' + cnt(a.avg) + '</b><span class="stars">' + stars(a.avg) + '</span><small>group avg</small></div>') +
    '<div class="meta">' + face(a.pickedBy, 'mini') + '<span><b>' + esc(a.pickedBy) + '\'s pick</b> · ' + esc(a.season) + ', #' + a.number + '</span></div>' +
    // Everyone's photo: full color once they've rated, faded until they do.
    '<div class="faces open"' + open + ' aria-label="See everyone\'s ratings"><div class="row5">' + D.members.map(function (m) {
      var done = a.ratings[m] != null;
      return '<span' + (done ? ' class="rated"' : '') + ' title="' + esc(m + (done ? ' has rated it' : ' hasn\'t rated yet')) + '">' + face(m, 'mini' + (done ? '' : ' off')) + '</span>';
    }).join('') + '</div><span class="t2">' + (a.count === D.members.length ? 'Everyone has rated this one' : a.count + ' of ' + D.members.length + ' rated') + '</span></div>' +
    '<div class="listen"><button class="btn primary' + (mine != null ? ' mine' : '') + '" onclick="goRate(' + a.row + ')">' +
      (mine != null ? 'Your score: ' + num(mine) + '<span class="yours">· Edit</span>' : 'Rate it') + '</button></div>' +
    '</div></div>';

  return h + shareStrip(a) + nextCard() + turnCard() + nudgeCard() + homeBoard();
}

/* Home: when you're the next one to pick and haven't yet, a nudge that opens Add Album. */
function turnCard() {
  var m = rateState.member; if (!m || myPending(m)) return '';
  var s = slotFor(m), first = D.slots.filter(function (x) { return x.date && x.date > D.today; })[0];
  if (!s || !first || first.row !== s.row) return '';
  return '<div class="card turn"><div><div class="eyebrow">You\'re up next · ' + esc(fmtDate(s.date, true)) + seasonTag(s.date) + '</div>' +
    '<div class="t2">Nothing locked in yet.</div>' + nudgedBy(nudgeFor(s.row)) + '</div><button class="btn gold" onclick="show(\'add\')">Pick your album</button></div>';
}

/* ---------- nudges ----------
 * While the coming Thursday's album isn't picked, everyone else gets a Nudge button on Home. The picker
 * gets a phone note and sees who's waiting. One nudge each per day (the server checks).
 * D.nudge = { row, date, turn, total, by: [{ name, n }], mine } or null. */
var nudgeBusy = false, nudgeFx = 0;
function nudgeFor(row) { var n = D.nudge; return n && n.row === row ? n : null; }
function andList(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
/* "Nudged by Jonathan and William" (others) or "Jonathan and William nudged you" (the picker), with their faces. */
function nudgedBy(n) {
  if (!n || !n.by || !n.by.length) return '';
  var me = rateState.member, mine = n.turn === me;
  var names = n.by.map(function (b) { return b.name === me ? 'you' : b.name; });
  if (names[0] === 'you' && names.length > 1) names.push(names.shift());   // "Nudged by William and you"
  var times = n.total > n.by.length ? ' ' + n.total + ' times' : '';
  return '<div class="nby' + (mine ? ' tome' : '') + '"><span class="nfaces">' + n.by.slice(0, 4).map(function (b) { return face(b.name, 'tiny'); }).join('') + '</span>' +
    '<span>' + (mine ? esc(andList(names)) + ' nudged you' + times + ' 👉' : 'Nudged' + times + ' by ' + esc(andList(names))) + '</span></div>';
}
function nudgeBtn(n) {
  if (n.mine) return '<button class="btn ghost nudged" disabled>Nudged today ✓</button>';
  return '<button class="btn gold" id="nudgeBtn" onclick="doNudge(' + n.row + ')">👉 Nudge ' + esc(n.turn) + '</button>';
}
/* Home card for everyone but the picker while next Thursday's album is still open. */
function nudgeCard() {
  var n = D.nudge, m = rateState.member;
  if (!n || !m || n.turn === m || n.date <= D.today) return '';
  return '<div class="card nudge' + (nudgeFx === n.row ? ' poked' : '') + '" style="--glow:' + hexRgb(color(n.turn, true)) + '">' +
    '<span class="nwho">' + face(n.turn, 'mini') + '<i class="npoke" aria-hidden="true">👉</i></span>' +
    '<div class="nbody"><div class="eyebrow">Up next · ' + esc(fmtDate(n.date, true)) + seasonTag(n.date) + '</div>' +
    '<div class="t1">' + esc(n.turn) + ' hasn\'t picked yet</div>' + (nudgedBy(n) || '<div class="nby">No nudges yet.</div>') + '</div>' +
    nudgeBtn(n) + '</div>';
}
function doNudge(row) {
  if (nudgeBusy) return;
  var b = document.getElementById('nudgeBtn'), who = D.nudge ? D.nudge.turn : '';
  nudgeBusy = true;
  if (b) { b.disabled = true; b.textContent = 'Nudging…'; }
  api('nudge', [row]).then(function (d) {
    nudgeBusy = false; nudgeFx = row;
    prep(d); show(view);
    toast('Nudged ' + who + ' 👉');
    setTimeout(function () { nudgeFx = 0; }, 1500);
  }, function (e) {
    nudgeBusy = false;
    if (b) { b.disabled = false; b.textContent = '👉 Nudge ' + who; }
    toast(e.message);
  });
}

/* Home leaderboard for the season picked in the header. */
function homeBoard() {
  var head = '<div class="bhead"><div class="section-title">Leaderboard</div>' + seasonSeg('sm') + '</div>', h = '';
  if (!ranked.length) {
    var prev = !isAll() && prevSeason(seasonSel), champ = prev && (seasonRanks[prev] || [])[0];
    h += '<div class="card empty-season"><div class="t1">No ratings in ' + esc(seasonLabel()) + ' yet</div>' +
      '<div class="t2">' + (seasonObj(seasonSel) && seasonObj(seasonSel).start > D.today ? 'It kicks off ' + esc(fmtDate(seasonObj(seasonSel).start, true)) + '.' : 'The board fills in as albums get rated.') + '</div></div>';
    if (champ) {
      h += statCard(prev + ' champion', 'var(--gold)', champ, fmt(champ.avg) + ' <span class="stars">' + stars(champ.avg) + '</span> · picked by ' + esc(champ.pickedBy)) +
        '<div class="tc"><button class="btn ghost" onclick="pickSeason(\'' + jsq(prev) + '\')">See the ' + esc(prev) + ' standings</button></div>';
    }
    return head + '<div class="sswap">' + h + '</div>';
  }
  var live = isRanking(ranked);
  var shown = boardAll || ranked.length <= BOARD_TOP ? ranked : ranked.slice(0, BOARD_TOP);
  h += '<div class="card">' + (live ? '' : '<div class="t2 board-wait">Rankings start once ' + MIN_RANKED + ' albums are rated.</div>') + '<ol class="board' + (live ? '' : ' unranked') + '">';
  shown.forEach(function (x, i) {
    // One line each for album and artist; long names end in "…" (full name in the popup).
    h += '<li class="' + (live && i < 3 ? 'm' + (i + 1) : '') + '" onclick="openAlbum(' + x.row + ')" title="' + esc(x.album + ' · ' + x.artist) + '"><div class="rank">' + (live ? i + 1 : '–') + '</div>' + img(x, 'thumb') +
      '<div class="binfo"><div class="t1">' + esc(x.album) + '</div><div class="t2 bline">' + artistLink(x, 'art') + '<span class="bw dot">·</span>' + face(x.pickedBy, 'tiny') + '<span class="bw pname">' + esc(x.pickedBy) + '</span>' +
      (isAll() ? '<span class="stag">' + esc(x.season) + '</span>' : '') + '</div></div>' +
      '<div class="score"><b>' + cnt(x.avg) + '</b></div></li>';
  });
  h += '</ol>';
  if (ranked.length > BOARD_TOP) h += '<div class="board-more"><button class="linkish" onclick="boardAll=!boardAll;show(\'home\')">' +
    (boardAll ? 'Show top ' + BOARD_TOP : 'Show all ' + ranked.length) + '</button></div>';
  return head + '<div class="sswap">' + h + '</div></div>';
}

/* Home strip: only when next Thursday's album is already locked in.
   If the very next week is still open (even if a later week is picked), show nothing. */
function nextCard() {
  var n = upcoming()[0];
  if (!n) return '';
  var open = D.slots.filter(function (s) { return s.date && s.date > D.today; })[0];
  if (open && open.date < n.date) return '';
  var label = isKickoff(n.date) ? '<span class="kickoff">' + esc(seasonOfDate(n.date)) + ' kicks off</span> · ' + esc(fmtDate(n.date, true)) : 'Up next · ' + esc(fmtDate(n.date, true));
  return '<div class="card next tap" onclick="openAlbum(' + n.row + ')">' + img(n, 'thumb') + '<div><div class="eyebrow">' + label + '</div>' +
    '<div class="t1">' + esc(n.album) + '</div><div class="t2">' + artistLink(n) + (n.year ? ' · ' + esc(n.year) : '') + ' · picked by ' + esc(n.pickedBy) + '</div></div>' +
    '<span class="chev">›</span></div>';
}

/* Loads the saved score, songs and comment for the chosen member and album. */
function loadMine() {
  var a = albumByRow(rateState.row), m = rateState.member;
  if (!a || !m) { rateState.fav = ''; rateState.least = ''; rateState.comment = ''; return; }
  if (a.ratings[m] != null) rateState.score = a.ratings[m];
  rateState.fav = a.fav[m] || '';
  rateState.least = a.least[m] || '';
  rateState.comment = a.comments[m] || '';
}

function songSelect(id, a, current, label) {
  var list = (a && a.tracks) ? a.tracks.slice() : [];
  if (current && list.indexOf(current) < 0) list.unshift(current);
  var h = '<select id="' + id + '" onchange="rateState.' + id + '=this.value">' +
    '<option value="">' + (list.length ? label : 'Tracklist not loaded yet') + '</option>';
  list.forEach(function (s, i) {
    h += '<option value="' + esc(s) + '"' + (s === current ? ' selected' : '') + '>' + (i + 1) + '. ' + esc(s) + '</option>';
  });
  return h + '</select>';
}

function renderRate() {
  if (!rateState.row) { var w = thisWeek(); rateState.row = w ? w.row : null; loadMine(); }
  var a = albumByRow(rateState.row);
  var max = D.commentMax || 200;
  var already = a && rateState.member && a.ratings[rateState.member] != null;

  if (!rateState.member) return notMember();
  var h = '<div class="card">';
  h += '<div class="mb8 eyebrow">Rating as ' + chip(rateState.member) + '</div><select id="albumSel" onchange="pickAlbum(this.value)">';
  // Every album you can rate, grouped by season (newest season first).
  seasonNames().slice().reverse().forEach(function (sn) {
    var list = D.albums.filter(function (x) { return x.season === sn && !(x.date && x.date > D.today && x.row !== rateState.row); }).reverse();
    if (!list.length) return;
    h += '<optgroup label="' + esc(sn) + '">';
    list.forEach(function (x) {
      h += '<option value="' + x.row + '"' + (x.row === rateState.row ? ' selected' : '') + '>' + esc(x.album + ' · ' + x.artist) + '</option>';
    });
    h += '</optgroup>';
  });
  var bonus = (D.shared || []).filter(function (x) { return shareOut(x) || x.row === rateState.row; }).slice().reverse();
  if (bonus.length) {
    h += '<optgroup label="Heard it before (bonus)">';
    bonus.forEach(function (x) {
      h += '<option value="' + x.row + '"' + (x.row === rateState.row ? ' selected' : '') + '>' + esc(x.album + ' · ' + x.artist + ' (' + x.pickedBy + ')') + '</option>';
    });
    h += '</optgroup>';
  }
  h += '</select>';

  // Cover on the left; title, artist, picker and your score beside it (keeps the page short).
  var score = '<div class="slider"><div class="big" id="scoreBig">' + num(rateState.score) + '</div><span class="stars" id="scoreStars">' + stars(rateState.score) + '</span></div>';
  if (a) h += '<div class="ratehead">' + img(a, 'cover') + '<div class="rh-info">' +
    '<div class="rc-t">' + albumLink(a) + '</div><div class="rc-a">' + artistLink(a, 'rc-art') + '' +
    (a.pickedBy ? '<span class="rc-by">' + face(a.pickedBy, 'tiny') + esc((a.shared ? 'Shared by ' : '') + a.pickedBy) + '</span>' : '') + '</div>' +
    score + '</div></div>';
  else h += score;
  h +=
    '<input type="range" min="1" max="10" step="0.25" value="' + rateState.score + '" oninput="slide(this.value)">' +
    '<div class="scale"><span>1</span><span>5.5</span><span>10</span></div>';

  h += '<div class="extras">' +
    '<div class="two">' +
      '<div class="field"><label>♥ Favorite song</label>' + songSelect('fav', a, rateState.fav, 'Pick your favorite') + '</div>' +
      '<div class="field"><label>✕ Least favorite song</label>' + songSelect('least', a, rateState.least, 'Pick your least favorite') + '</div>' +
    '</div>' +
    '<div class="field"><label>Your take</label>' +
      '<textarea id="comment" maxlength="' + max + '" placeholder="A sentence or two. One comment gets featured each day." oninput="typed(this.value)">' + esc(rateState.comment) + '</textarea>' +
      '<div class="hint"><span>Optional</span><span id="count">' + rateState.comment.length + ' / ' + max + '</span></div></div>' +
    '</div>';

  h += '<div class="mt16"><button class="wide btn primary" id="saveBtn" onclick="save()">' +
    (already ? 'Update my rating' : 'Submit rating') + '</button></div>' +
    '<div class="msg" id="msg"></div>';

  return h + '</div>';
}

/* ---------- add album (New Album Thursday) ---------- */

function seasonTag(date) {
  var s = seasonOfDate(date);
  return s !== D.currentSeason || isKickoff(date) ? ' · ' + esc(s) : '';
}

function renderAdd() {
  var m = rateState.member;
  if (!m) return notMember() + queueCard();
  var h = '<div class="card">';

  var pending = myPending(m);
  var changing = addState.changeRow != null;
  var lockedOut = pending && pending.date > D.today && !changing;
  var slot = changing ? { row: addState.changeRow, date: (albumByRow(addState.changeRow) || {}).date } : slotFor(m);

  if (addState.flash) {
    h += '<div class="mt0 msg ok">' + addState.flash + '</div>';
    addState.flash = null;
  }

  // Today's own pick, still unrated: it can still be swapped or removed on the day
  // (say everyone has already heard it). Shown above the form for the next turn.
  var todays = !changing && D.albums.filter(function (a) { return a.pickedBy === m && a.count === 0 && a.date === D.today; })[0];
  if (todays) {
    h += '<div class="eyebrow">Today\'s album' + seasonTag(todays.date) + '</div>' +
      '<div class="pending">' + img(todays, 'thumb') + '<div class="pinfo"><div class="t1">' + esc(todays.album) + '</div><div class="t2">' + esc(todays.artist) + (todays.year ? ' · ' + esc(todays.year) : '') + '</div></div></div>' +
      '<div class="pactions"><button class="btn ghost" onclick="startChange(' + todays.row + ')">Change album</button>' +
      '<button class="btn danger" onclick="confirmRemove(' + todays.row + ')">Remove</button></div>' +
      '<div class="phint">Everyone already heard it? Swap it out.</div></div>';
    return h + addTail();
  }

  if (lockedOut) {
    h += '<div class="eyebrow">Your pick for ' + esc(fmtDate(pending.date, true)) + seasonTag(pending.date) + '</div>' +
      '<div class="pending">' + img(pending, 'thumb') + '<div class="pinfo"><div class="t1">' + esc(pending.album) + '</div><div class="t2">' + esc(pending.artist) + (pending.year ? ' · ' + esc(pending.year) : '') + '</div></div></div>' +
      '<div class="pactions"><button class="btn ghost" onclick="startChange(' + pending.row + ')">Change album</button>' +
      '<button class="btn danger" onclick="confirmRemove(' + pending.row + ')">Remove</button></div>' +
      '<div class="phint">You can change or remove it until someone rates it.</div></div>';
    return h + addTail();
  }
  if (!slot) return h + '<div class="note warn">' + (D.slots.length ? 'You don\'t have another turn in the weeks that are open so far. New weeks open up on their own.' : 'No open weeks right now. New ones open up on their own, so check back soon.') + '</div></div>' + addTail();

  h += '<div class="eyebrow">' + (changing ? 'Change your pick for ' : 'Your turn: ') + esc(fmtDate(slot.date, true)) + seasonTag(slot.date) + '</div>';
  if (!changing) {
    var first = D.slots[0];
    if (first && first.row === slot.row) h += '<div class="note">You\'re up next.' + (isKickoff(slot.date) ? ' Yours is the first album of ' + esc(seasonOfDate(slot.date)) + '!' : '') + '</div>';
    else if (first) {
      var before = D.slots[D.slots.indexOf(slot) - 1] || first;
      h += '<div class="note">' + esc(fmtDate(before.date, true)) + ' is ' + (before.turn ? chip(before.turn) + '\'s turn' : 'open') + ', so yours is ' + esc(fmtDate(slot.date)) + '.</div>';
    }
  }

  if (addState.picked) {
    var p = addState.picked;
    h += '<div class="mt16 chosen">' + (p.cover ? '<img class="cover" src="' + esc(p.cover) + '" alt="">' : '<div class="cover"></div>') +
      '<div class="fields">' +
        '<div class="field"><label>Album</label><input type="text" id="pAlbum" value="' + esc(p.album) + '" oninput="addState.picked.album=this.value" maxlength="150"></div>' +
        '<div class="field"><label>Artist</label><input type="text" id="pArtist" value="' + esc(p.artist) + '" oninput="addState.picked.artist=this.value" maxlength="150"></div>' +
        '<div class="field"><label>Year</label><input type="number" id="pYear" value="' + esc(p.year) + '" oninput="addState.picked.year=this.value" min="1900" max="2030" inputmode="numeric"></div>' +
        (p.kind && p.kind !== 'Album' ? '<div class="note warn">Heads up: Apple lists this as a' + (p.kind === 'EP' ? 'n EP' : ' single') + ', not a full album.</div>' : '') +
        (/\b(deluxe|remaster|edition|anniversary|expanded)\b/i.test(p.album) ? '<div class="t2">This is a special edition, so ratings and song picks will use its full song list.</div>' : '') +
      '</div></div>' +
      '<div class="mt16 vstack">' +
        '<button class="wide btn primary" id="pickBtn" onclick="savePick()">' +
          (changing ? 'Swap in this album' : 'Lock it in for ' + esc(fmtDate(slot.date))) + '</button>' +
        '<button class="jself-c linkish" onclick="addState.picked=null;show(\'add\')">Pick a different album</button>' +
      '</div>';
  } else {
    h += '<div class="mt16 searchrow"><input type="search" id="q" placeholder="Search an album or artist" value="' + esc(addState.query) + '" onkeydown="if(event.key===\'Enter\')runSearch()" autocomplete="off">' +
      '<button class="btn primary" onclick="runSearch()"' + (addState.searching ? ' disabled' : '') + '>' + (addState.searching ? 'Searching…' : 'Search') + '</button></div>';
    if (addState.results) {
      if (!addState.results.length) h += '<div class="note">No matches. Singles are left out, so search for the album or EP. Adding the artist name can help too.</div>';
      else {
        h += '<div class="results">';
        addState.results.forEach(function (r, i) {
          var taken = alreadyPicked(r.album, r.artist);
          h += '<button class="res" onclick="choose(' + i + ')">' + (r.cover ? '<img class="cover" src="' + esc(r.cover) + '" alt="">' : '<div class="cover"></div>') +
            '<div class="info"><div class="t1">' + esc(r.album) + '</div><div class="t2">' + esc(r.artist) + (r.year ? ' · ' + esc(r.year) : '') + '</div>' +
            (taken ? '<span class="tag warn">Picked in ' + esc(taken.season) + '</span>' : '<span class="tag">' + esc(r.kind) + (r.tracks ? ' · ' + r.tracks + (r.tracks === 1 ? ' song' : ' songs') : '') + '</span>') + '</div></button>';
        });
        h += '</div>';
      }
    }
    h += '<div class="mt12"><button class="linkish" onclick="manual()">Can\'t find it? Type it in yourself</button></div>';
  }
  if (changing) h += '<div class="mt12"><button class="linkish" onclick="addState.changeRow=null;addState.picked=null;show(\'add\')">Keep my current pick</button></div>';
  h += '<div class="msg" id="addMsg"></div></div>';
  return h + addTail();
}

/* ---------- heard it before (optional bonus share) ----------
   On their turn, after picking an album nobody has heard, a member can also share
   one they already know. Everyone can rate it, but it's a bonus: no ranks, no
   "still to rate", no stats. It shows up on its week's Thursday next to their pick. */

function addDays(ymd, n) { var p = ymd.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n, 12)).toISOString().slice(0, 10); }
function shareOut(s) { return !!(s.date && s.date <= D.today); }
function sharesOn(date) { return (D.shared || []).filter(function (s) { return s.date === date; }); }
function myShareOn(date, m) { return sharesOn(date).filter(function (s) { return s.pickedBy === m; })[0] || null; }
/* The pick a share would go with: this member's own pick that's upcoming or from the last few days.
   Prefers one that doesn't have a share yet. */
function shareTarget(m) {
  if (!m) return null;
  var days = D.shareDays || 6;
  var picks = D.albums.filter(function (a) { return a.pickedBy === m && a.date && addDays(a.date, days) >= D.today; })
    .sort(function (x, y) { return x.date < y.date ? -1 : 1; });
  return picks.filter(function (a) { return !myShareOn(a.date, m); })[0] || picks[0] || null;
}
/* The club pick a share sits next to. */
function shareMain(s) { return D.albums.filter(function (a) { return a.date === s.date && a.pickedBy === s.pickedBy; })[0] || null; }
function canRemoveShare(s) {
  return !!(s && s.shared && rateState.member && (s.pickedBy === rateState.member || (D.me && D.me.admin)) &&
    !D.members.some(function (n) { return n !== s.pickedBy && s.ratings[n] != null; }));
}
function addTail() { return shareCard(shareTarget(rateState.member)) + queueCard(); }

/* Home: bonus shares under this week's album. */
function shareStrip(a) {
  var m = rateState.member;
  return sharesOn(a.date).filter(shareOut).map(function (s) {
    var mine = m ? s.ratings[m] : null;
    return '<div class="card next tap" onclick="openAlbum(' + s.row + ')">' + img(s, 'thumb') + '<div><div class="eyebrow">Heard it before · ' + esc(s.pickedBy) + '\'s bonus</div>' +
      '<div class="t1">' + esc(s.album) + '</div><div class="t2">' + esc(s.artist) + (s.year ? ' · ' + esc(s.year) : '') + ' · ' +
      (mine != null ? 'your score ' + num(mine) : s.count ? s.count + ' rated' : 'optional, rate it if you like') + '</div></div><span class="chev">›</span></div>';
  }).join('');
}

/* Add tab: the optional second album. */
function shareCard(pick) {
  var m = rateState.member;
  if (!m || !pick) return '';
  var mine = myShareOn(pick.date, m);
  var changing = !!(mine && shareState.changeRow === mine.row);
  var h = '<div class="section-title">Heard it before?<span class="tag">Optional</span></div><div class="card">';
  if (shareState.flash) { h += '<div class="mt0 mb12 msg ok">' + shareState.flash + '</div>'; shareState.flash = null; }

  if (mine && !changing) {
    h += '<div class="eyebrow">Your bonus share with ' + esc(pick.album) + ' · ' + esc(fmtDate(pick.date)) + '</div>' +
      '<div class="pending">' + img(mine, 'thumb') + '<div class="pinfo"><div class="t1">' + esc(mine.album) + '</div><div class="t2">' + esc(mine.artist) + (mine.year ? ' · ' + esc(mine.year) : '') + '</div></div></div>';
    if (canRemoveShare(mine)) {
      h += '<div class="pactions"><button class="btn ghost" onclick="startShareChange(' + mine.row + ')">Swap it</button>' +
        '<button class="btn danger" onclick="confirmRemoveShare(' + mine.row + ')">Remove</button></div>' +
        '<div class="phint">' + (shareOut(mine) ? 'Everyone can rate it now.' : 'Shows up ' + esc(fmtDate(pick.date)) + ' next to your pick.') + '</div>';
    } else h += '<div class="phint">People are rating it, so it stays.</div>';
    return h + '</div>';
  }

  if (!shareState.open && !changing) {
    h += '<div class="shareinv"><div class="grow200 t2">Got an album you already love? Share it next to <b>' + esc(pick.album) + '</b> (' + esc(fmtDate(pick.date)) + ') and everyone can rate it too. It\'s a bonus, so it won\'t count toward the leaderboard.</div>' +
      '<button class="btn ghost" onclick="shareState.open=true;show(\'add\')">Share one</button></div>';
    return h + '</div>';
  }

  h += '<div class="eyebrow">' + (changing ? 'Swap your bonus share' : 'Share an album you already know') + ' · with ' + esc(pick.album) + '</div>';
  if (shareState.picked) {
    var p = shareState.picked;
    h += '<div class="mt16 chosen">' + (p.cover ? '<img class="cover" src="' + esc(p.cover) + '" alt="">' : '<div class="cover"></div>') +
      '<div class="fields">' +
        '<div class="field"><label>Album</label><input type="text" value="' + esc(p.album) + '" oninput="shareState.picked.album=this.value" maxlength="150"></div>' +
        '<div class="field"><label>Artist</label><input type="text" value="' + esc(p.artist) + '" oninput="shareState.picked.artist=this.value" maxlength="150"></div>' +
        '<div class="field"><label>Year</label><input type="number" value="' + esc(p.year) + '" oninput="shareState.picked.year=this.value" min="1900" max="2030" inputmode="numeric"></div>' +
        (p.kind && p.kind !== 'Album' ? '<div class="note warn">Heads up: Apple lists this as a' + (p.kind === 'EP' ? 'n EP' : ' single') + ', not a full album.</div>' : '') +
      '</div></div>' +
      '<div class="mt16 vstack">' +
        '<button class="wide btn primary" id="shareBtn" onclick="saveShare(' + pick.row + ')">' + (changing ? 'Swap in this album' : 'Share it') + '</button>' +
        '<button class="jself-c linkish" onclick="shareState.picked=null;show(\'add\')">Pick a different album</button>' +
      '</div>';
  } else {
    h += '<div class="mt16 searchrow"><input type="search" id="sq" placeholder="Search an album you already love" value="' + esc(shareState.query) + '" onkeydown="if(event.key===\'Enter\')runShareSearch()" autocomplete="off">' +
      '<button class="btn primary" onclick="runShareSearch()"' + (shareState.searching ? ' disabled' : '') + '>' + (shareState.searching ? 'Searching…' : 'Search') + '</button></div>';
    if (shareState.results) {
      if (!shareState.results.length) h += '<div class="note">No matches. Singles are left out, so search for the album or EP. Adding the artist name can help too.</div>';
      else {
        h += '<div class="results">';
        shareState.results.forEach(function (r, i) {
          var taken = alreadyPicked(r.album, r.artist), shared = alreadyShared(r.album, r.artist);
          h += '<button class="res" onclick="chooseShare(' + i + ')">' + (r.cover ? '<img class="cover" src="' + esc(r.cover) + '" alt="">' : '<div class="cover"></div>') +
            '<div class="info"><div class="t1">' + esc(r.album) + '</div><div class="t2">' + esc(r.artist) + (r.year ? ' · ' + esc(r.year) : '') + '</div>' +
            (taken ? '<span class="tag warn">Picked in ' + esc(taken.season) + '</span>' : shared ? '<span class="tag warn">Shared by ' + esc(shared.pickedBy) + '</span>'
              : '<span class="tag">' + esc(r.kind) + (r.tracks ? ' · ' + r.tracks + (r.tracks === 1 ? ' song' : ' songs') : '') + '</span>') + '</div></button>';
        });
        h += '</div>';
      }
    }
    h += '<div class="mt12"><button class="linkish" onclick="manualShare()">Can\'t find it? Type it in yourself</button></div>';
  }
  h += '<div class="mt12"><button class="linkish" onclick="cancelShare()">' + (changing ? 'Keep my current share' : 'Never mind, just my pick') + '</button></div>';
  return h + '<div class="msg" id="shareMsg"></div></div>';
}

function alreadyShared(album, artist) {
  var n = function (s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
  return (D.shared || []).filter(function (a) { return a.row !== shareState.changeRow && n(a.album) === n(album) && n(a.artist) === n(artist); })[0] || null;
}
function shareError(text) { var el = document.getElementById('shareMsg'); if (el) { el.className = 'msg err'; el.textContent = text; } }
function cancelShare() { shareState.open = false; shareState.changeRow = null; shareState.picked = null; shareState.results = null; shareState.query = ''; show('add'); }
function startShareChange(row) { shareState.changeRow = Number(row); shareState.open = true; shareState.picked = null; shareState.results = null; show('add'); }
function runShareSearch() {
  var q = (document.getElementById('sq') || {}).value || '';
  shareState.query = q.trim();
  if (shareState.query.length < 2) { shareError('Type at least two letters.'); return; }
  shareState.searching = true; show('add');
  api('searchAlbums', [shareState.query]).then(function (list) { shareState.searching = false; shareState.results = list || []; show('add'); },
    function (e) { shareState.searching = false; shareState.results = null; show('add'); shareError(errText(e.message ? e : 'Search failed.')); });
}
function chooseShare(i) {
  var r = shareState.results[i];
  shareState.picked = { album: r.album, artist: r.artist, year: r.year, cover: r.cover, kind: r.kind, id: r.id || null };
  show('add');
}
function manualShare() { shareState.picked = { album: shareState.query, artist: '', year: '', cover: '', kind: '' }; show('add'); }
function saveShare(pickRow) {
  var p = shareState.picked;
  if (!p.album.trim() || !p.artist.trim()) { shareError('Fill in both the album and the artist.'); return; }
  var dup = alreadyPicked(p.album, p.artist);
  if (dup) { shareError('That one was already a club pick (' + dup.pickedBy + ', ' + dup.season + '), so everyone has heard it.'); return; }
  var sdup = alreadyShared(p.album, p.artist);
  if (sdup) { shareError(sdup.pickedBy + ' already shared that one.'); return; }
  var btn = document.getElementById('shareBtn'); btn.disabled = true; btn.textContent = 'Saving…';
  api('submitShare', [p.album, p.artist, p.year, p.cover, pickRow, shareState.changeRow, p.id || null]).then(function (res) {
    prep(res.data);
    shareState.flash = 'Shared! ' + esc(p.album) + ' by ' + esc(p.artist) + ' shows up next to your pick on ' + esc(fmtDate(res.date, true)) + '.';
    shareState.open = false; shareState.picked = null; shareState.results = null; shareState.query = ''; shareState.changeRow = null;
    show('add');
    confetti();
  }, function (e) { btn.disabled = false; btn.textContent = 'Try again'; shareError(errText(e)); });
}
function confirmRemoveShare(row) {
  var a = albumByRow(row); if (!a) return;
  var h = '<button class="close" onclick="closeAlbum()" aria-label="Close">×</button>' +
    '<div class="pr40 stat">' + img(a, 'thumb') + '<div><div class="c-red eyebrow">Remove bonus share</div>' +
    '<div class="lead t1">' + esc(a.album) + '</div><div class="t2">' + esc(a.artist) + ' · shared by ' + esc(a.pickedBy) + '</div></div></div>' +
    '<div class="note">This removes your bonus share. Your pick for the week stays put.</div>' +
    '<div class="actions"><button class="btn danger solid" id="rmBtn" onclick="doRemoveShare(' + a.row + ')">Remove it</button>' +
    '<button class="btn ghost" onclick="closeAlbum()">Keep it</button></div><div class="msg" id="rmMsg"></div>';
  document.getElementById('modal').innerHTML = h;
  openScrim();
}
function doRemoveShare(row) {
  var btn = document.getElementById('rmBtn'); btn.disabled = true; btn.textContent = 'Removing…';
  api('removeShare', [row]).then(function (res) {
    prep(res.data); closeAlbum();
    shareState.changeRow = null; shareState.picked = null; shareState.open = false;
    if (rateState.row === Number(row)) rateState.row = null;
    show(view);
    toast('Removed ' + res.album + '.');
  }, function (e) {
    btn.disabled = false; btn.textContent = 'Remove it';
    var m = document.getElementById('rmMsg'); m.className = 'msg err'; m.textContent = errText(e);
  });
}

/* Coming up: lined up albums plus the next few open Thursdays, with a marker where a new season starts. */
function queueCard() {
  var rows = upcoming().map(function (a) { return { date: a.date, a: a }; })
    .concat(D.slots.slice(0, 5).map(function (s) { return { date: s.date, s: s }; }))
    .sort(function (x, y) { return x.date < y.date ? -1 : 1; }).slice(0, 5);
  if (!rows.length) return '';
  var h = '<div class="section-title">Coming up</div><div class="card"><ul class="queue">';
  rows.forEach(function (r) {
    if (isKickoff(r.date)) h += '<li class="divider"><span>' + esc(seasonOfDate(r.date)) + ' starts</span></li>';
    var d = '<div class="d">' + esc(fmtDate(r.date)) + '</div>';
    if (r.a) h += '<li class="tap" onclick="openAlbum(' + r.a.row + ')">' + d + img(r.a, 'thumb') + '<div><div class="t1">' + esc(r.a.album) + '</div><div class="t2">' + esc(r.a.artist) + '</div></div>' + chip(r.a.pickedBy) + '</li>';
    else h += '<li>' + d + '<div class="thumb"></div><div class="open">No album yet</div>' + (r.s.turn ? chip(r.s.turn) : '<span></span>') + '</li>';
  });
  return h + '</ul></div>';
}

/* The album already on the list with this name and artist (any season), or null. */
function alreadyPicked(album, artist) {
  var n = function (s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
  return D.albums.filter(function (a) { return a.row !== addState.changeRow && n(a.album) === n(album) && n(a.artist) === n(artist); })[0] || null;
}

/* Cards in the order given. The current week's album gets a "This week" tag. */
function albumCards(list) {
  var h = '<div class="grid">', cur = thisWeek();
  list.forEach(function (a) {
    var soon = a.date && a.date > D.today;
    var now = !soon && a === cur;
    h += '<div class="gcard ' + medalClass(a) + '" onclick="openAlbum(' + a.row + ')">' + img(a, 'cover') +
      '<div class="info">' + (now ? '<div class="nowtag">This week</div>' : '') + '<div class="t1">' + esc(a.album) + '</div><div class="t2">' + artistLink(a) + '</div>' +
      '<div class="mt4 t2">' + (a.shared ? 'Shared by ' + esc(a.pickedBy) + ' · ' + (a.avg == null ? 'Not rated yet' : veiled(a) ? 'Rate to see' : '<b>' + fmt(a.avg) + '</b>') : soon ? 'Coming ' + esc(fmtDate(a.date)) + ' · ' + esc(a.pickedBy) : a.avg == null ? 'Not rated yet' : veiled(a) ? 'Rate it to see the score' : '<b>' + fmt(a.avg) + '</b>') + '</div></div></div>';
  });
  return h + '</div>';
}
function isSoon(a) { return !!(a.date && a.date > D.today); }

function renderAlbums() {
  if (sheetMode()) return seasonBar() + viewSwitch() + '<div class="sswap">' + renderSheet() + '</div>';
  var h = '';
  var names = isAll() ? seasonNames().slice().reverse() : [seasonSel];
  /* Top: albums we're on now or have listened to, newest first (this week's leads).
     Bottom: albums lined up for future Thursdays, soonest first. */
  var later = upcoming().filter(function (a) { return isAll() || a.season === seasonSel; });
  var any = false;
  names.forEach(function (n) {
    var all = D.albums.filter(function (a) { return a.season === n; });
    var heard = all.filter(function (a) { return !isSoon(a); }).reverse();
    if (!heard.length) { if (!all.length) h += emptySeason(n); return; }
    any = true;
    h += '<div class="shead"><div class="section-title">' + (isAll() ? esc(n) : 'Listened') + '</div><div class="t2">' +
      (isAll() ? esc(seasonRange(n)) + ' · ' : '') + heard.length + (heard.length === 1 ? ' album' : ' albums') + '</div></div>';
    h += albumCards(heard);
  });
  if (!any && later.length) h += '<div class="card empty-season"><div class="t1">Nothing listened to yet</div><div class="t2">The first album is below.</div></div>';
  var bonus = (D.shared || []).filter(function (a) { return shareOut(a) && (isAll() || a.season === seasonSel); }).slice().reverse();
  if (bonus.length) {
    h += '<div class="shead"><div class="section-title">Heard it before</div><div class="t2">' + bonus.length + (bonus.length === 1 ? ' bonus album' : ' bonus albums') + ' · not ranked</div></div>';
    h += albumCards(bonus);
  }
  if (later.length) {
    h += '<div class="shead upnext"><div class="section-title">Upcoming</div><div class="t2">' + later.length + (later.length === 1 ? ' album' : ' albums') + ' lined up</div></div>';
    h += albumCards(later);
  }
  return seasonBar() + viewSwitch() + flowBtn() + '<div class="sswap">' + h + '</div>';
}

/* ---------- Albums > Sheet ----------
   Every rating in one grid, laid out like the old Google Sheet: one row per album, one column per member, then the
   group average. Cells are tinted by score (red low, amber middle, green high), headers sort, a row opens the album.
   The choice of Cards or Sheet is remembered on the phone. */
var SHEET = { key: 'week', dir: 1 };
function sheetMode() { return storeGet('ad.albumsView') === 'sheet'; }
function setAlbumsView(v) { storeSet('ad.albumsView', v); show('albums'); }
var SW_ICO = {
  cards: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>',
  sheet: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M3.5 14.5h17M9 4.5v15"/></svg>'
};
function viewSwitch() {
  var on = sheetMode();
  return '<div class="viewsw"><div class="seg" role="group" aria-label="Show albums as">' +
    '<button class="' + (on ? '' : 'on') + '" aria-pressed="' + !on + '" onclick="setAlbumsView(\'cards\')">' + SW_ICO.cards + 'Cards</button>' +
    '<button class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '" onclick="setAlbumsView(\'sheet\')">' + SW_ICO.sheet + 'Sheet</button></div>' +
    (on ? '<div class="hint">Tap a column to sort</div>' : '') + '</div>';
}
/* Score tint, like the sheet's old color scale: 1 red, 5.5 amber, 10 green. Softer in dark mode. */
function scoreHue(v) { return v <= 5.5 ? Math.max(0, (v - 1) / 4.5 * 42) : 42 + Math.min(1, (v - 5.5) / 4.5) * 98; }
function scoreBg(v) { var h = Math.round(scoreHue(v)); return isDark() ? 'hsl(' + h + ',34%,27%)' : 'hsl(' + h + ',68%,88%)'; }
function sortSheet(k) {
  if (SHEET.key === k) SHEET.dir = -SHEET.dir;
  else SHEET = { key: k, dir: k === 'week' || k === 'album' ? 1 : -1 }; // scores start highest first
  show('albums');
}
/* Week number inside each album's own season (1 = the season's first Thursday). */
function weekNums() {
  var out = {}, n = {};
  D.albums.forEach(function (a) { if (isSoon(a)) return; n[a.season] = (n[a.season] || 0) + 1; out[a.row] = n[a.season]; });
  return out;
}
function sheetSorted(list, wk) {
  var k = SHEET.key, d = SHEET.dir;
  if (k === 'week') return list.slice().sort(function (x, y) { return d * ((x.date || '') < (y.date || '') ? -1 : (x.date || '') > (y.date || '') ? 1 : x.row - y.row); });
  var val = k === 'album' ? function (a) { return a.album.toLowerCase(); } : k === 'avg' ? function (a) { return veiled(a) ? null : a.avg; }
    : function (a) { return veiled(a) && k !== rateState.member ? null : a.ratings[k]; };
  return list.slice().sort(function (x, y) {
    var a = val(x), b = val(y);
    if (a == null || b == null) return (a == null) - (b == null) || x.row - y.row; // unrated always sink to the bottom
    return (a < b ? -d : a > b ? d : 0) || ((x.date || '') < (y.date || '') ? -1 : 1);
  });
}
/* One grid. opts.share: Heard it before shares (no week numbers, medals or totals). */
function sheetTable(list, opts) {
  opts = opts || {};
  var wk = weekNums(), ms = D.members, me = rateState.member;
  var arrow = function (k) { return '<span class="arr">' + (SHEET.key === k ? (SHEET.dir > 0 ? '▲' : '▼') : '') + '</span>'; };
  var sortAttr = function (k) { return SHEET.key === k ? ' aria-sort="' + (SHEET.dir > 0 ? 'ascending' : 'descending') + '"' : ''; };
  var h = '<div class="sheetwrap"><table class="sheet"><thead><tr>';
  h += '<th class="al"' + sortAttr('album') + '><button onclick="sortSheet(\'album\')">' + arrow('album') + 'Album</button></th>';
  if (!opts.share) h += '<th class="num wide"' + sortAttr('week') + '><button onclick="sortSheet(\'week\')">' + arrow('week') + '#</button></th>';
  h += '<th class="wide"' + sortAttr('week') + '><button onclick="sortSheet(\'week\')">' + (opts.share ? arrow('week') : '<span class="arr"></span>') + 'Date</button></th>';
  ms.forEach(function (m) {
    h += '<th class="mm' + (m === me ? ' me' : '') + '"' + sortAttr(m) + '><button onclick="sortSheet(\'' + jsq(m) + '\')" aria-label="Sort by ' + esc(m) + '\'s ratings">' +
      arrow(m) + face(m, 'tiny') + '<span class="nm">' + esc(m) + '</span></button></th>';
  });
  h += '<th' + sortAttr('avg') + '><button onclick="sortSheet(\'avg\')">' + arrow('avg') + 'Avg</button></th></tr></thead><tbody>';
  var rows = sheetSorted(list, wk), lastSeason = null, divide = !opts.share && isAll() && SHEET.key === 'week';
  rows.forEach(function (a) {
    if (divide && a.season !== lastSeason) {
      lastSeason = a.season;
      h += '<tr class="sdiv"><td class="al">' + esc(a.season) + '</td><td colspan="' + (ms.length + 3) + '"></td></tr>';
    }
    var r = opts.share ? null : rankOf(a);
    h += '<tr onclick="openAlbum(' + a.row + ')">' +
      '<td class="al"><div class="albcell" style="border-left-color:' + color(a.pickedBy) + '">' +
        (a.cover ? '<img src="' + esc(artAt(a.cover, THUMB_PX)) + '" alt="" loading="lazy" decoding="async">' : '<span class="ph"></span>') +
        '<span class="tx"><b>' + esc(a.album) + '</b><small>' + esc(a.artist) + (isAll() && !divide && !opts.share ? ' · ' + esc(a.season) : '') + '</small></span></div></td>';
    if (!opts.share) h += '<td class="num wide">' + (wk[a.row] ? '<i class="' + (r && r <= 3 ? 'm' + r : '') + '">' + wk[a.row] + '</i>' : '') + '</td>';
    h += '<td class="wide">' + esc(fmtDate(a.date)) + '</td>';
    var hid = veiled(a);
    ms.forEach(function (m) {
      var v = a.ratings[m], pk = a.pickedBy === m ? '<span class="pk">PICK</span>' : '';
      h += v == null ? '<td class="sc none">–' + pk + '</td>'
        : hid ? '<td class="sc hid" title="Rated · hidden until you rate">✓' + pk + '</td>'
        : '<td class="sc" style="background-color:' + scoreBg(v) + '">' + num(v) + pk + '</td>';
    });
    h += '<td class="avg">' + (a.avg == null ? '' : hid ? '<span class="hidq">?</span>' : fmt(a.avg) + '<small>' + stars(a.avg) + '</small>') + '</td></tr>';
  });
  h += '</tbody>';
  if (!opts.share && rows.length) {
    /* Bottom row: the average each member gives across the albums shown, and the average of the group averages. */
    var open = unveiled(rows), mean = avgOf(open.map(function (a) { return a.avg; }));
    h += '<tfoot><tr><td class="al">Avg given</td><td class="num wide"></td><td class="wide"></td>';
    ms.forEach(function (m) {
      var v = avgOf((m === me ? rows : open).map(function (a) { return a.ratings[m]; }));
      h += '<td class="sc' + (v == null ? ' none' : '') + '">' + (v == null ? '–' : v.toFixed(1)) + '</td>';
    });
    h += '<td class="avg">' + (mean == null ? '' : fmt(mean)) + '</td></tr></tfoot>';
  }
  return h + '</table></div>';
}
function sheetKey() {
  var ramp = [1, 3, 5, 6.5, 8, 10].map(function (v) { return '<i style="background:' + scoreBg(v) + '"></i>'; }).join('');
  return '<div class="sheetkey"><span>1</span><span class="ramp">' + ramp + '</span><span>10</span><span class="sep">·</span>' +
    '<span>PICK marks whose album it was</span><span class="sep">·</span><span>Tap a row to open it</span></div>';
}
function renderSheet() {
  var list = sAlbums().filter(function (a) { return !isSoon(a); });
  var bonus = (D.shared || []).filter(function (a) { return shareOut(a) && (isAll() || a.season === seasonSel); });
  if (!list.length && !bonus.length) {
    var later = upcoming().filter(function (a) { return isAll() || a.season === seasonSel; });
    return later.length ? '<div class="card empty-season"><div class="t1">Nothing listened to yet</div><div class="t2">Ratings show up here once the first Thursday comes around.</div></div>' : emptySeason(seasonSel);
  }
  var h = '';
  if (list.length) h += sheetTable(list) + sheetKey();
  if (bonus.length) {
    h += '<div class="shead"><div class="section-title">Heard it before</div><div class="t2">' + bonus.length + (bonus.length === 1 ? ' bonus album' : ' bonus albums') + ' · not ranked</div></div>';
    h += sheetTable(bonus, { share: true });
  }
  return h;
}

/* ---------- genres and decades (Nov 30, 2026) ----------
 * One genre per album from Apple Music (the server fills a.genre in a few at a time), and the decade
 * from the year. Bars show the group average for each, longest first, with how many albums it covers. */
function genreOf(a) { return a.genre || ''; }
function decadeOf(a) { var y = parseInt(a.year, 10); return y > 1900 && y < 2100 ? (Math.floor(y / 10) * 10) + 's' : ''; }
function tasteBars(list, title, keyOf, note) {
  var by = {}, keys = [];
  list.forEach(function (a) {
    if (isSoon(a) || a.avg == null) return;
    var k = keyOf(a); if (!k) return;
    if (!by[k]) { by[k] = []; keys.push(k); }
    by[k].push(a.avg);
  });
  if (!keys.length) return '';
  var rows = keys.map(function (k) { return { k: k, n: by[k].length, v: avgOf(by[k]) }; })
    .sort(function (x, y) { return (y.v - x.v) || (y.n - x.n); });
  var h = '<div class="section-title">' + esc(title) + '</div><div class="card bars taste">';
  rows.forEach(function (r) {
    h += '<div class="row"><span><b>' + esc(r.k) + '</b><small>' + r.n + (r.n === 1 ? ' album' : ' albums') + '</small></span>' +
      '<div class="track"><div class="fill" style="width:' + r.v * 10 + '%"></div></div><span>' + r.v.toFixed(1) + '</span></div>';
  });
  return h + '<div class="mt8 t2">' + note + '</div></div>';
}
/* "4 genres in 6 picks · mostly Hip Hop" for a member's card. */
function genreRange(picks) {
  var g = picks.map(genreOf).filter(Boolean);
  if (!g.length) return 'Not known yet';
  var n = {}, top = '', best = 0;
  g.forEach(function (x) { n[x] = (n[x] || 0) + 1; if (n[x] > best) { best = n[x]; top = x; } });
  var kinds = Object.keys(n).length;
  return kinds + (kinds === 1 ? ' genre' : ' genres') + ' in ' + g.length + (g.length === 1 ? ' pick' : ' picks') + (kinds > 1 && best > 1 ? ' · mostly ' + esc(top) : '');
}

/* ---------- season playlist (Nov 30, 2026) ----------
 * Every song two or more members picked as a favorite, one album after another in the order we
 * listened. Titles open on your platform; the round button plays Apple's preview clip here. */
function lovedSongs(a) {
  var n = {}, order = [];
  D.members.forEach(function (m) {
    var s = songName(a.fav[m]); if (!s || isQuiet(s)) return;
    if (!n[s]) { n[s] = []; order.push(s); }
    n[s].push(m);
  });
  return order.filter(function (s) { return n[s].length > 1; }).map(function (s) { return { song: s, who: n[s] }; })
    .sort(function (x, y) { return y.who.length - x.who.length; });
}
function playlistSongs(list) {
  var out = [];
  list.filter(function (a) { return !isSoon(a); }).slice().sort(function (x, y) { return (x.date || '') < (y.date || '') ? -1 : 1; })
    .forEach(function (a) { lovedSongs(a).forEach(function (x) { out.push({ a: a, song: x.song, who: x.who }); }); });
  return out;
}
var PL_SHOW = 5; // the rest sit behind "Show all"
function plMore(btn) {
  var card = btn.closest('.plist'), open = card.classList.toggle('all');
  btn.textContent = open ? 'Show fewer' : 'Show all ' + card.querySelectorAll('li').length + ' songs';
}
function playlistCard(list) {
  var songs = playlistSongs(list);
  var h = '<div class="section-title">' + esc(isAll() ? 'Club playlist' : seasonLabel() + ' playlist') + '</div><div class="card plist">';
  if (!songs.length) return h + '<div class="t2">Songs two or more of us pick as a favorite land here.</div></div>';
  h += '<ol>';
  songs.forEach(function (x, i) {
    var on = PL.row === x.a.row && PL.song === x.song;
    h += '<li' + (i >= PL_SHOW ? ' class="plx"' : '') + '><button class="plp' + (on ? ' ' + PL.state : '') + '" data-row="' + x.a.row + '" data-song="' + esc(x.song) + '" onclick="plPlay(this)" aria-label="' + esc('Play a preview of ' + x.song) + '"></button>' +
      img(x.a, 'thumb') + '<div class="pli"><div class="t1">' + songLink(x.a, x.song) + '</div><div class="t2">' + esc(x.a.album) + ' · ' + esc(x.a.artist) + '</div></div>' +
      '<span class="plw" title="' + esc('Favorite of ' + x.who.join(', ')) + '"><span class="lv">♥</span>' + x.who.length + '</span></li>';
  });
  h += '</ol>' + (songs.length > PL_SHOW ? '<button class="plmore" onclick="plMore(this)">Show all ' + songs.length + ' songs</button>' : '') +
    '<div class="plfoot"><span class="t2">' + songs.length + (songs.length === 1 ? ' song' : ' songs') + ' the club loved</span>' +
    '<button class="btn ghost sm" onclick="plCopy()">Copy list</button></div></div>';
  return h;
}
/* Preview player. iPhone only allows sound started from a tap, so the tap plays a silent clip at once
   (unlocking the player) while the preview link loads; if it's still refused, the next tap plays it. */
var PL = { row: 0, song: '', state: '', au: null, url: '' };
function plAudio() {
  if (!PL.au) {
    PL.au = new Audio(); PL.au.preload = 'auto';
    PL.au.addEventListener('ended', function () { if (PL.au.src === PL.url) plStop(); });
  }
  return PL.au;
}
function plMark() {
  [].forEach.call(document.querySelectorAll('.plp'), function (b) {
    var on = Number(b.dataset.row) === PL.row && b.dataset.song === PL.song;
    b.className = 'plp' + (on && PL.state ? ' ' + PL.state : '');
  });
}
function plStop() {
  if (PL.au) { try { PL.au.pause(); } catch (e) {} }
  PL.row = 0; PL.song = ''; PL.state = ''; PL.url = ''; plMark();
}
function plPlay(btn) {
  var row = Number(btn.dataset.row), song = btn.dataset.song, a = albumByRow(row);
  if (!a) return;
  var au = plAudio();
  if (PL.row === row && PL.song === song) {
    if (PL.state === 'tap' && PL.url) { au.src = PL.url; au.play().then(function () { PL.state = 'play'; plMark(); }, function () { plStop(); }); return; }
    plStop(); return;
  }
  if (window.flowStop) flowStop(true);
  plStop();
  PL.row = row; PL.song = song; PL.state = 'load'; plMark();
  au.src = FLOW_SILENT;
  try { var u = au.play(); if (u && u.catch) u.catch(function () {}); } catch (e) {}
  var cached = FLOW_PV[row];
  (cached ? Promise.resolve(cached) : api('previews', [row], 15000)).then(function (list) {
    list = FLOW_PV[row] = Array.isArray(list) ? list : [];
    if (PL.row !== row || PL.song !== song) return;
    var hit = list.filter(function (x) { return flowNorm(x.name) === flowNorm(song); })[0];
    if (!hit) { plStop(); toast('No preview clip for ' + song + '. Tap the title to play it in full.'); return; }
    PL.url = hit.url; au.src = hit.url;
    var p = au.play();
    if (p && p.then) p.then(function () { if (PL.url === hit.url) { PL.state = 'play'; plMark(); } }, function (e) {
      if (PL.url !== hit.url) return;
      if (e && e.name === 'NotAllowedError') { PL.state = 'tap'; plMark(); } else { plStop(); toast('That preview didn\'t play.'); }
    });
    else { PL.state = 'play'; plMark(); }
  }, function (e) { if (PL.row === row) { plStop(); toast(errText(e, 'No preview right now:')); } });
}
/* Plain text list for pasting into a playlist maker (Spotify and Apple Music both have import tools). */
function plCopy() {
  var text = playlistSongs(unveiled(sAlbums())).map(function (x) { return x.song + ' · ' + x.a.artist; }).join('\n');
  var done = function () { toast('Copied ' + text.split('\n').length + ' songs'); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { toast('Couldn\'t copy on this phone.'); });
  else toast('Couldn\'t copy on this phone.');
}

/* Members list on Stats > People. Always covers every album; the season switch doesn't apply.
   One row each with three numbers; tap a row for the full profile (Nov 30, 2026: was a tall card per member). */
function renderMembers() {
  var list = unveiled(D.albums);
  var me = rateState.member;
  var order = me ? [me].concat(D.members.filter(function (m) { return m !== me; })) : D.members;
  var h = '<div class="section-title">Members · all seasons</div><div class="card mlist">';
  order.forEach(function (m) {
    var picks = list.filter(function (a) { return a.pickedBy === m; });
    var pickAvg = avgOf(picks.map(function (a) { return a.avg; }));
    var given = list.map(function (a) { return a.ratings[m]; }).filter(function (v) { return v != null; });
    var n = D.albums.filter(function (a) { return a.pickedBy === m; }).length;
    h += '<button class="mrow" style="--mc:' + color(m) + '" onclick="openMember(\'' + jsq(m) + '\')" aria-label="' + esc('Open ' + m + '\'s profile') + '">' +
      face(m, 'mini') + '<span class="mn"><b>' + esc(m) + (m === me ? '<span class="you">You</span>' : '') + '</b><small>' + n + (n === 1 ? ' pick' : ' picks') + '</small></span>' +
      '<span class="mv"><b>' + (pickAvg == null ? '–' : fmt(pickAvg)) + '</b><small>picks avg</small></span>' +
      '<span class="mv"><b>' + (given.length ? fmt(avgOf(given)) : '–') + '</b><small>gives</small></span><span class="chev">›</span></button>';
  });
  return h + '</div>';
}
/* The extra numbers that used to sit behind "More" on each member card; now at the bottom of the profile. */
function memberMore(m) {
  var list = unveiled(D.albums);
  var due = D.albums.filter(function (a) { return !a.date || a.date <= D.today; });
  var myPairs = pairStats(list).filter(function (p) { return p.a === m || p.b === m; }).sort(function (x, y) { return x.gap - y.gap; });
  var mine = myPairs[0], opp = myPairs.length >= 2 ? myPairs[myPairs.length - 1] : null;
  var other = function (p) { return esc(p.a === m ? p.b : p.a) + ' (' + p.gap.toFixed(1) + ' apart)'; };
  return '<div class="ml0 section-title">More stats</div><div class="mmore">' +
    kv('Comments left', due.filter(function (a) { return a.comments[m]; }).length + ' of ' + due.length) +
    kv('Taste twin', mine ? other(mine) : 'Not enough shared ratings') +
    kv('Most polarized with', opp ? other(opp) : 'Not enough shared ratings') +
    kv('Genre range', genreRange(D.albums.filter(function (a) { return a.pickedBy === m; }))) +
    kv('Heard it before shares', (D.shared || []).filter(function (a) { return a.pickedBy === m; }).length) + '</div>';
}

/* ---------- Stats (Nov 30, 2026: split into three tabs so it isn't one long scroll) ----------
   Highlights: four small tiles (top, lowest, most divisive, hottest take) and the season playlist.
   Taste: who's in sync, genres, decades. People: toughest critics, the Procrastinator, member cards.
   The tab is remembered on the phone. */
var STATS_TABS = [['hi', 'Highlights'], ['taste', 'Taste'], ['people', 'People']];
function statsTab() { var t = storeGet('ad.statsView'); return t === 'taste' || t === 'people' ? t : 'hi'; }
function setStatsTab(t) {
  if (t === statsTab()) return;
  if (PL.row) plStop();
  storeSet('ad.statsView', t);
  window.scrollTo(0, 0); // before the redraw, so a short tab doesn't shrink under the scroll (keeps the sticky header)
  show('stats', true);
  var el = document.querySelector('#app .sswap');
  if (el && !calm()) seasonIn(el);
}
function statsSwitch() {
  var cur = statsTab();
  return '<div class="viewsw stsw"><div class="seg" role="tablist" aria-label="Stats section">' + STATS_TABS.map(function (t) {
    return '<button role="tab" class="' + (t[0] === cur ? 'on' : '') + '" aria-selected="' + (t[0] === cur) + '" onclick="setStatsTab(\'' + t[0] + '\')">' + t[1] + '</button>';
  }).join('') + '</div></div>';
}
function renderStats() {
  var t = statsTab();
  return seasonBar() + statsSwitch() + '<div class="sswap">' + (t === 'taste' ? statsTaste() : t === 'people' ? statsPeople() : statsBody()) + '</div>' +
    (t === 'people' ? renderMembers() : '');
}
/* Small square tile for the Highlights grid: cover, label, album, one short line. */
function hiTile(label, col, a, line) {
  return '<button class="hitile card" onclick="openAlbum(' + a.row + ')">' + img(a, 'thumb') +
    '<span class="lbl" style="color:' + col + '">' + esc(label) + '</span>' +
    '<span class="hial">' + esc(a.album) + '</span><span class="hiln">' + line + '</span></button>';
}
function noRatings() {
  return sAlbums().length ? '<div class="card empty-season"><div class="t1">No ratings in ' + esc(seasonLabel()) + ' yet</div><div class="t2">Stats show up once albums get rated.</div></div>' : emptySeason(seasonSel);
}
function statsBody() {
  var all = sAlbums(), list = unveiled(all);
  var live = isAll() || seasonSel === D.currentSeason;
  if (!ranked.length) return noRatings();
  var h = '';
  if (!isRanking(ranked)) {
    h += '<div class="card empty-season"><div class="t1">Highlights show up once ' + MIN_RANKED + ' albums are rated</div><div class="t2">' + ranked.length + ' rated in ' + esc(seasonLabel()) + ' so far.</div></div>';
  } else {
    var by = function (a) { return a.pickedBy + '\'s pick' + (isAll() ? ' · ' + esc(a.season) : ''); };
    var tiles = [];
    var best = ranked[0];
    tiles.push(hiTile(isAll() ? 'Top rated ever' : live ? 'Top rated' : 'Album of the season', 'var(--plum-text)', best, '<b>' + fmt(best.avg) + '</b> · ' + esc(by(best))));
    var worst = ranked.slice().sort(function (x, y) { return (x.avg - y.avg) || (y.count - x.count) || (x.row - y.row); })[0];
    tiles.push(hiTile(isAll() ? 'Lowest ever' : 'Lowest rated', 'var(--red)', worst, '<b>' + fmt(worst.avg) + '</b> · ' + esc(by(worst))));
    var div = list.filter(function (a) { return a.count >= 2; }).map(function (a) {
      var v = vals(a); return { a: a, spread: Math.max.apply(null, v) - Math.min.apply(null, v), lo: Math.min.apply(null, v), hi: Math.max.apply(null, v) };
    }).sort(function (x, y) { return (y.spread - x.spread) || (x.a.row - y.a.row); })[0];
    if (div) tiles.push(hiTile('Most divisive', 'var(--plum2)', div.a, 'Scores from <b>' + num(div.lo) + '</b> to <b>' + num(div.hi) + '</b>'));
    var take = null;
    list.forEach(function (a) {
      if (a.count < 2) return;
      D.members.forEach(function (m) {
        var v = a.ratings[m]; if (v == null) return;
        var d = Math.abs(v - a.avg);
        if (!take || d > take.d) take = { d: d, m: m, a: a, v: v };
      });
    });
    if (take) tiles.push(hiTile('Hottest take', 'var(--plum2)', take.a, esc(take.m) + ' gave <b>' + num(take.v) + '</b> (' + (take.v - take.a.avg >= 0 ? '+' : '') + (take.v - take.a.avg).toFixed(1) + ')'));
    h += '<div class="higrid">' + tiles.join('') + '</div>';
  }
  return h + playlistCard(list);
}
function statsTaste() {
  var list = unveiled(sAlbums());
  if (!ranked.length) return noRatings();
  var h = '';
  var pairs = pairStats(list).sort(function (x, y) { return x.gap - y.gap; });
  if (pairs.length) {
    var far = pairs[pairs.length - 1];
    var line = function (lbl, cls, p) {
      return '<div class="syncrow"><div class="lbl ' + cls + '">' + lbl + '</div><div class="pair">' + chip(p.a) + chip(p.b) + '</div><div class="gap"><b>' + p.gap.toFixed(1) + '</b><small>apart</small></div></div>';
    };
    h += '<div class="section-title">Who agrees</div><div class="card sync">' + line('Taste twins', 'c-plum2', pairs[0]) +
      (pairs.length > 1 ? line('Least in sync', 'c-red', far) : '') +
      '<div class="mt8 t2">Average gap between two people\'s scores on albums they both rated.</div></div>';
  }
  h += tasteBars(list, 'Genres', genreOf, 'Group average by genre (from Apple Music).') +
    tasteBars(list, 'Decades', decadeOf, 'Group average by release decade.');
  return h || '<div class="card empty-season"><div class="t1">Nothing to compare yet</div><div class="t2">Taste stats need a few more ratings.</div></div>';
}
function statsPeople() {
  var all = sAlbums(), list = unveiled(all);
  var h = '';
  if (ranked.length) {
    h += '<div class="section-title">Toughest critics</div><div class="card bars">';
    D.members.map(function (m) {
      return { m: m, v: avgOf(list.map(function (a) { return a.ratings[m]; })) };
    }).sort(function (x, y) { return (x.v == null) - (y.v == null) || x.v - y.v; }).forEach(function (r) {
      h += '<div class="row"><span>' + face(r.m, 'tiny') + esc(r.m) + '</span><div class="track"><div class="fill" style="width:' + (r.v == null ? 0 : r.v * 10) + '%"></div></div><span>' + (r.v == null ? '–' : r.v.toFixed(1)) + '</span></div>';
    });
    h += '<div class="mt8 t2">Average score each person gives. Shortest bar is the toughest critic.</div></div>';
  }
  return h + procrastinator(all);
}

/* ---------- the Procrastinator ----------
 * How late each member's score came in. Albums drop Thursday and everyone has
 * until the Monday after (GRACE_DAYS) before the clock starts; a score in by then
 * counts as on time (0). Albums a member still hasn't scored count once that
 * Monday has come, and keep growing every day. Rating times
 * are saved by the server (a.ratedAt) starting Nov 10, 2026; older ratings have
 * no time and are left out. The times themselves are never shown. */
var GRACE_DAYS = 4; // Thursday -> Monday
function lateDays(a, t) {
  var p = a.date.split('-');
  var start = new Date(+p[0], +p[1] - 1, +p[2] + GRACE_DAYS).getTime(); // local midnight Monday
  return Math.max(0, (t - start) / 864e5);
}
/* A member's big photo wearing the crying filter. The tears start under that
   member's lower eyelids (FACES, found on their photo by the deploy job); members
   without face points get spots that suit a face centered in the photo. */
var FACE_DEFAULT = { l: [36.5, 45], r: [63.5, 45], ew: 12 };
function tearsSvg(name) {
  var f = FACES[name] || FACE_DEFAULT;
  var k = Math.max(0.6, Math.min(1.8, (f.ew || 12) / 12)); // tear size follows eye size
  var n = function (v) { return Math.round(v * 10) / 10; };
  // side: 1 = eye on the left of the photo (tear drifts left), -1 = right (mirrored)
  var tear = function (x, y, side) {
    var o = function (dx) { return n(x + side * dx * k); };
    var bottom = Math.max(100, y + 30);
    return '<ellipse cx="' + o(-9.5) + '" cy="' + n(y + 13 * k) + '" rx="' + n(9 * k) + '" ry="' + n(4.5 * k) + '" fill="#ff5f86" opacity=".32"/>' +
      '<path d="M' + o(-3.5) + ',' + n(y) + ' C' + o(-8.5) + ',' + n(y + 15 * k) + ' ' + o(0.5) + ',' + n(y + 29 * k) + ' ' + o(-6.5) + ',' + n(bottom) +
      ' L' + o(2.5) + ',' + n(bottom) + ' C' + o(8.5) + ',' + n(y + 29 * k) + ' ' + o(0.5) + ',' + n(y + 15 * k) + ' ' + o(3.5) + ',' + n(y) + ' Z" fill="#8fd3ff" opacity=".88" stroke="#fff" stroke-width="1"/>' +
      '<path class="flow" d="M' + n(x) + ',' + n(y + 1) + ' C' + o(-3.5) + ',' + n(y + 15 * k) + ' ' + o(3.5) + ',' + n(y + 29 * k) + ' ' + o(-2) + ',' + n(bottom) + '" fill="none" stroke="#fff" stroke-width="' + n(1.6 * k) + '" stroke-linecap="round" opacity=".9"/>';
  };
  // where each stream leaves the round photo, for the falling drops
  var exit = function (x, side) {
    var dx = x + side * -2 * k - 50;
    return [n(x + side * -2 * k), n(50 + Math.sqrt(Math.max(0, 2500 - dx * dx)) - 2)];
  };
  var a = exit(f.l[0], 1), b = exit(f.r[0], -1);
  var drop = function (p, cls) {
    return '<path class="drop' + cls + '" d="M' + p[0] + ',' + p[1] + ' c2.5,4 3.5,6 0,9 c-3.5,-3 -2.5,-5 0,-9 Z" fill="#6cc4f7"/>';
  };
  return '<svg viewBox="0 0 100 100" aria-hidden="true"><defs><clipPath id="adTearClip"><circle cx="50" cy="50" r="50"/></clipPath></defs>' +
    '<g clip-path="url(#adTearClip)">' + tear(f.l[0], f.l[1], 1) + tear(f.r[0], f.r[1], -1) + '</g>' +
    drop(a, '') + drop(b, ' d2') + '</svg>';
}
function crying(name) { return '<span class="cry">' + face(name, 'pbig') + tearsSvg(name) + '</span>'; }

function procrastinator(list) {
  var now = Date.now();
  var due = list.filter(function (a) { return a.date && a.date <= D.today; });
  var rows = D.members.map(function (m) {
    var waits = [], owed = [];
    due.forEach(function (a) {
      var at = a.ratedAt && a.ratedAt[m];
      if (a.ratings[m] == null) { var d = lateDays(a, now); if (d > 0) { waits.push(d); owed.push({ a: a, d: d }); } }
      else if (at) waits.push(lateDays(a, at));
    });
    return { m: m, v: avgOf(waits), n: waits.length, owed: owed };
  });
  var h = '<div class="section-title">The Procrastinator</div><div class="card procrast">';
  var counted = rows.filter(function (r) { return r.v != null; });
  if (!counted.length) {
    return h + '<div class="t1">No slackers on record yet</div><div class="t2">Rating times are tracked from Nov 10 on. Rate late and this is where you\'ll end up.</div></div>';
  }
  counted.sort(function (x, y) { return (y.v - x.v) || (y.owed.length - x.owed.length); });
  var worst = counted[0];
  var dd = function (v) { return v < 0.95 ? Math.round(v * 24) + 'h' : v.toFixed(1) + 'd'; };
  // A tie is anyone whose average shows the same as the worst one.
  var tied = counted.filter(function (r) { return dd(r.v) === dd(worst.v); });
  var onTime = function (r) { return r.v != null && dd(r.v) === '0h'; };
  // Nobody is a procrastinator until someone is actually late.
  var anyLate = !onTime(worst);
  var fast = anyLate && counted.length > tied.length && !counted.some(onTime) ? counted[counted.length - 1] : null;
  var names = tied.map(function (r) { return esc(r.m); });
  var nameLine = names.length > 1 ? names.slice(0, -1).join(', ') + ' &amp; ' + names[names.length - 1] : names[0];
  // Short pills under the name instead of a long sentence.
  var pills = '<span class="pill">' + dd(worst.v) + ' late on avg</span>';
  var owing = tied.filter(function (r) { return r.owed.length; });
  if (owing.length === 1 && tied.length === 1) pills += '<span class="pill bad">owes ' + owing[0].owed.length + '</span>';
  else if (owing.length && owing.every(function (r) { return r.owed.length === owing[0].owed.length; }) && owing.length === tied.length)
    pills += '<span class="pill bad">' + (tied.length === 2 ? 'both' : 'all') + ' owe ' + owing[0].owed.length + '</span>';
  else owing.forEach(function (r) { pills += '<span class="pill bad">' + esc(r.m) + ' owes ' + r.owed.length + '</span>'; });

  if (anyLate) {
  h += '<div class="crown"><div class="pwrap' + (tied.length === 2 ? ' duo' : tied.length > 2 ? ' trio' : '') + '">' +
    tied.slice(0, 3).map(function (r) { return crying(r.m); }).join('') + '<span class="snail" aria-hidden="true">🐌</span></div><div class="min0">' +
    '<div class="c-red lbl">' + (tied.length > 1 ? (isAll() ? 'Tied of all time' : 'Tied for procrastinator') : (isAll() ? 'Procrastinator of all time' : 'Reigning procrastinator')) + '</div>' +
    '<h3>' + nameLine + '</h3><div class="meta">' + pills + '</div></div></div>';

  } else {
    h += '<div class="crown"><div class="bigemoji pwrap">🎧</div><div><div class="c-gold lbl">No procrastinator</div><h3>Everyone\'s on time</h3></div></div>';
  }
  var max = Math.max.apply(null, counted.map(function (r) { return r.v; })) || 1;
  h += '<div class="c-muted lbl sub first">Days late (clock starts Monday)</div><div class="bars">';
  rows.slice().sort(function (x, y) { return (x.v == null) - (y.v == null) || y.v - x.v; }).forEach(function (r) {
    var isFast = fast && r.m === fast.m;
    var tag = r.owed.length ? '<span class="owes">owes ' + r.owed.length + '</span>' : isFast ? '<span class="zap">⚡ fastest</span>' : onTime(r) ? '<span class="zap">on time</span>' : '';
    h += '<div class="row' + (isFast ? ' fast' : '') + '"><span>' + face(r.m, 'tiny') + esc(r.m) + '</span>' +
      '<div class="track"><div class="fill" style="width:' + (r.v == null || onTime(r) ? 0 : Math.max(3, r.v / max * 100)) + '%"></div></div>' +
      '<span class="val">' + tag + (onTime(r) ? '' : '<span>' + (r.v == null ? '–' : dd(r.v)) + '</span>') + '</span></div>';
  });
  h += '</div>';

  // Only once the Tuesday after the album's Thursday has come (a day past the grace Monday) and it's still unrated.
  // One line per album, with everyone who still owes it.
  var byAlbum = {}, shame = [];
  rows.forEach(function (r) { r.owed.forEach(function (o) {
    if (o.d < 1) return;
    var s = byAlbum[o.a.row];
    if (!s) { s = byAlbum[o.a.row] = { a: o.a, d: o.d, ms: [] }; shame.push(s); }
    s.ms.push(r.m);
  }); });
  shame.sort(function (x, y) { return y.d - x.d; });
  if (shame.length) {
    h += '<div class="c-red lbl sub">Wall of shame</div><ul class="shame">';
    shame.slice(0, 5).forEach(function (s) {
      h += '<li onclick="openAlbum(' + s.a.row + ')"><span class="faces2">' + s.ms.map(function (m) { return face(m, 'tiny'); }).join('') + '</span>' +
        '<span class="al"><b>' + esc(s.a.album) + '</b><small>' + s.ms.map(esc).join(', ') + '</small></span><span class="days">' + Math.floor(s.d) + 'd late</span></li>';
    });
    h += '</ul>';
    if (shame.length > 5) h += '<div class="mt4 t2">+' + (shame.length - 5) + ' more overdue</div>';
  }
  return h + '</div>';
}

/* ---------- album detail ---------- */

/* The album page that's open, as it was built, so fresh numbers can go into it in place (albumFresh). */
var albumShown = null;
function openAlbum(row) {
  var a = albumByRow(row); if (!a) return;
  var fromMember = memberOpen; memberOpen = null; // opened from a profile: offer a way back to it
  var p = albumParts(a);
  // The top bar stays put while the page scrolls under it (albumScroll): clear over the art, then solid with the title in it.
  var h = '<div class="abar">' +
    (fromMember ? '<button class="pback" onclick="openMember(\'' + jsq(fromMember) + '\')">‹<span class="pbn"> ' + esc(fromMember) + '\'s profile</span></button>' : '') +
    '<div class="abt" aria-hidden="true">' + esc(a.album) + '</div>' +
    '<button class="close" onclick="closeAlbum()" aria-label="Close">×</button></div><div class="mhero">' + artFor(a) +
    p.head + p.tiles + '</div>' + p.rest;
  albumShown = { row: a.row, from: fromMember, head: p.head, tiles: p.tiles, rest: p.rest, keys: p.keys };
  document.getElementById('modal').innerHTML = h;
  openScrim(true);
  albumGlow(a);
  coverTilt();
  motionCover(a);
  runCounts(document.getElementById('modal'));
  loadSongLinks(a);
}
/* An album page in pieces: the title block, the tiles under it, and everything below the art (ratings, song picks,
   buttons). keys: one per member (their score, comment, and whether it's hidden), to tell whose rating changed;
   the "vs group" bit moves with every new score, so it doesn't count. */
function albumParts(a) {
  var r = rankOf(a);
  var soon = a.date && a.date > D.today;
  var medal = r && r <= 3 ? ' · ' + ['Gold', 'Silver', 'Bronze'][r - 1] : '';
  var hid = veiled(a);
  var head = '<div class="mhead"><h2>' + albumLink(a) + '</h2><div class="by">' + artistLink(a) + '</div>' +
      ((a.genre || a.year) ? '<div class="ameta">' + [a.genre, a.year].filter(Boolean).map(esc).join(' · ') + '</div>' : '') +
      '<div class="eyebrow">' + (a.shared ? 'Heard it before · shared ' + esc(fmtDate(a.date, true)) : esc(a.season) + ' · ' + (soon ? 'Coming ' : 'Picked ') + esc(fmtDate(a.date, true))) + '</div></div>';
  var tiles = '<div class="mbody"><div class="tiles"><div class="tile" style="background:' + color(a.pickedBy) + '"><b>' + (a.shared ? 'Shared by' : 'Picked by') + '</b><span class="who2">' + face(a.pickedBy, 'mini') + esc(a.pickedBy) + '</span></div>' +
    '<div class="tile"><b>Group avg</b><span>' + (a.avg == null ? 'Not rated yet' : hid ? 'Hidden until you rate' : cnt(a.avg) + ' <span class="stars">' + stars(a.avg) + '</span>') + '</span></div>' +
    (a.shared ? '<div class="tile"><b>Alongside</b><span>' + esc((shareMain(a) || {}).album || 'That week\'s pick') + '</span></div>'
      : '<div class="tile"><b>' + esc(a.season) + ' rank</b><span>' + (hid ? 'Hidden until you rate' : r ? '#' + r + ' of ' + (seasonRanks[a.season] || []).length + medal : a.avg != null ? 'Starts at ' + MIN_RANKED + ' rated' : 'Not ranked yet') + '</span></div>') + '</div></div>';
  var rows = [], keys = [], h = '';

  if (!soon) {
    D.members.forEach(function (m) {
      var v = a.ratings[m];
      var extra = '';
      keys.push(JSON.stringify([hid && m !== rateState.member, v, a.comments[m] || '']));
      if (hid && m !== rateState.member) {
        rows.push('<tr><td class="n" style="background:' + color(m) + '" onclick="openMember(\'' + jsq(m) + '\')"><span class="nm">' + face(m, 'tiny') + esc(m) + '</span></td><td><b>' +
          (v == null ? '<span class="muted">Not rated</span>' : '<span class="hidr">Rated ✓</span>') + '</b></td></tr>');
        return;
      }
      if (a.comments[m]) extra += '<div class="take"><span class="said">' + esc(a.comments[m]) + '</span></div>';
      rows.push('<tr><td class="n" style="background:' + color(m) + '" onclick="openMember(\'' + jsq(m) + '\')"><span class="nm">' + face(m, 'tiny') + esc(m) + '</span></td><td><b>' + (v == null ? '<span class="muted">Not rated</span>' : num(v)) + '</b> <span class="stars">' + stars(v) + '</span>' +
        (v != null && a.avg != null ? ' <span class="muted">' + (v - a.avg >= 0 ? '+' : '') + (v - a.avg).toFixed(1) + ' vs group</span>' : '') + extra + '</td></tr>');
    });
    var mine = rateState.member ? a.ratings[rateState.member] : null;
    var rm = (canRemove(a) ? '<button class="btn danger" onclick="confirmRemove(' + a.row + ')">Remove album</button>' : '') +
      (canRemoveShare(a) ? '<button class="btn danger" onclick="confirmRemoveShare(' + a.row + ')">Remove share</button>' : '');
    h += '<div class="ml0 section-title">Ratings</div>' + (hid ? veilBox(a) : '') + '<table class="rt">' + rows.join('') +
      '</table>' + (hid ? '' : songPicks(a)) + (rm ? '<div class="actions">' + rm + '</div>' : '') +
      (a.shared ? '<div class="phint">A bonus album ' + esc(a.pickedBy) + ' already knows. Rate it if you like; it doesn\'t count toward the leaderboard.</div>' : '') +
      // Pinned to the bottom of the screen while you scroll the ratings and comments.
      '<div class="rate-dock"><button class="btn primary' + (mine != null ? ' mine' : '') + '" onclick="closeAlbum();goRate(' + a.row + ')">' +
        (mine != null ? 'Your score: ' + num(mine) + '<span class="yours">· Edit</span>' : 'Rate this album') + '</button></div>';
  } else if (canRemove(a)) {
    h += '<div class="actions">' +
      (a.pickedBy === rateState.member ? '<button class="btn ghost" onclick="closeAlbum();startChange(' + a.row + ')">Change my pick</button>' : '') +
      '<button class="btn danger" onclick="confirmRemove(' + a.row + ')">Remove album</button></div>';
  }
  return { head: head, tiles: tiles, rest: h, keys: keys };
}
/* Fresh numbers came in while an album page is open (a notification opens it from the copy saved on the phone,
   then the app checks the server). Put the new tiles, ratings and song picks in place without rebuilding the art
   or moving the scroll, and give whatever changed a short gold glow so it's easy to spot. */
function albumFresh() {
  var s = document.getElementById('scrim'), m = document.getElementById('modal'), was = albumShown;
  if (!was || !s.classList.contains('on') || s.classList.contains('closing') || !s.classList.contains('albumview')) return;
  var a = albumByRow(was.row);
  if (!a) return; // removed in the meantime: leave the page as it is
  var p = albumParts(a);
  if (p.head !== was.head) {
    // A changed pick (new title or date): build the whole page again, at the same spot.
    var y = s.scrollTop;
    memberOpen = was.from; openAlbum(a.row);
    s.scrollTop = y; albumLayout(); albumScroll();
    return;
  }
  if (p.tiles === was.tiles && p.rest === was.rest) return;
  var hero = m.querySelector('.mhero');
  if (!hero) return;
  if (p.tiles !== was.tiles) {
    var old = hero.querySelector('.mbody');
    var before = htmlBits(was.tiles).querySelectorAll('.tile'), after = htmlBits(p.tiles).querySelectorAll('.tile');
    if (old) { old.insertAdjacentHTML('afterend', p.tiles); hero.removeChild(old); }
    Array.prototype.forEach.call(hero.querySelectorAll('.mbody .tile'), function (t, i) {
      if (!before[i] || !after[i] || before[i].outerHTML !== after[i].outerHTML) t.classList.add('fresh');
    });
  }
  if (p.rest !== was.rest) {
    while (hero.nextSibling) m.removeChild(hero.nextSibling);
    m.insertAdjacentHTML('beforeend', p.rest);
    var trs = m.querySelectorAll('table.rt tr');
    p.keys.forEach(function (k, i) { if (k !== was.keys[i] && trs[i]) trs[i].classList.add('fresh'); });
    loadSongLinks(a);
  }
  was.tiles = p.tiles; was.rest = p.rest; was.keys = p.keys;
  albumLayout(); albumScroll();
}
function htmlBits(html) { var t = document.createElement('template'); t.innerHTML = html; return t.content; }
/* Every song someone picked as a favorite or least favorite, in track order, with whose pick it was. */
function songPicks(a) {
  var picks = {}, order = [];
  var add = function (song, m, kind) {
    if (!song) return;
    if (!picks[song]) { picks[song] = { love: [], hate: [] }; order.push(song); }
    picks[song][kind].push(m);
  };
  D.members.forEach(function (m) { add(a.fav[m], m, 'love'); add(a.least[m], m, 'hate'); });
  if (!order.length) return '';
  var tracks = a.tracks || [];
  // Track order first; songs not on the loaded tracklist go at the end.
  order.sort(function (x, y) {
    var i = tracks.indexOf(x), j = tracks.indexOf(y);
    return (i < 0 ? 1e4 : i) - (j < 0 ? 1e4 : j);
  });
  var faces = function (list) {
    return list.map(function (m) { return '<span title="' + esc(m) + '">' + face(m, 'tiny') + '</span>'; }).join('');
  };
  var pickers = D.members.filter(function (m) { return a.fav[m] || a.least[m]; }).length;
  var h = '<div class="ml0 section-title">Song picks</div><ul class="sp">';
  order.forEach(function (song) {
    var p = picks[song], n = tracks.indexOf(song);
    h += '<li><span class="tn">' + (n < 0 ? '' : n + 1) + '</span>' +
      '<span class="sn">' + songLink(a, song) + (p.love.length && p.hate.length ? '<span class="tag warn">Split</span>'
        : song === songName(a.groupFav) && p.love.length > 1 ? '<span class="tag">Most loved</span>'
        : song === songName(a.groupLeast) && p.hate.length > 1 ? '<span class="tag warn">Most disliked</span>' : '') + '</span>' +
      '<span class="pk">' + (p.love.length ? '<span class="lv">♥</span>' + faces(p.love) : '') +
      (p.hate.length ? '<span class="dl">✕</span>' + faces(p.hate) : '') + '</span></li>';
  });
  h += '</ul>';
  if (pickers < D.members.length) h += '<div class="sp-note">' + pickers + ' of ' + D.members.length + ' have picked songs so far.</div>';
  return h;
}

/* ---------- profile ---------- */

function openProfile() {
  memberOpen = null;
  var m = rateState.member, h = '<button class="close" onclick="closeAlbum()" aria-label="Close">×</button>';
  if (!m) {
    document.getElementById('modal').innerHTML = h + notMember().replace('class="card"', 'class=""');
    openScrim();
    return;
  }
  var due = D.albums.filter(function (a) { return !a.date || a.date <= D.today; });
  var picks = D.albums.filter(function (a) { return a.pickedBy === m; });
  var pickAvg = avgOf(picks.map(function (a) { return a.avg; }));
  var given = due.map(function (a) { return a.ratings[m]; }).filter(function (v) { return v != null; });
  var owed = due.filter(function (a) { return missingFor(a, m).length; }).reverse();
  var pending = myPending(m), slot = slotFor(m);
  var top = due.filter(function (a) { return a.ratings[m] != null; }).sort(function (x, y) { return y.ratings[m] - x.ratings[m]; })[0];

  h += '<div class="phead">' + face(m, 'pbig') +
    '<div><h2>' + esc(m) + '</h2><div class="t2">Signed in on this phone</div></div></div>';

  h += '<div class="fhead"><div class="ml0 section-title">Your Top 4</div><button class="linkish" onclick="openFavEdit()">' + (favsOf(m).length ? 'Edit' : 'Add') + '</button></div>' +
    favRow(m) + '<div class="mt8" style="margin-bottom:16px"><button class="linkish" onclick="openMember(rateState.member)">See your profile the way the club does ›</button></div>';

  h += '<div class="mb8 eyebrow">All seasons</div><div class="tiles">' +
    '<div class="tile"><b>Albums rated</b><span>' + given.length + ' of ' + due.length + '</span></div>' +
    '<div class="tile"><b>Avg you give</b><span>' + (given.length ? fmt(avgOf(given)) : '–') + '</span></div>' +
    '<div class="tile"><b>Your picks</b><span>' + picks.length + (pickAvg != null ? ' · ' + fmt(pickAvg) + ' avg' : '') + '</span></div>' +
    '</div>';
  if (top) h += '<div class="note">Your favorite so far: <b>' + esc(top.album) + '</b> (' + num(top.ratings[m]) + ', ' + esc(top.season) + ')</div>';

  h += '<div class="ml0 section-title">Your next pick</div>';
  if (pending) h += '<div class="next">' + img(pending, 'thumb') + '<div><div class="eyebrow">' + esc(fmtDate(pending.date, true)) + seasonTag(pending.date) + '</div><div class="t1">' + esc(pending.album) + '</div><div class="t2">' + esc(pending.artist) + '</div></div>' +
    '<div class="vstack"><button class="btn ghost" onclick="closeAlbum();startChange(' + pending.row + ')">Change</button>' +
    '<button class="btn danger" onclick="confirmRemove(' + pending.row + ')">Remove</button></div></div>';
  else if (slot) h += '<div class="slot next empty"><div><div class="t1">Nothing lined up yet</div><div class="t2">Your next turn is ' + esc(fmtDate(slot.date, true)) + seasonTag(slot.date) + '.</div></div>' +
    '<button class="btn gold" onclick="closeAlbum();show(\'add\')">Add album</button></div>';
  else h += '<div class="muted">You don\'t have another turn in the weeks that are open so far.</div>';
  h += '<div class="mt8"><button class="linkish" onclick="closeAlbum();show(\'add\')">Pick order, bonus share and what\'s coming up ›</button></div>';

  h += '<div class="ml0 section-title">Still to finish</div>';
  h += owed.length ? '<ul class="owe">' + owed.slice(0, 8).map(function (a) {
    return '<li><a href="#" onclick="closeAlbum();goRate(' + a.row + ');return false">' + esc(a.album) + '</a><span class="muted">' + missingFor(a, m).join(', ') + '</span></li>';
  }).join('') + '</ul>' + (owed.length > 8 ? '<div class="mt8 t2">Plus ' + (owed.length - 8) + ' more on the Rate page.</div>' : '')
    : '<div><b>You\'re all caught up.</b></div>';

  h += '<button class="setlink" onclick="openSettings()">' + COG + '<span><b>Settings</b><small>Album format, motion, colors, notifications and more</small></span><i>›</i></button>';
  document.getElementById('modal').innerHTML = h;
  openScrim();
}

/* ---------- settings ----------
 * Everything you can change lives on one page behind the cog in the header. */
var COG = '<svg class="ti" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
function openSettings() {
  memberOpen = null;
  var m = rateState.member;
  var h = '<button class="close" onclick="closeAlbum()" aria-label="Close">×</button>' +
    '<div class="shead"><span class="sicon">' + COG + '</span><div><h2>Settings</h2><div class="t2">' + (m ? 'Signed in as ' + esc(m) : 'Not signed in as a member') + '</div></div></div>';
  // Album format (vinyl, CD, cassette) is resting while the album popup shows its art edge to edge: formatBox() brings it back.
  h += '<div class="sgroup"><div class="ml0 section-title">Motion</div>' + motionBox() + '</div>';
  h += '<div class="sgroup"><div class="ml0 section-title">Appearance</div>' + themeSeg() + xmasBox() + '</div>';
  if (m) {
    h += '<div class="sgroup"><div class="ml0 section-title">Album colors</div>' + albumThemeBox() + '</div>';
    h += '<div class="sgroup"><div class="ml0 section-title">Listen on</div>' + platformSeg() + '</div>';
    h += '<div class="sgroup"><div class="ml0 section-title">Scores before I rate</div>' + veilSeg() + '</div>';
    h += '<div class="sgroup"><div class="ml0 section-title">Notifications</div><div id="pushBox">' + pushBox() + '</div></div>';
  }
  h += '<div class="mt16 actions"><button class="btn ghost" onclick="signOut()">Sign out</button></div>';
  var sc = document.getElementById('scrim'), was = sc.classList.contains('on'), y = sc.scrollTop;
  document.getElementById('modal').innerHTML = h;
  openScrim();
  if (was && document.querySelector('#modal .shead')) sc.scrollTop = y;
  if (m) pushCheck();
}

/* ---------- album formats ----------
 * Each member picks what slides out from behind the cover when they open an album: a vinyl record,
 * a CD (with a jewel case on the cover) or a cassette (with turning reels). Saved to the account.
 * Covers everywhere else stay plain; the settings cards show a small preview (inFormat). */
var FORMATS = [['vinyl', 'Vinyl'], ['cd', 'CD'], ['cassette', 'Cassette']];
var formatPending = '', formatMsg = '';
function formatOf(m) {
  var f = D && D.formats && D.formats[m];
  return f === 'cd' || f === 'cassette' ? f : 'vinyl';
}
/* What sits behind the cover. Cassette reels are drawn so the right one shows past the cover. */
function mediaBits(f) {
  if (f === 'cd') return '<span class="cd"></span>';
  if (f === 'cassette') return '<span class="tape"><i class="win"></i><i class="reel l"></i><i class="reel r"></i></span>';
  return '<span class="rec"></span>';
}
/* A small cover (Top 4, club picks) with its format peeking out. */
function inFormat(f, art) {
  return '<span class="fbox fmt-' + f + '"><span class="fm">' + mediaBits(f) + '</span><span class="fart">' + art + '</span></span>';
}
/* Your own format: what slides out from behind the cover when you open an album. */
function myFormat() { return rateState.member ? formatOf(rateState.member) : 'vinyl'; }
/* The big cover in the album popup, in your format. */
function discFor(a) {
  var f = myFormat(), mov = movTag(a);
  return '<div class="disc fmt-' + f + '"><div class="vinyl">' + mediaBits(f) + '</div><span class="cwrap' + (mov ? ' hasmov' : '') + '">' + img(a, 'cover') + mov + '</span></div>';
}
/* The album popup's art, like an Apple Music album page. Live albums (Apple's motion art): the clip fills the top of the
 * screen edge to edge, under the status bar, and fades into the album's color; tall (3:4) with Apple's tall cut, or our
 * own tall version of the square clip. Not live but with Apple's tall still art (Continuum): the same full width art,
 * still (artTall, lined up like the clips by the Motion covers workflow). Others (or when the clip can't play): Apple's still album page,
 * the cover centered with rounded corners and a soft shadow on the album's color, title below. */
function artFor(a) {
  /* Not live, but Apple gave it a tall still album page picture (Continuum): full width like the live covers, just still. */
  if (!a.motion && a.artTall && a.cover) {
    return '<div class="aart tall still"><img class="cover poster" src="' + esc(a.artTall) + '" data-cover="' + esc(a.cover) +
      '" alt="" onerror="artTallFail(this)"><span class="ablur"></span><span class="afade"></span></div>';
  }
  if (!a.motion || !a.cover || stillArt()) return insetArt(a.cover, img(a, 'cover'));
  /* The clip's first frame shows right away (the poster, cached by warmPosters), and the clip starts over the same
     frame, so the art doesn't jump from the still cover to the moving one. */
  return '<div class="aart hasmov' + (a.motionTall ? ' tall' : '') + '"><img class="cover poster" src="' + esc(posterOf(a.motionTall || a.motion)) +
    '" data-cover="' + esc(a.cover) + '" alt="" onerror="posterFail(this)">' + movTag(a, a.motionTall) + '<span class="ablur"></span><span class="afade"></span></div>';
}
/* Apple's still album page look: the cover centered, rounded, glowing. */
function insetArt(cover, coverImg) {
  return '<div class="aart inset"><span class="icov">' + (cover ? '<img class="amb" src="' + esc(cover) + '" alt="" aria-hidden="true">' : '') + coverImg + '</span></div>';
}
/* The tall still art didn't load: the still album page look instead. */
function artTallFail(el) {
  el.onerror = null;
  var c = el.getAttribute('data-cover'), box = el.closest('.aart');
  if (box) box.outerHTML = insetArt(c, '<img class="cover" src="' + esc(c) + '" alt="">');
  if (typeof albumLayout === 'function') albumLayout();
}
/* A clip's poster: its first frame, saved next to it by the Motion covers workflow. */
function posterOf(url) { return String(url || '').replace(/\.mp4(\?.*)?$/, '.jpg'); }
/* No poster yet (clip saved before posters existed): the still cover, sitting where the art will be. */
function posterFail(el) { el.onerror = null; el.classList.remove('poster'); el.src = el.getAttribute('data-cover'); }
/* Load every live album's poster in the background once, so any album opens with its art already there. */
var postersWarm = false;
function warmPosters() {
  if (postersWarm || !D || !D.albums) return;
  postersWarm = true;
  var still = stillArt(); // live albums show the still cover then, but tall still art shows either way
  var go = function () {
    D.albums.forEach(function (a) {
      var u = !a.cover ? '' : a.motion ? (still ? '' : posterOf(a.motionTall || a.motion)) : a.artTall || '';
      if (u) { var i = new Image(); i.decoding = 'async'; i.src = u; }
    });
  };
  if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 3000 }); else setTimeout(go, 1200);
}
/* Clips won't play: Moving covers off, Reduce Motion, Low Data Mode. */
function stillArt() {
  return calm() || document.documentElement.classList.contains('stillcovers') || !!(navigator.connection && navigator.connection.saveData);
}
/* A clip stopped. In the popup, its poster stays if it loaded (the live art, just still, so nothing jumps);
   otherwise the art goes back to the still album page look. */
function unlive(box) {
  box.classList.remove('hasmov', 'moving');
  var p = box.querySelector('.cover.poster');
  if (!box.classList.contains('aart') || !(p && p.complete && p.naturalWidth)) {
    box.classList.remove('tall');
    if (box.classList.contains('aart')) box.classList.add('inset');
  }
}
/* Apple Music's own motion art, when the album has it (the Motion covers workflow saves it). playMotion starts it. */
function movTag(a, src) {
  return a && a.motion && a.cover ? '<video class="mov" muted playsinline loop preload="none" disablepictureinpicture aria-hidden="true"' +
    (src ? ' data-src="' + esc(src) + '"' : '') + '></video>' : '';
}
/* Like Apple Music: the still cover shows first, then the clip fades in over it once it's actually playing
 * (Apple's first frame matches the cover, so it looks like the cover comes to life). Anything that stops it
 * (moving covers off, Reduce Motion, Low Data Mode, Low Power Mode blocking autoplay, a failed load)
 * leaves the still cover (in the popup, with its usual drift). box: the element holding the .mov video. */
function playMotion(box, a) {
  var v = box && box.querySelector('.mov');
  if (!v || !a || !a.motion) return;
  var still = function () { unlive(box); v.pause(); v.removeAttribute('src'); };
  if (stillArt()) { still(); return; }
  v.muted = true;
  v.addEventListener('playing', function () { box.classList.add('moving'); }, { once: true });
  v.addEventListener('error', still, { once: true });
  v.src = v.getAttribute('data-src') || a.motion; // the popup's tall cut, or the square clip
  var p = v.play();
  if (p && p.catch) p.catch(still);
}
/* The album popup's cover. The Home cover rests behind it while it's open. */
function motionCover(a) {
  homeMotionPause(true);
  playMotion(document.querySelector('#modal .aart, #modal .cwrap'), a);
}
/* This week's cover on Home. */
function homeMotion() {
  var h = document.querySelector('#app .hero .hart');
  if (h) playMotion(h, albumByRow(Number(h.closest('.hero').getAttribute('data-row'))));
}
function homeMotionPause(pause) {
  var v = document.querySelector('#app .hart.moving .mov');
  if (!v) return;
  if (pause) v.pause(); else { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
}
/* scope: the popup (closing it) or the whole page (moving covers turned off). */
function stopMotion(scope) {
  Array.prototype.forEach.call((scope || document.getElementById('modal')).querySelectorAll('.mov'), function (v) {
    v.pause(); unlive(v.parentNode); v.removeAttribute('src');
  });
}
function formatSample() {
  var me = rateState.member, w = thisWeek(), fav = favsOf(me)[0];
  return (fav && fav.cover && fav) || (w && w.cover && w) || null;
}
function formatBox() {
  var me = rateState.member, cur = formatOf(me), sample = formatSample();
  var art = sample ? '<img src="' + esc(artAt(sample.cover, THUMB_PX)) + '" alt="">' : '<span class="fnone">♪</span>';
  var h = '<div class="fmtpick" role="radiogroup" aria-label="Album format">' + FORMATS.map(function (o) {
    return '<button role="radio" aria-checked="' + (cur === o[0]) + '" class="' + (cur === o[0] ? 'on' : '') + '" onclick="setFormat(\'' + o[0] + '\')">' +
      inFormat(o[0], art) + '<b>' + o[1] + '</b></button>';
  }).join('') + '</div>';
  return '<div id="formatBox">' + h + '<div class="mt8 t2">' + esc(formatMsg || 'What slides out from behind the cover when you open an album.') + '</div></div>';
}
function refreshFormatBox() { var el = document.getElementById('formatBox'); if (el) el.outerHTML = formatBox(); }
/* Shows right away, then saves to the account. Goes back if the server says no. */
function setFormat(f) {
  var me = rateState.member; if (!me || !D) return;
  var before = formatOf(me);
  if (before === f) return;
  D.formats = D.formats || {};
  D.formats[me] = f; formatPending = f; formatMsg = '';
  storeSet('ad.data', JSON.stringify(D));
  refreshFormatBox(); safeRedraw();
  api('setFormat', [f]).then(function () {
    if (formatPending === f) formatPending = '';
  }, function (e) {
    if (formatPending !== f) return;
    formatPending = ''; D.formats[me] = before; storeSet('ad.data', JSON.stringify(D));
    formatMsg = 'Couldn\'t save: ' + errText(e); refreshFormatBox(); formatMsg = ''; safeRedraw();
  });
}

/* ---------- motion ----------
 * Two switches, saved on this phone: moving covers (records spin, CDs catch the light, tape reels
 * turn, the big cover drifts and tilts) and every animation in the app. The phone's own Reduce
 * Motion setting still turns everything off too. */
function coversMoving() { return storeGet('ad.covers') !== 'off'; }
function motionOn() { return storeGet('ad.motion') !== 'off'; }
function applyMotion() {
  var r = document.documentElement;
  r.classList.toggle('nomotion', !motionOn());
  r.classList.toggle('stillcovers', !motionOn() || !coversMoving());
  if (r.classList.contains('stillcovers') && typeof stopMotion === 'function') stopMotion(document);
}
function toggleCovers() { if (!motionOn()) return; storeSet('ad.covers', coversMoving() ? 'off' : 'on'); applyMotion(); refreshMotionBox(); }
function toggleMotion() { storeSet('ad.motion', motionOn() ? 'off' : 'on'); applyMotion(); refreshMotionBox(); }
function motionBox() {
  var all = motionOn(), cov = all && coversMoving(), sys = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  return '<div id="motionBox"><div class="pushlist">' +
    '<button class="pushrow" role="switch" aria-checked="' + cov + '"' + (all ? '' : ' aria-disabled="true"') + ' onclick="toggleCovers()"><span><b>Moving covers</b><small>' +
      (all ? 'Albums with Apple Music motion art play it at the top of the album' : 'Off while all animations are off') + '</small></span><i class="tgl' + (cov ? ' on' : '') + '"></i></button>' +
    '<button class="pushrow" role="switch" aria-checked="' + all + '" onclick="toggleMotion()"><span><b>Animations</b><small>Slides, fades, confetti and everything else that moves</small></span><i class="tgl' + (all ? ' on' : '') + '"></i></button>' +
    '</div>' + (sys && all ? '<div class="mt8 t2">Reduce Motion is on in your phone\'s settings, so the app is keeping still anyway.</div>' : '') + '</div>';
}
function refreshMotionBox() { var el = document.getElementById('motionBox'); if (el) el.outerHTML = motionBox(); }
/* The big cover leans toward your finger (or mouse) and catches a shine. */
function coverTilt() {
  var w = document.querySelector('#modal .cwrap');
  if (!w || calm()) return;
  var reset = function () { w.style.removeProperty('--rx'); w.style.removeProperty('--ry'); w.style.removeProperty('--sx'); w.classList.remove('tilting'); };
  w.addEventListener('pointermove', function (e) {
    if (calm() || document.documentElement.classList.contains('stillcovers')) return;
    var b = w.getBoundingClientRect(), x = (e.clientX - b.left) / b.width - 0.5, y = (e.clientY - b.top) / b.height - 0.5;
    w.classList.add('tilting');
    w.style.setProperty('--rx', (-y * 14).toFixed(2) + 'deg');
    w.style.setProperty('--ry', (x * 14).toFixed(2) + 'deg');
    w.style.setProperty('--sx', Math.round((x + 0.5) * 100) + '%');
  });
  w.addEventListener('pointerleave', reset);
  w.addEventListener('pointercancel', reset);
  w.addEventListener('pointerup', function (e) { if (e.pointerType !== 'mouse') reset(); });
}

/* ---------- member profiles and Top 4 ----------
 * Every member can pin their four favorite albums of all time to their profile, like
 * Letterboxd's four favorite films, chosen from albums the club has rated. Tap a member
 * (Stats > Members, or a name in an album's ratings) to see their profile. */
var FAV_MAX = 4;
var favState = { query: '', busy: false };
var memberOpen = null; // whose profile is showing in the popup
function favsOf(m) { return (D && D.favorites && D.favorites[m]) || []; }
function favKey(album, artist) { return String(album || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + '|' + String(artist || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
/* The club album a favorite matches, if the club has listened to it. */
function favClub(f) {
  var k = favKey(f.album, f.artist);
  return D.albums.concat(D.shared || []).filter(function (a) { return a.album && favKey(a.album, a.artist) === k; })[0] || null;
}
function favUrl(f) {
  var q = encodeURIComponent(f.album + ' ' + f.artist);
  return platformPref() === 'spotify' ? 'https://open.spotify.com/search/' + q + '/albums' : 'https://music.apple.com/us/search?term=' + q;
}
/* One poster in a Top 4 row. Club albums open their popup; anything else opens on the member's platform. */
function favPoster(f, i, small) {
  var art = f.cover ? '<img src="' + esc(small ? artAt(f.cover, THUMB_PX) : f.cover) + '" alt="" decoding="async">' : '<span class="fnone">' + esc(f.album.charAt(0)) + '</span>';
  var cap = small ? '' : '<span class="fcap"><b>' + esc(f.album) + '</b><span>' + esc(f.artist) + (f.year ? ' · ' + esc(f.year) : '') + '</span></span>';
  var club = small ? null : favClub(f);
  var title = esc(f.album + ' by ' + f.artist);
  if (small) return '<span class="fslot" title="' + title + '">' + art + '</span>';
  if (club) return '<button class="fslot" title="' + title + '" onclick="openAlbum(' + club.row + ')">' + art + '<span class="fclub">Club pick</span>' + cap + '</button>';
  return '<a class="fslot" href="' + esc(favUrl(f)) + '" target="_blank" rel="noopener" title="' + title + '">' + art + cap + '</a>';
}
/* The four slots. own: empty slots invite you to add; otherwise they stay blank. */
function favRow(m, small) {
  var list = favsOf(m), own = m === rateState.member, h = '<div class="favs' + (small ? ' small' : '') + '">';
  for (var i = 0; i < FAV_MAX; i++) {
    if (list[i]) h += favPoster(list[i], i, small);
    else if (own && !small) h += '<button class="fslot empty" onclick="openFavEdit()" aria-label="Add a favorite album"><span>+</span></button>';
    else h += '<span class="fslot empty"></span>';
  }
  return h + '</div>';
}

function openMember(m) {
  if (!D || D.members.indexOf(m) < 0) return;
  memberOpen = m;
  var own = m === rateState.member;
  var list = unveiled(D.albums);
  var due = D.albums.filter(function (a) { return !a.date || a.date <= D.today; });
  var picks = D.albums.filter(function (a) { return a.pickedBy === m; }).slice().reverse();
  var pickAvg = avgOf(unveiled(picks).map(function (a) { return a.avg; }));
  var given = list.map(function (a) { return a.ratings[m]; }).filter(function (v) { return v != null; });
  var rated = due.filter(function (a) { return a.ratings[m] != null; }).length;
  var top = list.filter(function (a) { return a.ratings[m] != null; }).sort(function (x, y) { return y.ratings[m] - x.ratings[m]; })[0];
  var twin = pairStats(list).filter(function (p) { return p.a === m || p.b === m; }).sort(function (x, y) { return x.gap - y.gap; })[0];
  var favs = favsOf(m);

  var h = '<button class="close" onclick="closeAlbum()" aria-label="Close">×</button>' +
    '<div class="phead mprof" style="--mc:' + color(m) + '">' + face(m, 'pbig') +
    '<div><h2>' + esc(m) + (own ? '<span class="you">You</span>' : '') + '</h2><div class="t2">' +
      picks.length + (picks.length === 1 ? ' pick' : ' picks') + ' · rated ' + rated + ' of ' + due.length + '</div></div></div>';

  h += '<div class="fhead"><div class="ml0 section-title">' + (own ? 'Your' : esc(m) + '\'s') + ' Top 4</div>' +
    (own ? '<button class="linkish" onclick="openFavEdit()">' + (favs.length ? 'Edit' : 'Add') + '</button>' : '') + '</div>';
  if (!favs.length && !own) h += '<div class="favs-none">' + esc(m) + ' hasn\'t picked a Top 4 yet.</div>';
  else h += favRow(m) + (own && !favs.length ? '<div class="mt8 t2">Pin your four favorite albums of all time. Everyone in the club sees them here.</div>' : '');

  h += '<div class="mt16 tiles mtiles">' +
    '<div class="tile"><b>Picks avg</b><span>' + (pickAvg == null ? '–' : fmt(pickAvg)) + '</span></div>' +
    '<div class="tile"><b>Avg they give</b><span>' + (given.length ? fmt(avgOf(given)) : '–') + '</span></div>' +
    '<div class="tile"><b>Taste twin</b><span>' + (twin ? esc(twin.a === m ? twin.b : twin.a) : '–') + '</span></div></div>';
  if (top) h += '<div class="note">Highest club rating: <b>' + esc(top.album) + '</b> (' + num(top.ratings[m]) + ', ' + esc(top.season) + ')</div>';

  h += '<div class="ml0 section-title">' + (own ? 'Your' : 'Their') + ' club picks</div>';
  if (!picks.length) h += '<div class="muted">No picks yet.</div>';
  else h += '<div class="mpicks">' + picks.map(function (a) {
    var soon = a.date && a.date > D.today;
    return '<button class="mpick" onclick="openAlbum(' + a.row + ')">' + img(a, 'cover') +
      '<span class="t1">' + esc(a.album) + '</span><span class="t2">' + (soon ? 'Coming ' + esc(fmtDate(a.date)) : a.avg == null || veiled(a) ? esc(a.season) : fmt(a.avg) + ' avg') + '</span></button>';
  }).join('') + '</div>';
  h += memberMore(m);
  if (own) h += '<div class="mt16"><button class="linkish" onclick="openSettings()">Settings ›</button></div>';
  document.getElementById('modal').innerHTML = h;
  var sc = document.getElementById('scrim'), was = sc.classList.contains('on');
  openScrim();
  if (was) sc.scrollTop = 0;
}

/* Editing your Top 4: search Apple's catalog (same search as Add Album), tap to add, reorder, remove. */
function openFavEdit() {
  var me = rateState.member; if (!me) return;
  memberOpen = null;
  var list = favsOf(me), full = list.length >= FAV_MAX;
  var h = '<button class="close" onclick="closeAlbum()" aria-label="Close">×</button><div class="pr40"><div class="eyebrow">Your profile</div>' +
    '<h2 class="mt4 mb8">Top 4 albums</h2><div class="t2">Your four favorites from the albums the club has rated. Everyone in the club sees these on your profile.</div></div>';
  h += '<div class="mt16 fedit">';
  for (var i = 0; i < FAV_MAX; i++) {
    var f = list[i];
    if (!f) { h += '<div class="fe empty"><span class="fslot empty"><span>' + (i + 1) + '</span></span></div>'; continue; }
    h += '<div class="fe"><span class="fslot">' + (f.cover ? '<img src="' + esc(artAt(f.cover, THUMB_PX)) + '" alt="">' : '<span class="fnone">' + esc(f.album.charAt(0)) + '</span>') + '</span>' +
      '<div class="fname">' + esc(f.album) + '</div>' +
      '<div class="fctl">' +
        '<button onclick="favMove(' + i + ',-1)" aria-label="Move left"' + (i === 0 ? ' disabled' : '') + '>‹</button>' +
        '<button onclick="favRemove(' + i + ')" aria-label="Remove ' + esc(f.album) + '">×</button>' +
        '<button onclick="favMove(' + i + ',1)" aria-label="Move right"' + (i === list.length - 1 ? ' disabled' : '') + '>›</button>' +
      '</div></div>';
  }
  h += '</div>';
  if (full) h += '<div class="mt12 t2">All four spots are filled. Remove one to add something else.</div>';
  else {
    h += '<div class="mt16 searchrow"><input type="search" id="favQ" placeholder="Search albums the club has rated" value="' + esc(favState.query) + '" oninput="favFilter(this.value)" autocomplete="off"></div>' +
      '<div id="favRes">' + favResults() + '</div>';
  }
  h += '<div class="msg" id="favMsg"></div><div class="mt16 actions"><button class="btn gold" onclick="favDone()">Done</button></div>';
  var sc = document.getElementById('scrim'), was = sc.classList.contains('on'), y = sc.scrollTop;
  document.getElementById('modal').innerHTML = h;
  openScrim();
  if (was) sc.scrollTop = y;
}
function favDone() { favState.query = ''; openMember(rateState.member); }
function favError(t) { var el = document.getElementById('favMsg'); if (el) { el.className = 'msg err'; el.textContent = t; } }
/* Only albums the club has already rated (any score from anyone) can go in a Top 4. The server checks this too. */
function favPool() {
  var me = rateState.member;
  return D.albums.concat(D.shared || []).filter(function (a) { return a.album && a.count > 0; }).sort(function (x, y) {
    var mx = x.ratings[me], my = y.ratings[me];
    return (my == null ? -1 : my) - (mx == null ? -1 : mx) || (y.avg || 0) - (x.avg || 0);
  });
}
function favResults() {
  var me = rateState.member, q = favKey(favState.query, '').replace(/\|$/, '');
  var have = {}; favsOf(me).forEach(function (x) { have[favKey(x.album, x.artist)] = 1; });
  var pool = favPool().filter(function (a) { return !q || favKey(a.album + ' ' + a.artist, '').indexOf(q) >= 0; });
  if (!pool.length) return '<div class="note">' + (q ? 'No rated club album matches that.' : 'Nothing has been rated yet.') + '</div>';
  return '<div class="results">' + pool.map(function (a) {
    var in4 = have[favKey(a.album, a.artist)], mine = a.ratings[me];
    var tag = in4 ? 'In your Top 4' : mine != null ? 'You gave it ' + num(mine) : veiled(a) ? 'You haven\'t rated it' : 'Group ' + fmt(a.avg);
    return '<button class="res" onclick="favAdd(' + a.row + ')"' + (in4 ? ' disabled' : '') + '>' + img(a, 'cover') +
      '<div class="info"><div class="t1">' + esc(a.album) + '</div><div class="t2">' + esc(a.artist) + (a.year ? ' · ' + esc(a.year) : '') + '</div>' +
      '<span class="tag">' + tag + '</span></div></button>';
  }).join('') + '</div>';
}
function favFilter(v) { favState.query = v; var el = document.getElementById('favRes'); if (el) el.innerHTML = favResults(); }
/* Saves the new list. The screen updates right away and goes back if the server says no. */
function favSave(next, done) {
  var me = rateState.member, before = favsOf(me).slice();
  if (favState.busy) return;
  favState.busy = true;
  D.favorites = D.favorites || {};
  D.favorites[me] = next;
  openFavEdit();
  api('setFavorites', [next]).then(function (saved) {
    favState.busy = false;
    D.favorites[me] = saved;
    if (done) done();
    if (!memberOpen && document.querySelector('#modal .fedit')) openFavEdit();
    safeRedraw();
  }, function (e) {
    favState.busy = false;
    D.favorites[me] = before;
    if (document.querySelector('#modal .fedit')) { openFavEdit(); favError(errText(e)); } else toast(e.message);
  });
}
function favAdd(row) {
  var a = albumByRow(row), list = favsOf(rateState.member);
  if (!a || !a.count || list.length >= FAV_MAX) return;
  favSave(list.concat([{ album: a.album, artist: a.artist, year: a.year || '', cover: a.cover || '' }]), function () {
    if (favsOf(rateState.member).length >= FAV_MAX) favState.query = '';
  });
}
function favRemove(i) { var l = favsOf(rateState.member).slice(); l.splice(i, 1); favSave(l); }
function favMove(i, d) {
  var l = favsOf(rateState.member).slice(), j = i + d;
  if (j < 0 || j >= l.length) return;
  var t = l[i]; l[i] = l[j]; l[j] = t;
  favSave(l);
}

/* ---------- remove an album ---------- */

function confirmRemove(row) {
  var a = albumByRow(row); if (!a) return;
  var h = '<button class="close" onclick="closeAlbum()" aria-label="Close">×</button>' +
    '<div class="pr40 stat">' + img(a, 'thumb') + '<div><div class="c-red eyebrow">Remove album</div>' +
    '<div class="lead t1">' + esc(a.album) + '</div><div class="t2">' + esc(a.artist) + ' · ' + esc(fmtDate(a.date, true)) + '</div></div></div>' +
    '<div class="note">This removes your pick. Nobody has rated it yet, so nothing else is lost. ' + esc(fmtDate(a.date)) + ' stays ' + esc(a.pickedBy) + '\'s turn.</div>' +
    '<div class="actions"><button class="btn danger solid" id="rmBtn" onclick="doRemove(' + a.row + ')">Remove it</button>' +
    '<button class="btn ghost" onclick="closeAlbum()">Keep it</button></div><div class="msg" id="rmMsg"></div>';
  document.getElementById('modal').innerHTML = h;
  openScrim();
}
function doRemove(row) {
  var btn = document.getElementById('rmBtn'); btn.disabled = true; btn.textContent = 'Removing…';
  api('removePick', [row, false]).then(function (res) {
    prep(res.data); closeAlbum();
    addState.changeRow = null; addState.picked = null;
    show(view);
    toast('Removed ' + res.album + '.');
  }, function (e) {
    btn.disabled = false; btn.textContent = 'Remove it';
    var m = document.getElementById('rmMsg'); m.className = 'msg err'; m.textContent = errText(e);
  });
}

/* Shows the popup from the top and stops the page behind it from scrolling. */
var closeTimer = null;
function openScrim(isAlbum) {
  var s = document.getElementById('scrim'), m = document.getElementById('modal');
  clearTimeout(closeTimer);
  s.classList.remove('closing');
  m.classList.toggle('album', !!isAlbum);
  s.classList.toggle('albumview', !!isAlbum); // album popups fill the screen, art first
  if (!isAlbum) { m.classList.remove('glowing'); albumShown = null; }
  s.classList.add('on');
  s.scrollTop = 0;
  if (isAlbum) { albumLayout(); albumScroll(); } else s.classList.remove('sda');
  document.body.classList.add('locked');
  popupOpen = true; syncBack();
}
/* Popup slides away, then hides. swipedMs: a swipe is already sliding it off, so just hide it after that long. */
function closeAlbum(swipedMs) {
  var s = document.getElementById('scrim');
  if (!flowOpen) document.body.classList.remove('locked'); // Cover Flow underneath keeps the page still
  if (popupOpen) { popupOpen = false; syncBack(); }
  stopMotion();
  homeMotionPause(false);
  albumShown = null;
  if (!s.classList.contains('on')) return;
  if (typeof swipedMs === 'number') {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(function () { s.classList.remove('on', 'closing'); scrimGone(); }, swipedMs);
    return;
  }
  if (calm()) { s.classList.remove('on'); scrimGone(); return; }
  s.classList.add('closing');
  clearTimeout(closeTimer);
  closeTimer = setTimeout(function () { s.classList.remove('on', 'closing'); scrimGone(); }, 220);
}
/* The popup is gone. If fresh numbers came in while it covered the page, draw the page again now
   (refresh leaves a covered page alone, see viewStale). */
function scrimGone() {
  if (viewStale && D && safeToRedraw()) show(view);
}
document.getElementById('scrim').addEventListener('click', function (e) { if (e.target.id === 'scrim') closeAlbum(); });

/* ---------- album page scroll, like Apple Music ----------
 * The top bar (close, back) stays put. As the page scrolls, the live art slides up slower than the page and
 * blurs as it goes; when the title reaches the bar, the bar turns solid in the album's color and the title
 * moves into it. Scroll back up and it all unwinds. Animations off: the bar still works, the art just scrolls.
 * Sets on the popup: --ay (how far the art lags), --ab (art blur), --p (bar solid), --t (title in the bar). */
var abarRaf = 0, abarSolidAt = Infinity;
/* Browsers that tie CSS animations to scrolling (Safari 26+, Chrome) run the art drift, blur, solid bar and title on
 * their animation thread, in step with the scroll at the screen's full refresh rate. JavaScript then only measures
 * where each effect starts and ends, when the layout changes, instead of on every scroll frame. */
var SDA_OK = !!(window.CSS && CSS.supports && CSS.supports('animation-timeline: scroll()') && CSS.supports('scroll-timeline: --a block'));
/* The title fades into the bar over 26px of scroll. end: how far past the start of that fade the page can scroll.
 * A page that stops partway through finishes the fade right at its end, so the title never rests half faded. */
function titleFade(end) { return end > 0 && end < 26 ? [Math.min(0, end - 12), end] : [0, 26]; }
function albumSda() { return SDA_OK && !calm(); }
/* Measures the album page for scroll-driven mode: the scroll spots where each effect runs.
 * The page is only as long as what's on it (at least the screen, from the CSS). A short page (an upcoming pick, few
 * ratings) may stop before the title reaches the bar, or not scroll at all; it never gets blank space added to get there. */
function albumLayout() {
  var s = document.getElementById('scrim');
  if (!s.classList.contains('albumview') || !s.classList.contains('on')) { s.classList.remove('sda'); return; }
  var m = document.getElementById('modal'), bar = m.querySelector('.abar'), h2 = m.querySelector('.mhead h2'), art = m.querySelector('.aart');
  if (!bar || !h2) { s.classList.remove('sda'); return; }
  var sda = albumSda();
  s.classList.toggle('sda', sda);
  if (!sda) { abarSolidAt = Infinity; return; }
  // Layout positions, not on-screen boxes: the page may still be sliding up (transformed) when this runs.
  // The bar sticks to the top (below the popup's top padding on wide screens), so the title's distance below it is
  // its spot in the page - scroll - padding - bar height.
  var top = m.offsetTop + h2.parentNode.offsetTop + h2.offsetTop - (parseFloat(getComputedStyle(s).paddingTop) || 0), bh = bar.offsetHeight, hh = h2.offsetHeight;
  var p1 = top - bh, p0 = p1 - 90, t0 = p1 + hh * 0.35, abr = art ? art.offsetHeight * 0.55 : 215;
  var tf = titleFade(s.scrollHeight - s.clientHeight - t0);
  m.style.setProperty('--p0', Math.round(p0) + 'px'); m.style.setProperty('--p1', Math.round(p1) + 'px');
  m.style.setProperty('--t0', Math.round(t0 + tf[0]) + 'px'); m.style.setProperty('--t1', Math.round(t0 + tf[1]) + 'px');
  m.style.setProperty('--abr', Math.max(1, Math.round(abr)) + 'px');
  abarSolidAt = p0 + 90 * 0.55;
  bar.classList.toggle('solid', s.scrollTop > abarSolidAt);
}
function albumScroll() {
  abarRaf = 0;
  var s = document.getElementById('scrim');
  if (!s.classList.contains('albumview') || !s.classList.contains('on')) return;
  var m = document.getElementById('modal'), bar = m.querySelector('.abar');
  if (s.classList.contains('sda')) { if (bar) bar.classList.toggle('solid', s.scrollTop > abarSolidAt); return; } // the rest moves by itself
  var h2 = m.querySelector('.mhead h2'), art = m.querySelector('.aart');
  if (!bar || !h2) return;
  var clamp = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  var y = Math.max(0, s.scrollTop), still = calm();
  var d = h2.getBoundingClientRect().top - bar.getBoundingClientRect().bottom; // title's distance below the bar
  var past = -d - h2.offsetHeight * 0.35, tf = titleFade(past + s.scrollHeight - s.clientHeight - y); // px past the start of the title's fade
  var p = clamp(1 - d / 90), t = clamp((past - tf[0]) / (tf[1] - tf[0]));
  var ab = art && !still ? clamp(y / (art.offsetHeight * 0.55)) : 0;
  m.style.setProperty('--ay', (still ? 0 : Math.round(y * 0.4)) + 'px');
  m.style.setProperty('--ab', ab.toFixed(3));
  m.style.setProperty('--p', p.toFixed(3));
  m.style.setProperty('--t', t.toFixed(3));
  bar.classList.toggle('solid', p > 0.55);
}
(function () {
  var s = document.getElementById('scrim');
  var tick = function () { if (!abarRaf) abarRaf = requestAnimationFrame(albumScroll); };
  var relayout = 0, later = function () { if (!relayout) relayout = requestAnimationFrame(function () { relayout = 0; albumLayout(); albumScroll(); }); };
  s.addEventListener('scroll', tick, { passive: true });
  window.addEventListener('resize', later);
  // the page's height changes (art, fonts, ratings loading): measure the scroll spots again
  if (window.ResizeObserver) new ResizeObserver(later).observe(document.getElementById('modal'));
})();

/* ---------- swipe a popup away ----------
 * Like an iPhone sheet: when the popup is scrolled to the top, pull it down and it follows your finger
 * while the dim behind it fades. Let go past about a third of the way (or flick) and it slides off and closes;
 * otherwise it springs back. Scrolling up, sideways drags, sliders and text boxes work as before. */
(function () {
  var s = document.getElementById('scrim'), m = document.getElementById('modal'), t = null, raf = 0;
  function skip(el) {
    for (; el && el !== s; el = el.parentElement) {
      var tag = el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) return true;
    }
    return false;
  }
  function paint() {
    raf = 0; if (!t) return;
    var dy = Math.max(0, t.dy), H = window.innerHeight;
    m.style.transform = 'translateY(' + dy + 'px)';
    if (t.r) m.style.borderRadius = (t.r * Math.min(1, dy / 36)).toFixed(1) + 'px'; // corners round off over the first bit of the pull
    s.style.setProperty('--dim', Math.max(0, 1 - dy / (H * 0.8)).toFixed(3)); // the dim layer's opacity (compositor only)
  }
  function reset() {
    m.style.transition = m.style.transform = m.style.borderRadius = ''; s.style.removeProperty('--dim'); s.style.removeProperty('--dimT');
    s.classList.remove('dragging');
  }
  s.addEventListener('touchstart', function (e) {
    t = null;
    if (!s.classList.contains('on') || s.classList.contains('closing') || e.touches.length !== 1) return;
    if (s.scrollTop > 0 || skip(e.target)) return;
    var p = e.touches[0];
    t = { x0: p.clientX, y0: p.clientY, dy: 0, mode: '?', pts: [{ y: p.clientY, at: e.timeStamp }] };
  }, { passive: true });
  s.addEventListener('touchmove', function (e) {
    if (!t) return;
    if (e.touches.length !== 1) { end(); return; }
    var p = e.touches[0], dx = p.clientX - t.x0, dy = p.clientY - t.y0;
    if (t.mode === '?') {
      if (Math.hypot(dx, dy) < 8) return;
      // only a downward, mostly vertical pull from the very top grabs the popup
      if (dy <= 0 || Math.abs(dx) > dy || s.scrollTop > 0 || e.cancelable === false) { t = null; return; }
      t.mode = 'y'; t.y0 = p.clientY - 8; dy = p.clientY - t.y0;
      // a full screen page (square corners) rounds its corners to the screen's curve while it's pulled, like Apple Music
      var cs = getComputedStyle(m), r = parseFloat(cs.getPropertyValue('--sheet-r')) || 0;
      t.r = r > (parseFloat(cs.borderTopLeftRadius) || 0) ? r : 0;
      s.classList.add('dragging');
      m.style.transition = 'none'; s.style.setProperty('--dimT', '0s');
    }
    if (e.cancelable) e.preventDefault(); // the popup moves instead of the page rubber-banding
    t.dy = dy;
    t.pts.push({ y: p.clientY, at: e.timeStamp }); if (t.pts.length > 6) t.pts.shift();
    if (!raf) raf = requestAnimationFrame(paint);
  }, { passive: false });
  function speed() { // px per ms over the last ~100ms, so a quick flick counts
    var pts = t.pts, last = pts[pts.length - 1], k = pts.length - 1;
    while (k > 0 && last.at - pts[k - 1].at < 100) k--;
    var dt = last.at - pts[k].at; return dt > 0 ? (last.y - pts[k].y) / dt : 0;
  }
  function end() {
    if (!t) return;
    if (t.mode !== 'y') { t = null; return; }
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    var dy = Math.max(0, t.dy), v = speed(), H = window.innerHeight, r = t.r; t = null;
    if (dy > Math.min(160, H * 0.3) || (v > 0.5 && dy > 30)) {
      // off it goes: keep sliding down from where the finger left it, then close for real
      var ms = calm() ? 0 : Math.round(Math.max(140, Math.min(320, (H - dy) / Math.max(v, 1.6))));
      m.style.transition = 'transform ' + ms + 'ms cubic-bezier(.3,.6,.4,1)';
      s.style.setProperty('--dimT', ms + 'ms');
      m.style.transform = 'translateY(' + (H + 40) + 'px)';
      if (r) m.style.borderRadius = r + 'px'; // stays rounded as it slides away
      s.style.setProperty('--dim', '0');
      closeAlbum(ms);
      setTimeout(reset, ms + 30);
    } else {
      // not far enough: spring back up
      m.style.transition = 'transform .32s cubic-bezier(.2,.9,.3,1.15), border-radius .26s ease';
      s.style.setProperty('--dimT', '.32s');
      m.style.transform = 'translateY(0)'; s.style.setProperty('--dim', '1');
      if (r) m.style.borderRadius = '0px'; // squares back up as it settles
      setTimeout(function () { if (!t) reset(); }, 340);
    }
  }
  s.addEventListener('touchend', end);
  s.addEventListener('touchcancel', end);
})();

/* ---------- phone back button ----------
 * Android's back button (and back gestures) walks browser history. The app keeps
 * up to three history entries of its own: one while you're on a tab other than Home,
 * one more while Rate or Add Album is open over a tab other than Home, and one more while a popup is open. So back closes the popup, then returns to Home,
 * and only leaves the app from Home. */
var popupOpen = false, backTimer = null, backWaiting = false;
function backWanted() { return (D && view !== 'home' ? 1 : 0) + (D && SUBS[view] && subFrom !== 'home' ? 1 : 0) + (flowOpen ? 1 : 0) + (popupOpen ? 1 : 0) + (typeof PHOTO !== 'undefined' && PHOTO.view ? 1 : 0); }
function backHave() { var st = history.state; return st && st.adLvl ? st.adLvl : 0; }
/* Called after anything that changes the tab or opens/closes a popup. Batched, so
 * "close popup then switch tab" in one tap settles to one history change. */
// The app sets its own scroll spot on every tab change; don't let back/forward put an old one back afterwards.
try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (e) {}
function syncBack() {
  if (typeof flowArm === 'function') flowArm(); // a popup opening or closing changes whether sideways shows Cover Flow
  if (!window.history || !history.pushState) return;
  clearTimeout(backTimer);
  backTimer = setTimeout(function () {
    if (backWaiting) return; // a history.go is still landing; popstate runs us again
    var want = backWanted(), have = backHave();
    if (want > have) { for (var i = have + 1; i <= want; i++) history.pushState({ adLvl: i }, ''); }
    else if (want < have) { backWaiting = true; history.go(want - have); }
  }, 0);
}
window.addEventListener('popstate', function () {
  if (backWaiting) { backWaiting = false; syncBack(); return; } // our own cleanup, not the user
  if (PHOTO.view) photoClose();
  else if (popupOpen) closeAlbum();
  else if (flowOpen) closeFlow();
  else if (D && SUBS[view]) show(subFrom);
  else if (D && view !== 'home') show('home');
  syncBack();
});


/* ---------- motion helpers ---------- */

function calm() { return document.documentElement.classList.contains('nomotion') || !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
/* A number that counts up when it first appears. */
function cnt(v) { return '<span class="cnt" data-v="' + v + '">' + fmt(v) + '</span>'; }
function runCounts(root) {
  if (calm()) return;
  Array.prototype.forEach.call(root.querySelectorAll('.cnt'), function (el, i) {
    var v = Number(el.dataset.v); if (isNaN(v)) return;
    var start = null, delay = 120 + Math.min(i, 14) * 45, dur = 750;
    el.textContent = (0).toFixed(2);
    requestAnimationFrame(function f(t) {
      if (start === null) start = t + delay;
      var p = Math.min(1, Math.max(0, (t - start) / dur)), e = 1 - Math.pow(1 - p, 3);
      el.textContent = (v * e).toFixed(2);
      if (p < 1) requestAnimationFrame(f);
    });
  });
}

/* Slides the gold underline to the current tab. */
var inkReady = false;
function inkT(x, w) { return 'translate3d(' + x.toFixed(1) + 'px,0,0) scaleX(' + (w / 100).toFixed(4) + ')'; } // .ink is 100px wide
function moveInk() {
  var nav = document.getElementById('nav'), ink = document.getElementById('ink'), b = nav && nav.querySelector('button.on');
  if (!ink || !b || !b.offsetWidth) return;
  if (!inkReady) ink.classList.remove('ready');
  ink.style.transform = inkT(b.offsetLeft, b.offsetWidth);
  if (!inkReady) { void ink.offsetWidth; ink.classList.add('ready'); inkReady = true; }
  if (nav.scrollWidth > nav.clientWidth) {
    var left = b.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2;
    try { nav.scrollTo({ left: left, behavior: calm() ? 'auto' : 'smooth' }); } catch (e) { nav.scrollLeft = left; }
  }
}
window.addEventListener('resize', function () { inkReady = false; moveInk(); });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { inkReady = false; moveInk(); });

/* Album color glow: reads the main color of a tiny copy of the cover art. Falls back to the picker's color. */
var ART = null;
function hexRgb(h) { h = String(h || '').replace('#', ''); if (h.length !== 6) return '108 92 157'; return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }).join(' '); }
function pickColor(d) {
  var r = 0, g = 0, b = 0, w = 0, ar = 0, ag = 0, ab = 0, n = 0;
  for (var i = 0; i < d.length; i += 4) {
    var R = d[i], G = d[i + 1], B = d[i + 2];
    ar += R; ag += G; ab += B; n++;
    var mx = Math.max(R, G, B), mn = Math.min(R, G, B), l = (mx + mn) / 510;
    var sat = mx === mn ? 0 : (mx - mn) / (255 - Math.abs(mx + mn - 255));
    var wt = sat * sat * Math.max(0, 1 - Math.abs(l - .5) * 1.6);
    r += R * wt; g += G * wt; b += B * wt; w += wt;
  }
  var c = w > n * .02 ? [r / w, g / w, b / w] : [ar / n, ag / n, ab / n];
  var luma = .299 * c[0] + .587 * c[1] + .114 * c[2];
  if (luma < 70) c = c.map(function (x) { return x + (255 - x) * .3; }); // lift very dark covers so the glow shows
  return c.map(function (x) { return Math.round(x); }).join(' ');
}
/* The main color of a cover as "r g b", or null if it can't be read. Cached on this phone by cover address. */
function coverRgb(cover, cb) {
  if (!ART) { try { ART = JSON.parse(storeGet('ad.artColors') || '{}'); } catch (e) { ART = {}; } }
  if (!cover) { cb(null); return; }
  if (ART[cover]) { cb(ART[cover]); return; }
  var small = cover.replace(/\/\d+x\d+[a-z-]*\.(jpg|jpeg|png|webp)$/i, '/40x40bb.jpg');
  var im = new Image();
  im.crossOrigin = 'anonymous';
  im.onload = function () {
    try {
      var c = document.createElement('canvas'); c.width = c.height = 24;
      var x = c.getContext('2d'); x.drawImage(im, 0, 0, 24, 24);
      var rgb = pickColor(x.getImageData(0, 0, 24, 24).data);
      ART[cover] = rgb; storeSet('ad.artColors', JSON.stringify(ART));
      cb(rgb);
    } catch (e) { cb(null); }
  };
  im.onerror = function () { cb(null); };
  im.src = small;
}
function artColor(a, cb) {
  var fallback = hexRgb(color(a.pickedBy, true));
  coverRgb(a.cover, function (rgb) { cb(rgb || fallback); });
}
function albumGlow(a) {
  var m = document.getElementById('modal');
  m.dataset.row = a.row;
  m.classList.remove('glowing');
  m.style.setProperty('--glow', hexRgb(color(a.pickedBy, true)));
  artColor(a, function (rgb) {
    if (String(m.dataset.row) !== String(a.row)) return; // a different album opened meanwhile
    m.style.setProperty('--glow', rgb);
    requestAnimationFrame(function () { m.classList.add('glowing'); });
  });
}

/* Home hero: once the cover's main color is known, tint the ambience with it (cached after the first read). */
function heroGlow() {
  var el = document.querySelector('#app .card.hero'); if (!el) return;
  var a = (D.albums || []).filter(function (x) { return String(x.row) === el.dataset.row; })[0]; if (!a) return;
  artColor(a, function (rgb) { if (el.isConnected) el.style.setProperty('--glow', rgb); });
}

/* Confetti burst, from an element if given, otherwise from the middle of the screen. */
function confetti(from) {
  if (calm()) return;
  var W = window.innerWidth, H = window.innerHeight, dpr = window.devicePixelRatio || 1;
  var c = document.createElement('canvas'); c.className = 'confetti'; c.width = W * dpr; c.height = H * dpr;
  var x = c.getContext('2d'); x.scale(dpr, dpr); document.body.appendChild(c);
  var ox = W / 2, oy = H * .55;
  if (from && from.getBoundingClientRect) { var rc = from.getBoundingClientRect(); if (rc.width) { ox = rc.left + rc.width / 2; oy = Math.min(H - 20, Math.max(40, rc.top)); } }
  var cols = ['#d99a09', '#ffec99', '#6c5c9d', '#3d3557', '#1db954', '#fa2d48'];
  for (var k in COLORS) cols.push(COLORS[k]);
  if (xmasOn()) cols = ['#c62839', '#1f7a4d', '#ffc94d', '#ffffff', '#e5484d', '#35b36b', '#bfe3f2'];
  var P = [];
  for (var i = 0; i < 150; i++) {
    P.push({ x: ox + (Math.random() - .5) * 40, y: oy, vx: (Math.random() - .5) * 13, vy: -(Math.random() * 13 + 6),
      r: Math.random() * 6 + 5, a: Math.random() * 6.28, va: (Math.random() - .5) * .35, c: cols[i % cols.length], round: Math.random() < .3 });
  }
  var t0 = null, tl = null;
  requestAnimationFrame(function f(t) {
    if (t0 === null) t0 = tl = t;
    var e = t - t0, k = Math.min(3, (t - tl) / (1000 / 60)); tl = t; // k: this frame's length in 60Hz frames
    var dv = Math.pow(.985, k), dw = Math.pow(.995, k);
    x.clearRect(0, 0, W, H);
    x.globalAlpha = Math.max(0, 1 - Math.max(0, e - 1400) / 600);
    P.forEach(function (p) {
      p.vy += .33 * k; p.vx *= dv; p.vy *= dw; p.x += p.vx * k; p.y += p.vy * k; p.a += p.va * k;
      x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c;
      if (p.round) { x.beginPath(); x.arc(0, 0, p.r / 2.4, 0, 6.28); x.fill(); }
      else x.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2 * (0.6 + Math.abs(Math.sin(p.a * 2))));
      x.restore();
    });
    if (e < 2000) requestAnimationFrame(f); else c.remove();
  });
}

/* ---------- helpers ---------- */

/* ---------- hide scores until you rate (Nov 30, 2026) ----------
 * On an album you haven't rated yet, everyone else's scores, comments and song picks stay
 * hidden (and it stays out of your leaderboard and stats) so nobody sways you before you
 * listen. Never on your own pick (you don't rate it). "Peek anyway" lifts it for one album,
 * and Profile > Scores before I rate turns it off. Both are remembered on this phone. */
var PEEK = (function () { try { return JSON.parse(storeGet('ad.peek') || '{}') || {}; } catch (e) { return {}; } })();
function veilOn() { return storeGet('ad.veil') !== 'off'; }
function veiled(a) {
  var m = rateState.member;
  return !!(a && m && veilOn() && a.count > 0 && !isSoon(a) && a.pickedBy !== m && a.ratings[m] == null && !PEEK[a.row]);
}
function unveiled(list) { return list.filter(function (a) { return !veiled(a); }); }
function peek(row) {
  PEEK[row] = true; storeSet('ad.peek', JSON.stringify(PEEK));
  var sc = document.getElementById('scrim'), top = sc.scrollTop;
  buildRanks(); openAlbum(row); sc.scrollTop = top; safeRedraw();
}
/* Redraw the tab under the popup in place (no scroll jump, no entrance animation). */
function safeRedraw() { if (D && ['home', 'albums', 'stats'].indexOf(view) >= 0) show(view, true); }
function setVeil(on) {
  storeSet('ad.veil', on ? 'on' : 'off');
  document.querySelectorAll('#veilSeg button').forEach(function (b) { b.classList.toggle('on', (b.getAttribute('data-v') === 'on') === on); });
  buildRanks(); safeRedraw();
}
function veilSeg() {
  var on = veilOn();
  return '<div class="seg" id="veilSeg"><button data-v="on" class="' + (on ? 'on' : '') + '" onclick="setVeil(true)">Hidden</button>' +
    '<button data-v="off" class="' + (on ? '' : 'on') + '" onclick="setVeil(false)">Shown</button></div>' +
    '<div class="mt8 t2">Hidden keeps everyone else\'s scores, comments and song picks out of sight until you\'ve rated an album.</div>';
}
function veilBox(a) {
  return '<div class="veil"><span class="lk" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></span>' +
    '<div><b>Scores are hidden until you rate</b><div class="t2">' + a.count + ' of ' + D.members.length + ' have rated. Their scores, comments and song picks show once yours is in, so nobody sways you.</div>' +
    '<button class="linkish" onclick="peek(' + a.row + ')">Peek anyway</button></div></div>';
}

function albumByRow(row) { row = Number(row); return D.albums.concat(D.shared || []).filter(function (a) { return a.row === row; })[0]; }
function vals(a) { return D.members.map(function (m) { return a.ratings[m]; }).filter(function (v) { return v != null; }); }
function avgOf(arr) { arr = arr.filter(function (v) { return v != null; }); return arr.length ? arr.reduce(function (s, v) { return s + v; }, 0) / arr.length : null; }
function kv(k, v) { return '<div class="kv"><span class="muted">' + k + '</span><b>' + v + '</b></div>'; }
function statCard(label, col, a, line) {
  return '<div class="ptr card" onclick="openAlbum(' + a.row + ')"><div class="stat">' + img(a, 'thumb') + '<div><div class="lbl" style="color:' + col + '">' + esc(label) + '</div>' +
    '<div class="lead t1">' + esc(a.album) + '</div><div class="t2">' + line + '</div></div></div></div>';
}
function pairStats(list) {
  list = list || D.albums;
  var out = [];
  for (var i = 0; i < D.members.length; i++) for (var j = i + 1; j < D.members.length; j++) {
    var a = D.members[i], b = D.members[j], diffs = [];
    list.forEach(function (x) { if (x.ratings[a] != null && x.ratings[b] != null) diffs.push(Math.abs(x.ratings[a] - x.ratings[b])); });
    if (diffs.length >= 2) out.push({ a: a, b: b, gap: avgOf(diffs), n: diffs.length });
  }
  return out;
}

/* ---------- actions ---------- */

/* ---------- Cover Flow ----------
 * Full screen carousel of every album the club has picked or shared, like the old iPod.
 * Drag or flick sideways (it keeps gliding), tap a side cover to jump to it, tap the middle one to flip it
 * over for the tracklist (♥ = someone's favorite song). Arrow keys work too.
 * Opens from the button at the top of Albums. The season pills narrow it down; All is the default. */
var FLOW = null, flowOpen = false;
function flowList(season, heard) {
  var inS = function (a) { return season === 'all' || season === 'heard' || a.season === season; };
  var list = heard ? (D.shared || []).filter(function (a) { return shareOut(a) && inS(a); }) : D.albums.filter(inS);
  return list.sort(function (x, y) {
    var dx = x.date || '', dy = y.date || '';
    return dx < dy ? -1 : dx > dy ? 1 : ((x.shared ? 1 : 0) - (y.shared ? 1 : 0)) || (x.row - y.row);
  });
}
/* Phones: Cover Flow comes up by itself when the phone is turned sideways and goes away when it's turned back,
 * like the iPod. Computers and tablets get the button instead. Closing it with × keeps it closed until the phone
 * has been upright again. Uses the screen's orientation, not the page size, so an Android keyboard doesn't trip it. */
var flowDismissed = false;
function flowPhone() {
  return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) && Math.min(screen.width, screen.height) <= 600;
}
function flowLandscape() {
  var t = screen.orientation && screen.orientation.type;
  if (t) return t.indexOf('landscape') === 0;
  if (typeof window.orientation === 'number') return Math.abs(window.orientation) === 90;
  return window.innerWidth > window.innerHeight;
}
function flowTyping() { var ae = document.activeElement; return !!(ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName) && !/checkbox|radio/.test(ae.type || '')); }
/* Albums with Sheet showing: turning sideways just widens the grid. Every other tab (even with Sheet picked on Albums) still opens Cover Flow. */
function flowSheetHere() { return view === 'albums' && sheetMode(); }
/* html.sheetland: phone sideways on Albums > Sheet, which slims the header to one row. */
function sheetLand() {
  var on = !!D && flowSheetHere() && flowPhone() && flowLandscape(), el = document.documentElement;
  if (el.classList.contains('sheetland') === on) return;
  el.classList.toggle('sheetland', on);
  inkReady = false; moveInk(); // the tabs moved, so the gold underline jumps to the new spot
  repaintHeader();
}
function flowWanted() { return flowPhone() && !flowDismissed && !!D && !!storeGet('ad.session') && !popupOpen && !flowTyping() && !flowSheetHere(); }
/* html.flowauto: turning sideways right now would bring up Cover Flow. With it, CSS shows Cover Flow's black
 * backdrop in the very same frame the phone turns (and hides it the moment it turns back), before any script
 * runs, so the half rotated page never flashes. The covers then fade in once they're built. */
function flowArm() {
  var on = flowWanted() || (flowOpen && flowPhone());
  // Page wider than tall while the phone itself is upright (split screen): don't blank the page.
  if (on && !flowOpen && !flowLandscape() && window.innerWidth > window.innerHeight) on = false;
  document.documentElement.classList.toggle('flowauto', on);
  if (on && !flowOpen) { clearTimeout(flowArm.t); flowArm.t = setTimeout(flowPrep, 60); }
}
/* Builds Cover Flow hidden (#flow.pre) while the phone is upright, sized for sideways, so the turn shows it at once.
 * Rebuilt only when the club's data has actually changed. */
function flowPrep() {
  if (flowOpen || !flowWanted()) return;
  if (!FLOW) FLOW = { season: 'all' };
  var el = document.getElementById('flow'), F = FLOW;
  if (F.items && el.classList.contains('pre') && F.builtD === D) return;
  var key = storeGet('ad.data') || '';
  if (F.items && el.classList.contains('pre') && F.builtKey === key) { F.builtD = D; return; }
  el.classList.add('pre');
  flowBuild(true);
}
function flowOrient() {
  if (!flowPhone()) return;
  sheetLand();
  if (flowLandscape()) {
    if (!flowOpen && flowWanted()) openFlow();
  } else {
    if (flowOpen) {
      closeFlow();
      if (!calm()) ['nav', 'app'].forEach(function (id) { // the page comes back with a quick fade rather than a pop
        var el = document.getElementById(id); if (el && el.animate) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
      });
    }
    flowDismissed = false;
  }
  flowArm();
}
(function () {
  var timer = null;
  function now() { flowOrient(); clearTimeout(timer); timer = setTimeout(flowOrient, 150); } // right away, and again once sizes settle
  if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', now);
  window.addEventListener('orientationchange', now);
  window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(flowOrient, 150); });
  document.addEventListener('focusin', function () { flowArm(); });
  document.addEventListener('focusout', function () { setTimeout(flowArm, 0); });
  /* Android home screen app: anyone who installed it before Cover Flow still has "portrait only" baked in from the
   * old manifest, and Android only picks up the new one when Chrome gets around to refreshing the install (or it's
   * reinstalled). Installed apps may set their own rotation, so ask for "any" straight away. Browsers that
   * don't allow it (iPhone, a normal browser tab, tablets) just refuse, which is fine. */
  function unlock() {
    if (AD_IOS || !adStandalone() || !flowPhone() || !screen.orientation || !screen.orientation.lock) return;
    try { var p = screen.orientation.lock('any'); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
  unlock();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) unlock(); else flowStop(); });
})();
function flowBtn() {
  if (flowPhone()) return '<div class="flowhint" aria-hidden="true"><span class="fh-phone"><i></i></span><span><b>Cover Flow</b><small>Turn your phone sideways to flip through all our albums</small></span></div>';
  var last = D.albums.filter(function (a) { return a.cover && !isSoon(a); }).slice(-3);
  var n = D.albums.length + (D.shared || []).filter(shareOut).length;
  if (!n) return '';
  return '<button class="flowbtn" onclick="openFlow()"><span class="fb-stack" aria-hidden="true">' +
    [last[0], last[2], last[1]].map(function (a) { return '<i' + (a ? ' style="background-image:url(\'' + esc(artAt(a.cover, THUMB_PX)) + '\')"' : '') + '></i>'; }).join('') +
    '</span><span><b>Cover Flow</b><small>Swipe through all ' + n + ' albums we\'ve suggested</small></span><span class="chev">›</span></button>';
}
function openFlow() {
  if (!D) return;
  if (!FLOW) FLOW = { season: 'all' };
  var el = document.getElementById('flow');
  var ready = FLOW.items && el.classList.contains('pre') && FLOW.builtD === D;
  flowOpen = true;
  var seen = +storeGet('ad.flowHints') || 0;
  FLOW.hint = seen < 4; if (seen < 9) storeSet('ad.flowHints', String(seen + 1));
  clearTimeout(flowArm.t);
  el.classList.remove('pre');
  el.classList.add('on');
  document.body.classList.add('locked');
  flowRest(false);
  if (ready) { flowSize(); flowPlace(Math.round(FLOW.pos)); flowBot(); } // already built and waiting: nothing to fade in
  else flowBuild(true);
  syncBack();
  flowArm();
}
/* Phones can't be switched to portrait by a web page, so × (or back) while sideways swaps the covers for a
 * "turn your phone upright" screen instead of showing the stretched sideways page. Turning upright closes it as usual;
 * a tap on that screen brings the covers back. */
function flowRest(on) {
  var F = FLOW, el = document.getElementById('flow'); if (!F) return;
  if (on) { flowHalt(); flowUnflip(); F.drag = null; flowStop(); }
  F.resting = !!on;
  el.classList.toggle('resting', !!on);
}
function closeFlow() {
  if (!flowOpen) return;
  if (flowPhone() && flowLandscape()) { flowRest(true); syncBack(); return; }
  flowOpen = false;
  flowRest(false);
  flowStop();

  if (FLOW) { FLOW.drag = null; flowHalt(); clearTimeout(FLOW.glowT); }
  var el = document.getElementById('flow');
  el.classList.remove('on');
  if (flowPhone() && FLOW && FLOW.items) { el.classList.add('pre'); flowUnflip(); } // keep it built for next time
  if (!popupOpen) document.body.classList.remove('locked');
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
  syncBack();
  flowArm();
}
/* Pills: All, each season, and Heard it before (only once a share is out). */
function flowSegs() {
  var segs = ['all'].concat(seasonNames());
  if (flowList('all', true).length) segs.push('heard');
  return segs;
}
function flowSeason(i) {
  var segs = flowSegs();
  if (!segs[i] || segs[i] === FLOW.season) return;
  FLOW.season = segs[i];
  
  flowBuild(true);
}
function flowBuild(jump) {
  var F = FLOW, el = document.getElementById('flow');
  flowHalt();
  if (flowSegs().indexOf(F.season) < 0) F.season = 'all';
  F.list = flowSections(F.season);
  flowStop(true);
  F.builtD = D; F.builtKey = storeGet('ad.data') || '';
  F.flip = -1; F.cur = -1; F.drag = null;
  el.classList.remove('flipped');
  if (jump) {
    var k = -1, last = 0;
    F.list.forEach(function (a, i) {
      if (a.divider) return;
      if (!isSoon(a)) { last = i; if (!a.shared) k = i; } // land on this week's album (the newest share in Heard it before)
    });
    F.pos = k < 0 ? last : k;
  }
  var segs = flowSegs();
  var fsOK = !!(document.documentElement.requestFullscreen && document.fullscreenEnabled) && !adStandalone();
  var n = F.list.length;
  el.classList.remove('resting'); F.resting = false;
  var h = '<div class="fl-glow" id="flGlowA"></div><div class="fl-glow" id="flGlowB"></div><div class="fl-spot"></div><div class="fl-grain"></div>' +
    '<div class="fl-rest" onclick="flowRest(false)"><span class="fr-phone"><i></i></span><b>Turn your phone upright</b><small>Tap to go back to Cover Flow</small></div>' +
    '<div class="fl-top" id="flTop"><button class="fl-x" onclick="closeFlow()" aria-label="Close Cover Flow">×</button><div class="fl-seg">' +
    segs.map(function (s, i) { return '<button class="' + (s === F.season ? 'on' : '') + '" onclick="flowSeason(' + i + ')">' + (s === 'all' ? 'All' : s === 'heard' ? 'Heard it before' : esc(s)) + '</button>'; }).join('') +
    '</div>' + (fsOK ? '<button class="fl-fs" onclick="flowFull()" aria-label="Full screen">⤢</button>' : '<span class="fl-sp"></span>') + '</div>';
  if (!n) {
    el.innerHTML = h + '<div class="fl-empty">No albums in ' + (F.season === 'heard' ? 'Heard it before' : esc(F.season)) + ' yet</div>';
    F.items = null;
    return;
  }
  /* Each cover carries its own mirror image underneath (part of the same layer, so it costs nothing while moving). */
  var nAlb = 0;
  F.num = F.list.map(function (a) { return a.divider ? 0 : ++nAlb; });
  F.nAlb = nAlb;
  h += '<div class="fl-stage" id="flStage">' + F.list.map(function (a, i) {
    if (a.divider) return '<div class="fl-item fl-div" data-i="' + i + '"><div class="fl-card"><div class="fl-front">' + flowDivArt(a) + '</div><div class="fl-back"></div></div>' +
      '<div class="fl-refl" aria-hidden="true">' + flowDivArt(a) + '</div></div>';
    var art = a.cover ? '<img src="' + esc(a.cover) + '" alt="" draggable="false" decoding="async">'
      : '<div class="fl-blank" style="background:' + color(a.pickedBy) + '">' + esc(a.album) + '</div>';
    return '<div class="fl-item" data-i="' + i + '"><div class="fl-card"><div class="fl-front">' + art.replace('alt=""', 'alt="' + esc(a.album) + '"') +
      '</div><div class="fl-back"></div></div><div class="fl-refl" aria-hidden="true">' + art + '</div></div>';
  }).join('') + '</div><div class="fl-info" id="flInfo"></div>' +
    '<div class="fl-bot" id="flBot">' +
    '<span class="fl-n" id="flN"></span></div>';
  el.innerHTML = h;
  F.items = [].slice.call(el.querySelectorAll('.fl-item'));
  F.shown = {};
  F.glow = 0; F.glowRow = null;
  flowWire(document.getElementById('flStage'));
  flowSize();
  flowPlace(F.pos);
}
/* The club's picks first (with season dividers in All), then the Heard it before shares in their own section
 * behind a divider of their own. The Heard it before pill shows just the shares. */
function flowSections(season) {
  var heard = flowList(season, true);
  if (season === 'heard') return heard;
  var out = flowDividers(flowList(season, false), season === 'all');
  if (heard.length) out = out.concat([{ divider: true, heard: true, season: 'Heard it before', row: 'div|heard', count: heard.length }], heard);
  return out;
}
/* "All" gets a crate divider card in front of each season, like the tabs in a record bin. */
function flowDividers(list, on) {
  if (!on) return list;
  var out = [], last = null;
  list.forEach(function (a) {
    if (a.season && a.season !== last) {
      last = a.season;
      out.push({ divider: true, season: a.season, row: 'div|' + a.season, count: list.filter(function (b) { return b.season === a.season; }).length });
    }
    out.push(a);
  });
  return out;
}
function flowDivArt(a) {
  return '<div class="fl-dv"><b>' + esc(a.season) + '</b><small>' + a.count + ' album' + (a.count === 1 ? '' : 's') + '</small></div>';
}
/* Sizes the covers to the screen: big in landscape or on a computer, about half the width on a phone held upright. */
function flowSize() {
  var F = FLOW, el = document.getElementById('flow'); if (!F || !F.items) return;
  var W = el.clientWidth, H = el.clientHeight, top, bot;
  if (flowPhone() && W < H) {
    /* Upright, getting ready for sideways: size for the sideways screen. Close enough that the first frame after
       the turn is right; the resize that follows fine tunes it. */
    W = Math.max(screen.width, screen.height); H = Math.min(screen.width, screen.height) - (adStandalone() ? 0 : 50);
    top = 42; bot = 20 + (adStandalone() ? 21 : 6); // slim top bar; counter row plus the home bar strip
  } else {
    top = document.getElementById('flTop').getBoundingClientRect().bottom;
    bot = H - document.getElementById('flBot').getBoundingClientRect().top;
  }
  var short = H < 500, info = short ? 68 : 96, gap = short ? 12 : 22, avail = H - top - bot;
  var S = Math.round(Math.max(110, Math.min(W * (W > H ? 0.34 : 0.5), avail - info - gap - (short ? 6 : 16), 380)));
  var st = Math.round(top + Math.max(short ? 4 : 8, (avail - S - gap - info) * 0.45));
  F.S = S; F.W = W;
  F.reach = Math.min(16, Math.ceil((W / 2 - S * 0.6) / (S * 0.2)) + 2);
  el.style.setProperty('--s', S + 'px');
  el.style.setProperty('--st', st + 'px');
  el.style.setProperty('--it', (st + S + gap) + 'px');
  el.style.setProperty('--persp', Math.round(S * 3.2) + 'px');
}

/* ---- motion ----
 * Where cover i sits when the carousel is at position p (p = which album is in the middle; fractions while moving).
 * The stage is one shared 3D scene, so the graphics chip sorts which cover is in front; no z-index juggling. */
function flowXf(i, p) {
  var S = FLOW.S, d = i - p, ad = Math.abs(d), c = Math.min(ad, 1), sg = d < 0 ? -1 : 1;
  var x = sg * (c * S * 0.62 + Math.max(0, ad - 1) * S * 0.2), z = -c * S * 0.55, ry = -sg * c * 72;
  return 'translate3d(' + x.toFixed(2) + 'px,0,' + z.toFixed(2) + 'px) rotateY(' + ry.toFixed(2) + 'deg) scale(1)';
}
function flowShow(i, on) {
  var F = FLOW;
  if (F.shown[i] === on) return; // undefined (never set yet) must fall through, or far covers stay visible, stacked in the middle
  F.shown[i] = on;
  F.items[i].style.visibility = on ? '' : 'hidden';
}
/* Puts covers straight at p (dragging, resizing, or after a glide). Only covers near the screen are drawn. */
function flowPlace(p) {
  var F = FLOW; if (!F.items) return;
  F.pos = p;
  for (var i = 0; i < F.items.length; i++) {
    var near = Math.abs(i - p) <= F.reach;
    flowShow(i, near);
    if (near) F.items[i].style.transform = flowXf(i, p);
  }
  flowCur(p);
}
/* Critically damped spring from the current spot and speed to album T: no bounce, and a flick hands its speed
 * straight to the glide so there's no hitch when the finger lets go. */
var FLOW_W = 11; // spring speed (higher = snappier)
function flowAt(g, now) {
  var t = Math.min((now - g.t0) / 1000, g.dur);
  if (t >= g.dur) return { p: g.T, v: 0 };
  var e = Math.exp(-g.w * t);
  return { p: g.T + (g.A + g.B * t) * e, v: e * (g.B - g.w * (g.A + g.B * t)) };
}
function flowNow() {
  var F = FLOW;
  return F.glide ? flowAt(F.glide, performance.now()) : { p: F.pos, v: F.vel || 0 };
}
/* Stops a glide where it is right now (finger came down mid glide). */
function flowHalt() {
  var F = FLOW; if (!F || !F.glide) return;
  var p = flowNow().p, g = F.glide;
  F.glide = null;
  if (F.items) flowPlace(p);
  g.anims.forEach(function (a) { a.cancel(); });
}
/* The glide itself is handed to the browser as one precomputed animation per cover (Web Animations), so it runs on
 * the graphics side at the screen's full refresh rate (120Hz on ProMotion) and keeps going even if the page is busy. */
function flowGlide(T, v0) {
  var F = FLOW; if (!F.items || !F.items.length) return;
  var now = performance.now(), st = flowNow(), p0 = st.p;
  if (v0 == null) v0 = st.v;
  T = Math.max(0, Math.min(F.items.length - 1, Math.round(T)));
  var old = F.glide; F.glide = null;
  if (calm() || !F.items[0].animate || (Math.abs(T - p0) < 0.002 && Math.abs(v0) < 0.05)) {
    if (old) old.anims.forEach(function (a) { a.cancel(); });
    flowPlace(T); flowSettle(); return;
  }
  var w = FLOW_W, A = p0 - T, B = v0 + w * A, dur = 0;
  for (var t = 0.05; t < 3; t += 0.005) {
    var e = Math.exp(-w * t);
    if (Math.abs((A + B * t) * e) < 0.0015 && Math.abs(e * (B - w * (A + B * t))) < 0.05) { dur = t; break; }
  }
  if (!dur) dur = 3;
  var steps = Math.max(2, Math.ceil(dur * 120)), ps = [], lo = Math.min(p0, T), hi = Math.max(p0, T);
  for (var k = 0; k <= steps; k++) {
    var tk = dur * k / steps, pk = k === steps ? T : T + (A + B * tk) * Math.exp(-w * tk);
    ps.push(pk); if (pk < lo) lo = pk; if (pk > hi) hi = pk;
  }
  var g = { t0: now, A: A, B: B, T: T, w: w, dur: dur, anims: [] };
  for (var i = 0; i < F.items.length; i++) {
    var it = F.items[i];
    if (i < lo - F.reach || i > hi + F.reach) { flowShow(i, false); continue; }
    flowShow(i, true);
    var kf = new Array(ps.length);
    for (k = 0; k < ps.length; k++) kf[k] = { transform: flowXf(i, ps[k]) };
    it.style.transform = kf[kf.length - 1].transform; // where it ends up once the animation is gone
    g.anims.push(it.animate(kf, { duration: dur * 1000, easing: 'linear', fill: 'forwards' }));
  }
  if (old) old.anims.forEach(function (a) { a.cancel(); }); // new ones are already in place, so nothing blinks
  F.glide = g; F.pos = T;
  g.anims[0].onfinish = function () {
    if (F.glide !== g) return;
    F.glide = null;
    g.anims.forEach(function (a) { a.cancel(); });
    flowPlace(T); flowSettle();
  };
  flowWatch();
}
/* While gliding, keeps the title and counter in step with whichever cover is passing the middle. */
function flowWatch() {
  var F = FLOW; if (F.watch) return;
  F.watch = requestAnimationFrame(function tick() {
    F.watch = 0;
    if (!flowOpen || !F.glide) return;
    flowCur(flowNow().p);
    F.watch = requestAnimationFrame(tick);
  });
}
function flowCur(p) {
  var F = FLOW, cur = Math.max(0, Math.min(F.items.length - 1, Math.round(p)));
  if (cur !== F.cur) {
    if (F.cur >= 0 && (F.drag || F.glide)) flowTick();
    F.cur = cur; flowInfo();
  }
}
/* A tiny buzz as each cover passes the middle, like a detent. */
function flowTick() {
  var t = performance.now();
  if (t - (flowTick.t || 0) < 40) return; // a fast flick would otherwise be one long buzz
  flowTick.t = t;
  flowHaptic(8);
}
/* Android only: iPhone gives web pages no way to vibrate (the hidden switch trick was patched in iOS 26.5). */
function flowHaptic(ms) {
  if (navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} }
}
function flowSettle() { flowGlowSoon(); }
function flowTarget() { var F = FLOW; return F.glide ? F.glide.T : Math.round(F.pos); }
function flowGo(i) { if (FLOW && FLOW.items) flowGlide(i); }

function flowInfo() {
  var F = FLOW, a = F.list[F.cur]; if (!a) return;
  if (F.pv && F.pv.i !== F.cur) flowStop();
  var el = document.getElementById('flInfo');
  if (a.divider) {
    el.innerHTML = '<div class="fl-t">' + esc(a.season) + '</div><div class="fl-a">' + a.count + ' album' + (a.count === 1 ? '' : 's') + '</div>';
  } else {
    var soon = isSoon(a);
    var m = '<span class="fl-who" style="background:' + color(a.pickedBy) + '">' + face(a.pickedBy, 'mini') + esc(a.pickedBy) + '</span>' +
      '<span>' + (a.shared ? 'Shared ' : soon ? 'Coming ' : 'Picked ') + esc(fmtDate(a.date)) + '</span>' +
      (F.season === 'all' || F.season === 'heard' ? '<span>' + esc(a.season) + '</span>' : '') +
      (a.shared ? '<span class="fl-tag">Heard it before</span>' : '') +
      (soon ? '<span class="fl-tag">Up next</span>' : a.avg != null ? (veiled(a) ? '<span class="fl-score">Rate to see</span>' : '<span class="fl-score">' + fmt(a.avg) + ' ' + stars(a.avg) + '</span>') : '');
    el.innerHTML = '<div class="fl-t">' + esc(a.album) + '</div><div class="fl-a">' + esc(a.artist) + (a.year ? ' · ' + esc(a.year) : '') + '</div><div class="fl-m">' + m + '</div>';
  }
  if (el.animate && !calm()) el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'ease-out' });
  flowBot();
  if (F.flip >= 0 && F.flip !== F.cur) flowUnflip();
  if (!F.glide && !F.drag) flowGlowSoon();
}
/* Background glow in the cover's color. Changed only once the covers stop (repainting a full screen glow on every
 * passing cover was the expensive part), and crossfaded between two layers so the change itself is cheap too. */
function flowGlowSoon() {
  var F = FLOW;
  clearTimeout(F.glowT);
  F.glowT = setTimeout(function () {
    var a = F.list && F.list[F.cur]; if (!a || !F.items || F.glide || F.drag || a.row === F.glowRow) return;
    var row = a.row; F.glowRow = row;
    (a.divider ? function (cb) { cb('150 112 70'); } : function (cb) { artColor(a, cb); })(function (rgb) {
      if (F.glowRow !== row) return;
      var next = document.getElementById(F.glow ? 'flGlowA' : 'flGlowB'), prev = document.getElementById(F.glow ? 'flGlowB' : 'flGlowA');
      if (!next || !prev) return;
      next.style.backgroundColor = 'rgb(' + rgb + ')';
      next.classList.add('on'); prev.classList.remove('on');
      F.glow = 1 - F.glow;
    });
  }, 120);
}
/* Tap the middle cover: it turns over to show the tracklist, like the iPod did. */
function flowFlip(i) {
  var F = FLOW, a = F.list[i], it = F.items[i]; if (!a || !it || a.divider) return;
  if (F.flip === i) { flowUnflip(); return; }
  if (F.flip >= 0) flowUnflip();
  var love = {};
  D.members.forEach(function (m) { var s = a.fav && a.fav[m]; if (s) love[s] = (love[s] || 0) + 1; });
  var tr = a.tracks || [];
  it.querySelector('.fl-back').innerHTML = '<h4>' + esc(a.album) + '</h4>' +
    (tr.length ? '<ol>' + tr.map(function (s, n) { return '<li data-song="' + esc(s) + '"' + (F.pv && F.pv.i === i && F.pv.song && flowNorm(F.pv.song) === flowNorm(s) ? ' class="pv"' : '') + '><span>' + (n + 1) + '</span><em>' + esc(s) + '</em>' + (love[s] ? '<b>♥' + (love[s] > 1 ? love[s] : '') + '</b>' : '') + '</li>'; }).join('') + '</ol>'
      : '<div class="fl-none">Tracklist not loaded yet</div>') +
    '<button data-open="' + a.row + '">Ratings and comments ›</button>';
  var el = document.getElementById('flow');
  var sc = Math.max(1, Math.min(1.45, el.clientWidth * 0.86 / F.S, (el.clientHeight * 0.62) / F.S));
  F.flip = i;
  el.classList.add('flipped');
  it.classList.add('flip');
  it.style.transition = 'transform .55s cubic-bezier(.3,.9,.3,1)';
  it.style.transform = flowXf(i, i).replace('scale(1)', 'scale(' + sc.toFixed(3) + ')');
}
function flowUnflip() {
  var F = FLOW; if (F.flip < 0) return;
  var i = F.flip, it = F.items[i];
  F.flip = -1;
  document.getElementById('flow').classList.remove('flipped');
  if (!it) return;
  it.classList.remove('flip');
  it.style.transform = flowXf(i, F.glide ? flowNow().p : F.pos);
  setTimeout(function () { if (F.flip !== i) { it.style.transition = ''; it.querySelector('.fl-back').innerHTML = ''; } }, 560);
}
/* Dragging, flicking and tapping on the covers. While the finger is down the covers follow it directly
 * (smoothed a touch, since touch input arrives at 60Hz and the screen may draw at 120Hz). */
function flowWire(stage) {
  var F = FLOW;
  stage.addEventListener('pointerdown', function (e) {
    if (e.button > 0 || !F.items) return;
    if (e.target.closest('.fl-back ol')) { // the tracklist scrolls up and down; a sideways swipe turns the cover back
      F.drag = { list: true, x: e.clientX, y: e.clientY, id: e.pointerId };
      return;
    }
    
    var gliding = !!F.glide;
    flowHalt();
    // A cover that just turned back over still has its turn animation; drop it so it follows the finger
    // with the rest instead of trailing behind (looked like a cover stuck in place).
    if (F.flip < 0) F.items.forEach(function (it) { if (it.style.transition) it.style.transition = ''; });
    F.vel = 0;
    F.drag = { x: e.clientX, p0: F.pos, want: F.pos, moved: false, hist: [[e.timeStamp, e.clientX]], id: e.pointerId, el: e.target, caught: gliding, last: 0 };
    /* Hold the middle cover to hear a preview. */
    var hit = e.target.closest('.fl-item'), hi = hit ? +hit.dataset.i : -1, d0 = F.drag;
    if (hit && !gliding && F.flip < 0 && hi === Math.round(F.pos) && Math.abs(F.pos - hi) < 0.3 && !F.list[hi].divider)
      d0.hold = setTimeout(function () { if (F.drag !== d0 || d0.moved) return; d0.held = true; flowPreview(hi, null, true); }, 450);
    try { stage.setPointerCapture(e.pointerId); } catch (er) {}
  });
  stage.addEventListener('pointermove', function (e) {
    var g = F.drag; if (!g || e.pointerId !== g.id) return;
    if (g.list) {
      var lx = Math.abs(e.clientX - g.x), ly = Math.abs(e.clientY - g.y);
      if (lx > 24 && lx > ly * 1.5) { F.drag = null; flowUnflip(); }
      return;
    }
    var evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    (evs && evs.length ? evs : [e]).forEach(function (ev) { g.hist.push([ev.timeStamp, ev.clientX]); });
    while (g.hist.length > 12) g.hist.shift();
    var dx = e.clientX - g.x;
    if (!g.moved && Math.abs(dx) > 6) {
      clearTimeout(g.hold);
      if (F.flip >= 0) { flowUnflip(); F.drag = null; return; } // first swipe just turns the cover back over
      g.moved = true;
      g.x = e.clientX; dx = 0; // start from here so the covers don't jump by the 6px
      flowDragLoop();
    }
    if (!g.moved) return;
    var p = g.p0 - dx / (F.S * 0.36), max = F.items.length - 1;
    if (p < 0) p = p / 3; else if (p > max) p = max + (p - max) / 3; // rubber band at the ends
    g.want = p;
  });
  function up(e) {
    var g = F.drag; if (!g || e.pointerId !== g.id) return;
    F.drag = null;
    clearTimeout(g.hold);
    if (e.type === 'pointerup') flowUnlock(g.held);
    if (g.list) { // tap a song on the tracklist to hear it
      var li = e.type === 'pointerup' && Math.abs(e.clientX - g.x) < 10 && Math.abs(e.clientY - g.y) < 10 && e.target.closest('li[data-song]');
      if (li && F.flip >= 0) flowPreview(F.flip, li.dataset.song);
      return;
    }
    if (g.held) { flowPlayNow(); return; } // the hold already started the preview; letting go isn't a tap
    if (!g.moved) {
      var b = g.el.closest('[data-open]');
      if (b) { openAlbum(+b.dataset.open); return; }
      var it = g.el.closest('.fl-item');
      if (!it || g.caught) { flowGlide(Math.round(F.pos), 0); return; } // a tap that caught a glide just settles it
      var i = +it.dataset.i;
      if (i === Math.round(F.pos) && Math.abs(F.pos - i) < 0.3) flowFlip(i); else flowGlide(i, 0);
      return;
    }
    /* Release speed from the last ~100ms of finger movement, in albums per second. */
    var h = g.hist, z = h[h.length - 1], a = h[0];
    for (var k = h.length - 1; k >= 0; k--) { if (z[0] - h[k][0] > 100) break; a = h[k]; }
    var v = 0;
    if (z[0] - a[0] > 8 && e.timeStamp - z[0] < 60) v = -(z[1] - a[1]) / (z[0] - a[0]) * 1000 / (F.S * 0.36);
    v = Math.max(-60, Math.min(60, v));
    flowGlide(g.want + v * 0.26, v); // starts from where the covers are drawn, so there's no jump on release
  }
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('contextmenu', function (e) { e.preventDefault(); }); // a long press is ours, not the browser's menu
  stage.addEventListener('wheel', function (e) { // trackpads and mouse wheels on a computer
    e.preventDefault(); 
    F.wheel = (F.wheel || 0) + (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY);
    if (Math.abs(F.wheel) > 40) { flowGo(flowTarget() + (F.wheel > 0 ? 1 : -1)); F.wheel = 0; }
  }, { passive: false });
}
/* ---- previews ----
 * Hold the middle cover (or tap a song on its tracklist) to hear Apple's 30 second clip. It keeps playing until
 * you move to another album, tap the player at the bottom, or close Cover Flow. The song: a random track from
 * the album (never the same one twice in a row), or the song tapped on the tracklist. */
var FLOW_PV = {}, FLOW_LAST = {}, FLOW_AU = null, flowAuOK = false;
var FLOW_SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
function flowNorm(s) { return String(s || '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
function flowAudio() {
  if (!FLOW_AU) {
    FLOW_AU = new Audio();
    FLOW_AU.preload = 'auto';
    FLOW_AU.addEventListener('ended', function () { var F = FLOW; if (F && F.pv && F.pv.url && FLOW_AU.src === F.pv.url) flowStop(); });
  }
  return FLOW_AU;
}
/* iPhone only lets a page start sound from a tap. The first tap or swipe in Cover Flow plays a silent clip,
 * which unlocks the player, so holding a cover can start its preview right away. */
function flowUnlock(force) {
  if (flowAuOK || (FLOW && FLOW.pv && !force)) return;
  var au = flowAudio();
  if (FLOW && FLOW.pv && FLOW.pv.url) return; // the real clip is already loaded; flowPlayNow starts it
  au.src = FLOW_SILENT;
  try { var p = au.play(); if (p && p.then) p.then(function () { flowAuOK = true; }, function () {}); else flowAuOK = true; } catch (e) {}
}
function flowPreview(i, song, hold) {
  var F = FLOW, a = F.list[i]; if (!a || a.divider) return;
  if (F.pv && F.pv.i === i && (!song || flowNorm(song) === flowNorm(F.pv.song))) { flowStop(); return; } // again: stop
  flowStop(true);
  if (hold) flowHaptic(15);
  if (+storeGet('ad.flowHints') < 9) storeSet('ad.flowHints', '9'); // they found it: no more hint
  F.hint = false;
  var pv = F.pv = { i: i, row: a.row, song: song || '', state: 'load', url: '', who: a.pickedBy };
  document.getElementById('flow').classList.add('playing');
  flowBot();
  var cached = FLOW_PV[a.row];
  (cached ? Promise.resolve(cached) : api('previews', [a.row], 15000)).then(function (list) {
    list = FLOW_PV[a.row] = Array.isArray(list) ? list : [];
    if (F.pv !== pv) return;
    var by = {}; list.forEach(function (x) { if (!by[flowNorm(x.name)]) by[flowNorm(x.name)] = x; });
    var pick = null;
    if (song) pick = by[flowNorm(song)] || null;
    else {
      // A random song with a clip, never the one this album played last time.
      var last = FLOW_LAST[a.row], pool = list.filter(function (x) { return x && x.url && x.name !== last; });
      if (!pool.length) pool = list.filter(function (x) { return x && x.url; });
      pick = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    }
    if (pick) FLOW_LAST[a.row] = pick.name;
    if (!pick) return flowNone(pv);
    pv.song = pick.name; pv.url = pick.url;
    var au = flowAudio();
    au.src = pick.url;
    flowFadeIn(au);
    var p = au.play();
    if (p && p.then) p.then(function () { flowPlaying(pv); }, function (e) {
      if (F.pv !== pv) return;
      if (e && e.name === 'NotAllowedError') { pv.state = 'tap'; flowBot(); } else flowNone(pv);
    });
    else flowPlaying(pv);
  }, function () { if (F.pv === pv) flowNone(pv); });
}
function flowPlaying(pv) {
  var F = FLOW; if (F.pv !== pv) return;
  flowAuOK = true;
  pv.state = 'play'; flowBot(); flowMarkSong();
}
function flowNone(pv) {
  var F = FLOW; if (F.pv !== pv) return;
  pv.state = 'none'; flowBot();
  setTimeout(function () { if (F.pv === pv) flowStop(); }, 2200);
}
/* Called from a tap or the end of a hold, which iPhone counts as permission to play. */
function flowPlayNow() {
  var F = FLOW, pv = F && F.pv; if (!pv || !pv.url || pv.state === 'play') return;
  var au = flowAudio();
  if (au.src !== pv.url) au.src = pv.url;
  var p = au.play();
  if (p && p.then) p.then(function () { flowPlaying(pv); }, function () { if (F.pv === pv) flowNone(pv); }); else flowPlaying(pv);
}
function flowFadeIn(au) {
  if (calm()) { au.volume = 1; return; }
  try { au.volume = 0; } catch (e) { return; } // iPhone: volume is the phone's, so no fade
  var t0 = performance.now(), tok = au.fadeTok = (au.fadeTok || 0) + 1;
  requestAnimationFrame(function step(t) {
    if (au.fadeTok !== tok) return;
    var k = Math.min(1, (t - t0) / 600);
    try { au.volume = k * k; } catch (e) {}
    if (k < 1) requestAnimationFrame(step);
  });
}
function flowStop(quiet) {
  var F = FLOW; if (!F || !F.pv) return;
  F.pv = null;
  if (FLOW_AU) { FLOW_AU.fadeTok = (FLOW_AU.fadeTok || 0) + 1; try { FLOW_AU.pause(); } catch (e) {} }
  var el = document.getElementById('flow');
  if (el) { el.classList.remove('playing'); [].forEach.call(el.querySelectorAll('li.pv'), function (li) { li.classList.remove('pv'); }); }
  if (!quiet) flowBot();
}
function flowMarkSong() {
  var F = FLOW, pv = F.pv; if (!pv || F.flip !== pv.i || !F.items[pv.i]) return;
  [].forEach.call(F.items[pv.i].querySelectorAll('li[data-song]'), function (li) { li.classList.toggle('pv', flowNorm(li.dataset.song) === flowNorm(pv.song)); });
}
function flowNp() {
  var pv = FLOW && FLOW.pv; if (!pv) return;
  if (pv.state === 'tap') flowPlayNow(); else flowStop();
}
/* Bottom bar: the "N of M" counter, or the little player while a preview is on. */
function flowBot() {
  var F = FLOW, b = document.getElementById('flBot'); if (!b || !F || !F.list || !F.num) return;
  var pv = F.pv;
  if (pv) {
    var t = pv.state === 'load' ? 'Finding a preview' : pv.state === 'none' ? 'No preview for this one' : pv.state === 'tap' ? 'Tap to play ' + pv.song : pv.song;
    var c = F.list[F.cur];
    b.innerHTML = '<span class="fl-n" id="flN">' + (c && !c.divider ? F.num[F.cur] + ' of ' + F.nAlb : '') + '</span>' +
      '<button class="fl-np ' + pv.state + '" onclick="flowNp()" style="--lab:' + color(pv.who) + '"><span class="fl-rec"></span><b>' + esc(t) + '</b>' +
      (pv.state === 'play' ? '<span class="fl-eq"><i></i><i></i><i></i></span>' : '') + '</button>';
    return;
  }
  var a = F.list[F.cur];
  b.innerHTML = '<span class="fl-n" id="flN">' + (a && a.divider ? esc(a.season) : F.num[F.cur] + ' of ' + F.nAlb) +
    (F.hint ? '<i> · Hold a cover to hear it</i>' : '') + '</span>';
}
function flowDragLoop() {
  var F = FLOW;
  requestAnimationFrame(function tick(t) {
    var g = F.drag; if (!g || !flowOpen || !F.items) return;
    var dt = g.last ? Math.min(40, t - g.last) : 16; g.last = t;
    var k = 1 - Math.exp(-dt / 14); // ~14ms of smoothing: fills in the frames between touch events
    var p = F.pos + (g.want - F.pos) * k;
    if (Math.abs(g.want - p) < 0.0005) p = g.want;
    flowPlace(p);
    requestAnimationFrame(tick);
  });
}
function flowFull() {
  var el = document.getElementById('flow');
  if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
  else if (el.requestFullscreen) el.requestFullscreen().catch(function () {});
}
function flowResized() {
  if (!flowOpen || !FLOW || !FLOW.items) return;
  flowUnflip(); flowHalt(); flowSize(); flowPlace(Math.round(FLOW.pos));
}
window.addEventListener('resize', flowResized);
document.addEventListener('fullscreenchange', function () { setTimeout(flowResized, 60); });
/* ---------- screen readers and keyboards ----------
   Tappable cards and rows (anything with an onclick that isn't already a button or link) get button semantics
   and Enter / Space; toggle buttons (season, theme, platform pickers) say which one is on. Runs after each redraw. */
(function () {
  var queued = false;
  function tidy() {
    queued = false;
    Array.prototype.forEach.call(document.querySelectorAll('[onclick]:not(button):not(a):not(input):not(textarea):not(select):not([role])'), function (el) {
      if (el.closest('button, a')) return;
      el.setAttribute('role', 'button'); if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.seg button, .fl-seg button'), function (b) {
      b.setAttribute('aria-pressed', b.classList.contains('on') ? 'true' : 'false');
    });
  }
  function soon() { if (!queued) { queued = true; requestAnimationFrame(tidy); } }
  new MutationObserver(function (recs) {
    // only redraws, or a picker button changing which one is on; animation class flips elsewhere are ignored
    for (var i = 0; i < recs.length; i++) {
      var r = recs[i];
      if (r.type === 'childList' || (r.target.tagName === 'BUTTON' && r.target.parentNode && /\b(fl-)?seg\b/.test(r.target.parentNode.className))) { soon(); return; }
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  soon();
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && t.getAttribute && t.getAttribute('role') === 'button' && !/BUTTON|A/.test(t.tagName) && !t.hasAttribute('onkeydown')) {
      e.preventDefault(); t.click(); return;
    }
    // Escape closes the album / profile popup (Cover Flow has its own Escape)
    if (e.key === 'Escape' && document.getElementById('scrim').classList.contains('on') && !/INPUT|TEXTAREA|SELECT/.test(t.tagName || '')) { e.stopImmediatePropagation(); closeAlbum(); }
  });
})();
document.addEventListener('keydown', function (e) {
  if (!flowOpen || popupOpen || !FLOW.list || /INPUT|TEXTAREA|SELECT/.test((e.target.tagName || '')) && e.target.type !== 'range') return;
  var F = FLOW, k = e.key;
  if (k === 'Escape') { closeFlow(); return; }
  if (!F.items || F.resting) return;
  if (k === 'ArrowRight' || k === 'ArrowDown') { flowGo(flowTarget() + 1); }
  else if (k === 'ArrowLeft' || k === 'ArrowUp') { flowGo(flowTarget() - 1); }
  else if (k === 'Home') { flowGo(0); }
  else if (k === 'End') { flowGo(F.list.length - 1); }
  else if (k === 'Enter') { if (!F.glide) flowFlip(F.cur); }
  else if (k === ' ') { if (!F.glide) flowPreview(F.cur); }
  else return;
  e.preventDefault();
});

var shownView = null;
/* Rate and Add Album aren't tabs: they open over the tab you came from, with a Back button (and the phone's back). */
var SUBS = { rate: 'Rate', add: 'Your pick' }, subFrom = 'home';
var TAB_NAMES = { home: 'Home', albums: 'Albums', stats: 'Stats', chat: 'Chat' };
function subBar(v) {
  return '<div class="subbar"><button class="back" onclick="subBack()">‹ ' + esc(TAB_NAMES[subFrom] || 'Back') + '</button><div class="subt">' + SUBS[v] + '</div></div>';
}
function subBack() { show(subFrom); }
function show(v, quiet) { // quiet: a swipe already slid the page in, so skip the entrance animations
  if (!SUBS[v] && !TAB_NAMES[v]) v = 'home';
  if (SUBS[v] && !SUBS[view]) subFrom = TAB_NAMES[view] ? view : 'home';
  var entering = v !== shownView;
  if (v !== 'stats' && PL.row) plStop();
  view = v; shownView = v;
  var tab = SUBS[v] ? subFrom : v;
  Array.prototype.forEach.call(document.querySelectorAll('nav button'), function (b) {
    b.classList.toggle('on', b.dataset.v === tab);
    if (b.dataset.v === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  viewStale = false; // drawn from the newest numbers
  var app = document.getElementById('app');
  app.classList.remove('enter');
  // Go to the top before the new tab goes in. Swapping a long page for a short one while scrolled down makes the
  // page shrink under the scroll, and iPhone Safari can then lose the sticky header (title, tabs, profile picture)
  // until the next touch.
  if (entering) window.scrollTo(0, 0);
  app.innerHTML = (SUBS[v] ? subBar(v) : '') + { home: renderHome, rate: renderRate, add: renderAdd, albums: renderAlbums, stats: renderStats, chat: renderChat }[v]();
  app.classList.toggle('chatting', v === 'chat');
  chatMode(v === 'chat');
  moveInk();
  syncBack();
  if (v === 'home') { heroGlow(); homeMotion(); warmPosters(); }
  if (entering) {
    window.scrollTo(0, 0);
    repaintHeader();
    if (!calm() && !quiet) {
      Array.prototype.forEach.call(app.querySelectorAll('.board li, .grid .gcard, .mgrid > .card, .bars .row, .queue li'), function (el, i) {
        el.style.setProperty('--i', Math.min(i, 14)); el.classList.add('stagger');
      });
      app.classList.add('enter');
      runCounts(app);
    }
  }
  chatShown(v);
  flowArm(); // Albums > Sheet turns the sideways Cover Flow off; leaving it turns it back on
  sheetLand();
  if (!flowOpen && flowPhone() && flowLandscape() && flowWanted()) openFlow(); // already sideways when leaving Sheet
  if (window.swipeWarm) swipeWarm(); // rebuild the tabs beside this one for the next swipe
}
/* iPhone Safari sometimes stops drawing the sticky header after the page under it changes size. Nudging a style on
   the next frame makes it draw the header again where it belongs. */
function repaintHeader() {
  var h = document.querySelector('header'); if (!h) return;
  requestAnimationFrame(function () { h.style.outline = '1px solid transparent'; requestAnimationFrame(function () { h.style.outline = ''; }); });
}
function goRate(row) { rateState.row = Number(row); loadMine(); show('rate'); }
function pickAlbum(row) { rateState.row = Number(row); loadMine(); show('rate'); }
function slide(v) {
  rateState.score = Number(v);
  document.getElementById('scoreBig').textContent = num(Number(v));
  var st = document.getElementById('scoreStars'), next = stars(Number(v));
  if (st.textContent !== next) { st.textContent = next; st.classList.remove('pop'); void st.offsetWidth; st.classList.add('pop'); }
}
function typed(v) { rateState.comment = v; document.getElementById('count').textContent = v.length + ' / ' + (D.commentMax || 200); }
function save() {
  var msg = document.getElementById('msg');
  if (rateState.fav && rateState.fav === rateState.least) { msg.className = 'msg err'; msg.textContent = 'Favorite and least favorite can\'t be the same song.'; return; }
  var a = albumByRow(rateState.row);
  if (!a || !rateState.member) { msg.className = 'msg err'; msg.textContent = 'Pick an album first.'; return; }
  var who = rateState.member, score = rateState.score, row = a.row;
  var fav = rateState.fav, least = rateState.least, comment = rateState.comment;

  // Show it as saved right away; the server catches up in the background.
  var before = { rating: a.ratings[who], fav: a.fav[who] || '', least: a.least[who] || '', comment: a.comments[who] || '' };
  applyRating(a, who, score, fav, least, String(comment || '').trim());
  prep(D); loadMine(); show('rate');
  var m = document.getElementById('msg'); m.className = 'msg ok';
  m.textContent = 'Saved! ' + who + ' rated ' + a.album + ' ' + num(score) + ' (' + stars(score) + ').';
  confetti(document.getElementById('saveBtn'));

  savesPending++;
  var badge = document.getElementById('syncing'); badge.classList.add('on');
  api('submitRating', [row, who, score, fav, least, comment]).then(function (data) {
    if (--savesPending > 0) return; // a newer save is still on its way; its answer will be the fresh one
    badge.classList.remove('on');
    prep(data);
    if (safeToRedraw()) show(view);
  }, function (e) {
    savesPending--;
    if (!savesPending) badge.classList.remove('on');
    var b = albumByRow(row);
    if (b) applyRating(b, who, before.rating, before.fav, before.least, before.comment);
    prep(D);
    if (view === 'rate' && rateState.row === row) {
      loadMine(); show('rate');
      var m2 = document.getElementById('msg'); m2.className = 'msg err';
      m2.textContent = errText(e, 'That didn\'t save:');
    } else {
      toast('Your rating for ' + a.album + ' didn\'t save. Open Rate to try again.');
    }
  });
}
var savesPending = 0;

/* Puts a rating (and songs / comment) on an album in the local copy and redoes its average. */
function applyRating(a, who, score, fav, least, comment) {
  a.ratings[who] = score == null ? null : Number(score);
  if (fav != null) a.fav[who] = fav;
  if (least != null) a.least[who] = least;
  if (comment != null) a.comments[who] = comment;
  var nums = D.members.map(function (n) { return a.ratings[n]; }).filter(function (v) { return v != null; });
  a.count = nums.length;
  a.avg = nums.length ? nums.reduce(function (s, v) { return s + v; }, 0) / nums.length : null;
}

/* Add album actions */
function startChange(row) { addState.changeRow = Number(row); addState.picked = null; addState.results = null; show('add'); }
function addError(text) { var el = document.getElementById('addMsg'); if (el) { el.className = 'msg err'; el.textContent = text; } }
function runSearch() {
  var q = (document.getElementById('q') || {}).value || '';
  addState.query = q.trim();
  if (addState.query.length < 2) { addError('Type at least two letters.'); return; }
  addState.searching = true; show('add');
  api('searchAlbums', [addState.query]).then(function (list) { addState.searching = false; addState.results = list || []; show('add'); },
    function (e) { addState.searching = false; addState.results = null; show('add'); addError(errText(e.message ? e : 'Search failed.')); });
}
function choose(i) {
  var r = addState.results[i];
  addState.picked = { album: r.album, artist: r.artist, year: r.year, cover: r.cover, kind: r.kind, id: r.id || null };
  show('add');
}
function manual() { addState.picked = { album: addState.query, artist: '', year: '', cover: '', kind: '' }; show('add'); }
function savePick() {
  var p = addState.picked;
  if (!p.album.trim() || !p.artist.trim()) { addError('Fill in both the album and the artist.'); return; }
  var dup = alreadyPicked(p.album, p.artist);
  if (dup) { addError('That one was already picked by ' + dup.pickedBy + ' in ' + dup.season + '.'); return; }
  var btn = document.getElementById('pickBtn'); btn.disabled = true; btn.textContent = 'Saving…';
  var who = rateState.member;
  api('submitPick', [who, p.album, p.artist, p.year, p.cover, addState.changeRow, p.id || null]).then(function (res) {
    prep(res.data);
    addState.flash = 'Locked in! ' + esc(p.album) + ' by ' + esc(p.artist) + ' is ' + esc(who) + '\'s pick for ' + esc(fmtDate(res.date, true)) +
      (res.season ? ' (' + esc(res.season) + ')' : '') + '.';
    addState.picked = null; addState.results = null; addState.query = ''; addState.changeRow = null;
    show('add');
    confetti();
  }, function (e) { btn.disabled = false; btn.textContent = 'Try again'; addError(errText(e)); });
}

document.getElementById('nav').addEventListener('click', function (e) { if (e.target.dataset.v && D) show(e.target.dataset.v); });

/* Swipe left or right anywhere on the page to move to the next or previous tab.
   While you drag, the next tab is drawn beside the current one and both move with your finger, and the gold
   underline slides between the two tab names. Let go past about a third of the screen, or flick, and it finishes
   the slide at your finger's speed; otherwise it springs back.
   Ignored on the score slider, a text box you're typing in, sideways scrolling strips, while a popup is open, and when signed out. */
(function () {
  var app = document.getElementById('app'), nav = document.getElementById('nav'), ink = document.getElementById('ink');
  var VIEWS = { home: renderHome, albums: renderAlbums, stats: renderStats, chat: renderChat };
  var EASE = 'cubic-bezier(.22,.61,.36,1)';
  var t = null, busy = false, peek = null, peekV = null, raf = 0, scrolledAt = 0;
  // A touch while the page is still gliding from a flick is meant to stop the scroll, not start a swipe.
  window.addEventListener('scroll', function () { scrolledAt = Date.now(); }, { passive: true, capture: true }); // capture: the chat list scrolling counts too
  function tabs() { return Array.prototype.map.call(nav.querySelectorAll('button[data-v]'), function (b) { return b.dataset.v; }); }
  function blocked(el) {
    for (; el && el !== app; el = el.parentElement) {
      if (el.type === 'range' || el.isContentEditable) return true; // score slider drags sideways itself
      if ((el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && el === document.activeElement) return true; // typing
      if (el.scrollWidth > el.clientWidth + 2) { var ox = getComputedStyle(el).overflowX; if (ox === 'auto' || ox === 'scroll') return true; }
    }
    return false;
  }
  function setX(el, x, ms) {
    el.style.transition = ms ? 'transform ' + ms + 'ms ' + EASE : 'none';
    el.style.transform = x ? 'translate3d(' + x + 'px,0,0)' : '';
  }
  /* The tab you're heading to, drawn read only beside the page (ids stripped so nothing clashes).
     The tabs on either side are built ahead of time, hidden, while the phone is idle (warm), so the first frame of a
     swipe only has to show one, not draw a whole page. Their covers and photos are loaded and laid out already too. */
  var ready = {}, warmJob = 0;
  function build(v) {
    var html; try { html = VIEWS[v](); } catch (e) { return null; }
    var el = document.createElement('div'); el.className = 'peek';
    el.style.visibility = 'hidden'; el.style.transform = 'translate3d(' + window.innerWidth + 'px,0,0)';
    el.style.top = Math.max(0, document.querySelector('header').getBoundingClientRect().bottom) + 'px';
    el.innerHTML = '<main>' + html.replace(/\s(id|for|onclick|oninput|onchange)="[^"]*"/g, '') + '</main>';
    document.body.appendChild(el);
    return el;
  }
  function clearReady() { for (var k in ready) if (ready[k] !== peek) ready[k].remove(); ready = {}; }
  function warm() {
    warmJob = 0;
    if (t || busy) { schedule(); return; } // mid swipe: wait until it's over
    clearReady();
    if (!D || calm() || SUBS[view] || nav.style.display === 'none' || !storeGet('ad.session')) return;
    var list = tabs(), i = list.indexOf(view); if (i < 0) return;
    [list[i - 1], list[i + 1]].forEach(function (v) { if (v) { var el = build(v); if (el) ready[v] = el; } });
  }
  function schedule() {
    if (warmJob) return;
    warmJob = window.requestIdleCallback ? { idle: requestIdleCallback(warm, { timeout: 800 }) } : { timer: setTimeout(warm, 300) };
  }
  window.swipeWarm = function () { // the page changed: the ready copies are out of date
    clearReady();
    if (warmJob) { if (warmJob.idle) cancelIdleCallback(warmJob.idle); else clearTimeout(warmJob.timer); warmJob = 0; }
    schedule();
  };
  function makePeek(v) {
    if (peekV === v) return;
    dropPeek();
    var el = ready[v] || build(v); if (!el) return;
    el.style.top = Math.max(0, document.querySelector('header').getBoundingClientRect().bottom) + 'px';
    el.style.visibility = '';
    peek = el; peekV = v;
  }
  function dropPeek() {
    if (peek) {
      if (ready[peekV] === peek) { peek.style.visibility = 'hidden'; peek.style.transition = 'none'; peek.style.transform = 'translate3d(' + window.innerWidth + 'px,0,0)'; }
      else peek.remove();
    }
    peek = null; peekV = null;
  }
  /* Gold underline sits part way between the current tab name and the next one. */
  /* Tab name spots are measured once when a drag starts, not on every frame (reading them right after moving
     things forces the phone to lay the page out again mid frame). */
  var spots = null;
  function measure() {
    spots = {};
    Array.prototype.forEach.call(nav.querySelectorAll('button[data-v]'), function (b) { spots[b.dataset.v] = { x: b.offsetLeft, w: b.offsetWidth }; });
  }
  function inkAt(from, to, f, ms) {
    if (!spots) measure();
    var a = spots[from], b = to ? spots[to] : a; if (!ink || !a || !b) return;
    var x = a.x + (b.x - a.x) * f, w = a.w + (b.w - a.w) * f;
    ink.style.transition = ms ? 'transform ' + ms + 'ms ' + EASE : 'none';
    ink.style.transform = inkT(x, w);
  }
  function draw() {
    raf = 0; if (!t) return;
    var W = window.innerWidth, dx = t.dx, list = tabs(), i = list.indexOf(view), j = i + (dx < 0 ? 1 : -1);
    if (dx === 0 || j < 0 || j >= list.length) { // first or last tab: stretch a little, nothing beside it
      dropPeek(); setX(app, dx / (1 + Math.abs(dx) / 120) * 0.6); inkAt(view, null, 0); t.target = null; return;
    }
    makePeek(list[j]); t.target = list[j];
    setX(app, dx);
    if (peek) setX(peek, dx + (dx < 0 ? W : -W));
    inkAt(view, list[j], Math.min(1, Math.abs(dx) / W));
  }
  function finish(cb, ms) { setTimeout(function () { cb(); busy = false; }, ms + 20); }
  app.addEventListener('touchstart', function (e) {
    t = null;
    if (busy || !D || e.touches.length !== 1 || nav.style.display === 'none' || SUBS[view]) return; // Rate and Add Album don't swipe
    if (document.getElementById('scrim').classList.contains('on') || blocked(e.target)) return;
    if (Date.now() - scrolledAt < 150) return;
    var p = e.touches[0]; spots = null;
    t = { x0: p.clientX, y0: p.clientY, sy: window.scrollY, dx: 0, mode: '?', pts: [{ x: p.clientX, at: e.timeStamp }] };
  }, { passive: true });
  app.addEventListener('touchmove', function (e) {
    if (!t) return;
    var p = e.touches[0], dx = p.clientX - t.x0, dy = p.clientY - t.y0;
    if (e.touches.length !== 1) { cancel(); return; }
    if (t.mode === '?') {
      // Sideways when the drag is flatter than 45 degrees, the same line the phone itself uses for this page
      // (touch-action: pan-y), so a thumb's natural arc still counts. Wait for 10px so the angle is a real one.
      if (Math.hypot(dx, dy) < 10) return;
      t.mode = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      // If the browser has already started scrolling, the touch can't be taken over; let the scroll win cleanly.
      if (t.mode === 'x' && e.cancelable === false) t.mode = 'y';
      if (t.mode === 'x' && chatPeeksTimes(e.target, dx)) { t = null; return; } // that drag shows message times
      if (t.mode === 'y') return;
      app.classList.add('dragging');
    } else if (t.mode === 'y') {
      // Started a bit steep, but the page never actually scrolled and the finger is now clearly going sideways:
      // take it over as a swipe instead of ignoring the rest of the touch.
      if (window.scrollY !== t.sy || e.cancelable === false) { t = null; return; }
      if (Math.abs(dx) < 18 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      if (chatPeeksTimes(e.target, dx)) { t = null; return; }
      t.mode = 'x'; t.x0 = p.clientX - (dx < 0 ? -10 : 10); dx = p.clientX - t.x0; // carry on from here, no jump
      t.pts = [{ x: p.clientX, at: e.timeStamp }];
      app.classList.add('dragging');
    }
    if (e.cancelable) e.preventDefault(); // no up and down scrolling mid swipe
    t.dx = dx;
    t.pts.push({ x: p.clientX, at: e.timeStamp }); if (t.pts.length > 6) t.pts.shift();
    if (!calm() && !raf) raf = requestAnimationFrame(draw);
  }, { passive: false });
  function speed() { // px per ms over the last ~100ms, so a flick at the end counts even after a slow drag
    var pts = t.pts, last = pts[pts.length - 1], k = pts.length - 1;
    while (k > 0 && last.at - pts[k - 1].at < 100) k--;
    var dt = last.at - pts[k].at; return dt > 0 ? (last.x - pts[k].x) / dt : 0;
  }
  function cancel() {
    if (!t || t.mode !== 'x') { t = null; return; }
    var W = window.innerWidth, ms = 260, dir = t.dx < 0 ? 1 : -1;
    t = null; busy = true; if (raf) { cancelAnimationFrame(raf); raf = 0; }
    setX(app, 0, ms); if (peek) setX(peek, dir * W, ms);
    inkAt(view, null, 0, ms);
    finish(function () { dropPeek(); app.classList.remove('dragging'); setX(app, 0); app.style.transition = ''; ink.style.transition = ''; moveInk(); }, ms);
  }
  function end() {
    if (!t || t.mode !== 'x') { t = null; return; }
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (!calm()) draw();
    var W = window.innerWidth, dx = t.dx, v = speed(), target = t.target;
    if (calm()) { t = null; app.classList.remove('dragging'); if (Math.abs(dx) > 80) { var l = tabs(), j = l.indexOf(view) + (dx < 0 ? 1 : -1); if (j >= 0 && j < l.length) show(l[j]); } return; }
    var go = target && peek && (Math.abs(dx) > W * 0.33 || (Math.abs(v) > 0.3 && (v < 0) === (dx < 0)));
    if (!go) { cancel(); return; }
    t = null; busy = true;
    var left = W - Math.abs(dx), ms = Math.round(Math.max(170, Math.min(330, left / Math.max(Math.abs(v), 1.6))));
    var dir = dx < 0 ? 1 : -1;
    setX(app, -dir * W, ms); setX(peek, 0, ms);
    inkAt(view, target, 1, ms);
    finish(function () {
      // the peek already shows the new tab exactly where it will be, so swapping in the real one is invisible
      app.classList.remove('dragging'); setX(app, 0); app.style.transition = '';
      show(target, true);
      dropPeek();
      ink.style.transition = ''; inkReady = false; moveInk();
    }, ms);
  }
  app.addEventListener('touchend', end);
  app.addEventListener('touchcancel', cancel);
})();

/* ---------- talking to the server (the Supabase api function) ---------- */

var API_URL = (window.AD_CONFIG && window.AD_CONFIG.apiUrl) || '';
function storeDel(k) { try { localStorage.removeItem(k); } catch (e) {} }

/* POST with a plain text body: no preflight round trip, so every call is one request. */
/* timeoutMs (optional): give up after that long. iPhone can leave a request hanging forever
 * after the app was in the background, which used to freeze the chat's checking. */
function api(action, args, timeoutMs) {
  var ctl = timeoutMs && window.AbortController ? new AbortController() : null;
  var timer = ctl ? setTimeout(function () { ctl.abort(); }, timeoutMs) : null;
  return fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: action, args: args || [], session: storeGet('ad.session') || '' }),
    signal: ctl ? ctl.signal : undefined
  }).then(function (r) {
    clearTimeout(timer);
    if (!r.ok) throw new Error('The server didn\'t answer (' + r.status + '). Try again in a moment.');
    return r.json();
  }, function () {
    clearTimeout(timer);
    throw new Error(navigator.onLine === false ? 'You\'re offline. Showing what was saved on this phone.' : 'Couldn\'t reach the server. Check your connection and try again.');
  }).then(function (j) {
    if (j.ok) return j.result;
    if (j.error === 'SIGNED_OUT') { signedOut(); throw new Error('Please sign in again.'); }
    throw new Error(j.error || 'Something went wrong.');
  });
}

/* ---------- sign in ---------- */

var signState = { members: null, name: null, hint: '', busy: false, err: '' };

function chrome(on) {
  document.getElementById('nav').style.display = on ? '' : 'none';
  document.querySelector('header').classList.toggle('bare', !on);
  if (!on) { ['avatar', 'cog', 'mega'].forEach(function (id) { document.getElementById(id).style.display = 'none'; }); }
}

function renderSignIn() {
  chrome(false);
  var h = '<div class="card signin"><img class="logo" src="icons/icon-192.png" alt=""><div class="eyebrow">Club Music</div>';
  if (!signState.members) {
    h += signState.err ? oops('Couldn\'t load the club', signState.err, 'loadMembers()') : '<h2>Who are you?</h2>' + skWho(5);
  } else if (!signState.name) {
    h += '<h2>Who are you?</h2><div class="muted">Tap your name and we\'ll email you a code. You only do this once on each phone.</div><div class="who">' +
      signState.members.map(function (n) {
        return '<button style="background:' + color(n) + '" onclick="sendCode(\'' + jsq(n) + '\')"' + (signState.busy ? ' disabled' : '') + '>' + face(n, 'mini') + esc(n) +
          (signState.busy === n ? '<span class="ml-auto t2">Sending…</span>' : '') + '</button>';
      }).join('') + '</div>';
  } else {
    h += '<h2>Check your email</h2><div class="muted">We sent a 6 digit code to <b>' + esc(signState.hint) + '</b>. It works for 10 minutes.</div>' +
      '<input id="code" class="codebox" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="······" value="' + esc(signState.code || '') + '"' + (signState.busy ? ' disabled' : '') + ' oninput="if(this.value.replace(/\\D/g,\'\').length===6)checkCode()">' +
      '<button class="btn primary big" id="codeBtn" onclick="checkCode()"' + (signState.busy ? ' disabled' : '') + '>' + (signState.busy ? 'Checking…' : 'Sign in') + '</button>' +
      '<div class="row2"><button class="linkish" onclick="sendCode(signState.name)">Send a new code</button>' +
      '<button class="linkish" onclick="signState.name=null;signState.err=\'\';renderSignIn()">Not ' + esc(signState.name) + '?</button></div>';
  }
  if (signState.err && signState.members) h += '<div class="msg err">' + esc(signState.err) + '</div>';
  document.getElementById('app').innerHTML = h + '</div>';
  var c = document.getElementById('code'); if (c && !signState.busy) c.focus();
}

function loadMembers() {
  var note = signState.err; signState.err = ''; renderSignIn();
  api('members').then(function (list) { signState.members = list; signState.err = note; renderSignIn(); },
    function (e) { signState.err = e.message; renderSignIn(); });
}
function sendCode(name) {
  signState.busy = name; signState.err = ''; renderSignIn();
  api('requestCode', [name]).then(function (r) {
    signState.busy = false; signState.name = name; signState.hint = r.hint; renderSignIn();
  }, function (e) { signState.busy = false; signState.err = e.message; renderSignIn(); });
}
function checkCode() {
  var el = document.getElementById('code');
  var code = (el ? el.value : '').replace(/\D/g, '');
  if (signState.busy) return;
  signState.code = code;
  if (code.length !== 6) { signState.err = 'The code is 6 digits.'; renderSignIn(); return; }
  signState.busy = true; signState.err = ''; renderSignIn();
  api('verifyCode', [signState.name, code]).then(function (r) {
    storeSet('ad.session', r.session);
    signState = { members: null, name: null, hint: '', busy: false, err: '' };
    start();
  }, function (e) { signState.busy = false; signState.code = ''; signState.err = e.message; renderSignIn(); });
}
/* First open of the home screen app: trade the key from the link for a sign in (see the top of the page). */
function useAppKey() {
  var key = AD_START_KEY; AD_START_KEY = '';
  chrome(false);
  document.getElementById('app').innerHTML = '<div class="card signin"><img class="logo" src="icons/icon-192.png" alt=""><div class="eyebrow">Club Music</div><h2>Signing you in…</h2><div class="muted">Using your sign in from Safari.</div></div>';
  api('useAppKey', [key]).then(function (r) {
    storeSet('ad.session', r.session);
    adCleanUrl('');
    start();
  }, function (e) {
    adCleanUrl('');
    signState.err = /home screen link/.test(e.message) ? e.message : '';
    loadMembers();
  });
}
/* In Safari on an iPhone: keep a fresh app key ready so adding to the home screen keeps you signed in. */
function ensureAppKey() {
  if (!AD_IOS || adStandalone()) return;
  var saved = null; try { saved = JSON.parse(storeGet('ad.appKey') || 'null'); } catch (e) {}
  if (saved && Date.now() - saved.at < 7 * 864e5) { adApplyAppKey(); return; }
  api('appKey').then(function (r) {
    storeSet('ad.appKey', JSON.stringify({ k: r.key, at: Date.now() }));
    adApplyAppKey();
  }, function () {});
}
function signedOut() {
  storeDel('ad.appKey'); adApplyAppKey();
  pushDropLocal();
  storeDel('ad.session'); storeDel('ad.data'); storeDel('ad.platform'); storeDel('ad.platformSync');
  themePending = undefined; setThemeCss(null);
  storeDel('ad.news'); NEWS = { list: null, last: 0, busy: false, err: '', from: 0 };
  storeDel('ad.chat'); clearTimeout(CHAT.timer); liveStop(); CHAT = { msgs: [], pending: [], last: 0, gen: '', cached: false, fresh: false, draft: '', timer: null, busy: false, seq: 0 };
  D = null; closeAlbum(); syncBack();
  signState = { members: null, name: null, hint: '', busy: false, err: '' };
  loadMembers();
}
function signOut() {
  api('signOut').then(signedOut, signedOut);
}

/* ---------- install tip ---------- */

var deferredInstall = null;
window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; if (D && view === 'home') show('home'); });
function standalone() { return adStandalone(); }
function installCard() {
  if (standalone() || storeGet('ad.installHidden')) return '';
  var ios = AD_IOS;
  if (!ios && !deferredInstall) return '';
  return '<div class="card install"><img src="icons/icon-192.png" alt=""><div><div class="t1">Put Club Music on your home screen</div>' +
    '<div class="t2">' + (ios ? 'In Safari, tap the Share button, then <b>Add to Home Screen</b>. You\'ll stay signed in, no new code.' : 'Opens full screen like any other app. You\'ll stay signed in.') + '</div>' +
    (ios ? '' : '<button class="mt8 btn gold" onclick="installApp()">Install</button>') +
    '</div><button class="x" onclick="hideInstall()" aria-label="Hide">×</button></div>';
}
function installApp() { if (!deferredInstall) return; deferredInstall.prompt(); deferredInstall.userChoice.then(function () { deferredInstall = null; show(view); }); }
function hideInstall() { storeSet('ad.installHidden', '1'); show(view); }

/* ---------- announcements ----------
 * App update notes, on their own page behind the megaphone in the header. The chat check also brings
 * the newest note's number, so a gold dot shows on the megaphone until this phone has opened the page. */
var NEWS = { list: null, last: 0, busy: false, err: '', from: 0 };
function newsSeen() { return Number(storeGet('ad.newsSeen') || 0); }
function newsDot() {
  var b = document.getElementById('mega'), on = NEWS.last > newsSeen();
  b.classList.toggle('has', on);
  b.setAttribute('aria-label', on ? 'Announcements, new' : 'Announcements');
}
function newsOpen() { return !!document.querySelector('#scrim.on #newsList'); }
function newsTake(last) {
  if (!last || last === NEWS.last) return;
  NEWS.last = last;
  if (newsOpen()) newsLoad(); else newsDot();
}
function newsHtml() {
  if (!NEWS.list) return NEWS.err ? oops('Couldn\'t load announcements', NEWS.err, 'newsLoad()')
    : '<div aria-busy="true" aria-label="Loading">' + [1, 2, 3].map(function () {
      return '<div class="news"><div class="sk ln" style="width:30%"></div><div class="sk ln" style="width:95%"></div><div class="sk ln" style="width:60%"></div></div>'; }).join('') + '</div>';
  if (!NEWS.list.length) return '<div class="news muted">Nothing yet. When something in the app changes, it shows up here.</div>';
  return NEWS.list.map(function (n) {
    return '<article class="news"><div class="when">' + esc(chatDayLabel(n.time)) + (NEWS.from && n.id > NEWS.from ? '<span class="tag">New</span>' : '') + '</div>' +
      '<div class="txt">' + chatLinkify(n.text) + '</div></article>';
  }).join('');
}
function newsRedraw() { var box = document.getElementById('newsList'); if (box) box.innerHTML = newsHtml(); }
function openNews() {
  memberOpen = null;
  NEWS.from = newsSeen(); NEWS.err = '';     // what was already seen before this visit: anything newer gets a "New" tag
  if (!NEWS.list) try { var c = JSON.parse(storeGet('ad.news') || 'null'); if (Array.isArray(c)) NEWS.list = c; } catch (e) {}
  document.getElementById('modal').innerHTML = '<button class="close" onclick="closeAlbum()" aria-label="Close">×</button>' +
    '<div class="nhead"><span class="sicon">' + document.querySelector('#mega .ti').outerHTML + '</span><div><h2>Announcements</h2><div class="t2">What\'s new in the app</div></div></div>' +
    '<div id="newsList">' + newsHtml() + '</div>';
  openScrim();
  newsLoad();
}
function newsLoad() {
  if (NEWS.busy) return;
  NEWS.busy = true;
  if (NEWS.err) { NEWS.err = ''; newsRedraw(); }
  var box = NEWS;                             // signing out swaps NEWS: a late answer is dropped
  api('getNews', [], 15000).then(function (list) {
    if (box !== NEWS) return;
    NEWS.busy = false; NEWS.list = list || [];
    storeSet('ad.news', JSON.stringify(NEWS.list));
    if (NEWS.list.length) NEWS.last = Math.max(NEWS.last, NEWS.list[0].id);
    if (newsOpen()) { newsRedraw(); if (NEWS.list.length) storeSet('ad.newsSeen', String(Math.max(newsSeen(), NEWS.list[0].id))); }
    newsDot();
  }, function (e) {
    if (box !== NEWS) return;
    NEWS.busy = false; NEWS.err = e;
    if (!NEWS.list) newsRedraw();
  });
}

/* ---------- club chat ----------
 * One group chat. Messages come from the server. While the Chat tab is open the app asks for anything
 * new every few seconds; elsewhere it checks every 30 seconds so the gold dot on the tab can show unread messages.
 * Only what changed is drawn, so a half typed message is never wiped. */
var CHAT = { msgs: [], pending: [], last: 0, gen: '', cached: false, fresh: false, draft: '', timer: null, busy: false, seq: 0 };
/* With the live socket up, polling is only a backup, so it can be lazy. Every check also tells the
 * server the app is on screen, which stops phone notifications (server allows 45s), so stay under 30s. */
var CHAT_FAST = 4000, CHAT_SLOW = 30000, CHAT_LIVE_FAST = 15000, CHAT_LIVE_SLOW = 30000, CHAT_MAX = 500;

function chatLoadCache() {
  try {
    var c = JSON.parse(storeGet('ad.chat') || 'null');
    if (c && Array.isArray(c.msgs)) { CHAT.msgs = c.msgs; CHAT.last = c.last || 0; CHAT.gen = c.gen || ''; CHAT.cached = true; }
  } catch (e) {}
}
function chatSaveCache() {
  var msgs = CHAT.msgs.slice(-200).map(function (m) { if (!m.local) return m; var c = {}; for (var k in m) if (k !== 'local') c[k] = m[k]; return c; });
  storeSet('ad.chat', JSON.stringify({ msgs: msgs, last: CHAT.last, gen: CHAT.gen }));
}
function chatMe() { return D && D.me ? D.me.name : ''; }
function chatSeen() { return Number(storeGet('ad.chatSeen') || 0); }
function chatUnread() {
  var seen = chatSeen(), me = chatMe();
  return !!me && CHAT.msgs.some(function (m) { return m.id > seen && m.name !== me; });
}
function chatMarkSeen() { if (CHAT.last > chatSeen()) storeSet('ad.chatSeen', String(CHAT.last)); chatDot(); }
function chatDot() {
  var b = document.getElementById('chatTab'); if (!b) return;
  var on = view !== 'chat' && chatUnread(), has = !!b.querySelector('.dot');
  if (on === has) return;
  var ic = b.querySelector('.ti');
  b.innerHTML = (ic ? ic.outerHTML : '') + 'Chat' + (on ? '<span class="dot" aria-label="new messages"></span>' : '');
  if (typeof moveInk === 'function') moveInk();
}

function chatDayKey(t) { var d = new Date(t); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
function chatDayLabel(t) {
  var d = new Date(t), now = new Date(), y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (chatDayKey(t) === chatDayKey(now)) return 'Today';
  if (chatDayKey(t) === chatDayKey(y)) return 'Yesterday';
  var o = { weekday: 'short', month: 'short', day: 'numeric' };
  if (d.getFullYear() !== now.getFullYear()) o.year = 'numeric';
  return d.toLocaleDateString('en-US', o);
}
function chatTime(t) { return new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
/* Escapes the text and turns web addresses (Spotify, Apple Music, YouTube...) into links. */
function chatLinkify(text) {
  var re = /https?:\/\/[^\s<>"']+/g, out = '', i = 0, m;
  while ((m = re.exec(text))) {
    var u = m[0].replace(/[.,;:!?)\]]+$/, '');
    out += esc(text.slice(i, m.index)) + '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(u) + '</a>';
    i = m.index + u.length; re.lastIndex = i;
  }
  return out + esc(text.slice(i));
}

/* The centered time between messages, like Messages: "Today 9:41 PM", "Monday 3:14 PM", "Tue, Nov 17 at 3:14 PM". */
function chatStamp(t) {
  var d = new Date(t), now = new Date(), day = chatDayLabel(t), time = chatTime(t);
  if (day === 'Today' || day === 'Yesterday') return '<b>' + day + '</b> ' + esc(time);
  if (now - d < 6 * 86400000) return '<b>' + esc(d.toLocaleDateString('en-US', { weekday: 'long' })) + '</b> ' + esc(time);
  return '<b>' + esc(day) + '</b> at ' + esc(time);
}
/* One to three emoji and nothing else: shown big, without a bubble. */
var CHAT_EMOJI_RE = null;
try { CHAT_EMOJI_RE = new RegExp('^(?:[\\p{Extended_Pictographic}\\p{Regional_Indicator}](?:\\uFE0F|\\u20E3|[\\u{1F3FB}-\\u{1F3FF}]|\\u200D[\\p{Extended_Pictographic}\\u2640\\u2642\\u2695\\u2696\\u2708]\\uFE0F?|\\p{Regional_Indicator})*\\s*){1,3}$', 'u'); } catch (e) {}
function chatIsEmoji(text) { return !!CHAT_EMOJI_RE && text.length <= 32 && CHAT_EMOJI_RE.test(text.trim()); }

function chatListHtml() {
  var me = chatMe(), all = CHAT.msgs.concat(CHAT.pending), h = '';
  if (!all.length) {
    return '<div class="card chat-empty">' + (CHAT.fresh || CHAT.cached
      ? '<div class="t1">No messages yet</div><div class="mt4 t2">Start the conversation about this week\'s album.</div>'
      : skChat()) + '</div>';
  }
  var PAUSE = 60 * 60000;   // a time line in the middle after an hour of quiet (and at the start of each day)
  function stamped(i) { var p = all[i - 1], m = all[i]; return !p || chatDayKey(p.time) !== chatDayKey(m.time) || m.time - p.time > PAUSE; }
  var lastI = all.length - 1;
  all.forEach(function (m, i) {
    var next = all[i + 1], prev = all[i - 1], newStamp = stamped(i);
    if (newStamp) h += '<div class="day">' + chatStamp(m.time) + '</div>';
    var first = newStamp || prev.name !== m.name;
    var last = !next || next.name !== m.name || stamped(i + 1);
    var mine = m.name === me, pic = chatIsPic(m), big = !pic && !CHAT_GIF_RE.test(m.text) && chatIsEmoji(m.text);
    var cls = 'msg-row' + (mine ? ' me' : '') + (first ? ' first' : '') + (m.pending ? ' pending' : '') + (m.failed ? ' failed' : '');
    var tap = m.failed ? ' onclick="chatRetry(' + m.tmp + ')"' : (mine && m.id ? ' onclick="chatPick(this)"' : '');
    h += '<div class="' + cls + '"' + (m.id ? ' data-id="' + m.id + '"' : '') + '>';
    if (!mine) h += last ? face(m.name, 'mini') : '<span class="gap"></span>';
    h += '<div class="min0">' + (!mine && first ? '<div class="who2">' + esc(m.name) + '</div>' : '') +
      (pic ? chatPhotoBubble(m) : chatBubble(m.text, tap, last && !big, big)) + '</div>';
    if (m.failed) h += '<button class="bang" onclick="chatRetry(' + m.tmp + ')" aria-label="Didn\'t send. Tap to try again">!</button>';
    h += '<time class="ts" aria-hidden="true">' + esc(chatTime(m.time)) + '</time>';
    if (mine && m.id) h += '<button class="del" onclick="chatDelete(' + m.id + ')">Delete</button>';
    h += '</div>';
    // under your own message: Sending… / Not Delivered right away, and Delivered under the newest one if nobody has answered yet
    if (mine && m.failed) h += '<div class="rcpt c-err">Not Delivered</div>';
    else if (mine && m.pending && last) h += '<div class="rcpt">Sending…</div>';
    else if (mine && i === lastI && m.id) h += '<div class="rcpt">Delivered</div>';
  });
  return h;
}

var PIC_ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10" r="1.7"/><path d="M20.5 15.5l-4.8-4.6-8.2 8.1"/></svg>';
var SEND_ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5"/><path d="M6 11l6-6 6 6"/></svg>';
function renderChat() {
  GIF.open = false;
  return '<div class="chat" id="chatList">' + chatListHtml() + '</div>' +
    '<div class="composer"><div id="gifPanel" class="gifpanel" hidden></div><div class="crow">' +
    '<button class="btn gifbtn picbtn" onclick="photoChoose()" aria-label="Send a photo">' + PIC_ICO + '</button>' +
    '<input type="file" id="photoIn" accept="image/*" multiple hidden onchange="photoPicked(this)">' +
    '<button class="btn gifbtn" id="gifBtn" onclick="gifToggle()" aria-label="Send a GIF" aria-expanded="false">GIF</button>' +
    '<div class="field' + (CHAT.draft.trim() ? ' has' : '') + '" id="chatField">' +
    '<textarea id="chatBox" rows="1" maxlength="' + CHAT_MAX + '" placeholder="Message the club" aria-label="Message the club"' +
    ' oninput="chatTyped(this)" onkeydown="chatKey(event)">' + esc(CHAT.draft) + '</textarea>' +
    '<button class="send" onmousedown="event.preventDefault()" onclick="chatSend()" aria-label="Send">' + SEND_ICO + '</button></div></div></div>';
}

/* A GIF message is saved as "[GIF] <link>#<width>x<height>" so it stays plain text.
 * The size lets the bubble keep its space while the GIF loads, so the chat doesn't jump. */
var CHAT_GIF_RE = /^\[GIF\] (https:\/\/[^\s#"'<>]+)(?:#(\d{1,4})x(\d{1,4}))?$/;
function chatBubble(text, tap, tail, big) {
  var g = CHAT_GIF_RE.exec(text);
  if (!g) return '<div class="bub' + (big ? ' big' : tail ? ' tail' : '') + '"' + tap + '>' + chatLinkify(text) + '</div>';
  var w = Number(g[2]) || 0, h = Number(g[3]) || 0;
  var size = w && h ? ' width="' + w + '" height="' + h + '" style="aspect-ratio:' + w + '/' + h + '"' : '';
  return '<div class="bub gif"' + tap + '><img src="' + esc(g[1]) + '" alt="GIF"' + size + ' loading="lazy" decoding="async"></div>';
}

/* ---------- photos ----------
 * The photo button opens the phone's own picker (camera roll or camera). Each photo is shrunk on the
 * phone to a JPEG no bigger than 1600px on its long side, shown in the chat right away, then sent
 * straight to the club's private photo storage with a one time link from the server (chatPhotoStart).
 * Only then is the message saved: "[PHOTO] <name>#<width>x<height>". The server adds `photo`, a
 * signed link that works for 30 days; if a saved link has run out, chatPhotos gets a new one.
 * Tap a photo to see it full screen (your own photos can be deleted from there). */
var CHAT_PHOTO_RE = /^\[PHOTO\] ([0-9a-f-]{36})#(\d{1,4})x(\d{1,4})$/;
var PHOTO_SIDE = 1600, PHOTO_QUALITY = 0.82, PHOTO_AT_ONCE = 6;
var PHOTO = { renew: {}, tried: {}, timer: null, view: null };
function chatIsPic(m) { return !!(m.blob || CHAT_PHOTO_RE.test(m.text)); }
function chatPhotoBubble(m) {
  var g = CHAT_PHOTO_RE.exec(m.text) || [], name = g[1] || '';
  var w = m.w || Number(g[2]) || 4, h = m.h || Number(g[3]) || 3;
  var k = Math.min(240 / w, 300 / h), dw = Math.round(w * k);
  var size = ' style="width:' + dw + 'px;aspect-ratio:' + w + '/' + h + '"';
  var tap = m.failed ? ' onclick="chatRetry(' + m.tmp + ')"' : m.id ? ' onclick="photoView(' + m.id + ')"' : '';
  var src = m.local || m.photo || '';
  if (!src) { if (name) photoRenew(name); return '<div class="bub photo none"' + size + tap + ' role="img" aria-label="Photo">Photo</div>'; }
  return '<div class="bub gif photo"' + size + tap + '><img src="' + esc(src) + '" alt="Photo from ' + esc(m.name) + '"' +
    (name ? ' data-photo="' + name + '" onerror="photoBroken(this)"' : '') + ' loading="lazy" decoding="async"></div>';
}
function photoChoose() {
  if (GIF.open) gifClose();
  var inp = document.getElementById('photoIn'); if (inp) { inp.value = ''; inp.click(); }
}
function photoPicked(inp) {
  var all = Array.prototype.slice.call(inp.files || []);
  var files = all.filter(function (f) { return /^image\//.test(f.type) || !f.type; });
  inp.value = '';
  if (files.length < all.length) toast(files.length ? 'Skipped the files that aren\'t photos.' : 'That file isn\'t a photo.');
  if (!files.length) return;
  if (files.length > PHOTO_AT_ONCE) { toast('Sending the first ' + PHOTO_AT_ONCE + ' photos.'); files = files.slice(0, PHOTO_AT_ONCE); }
  // One after another, so they land in the chat in the order picked.
  files.reduce(function (chain, f) {
    return chain.then(function () {
      return photoShrink(f).then(function (r) {
        var p = { tmp: ++CHAT.seq, id: 0, time: Date.now(), name: chatMe(), text: '', pending: true, blob: r.blob, w: r.w, h: r.h, local: URL.createObjectURL(r.blob) };
        CHAT.pending.push(p);
        chatRedrawList(true);
        return new Promise(function (done) { p.done = done; chatPost(p); });
      }, function (e) { toast(e.message); });
    });
  }, Promise.resolve());
}
/* Draws the photo onto a canvas at most PHOTO_SIDE on its long side and saves it as a JPEG.
 * (The phone turns iPhone HEIC photos into something it can draw, and keeps them the right way up.) */
function photoShrink(file) {
  return new Promise(function (ok, no) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      var w = img.naturalWidth, h = img.naturalHeight;
      if (!w || !h) { URL.revokeObjectURL(url); no(new Error('That photo couldn\'t be opened.')); return; }
      var k = Math.min(1, PHOTO_SIDE / Math.max(w, h)), cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
      var c = document.createElement('canvas'); c.width = cw; c.height = ch;
      var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cw, ch); x.drawImage(img, 0, 0, cw, ch);
      URL.revokeObjectURL(url);
      c.toBlob(function (b) { if (b) ok({ blob: b, w: cw, h: ch }); else no(new Error('That photo couldn\'t be opened.')); }, 'image/jpeg', PHOTO_QUALITY);
    };
    img.onerror = function () { URL.revokeObjectURL(url); no(new Error('That file isn\'t a photo this phone can open.')); };
    img.src = url;
  });
}
/* Gets a one time upload link, sends the file to storage, and hands back the message text to save.
 * A retry after a failed upload asks for a new link; after a failed save it only saves again. */
function photoUpload(p) {
  if (p.text) return Promise.resolve(p.text);
  return api('chatPhotoStart', [p.w, p.h], 20000).then(function (st) {
    var headers = { 'Content-Type': 'image/jpeg', 'x-upsert': 'false', 'cache-control': 'max-age=31536000' };
    if (st.key) headers.apikey = st.key;
    return fetch(st.upload, { method: 'PUT', headers: headers, body: p.blob }).then(function (r) {
      if (!r.ok) throw new Error('the upload was refused (' + r.status + ')');
      p.text = st.text;
      return st.text;
    }, function () { throw new Error('couldn\'t upload it. Check your connection.'); });
  });
}
/* A saved photo link that stopped working (they last 30 days): ask for new ones, a few at a time, once each. */
function photoBroken(img) {
  var n = img.getAttribute('data-photo');
  if (!n) return;
  if (PHOTO.tried[n]) { img.parentNode.classList.add('none'); img.remove(); return; }
  photoRenew(n);
}
function photoRenew(n) {
  if (PHOTO.tried[n]) return;
  PHOTO.tried[n] = 1; PHOTO.renew[n] = 1;
  clearTimeout(PHOTO.timer);
  PHOTO.timer = setTimeout(function () {
    var names = Object.keys(PHOTO.renew); PHOTO.renew = {};
    api('chatPhotos', [names], 15000).then(function (urls) {
      var changed = false;
      CHAT.msgs.forEach(function (m) {
        var g = CHAT_PHOTO_RE.exec(m.text);
        if (g && urls && urls[g[1]] && m.photo !== urls[g[1]]) { m.photo = urls[g[1]]; delete m.local; changed = true; }
      });
      if (changed) { chatSaveCache(); chatRedrawList(); }
    }, function () {});
  }, 60);
}
/* Full screen photo. Tap anywhere (or back, or Escape) to close. */
function photoView(id) {
  var m = CHAT.msgs.filter(function (x) { return x.id === id; })[0];
  var src = m && (m.local || m.photo); if (!src) return;
  photoClose(true);
  var mine = m.name === chatMe() || (D && D.me && D.me.admin);
  var el = document.createElement('div');
  el.className = 'pview'; el.id = 'pview';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Photo from ' + m.name);
  el.innerHTML = '<img src="' + esc(src) + '" alt="Photo from ' + esc(m.name) + '">' +
    '<div class="pbar"><span class="pwho">' + face(m.name, 'tiny') + ' ' + esc(m.name) + ' · ' + esc(chatTime(m.time)) + '</span>' +
    (mine ? '<button class="pdel" onclick="event.stopPropagation();chatDelete(' + m.id + ')">Delete</button>' : '') +
    '<button class="pclose" aria-label="Close">Done</button></div>';
  el.onclick = function () { photoClose(); };
  document.body.appendChild(el);
  PHOTO.view = el;
  requestAnimationFrame(function () { el.classList.add('on'); });
  syncBack();
}
function photoClose(now) {
  var el = PHOTO.view; if (!el) return;
  PHOTO.view = null;
  if (now || calm()) el.remove();
  else { el.classList.remove('on'); setTimeout(function () { el.remove(); }, 200); }
  syncBack();
}
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && PHOTO.view) photoClose(); });

/* ---------- GIF picker (KLIPY) ----------
 * The GIF button opens a panel above the message box: trending GIFs first, then search as you type.
 * Searches go straight from the phone to KLIPY. The key comes from the server (the KLIPY_API_KEY
 * secret) and only to signed in members, so it's never in this public page.
 * Tapping a GIF sends it right away. */
var GIF = { open: false, key: null, keyAsk: null, q: '', seq: 0, timer: null, trending: null, items: [] };
var GIF_API = 'https://api.klipy.com/v2/';

function gifKey() {
  if (GIF.key != null) return Promise.resolve(GIF.key);
  if (!GIF.keyAsk) GIF.keyAsk = api('gifKey', []).then(function (k) { GIF.key = String(k || ''); return GIF.key; }, function (e) { GIF.keyAsk = null; throw e; });
  return GIF.keyAsk;
}
function gifToggle() { if (GIF.open) gifClose(); else gifOpen(); }
function gifOpen() {
  var panel = document.getElementById('gifPanel'); if (!panel) return;
  GIF.open = true; GIF.q = '';
  panel.innerHTML = '<input id="gifQ" type="search" placeholder="Search GIFs" aria-label="Search GIFs" autocomplete="off" enterkeyhint="search"' +
    ' oninput="gifTyped(this.value)" onkeydown="if(event.key===\'Escape\')gifClose()">' +
    '<div class="gifgrid" id="gifGrid">' + skGifs() + '</div>' +
    '<div class="giffoot"><span>Powered by KLIPY</span><button onclick="gifClose()">Close</button></div>';
  panel.hidden = false;
  var b = document.getElementById('gifBtn'); if (b) { b.classList.add('on'); b.setAttribute('aria-expanded', 'true'); }
  chatToBottom();
  gifLoad('');
}
function gifClose() {
  GIF.open = false; clearTimeout(GIF.timer); GIF.seq++;
  var panel = document.getElementById('gifPanel'); if (panel) { panel.hidden = true; panel.innerHTML = ''; }
  var b = document.getElementById('gifBtn'); if (b) { b.classList.remove('on'); b.setAttribute('aria-expanded', 'false'); }
}
function gifTyped(v) {
  clearTimeout(GIF.timer);
  GIF.timer = setTimeout(function () { gifLoad(v.trim()); }, 350);
}
function gifMsg(t, retry) {
  var g = document.getElementById('gifGrid');
  if (g) g.innerHTML = '<div class="gifmsg">' + esc(t) + (retry ? '<br><button class="btn ghost" onclick="gifRetry()">Try again</button>' : '') + '</div>';
}
function gifRetry() { var g = document.getElementById('gifGrid'); if (g) g.innerHTML = skGifs(); gifLoad(GIF.q); }
function gifLoad(q) {
  GIF.q = q; var seq = ++GIF.seq;
  if (!q && GIF.trending) { gifShow(GIF.trending); return; }
  gifKey().then(function (key) {
    if (seq !== GIF.seq) return;
    if (!key) { gifMsg('GIFs aren\'t set up yet. Jonathan needs to add the KLIPY key.'); return; }
    var url = GIF_API + (q ? 'search' : 'featured') + '?key=' + encodeURIComponent(key) +
      '&limit=30&media_filter=tinygif,mediumgif,gif&contentfilter=low&locale=en_US' + (q ? '&q=' + encodeURIComponent(q) : '');
    return fetch(url).then(function (r) { return r.json(); }).then(function (d) {
      if (seq !== GIF.seq) return;
      var items = (d && d.results || []).map(gifItem).filter(Boolean);
      if (!q) GIF.trending = items;
      gifShow(items);
    });
  }).catch(function () { if (seq === GIF.seq) gifMsg('Couldn\'t reach KLIPY.', true); });
}
/* Picks the small file for the grid and a mid size file to send. */
function gifItem(r) {
  var f = r && r.media_formats || {};
  var thumb = f.tinygif || f.mediumgif || f.gif, send = f.mediumgif || f.gif || f.tinygif;
  if (!thumb || !send || !/^https:\/\//.test(thumb.url || '') || !/^https:\/\/[^\s#"'<>]+$/.test(send.url || '')) return null;
  var d = send.dims || thumb.dims || [];
  return { thumb: thumb.url, url: send.url, w: Number(d[0]) || 0, h: Number(d[1]) || 0, alt: String(r.content_description || r.title || 'GIF') };
}
function gifShow(items) {
  GIF.items = items;
  var g = document.getElementById('gifGrid'); if (!g) return;
  if (!items.length) { gifMsg(GIF.q ? 'No GIFs for "' + GIF.q + '".' : 'No GIFs right now.'); return; }
  g.innerHTML = items.map(function (it, i) {
    return '<button onclick="gifPick(' + i + ')" aria-label="' + esc(it.alt) + '"><img src="' + esc(it.thumb) + '" alt="" loading="lazy" decoding="async"></button>';
  }).join('');
  g.scrollTop = 0;
}
function gifPick(i) {
  var it = GIF.items[i]; if (!it) return;
  gifClose();
  chatSendText('[GIF] ' + it.url + (it.w && it.h ? '#' + it.w + 'x' + it.h : ''));
}

/* On the chat screen the message list is its own scroller (see chatMode), so these look at the list, not the page. */
function chatNearBottom() {
  var l = document.getElementById('chatList');
  if (l && document.documentElement.classList.contains('chatmode')) return l.scrollHeight - l.scrollTop - l.clientHeight < 160;
  var el = document.documentElement; return window.innerHeight + window.scrollY >= el.scrollHeight - 160;
}
function chatToBottom() {
  requestAnimationFrame(function () {
    var l = document.getElementById('chatList');
    if (l && document.documentElement.classList.contains('chatmode')) l.scrollTop = l.scrollHeight;
    else window.scrollTo(0, document.documentElement.scrollHeight);
  });
}

/* ---------- chat screen fitted to the keyboard ----------
 * On a phone the keyboard covers the bottom of the page instead of shrinking it, so a normal page leaves the
 * message box floating with a gap under it and pushes the header off the top. On the Chat tab the app is pinned
 * to the visible part of the screen (visualViewport), which is exactly the space above the keyboard. While the
 * keyboard is up (html.kb) the header shrinks to just the tabs and the home bar gap under the box goes away. */
var VV = window.visualViewport || null, vvTall = 0, vvWide = 0, vvList = { stick: true };
function chatMode(on) {
  var root = document.documentElement, was = root.classList.contains('chatmode');
  root.classList.toggle('chatmode', on);
  if (!on) {
    root.classList.remove('kb', 'nobar'); root.style.removeProperty('--vvh'); root.style.removeProperty('--vvt');
    if (was) { var a = document.activeElement; if (a && a.id === 'chatBox') a.blur(); }
    return;
  }
  vvList.stick = true;
  var l = document.getElementById('chatList');
  if (l) l.addEventListener('scroll', function () { vvList.stick = l.scrollHeight - l.scrollTop - l.clientHeight < 80; }, { passive: true });
  vvFit();
}
function vvFit() {
  var root = document.documentElement; if (!root.classList.contains('chatmode')) return;
  var h = VV ? VV.height : window.innerHeight, top = VV ? Math.max(0, VV.offsetTop) : 0, w = VV ? VV.width : window.innerWidth;
  // the tallest the screen has been at this width = keyboard closed (resets when the phone turns)
  if (Math.abs(w - vvWide) > 2) { vvWide = w; vvTall = 0; }
  vvTall = Math.max(vvTall, h, document.documentElement.clientHeight || 0);
  var a = document.activeElement, typing = !!a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT');
  var stick = vvList.stick, kb = typing && h < vvTall - 120;
  // Home screen app: if the page already stops short of the bottom of the screen, iPhone has kept the home bar
  // strip for itself (it can't be drawn on), so the home bar spacing under the box would just be extra gap.
  var nobar = false;
  if (adStandalone() && window.screen && screen.height) {
    var portrait = window.innerHeight >= window.innerWidth;
    var sh = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    nobar = sh - Math.max(window.innerHeight, document.documentElement.clientHeight || 0) >= 20;
  }
  root.classList.toggle('nobar', nobar);
  root.classList.toggle('kb', kb);
  if (kb) { root.style.setProperty('--vvh', h + 'px'); root.style.setProperty('--vvt', top + 'px'); }
  else { root.style.removeProperty('--vvh'); root.style.removeProperty('--vvt'); }
  // the page itself should never scroll here; if the phone nudged it to show the box, put it back
  if (window.scrollY) window.scrollTo(0, 0);
  if (stick) { var l = document.getElementById('chatList'); if (l) l.scrollTop = l.scrollHeight; }
}
if (VV) { VV.addEventListener('resize', vvFit); VV.addEventListener('scroll', vvFit); }
window.addEventListener('resize', vvFit);
window.addEventListener('orientationchange', function () { setTimeout(vvFit, 300); });
// the keyboard opens and closes a moment after focus changes; check again once it has settled
document.addEventListener('focusin', function () { vvFit(); setTimeout(vvFit, 350); });
document.addEventListener('focusout', function () { setTimeout(vvFit, 0); setTimeout(vvFit, 400); });
/* Tapping the messages (not a link, GIF or your own bubble) puts the keyboard away. */
document.addEventListener('click', function (e) {
  if (!document.documentElement.classList.contains('chatmode')) return;
  var t = e.target; if (!t.closest || !t.closest('#chatList') || t.closest('a, button, .msg-row.me .bub')) return;
  var a = document.activeElement; if (a && (a.id === 'chatBox' || a.id === 'gifQ')) a.blur();
});
/* Dragging the messages down while typing puts the keyboard away, like Messages does. */
document.addEventListener('touchstart', function (e) {
  var l = e.target.closest && e.target.closest('#chatList'); if (!l || !document.documentElement.classList.contains('kb')) return;
  var y0 = e.touches[0].clientY;
  function mv(ev) { if (ev.touches[0].clientY - y0 > 40) { var b = document.getElementById('chatBox'); if (b) b.blur(); done(); } }
  function done() { l.removeEventListener('touchmove', mv); l.removeEventListener('touchend', done); }
  l.addEventListener('touchmove', mv, { passive: true }); l.addEventListener('touchend', done);
}, { passive: true });
/* Dragging the messages to the left slides each message's time in from the right edge, like Messages.
 * Let go and everything springs back. (The tab swipe leaves leftward drags on the list alone; Chat is the last tab.) */
(function () {
  var g = null, MAX = 64;
  document.addEventListener('touchstart', function (e) {
    g = null;
    var l = e.target.closest && e.target.closest('#chatList');
    if (!l || e.touches.length !== 1 || view !== 'chat') return;
    g = { l: l, x0: e.touches[0].clientX, y0: e.touches[0].clientY, mode: '?' };
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!g) return;
    var p = e.touches[0], dx = p.clientX - g.x0, dy = p.clientY - g.y0;
    if (g.mode === '?') {
      if (Math.hypot(dx, dy) < 10) return;
      g.mode = dx < 0 && Math.abs(dx) > Math.abs(dy) && e.cancelable !== false ? 'x' : 'n';
      if (g.mode === 'x') { g.l.classList.add('peekts'); g.x0 = p.clientX; dx = 0; }
    }
    if (g.mode !== 'x') return;
    if (e.cancelable) e.preventDefault();
    var x = Math.min(0, dx); if (x < -MAX) x = -MAX - (-x - MAX) * 0.15; // a little give past the end
    g.l.style.setProperty('--sx', x + 'px');
  }, { passive: false });
  function up() {
    if (!g) return;
    if (g.mode === 'x') { var l = g.l; l.classList.remove('peekts'); l.style.setProperty('--sx', '0px'); }
    g = null;
  }
  document.addEventListener('touchend', up); document.addEventListener('touchcancel', up);
})();
function chatPeeksTimes(target, dx) { return dx < 0 && view === 'chat' && !!(target && target.closest && target.closest('#chatList')); }
function chatRedrawList(forceBottom) {
  var list = view === 'chat' && document.getElementById('chatList'); if (!list) return;
  var stick = forceBottom || chatNearBottom();
  list.innerHTML = chatListHtml();
  if (stick) chatToBottom();
}
/* Called at the end of every show(). */
function chatShown(v) {
  if (v === 'chat') {
    var box = document.getElementById('chatBox'); if (box && CHAT.draft) chatTyped(box);
    chatToBottom(); chatMarkSeen();
    chatPoll();
  } else {
    chatDot(); chatSchedule();
  }
}

function chatSchedule() {
  clearTimeout(CHAT.timer); CHAT.timer = null;
  if (!storeGet('ad.session') || document.hidden) return;
  var fast = view === 'chat';
  CHAT.timer = setTimeout(chatPoll, LIVE.up ? (fast ? CHAT_LIVE_FAST : CHAT_LIVE_SLOW) : (fast ? CHAT_FAST : CHAT_SLOW));
}
function chatPoll() {
  clearTimeout(CHAT.timer); CHAT.timer = null;
  if (!storeGet('ad.session')) return;
  liveStart();
  // A check already on its way may have left before the new message was saved: go again right after it.
  if (CHAT.busy && Date.now() - CHAT.busyAt < 12000) { CHAT.again = true; return; }
  var req = CHAT.req = (CHAT.req || 0) + 1;
  CHAT.busy = true; CHAT.busyAt = Date.now(); CHAT.again = false;
  function done() {
    if (req !== CHAT.req) return;            // an older, timed out check finishing late
    CHAT.busy = false;
    if (CHAT.again) { CHAT.again = false; chatPoll(); } else chatSchedule();
  }
  api('getChat', [CHAT.cached || CHAT.fresh ? CHAT.last : 0, CHAT.gen, !document.hidden], 10000).then(function (r) {
    chatTake(r); done();
  }, done);
}

/* ---------- live chat ----------
 * A socket to Supabase Realtime (Phoenix protocol, no library). The server only says "chat
 * changed" on it, never the text; the app then fetches with getChat like always. */
var LIVE = { ws: null, cfg: null, asking: false, up: false, hb: null, rt: null, tries: 0, ref: 0 };
function liveSend(topic, event, payload) {
  if (!LIVE.ws || LIVE.ws.readyState !== 1) return;
  var ref = String(++LIVE.ref);
  LIVE.ws.send(JSON.stringify({ topic: topic, event: event, payload: payload, ref: ref, join_ref: topic === 'phoenix' ? undefined : '1' }));
}
function liveStart() {
  if (LIVE.ws || LIVE.rt || LIVE.cfg === false || !window.WebSocket || document.hidden || !storeGet('ad.session')) return;
  if (!LIVE.cfg) {
    if (LIVE.asking) return;
    LIVE.asking = true;
    api('chatLive', [], 10000).then(function (c) {
      LIVE.asking = false;
      LIVE.cfg = c && c.key ? c : false;       // false: server has no live channel, polling only
      liveStart();
    }, function () { LIVE.asking = false; liveRetry(); });
    return;
  }
  var c = LIVE.cfg, topic = 'realtime:' + c.topic, ws;
  try { ws = new WebSocket(c.url + '?apikey=' + encodeURIComponent(c.key) + '&vsn=1.0.0'); } catch (e) { liveRetry(); return; }
  LIVE.ws = ws;
  ws.onopen = function () {
    liveSend(topic, 'phx_join', { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, postgres_changes: [], private: false }, access_token: c.key });
    LIVE.hb = setInterval(function () { liveSend('phoenix', 'heartbeat', {}); }, 25000);
  };
  ws.onmessage = function (e) {
    var m; try { m = JSON.parse(e.data); } catch (x) { return; }
    if (m.topic !== topic) return;
    if (m.event === 'phx_reply' && !LIVE.up) {
      if (m.payload && m.payload.status === 'ok') { LIVE.up = true; LIVE.tries = 0; chatPoll(); }  // catch up on anything said while connecting
      else ws.close();
    } else if (m.event === 'broadcast') liveNudge();
    else if (m.event === 'phx_error' || m.event === 'phx_close') ws.close();
  };
  ws.onclose = function () {
    if (LIVE.ws !== ws) return;
    clearInterval(LIVE.hb); LIVE.hb = null; LIVE.ws = null;
    var was = LIVE.up; LIVE.up = false;
    if (was) chatSchedule();                  // back to quick polling while it reconnects
    liveRetry();
  };
}
function liveRetry() {
  clearTimeout(LIVE.rt); LIVE.rt = null;
  if (document.hidden || !storeGet('ad.session')) return;
  var wait = Math.min(30000, 1000 * Math.pow(2, LIVE.tries++));
  LIVE.rt = setTimeout(function () { LIVE.rt = null; liveStart(); }, wait);
}
function liveStop() {
  clearTimeout(LIVE.rt); LIVE.rt = null; clearInterval(LIVE.hb); LIVE.hb = null;
  var ws = LIVE.ws; LIVE.ws = null; LIVE.up = false; LIVE.tries = 0;
  if (ws) try { ws.close(); } catch (e) {}
}
/* Something changed (socket or a chat notification arriving): fetch now. */
function liveNudge() {
  if (!storeGet('ad.session') || document.hidden) return;
  chatPoll();
}
function chatTake(r) {
  var changed = false;
  if (r.full) { CHAT.msgs = r.messages || []; changed = true; }
  else if (r.messages && r.messages.length) {
    var have = {}; CHAT.msgs.forEach(function (m) { have[m.id] = 1; });
    r.messages.forEach(function (m) { if (!have[m.id]) { CHAT.msgs.push(m); changed = true; } });
  }
  if (changed) CHAT.msgs.sort(function (a, b) { return a.id - b.id; });
  if (CHAT.msgs.length > 300) CHAT.msgs = CHAT.msgs.slice(-200);
  var firstAnswer = !CHAT.fresh;
  CHAT.last = r.last || 0; CHAT.gen = r.gen || ''; CHAT.fresh = true;
  if (changed || firstAnswer) { chatSaveCache(); chatRedrawList(); if (view !== 'chat' && window.swipeWarm) swipeWarm(); }
  if (view === 'chat') chatMarkSeen(); else chatDot();
  newsTake(r.news);
}

function chatTyped(el) {
  CHAT.draft = el.value;
  var f = el.parentNode; if (f && f.classList) f.classList.toggle('has', !!el.value.trim());
  el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight + 2, 140) + 'px';
}
/* Enter sends on a computer (Shift+Enter for a new line). On a phone, return makes a new line and Send sends. */
function chatKey(e) {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
  if (window.matchMedia && matchMedia('(pointer: coarse)').matches) return;
  e.preventDefault(); chatSend();
}
function chatSend() {
  var box = document.getElementById('chatBox');
  var text = String(box ? box.value : CHAT.draft).trim();
  if (!text) return;
  if (text.length > CHAT_MAX) { toast('Keep messages under ' + CHAT_MAX + ' characters.'); return; }
  CHAT.draft = '';
  if (box) { box.value = ''; box.style.height = ''; box.focus(); if (box.parentNode.classList) box.parentNode.classList.remove('has'); }
  chatSendText(text);
}
function chatSendText(text) {
  var p = { tmp: ++CHAT.seq, id: 0, time: Date.now(), name: chatMe(), text: text, pending: true };
  CHAT.pending.push(p);
  chatRedrawList(true);
  chatPost(p);
}
function chatPost(p) {
  p.pending = true; p.failed = false;
  (p.blob ? photoUpload(p) : Promise.resolve(p.text)).then(function (text) {
    return api('postChat', [text]);
  }).then(function (m) {
    CHAT.pending = CHAT.pending.filter(function (x) { return x !== p; });
    if (p.local) m.local = p.local;   // keep showing the copy already on this phone (no flash while the sent one loads)
    if (!CHAT.msgs.some(function (x) { return x.id === m.id; })) CHAT.msgs.push(m);
    CHAT.msgs.sort(function (a, b) { return a.id - b.id; });
    chatSaveCache(); chatRedrawList(true);
    chatPoll(); // picks up anything someone else said at the same moment
    if (p.done) { p.done(); p.done = null; }
  }, function (e) {
    if (p.done) { p.done(); p.done = null; }
    p.pending = false; p.failed = true;
    chatRedrawList();
    toast((p.blob ? 'That photo didn\'t send: ' : 'That message didn\'t send: ') + (e.message || 'something went wrong'));
  });
}
function chatRetry(tmp) {
  var p = CHAT.pending.filter(function (x) { return x.tmp === tmp; })[0];
  if (!p || p.pending) return;
  chatRedrawList(); chatPost(p); chatRedrawList();
}
/* Tap your own message to show its Delete button; tap again to hide it. */
function chatPick(bub) {
  var row = bub.closest('.msg-row'), was = row.classList.contains('sel');
  Array.prototype.forEach.call(document.querySelectorAll('.chat .msg-row.sel'), function (r) { r.classList.remove('sel'); });
  if (!was) row.classList.add('sel');
}
function chatDelete(id) {
  photoClose(true);
  var keep = CHAT.msgs.slice();
  CHAT.msgs = CHAT.msgs.filter(function (m) { return m.id !== id; });
  chatSaveCache(); chatRedrawList();
  api('deleteChat', [id]).then(function () { chatPoll(); }, function (e) {
    CHAT.msgs = keep; chatSaveCache(); chatRedrawList();
    toast(e.message || 'Couldn\'t delete that message.');
  });
}
document.addEventListener('visibilitychange', function () {
  if (document.hidden) { clearTimeout(CHAT.timer); CHAT.timer = null; liveStop(); chatAway(); return; }
  if (D && storeGet('ad.session')) chatPoll();   // also reopens the live socket, and says we're back
});
window.addEventListener('pagehide', chatAway);
/* Leaving the screen: tell the server right away so notifications start again. keepalive lets it
 * finish after the page is put away; if it never arrives, the server stops counting us after 45s. */
function chatAway() {
  var sess = storeGet('ad.session');
  if (!sess || !API_URL) return;
  try {
    fetch(API_URL, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'chatAway', args: [], session: sess }) }).catch(function () {});
  } catch (e) {}
}
window.addEventListener('online', function () { if (D && storeGet('ad.session')) { liveStop(); chatPoll(); } });

/* ---------- start up ---------- */

function localToday() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function safeToRedraw() { return !document.getElementById('scrim').classList.contains('on') && ['home', 'albums', 'stats'].indexOf(view) >= 0; }

/* Fresh numbers from the server. Redraws only pages where nobody is typing.
   viewStale: new numbers came in but the page was left as it was (a popup covered it); closing the popup draws it. */
var viewStale = false;
function refresh(first) {
  var badge = document.getElementById('syncing');
  // Supabase usually answers in well under half a second; only show the sweep when it's actually slow, so the
  // header doesn't flash on every refresh.
  var slow = setTimeout(function () { badge.classList.add('on'); }, 450);
  api('getData').then(function (data) {
    if (savesPending) { clearTimeout(slow); return; } // a rating is still saving; its answer brings fresher numbers
    clearTimeout(slow); badge.classList.remove('on');
    var before = storeGet('ad.data');
    prep(data);
    // Same numbers as what's on screen (the usual case when the app opens from its saved copy): leave the page alone
    // rather than rebuild it, which made covers and photos blink.
    if (!first && before && storeGet('ad.data') === before) { runPendingGo(); return; }
    if (first || safeToRedraw()) show(view);
    else { viewStale = true; albumFresh(); } // a popup or a half typed form is up: update the album page in place, the rest once it closes
    runPendingGo();
    if (first) setTimeout(flowOrient, 0); // opened the app already sideways
  }, function (e) {
    clearTimeout(slow); badge.classList.remove('on');
    if (!storeGet('ad.session')) return; // signed out: sign in screen is up
    if (!D) document.getElementById('app').innerHTML = '<div class="card">' + oops('Couldn\'t load the club', e, 'document.getElementById(\'app\').innerHTML=SK_HOME;refresh(true)') + '</div>';
    else toast(e.message);
  });
}

/* Eye and mouth spots on each club photo (0 to 100), found by the deploy job with
   MediaPipe. Used to place face filters; missing members use default spots. */
function loadFaces() {
  try { FACES = JSON.parse(storeGet('ad.faces') || '{}'); } catch (e) { FACES = {}; }
  api('faces').then(function (map) {
    var text = JSON.stringify(map || {});
    if (text === storeGet('ad.faces')) return;
    storeSet('ad.faces', text); FACES = map || {};
    if (D && view === 'stats' && safeToRedraw()) show(view);
  }, function () {});
}
function loadAvatars() {
  try { AVATARS = JSON.parse(storeGet('ad.avatars') || '{}'); } catch (e) { AVATARS = {}; }
  api('avatars').then(function (map) {
    var text = JSON.stringify(map || {});
    if (text === storeGet('ad.avatars')) return;
    storeSet('ad.avatars', text); AVATARS = map || {};
    if (D) { prep(D); if (safeToRedraw()) show(view); }
  }, function () {});
}

function start() {
  if (!API_URL) {
    document.getElementById('app').innerHTML = '<div class="card signin"><img class="logo" src="icons/icon-192.png" alt=""><h2>Almost ready</h2><div class="muted">This app isn\'t connected to its server yet. Add the api address to config.js.</div></div>';
    chrome(false);
    return;
  }
  if (!storeGet('ad.session') && AD_START_KEY && adStandalone()) { useAppKey(); return; }
  if (!storeGet('ad.session')) { loadMembers(); return; }
  chrome(true);
  ensureAppKey();
  loadAvatars(); loadFaces();
  chatLoadCache(); chatPoll();
  var cached = null;
  try { cached = JSON.parse(storeGet('ad.data') || 'null'); } catch (e) {}
  if (cached) { cached.today = localToday(); prep(cached); show('home'); runPendingGo(); }
  refresh(!cached);
  pushSync();
  setTimeout(flurry, 700);
}

/* Coming back to the app after a while, or after a notification about a rating or pick came in while it was
   put away (dataStale, set by the service worker's note): pull fresh numbers. */
var lastHidden = 0, dataStale = false;
document.addEventListener('visibilitychange', function () {
  if (document.hidden) { lastHidden = Date.now(); return; }
  if (D && storeGet('ad.session') && (dataStale || Date.now() - lastHidden > 60000)) { dataStale = false; refresh(false); }
});

/* A newer copy of the app was saved in the background (the app opens from its saved copy so it never waits on
   the network). Offer it; tapping reloads. Ignoring it is fine, the next open uses it. */
function updateNote() {
  if (document.getElementById('updateNote')) return;
  var b = document.createElement('button');
  b.id = 'updateNote'; b.type = 'button'; b.className = 'toast update';
  b.textContent = 'New version ready · Tap to update';
  b.onclick = function () { b.disabled = true; location.reload(); };
  document.body.appendChild(b);
}
// A new service worker taking over (sw.js changed) also means a new saved copy. Not on the very first install.
var hadWorker = 'serviceWorker' in navigator && !!navigator.serviceWorker.controller;
if (hadWorker) navigator.serviceWorker.addEventListener('controllerchange', function () { updateNote(); });
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      // Look for a new version whenever the app comes back to the front (installed apps rarely reload).
      document.addEventListener('visibilitychange', function () { if (!document.hidden) reg.update().catch(function () {}); });
    }).catch(function () {});
  });
}

start();
