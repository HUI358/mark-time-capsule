/*!
 * Mark 印 · 时间胶囊 — 配图生成（纯 SVG，本地生成，零外部依赖）
 * 五种意象 × 由文字派生的随机种子：每次封存都有一张只属于这封信的明信片。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MarkArt = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var idCounter = 0;
  var SERIF = "'Noto Serif SC','Source Han Serif SC','Songti SC','STSong','SimSun',serif";
  var SANS = "'Noto Sans SC','PingFang SC','Microsoft YaHei',sans-serif";

  var ART_SCENES = [
    { id: 'sea', name: '潮汐日出' },
    { id: 'mountain', name: '山谷回声' },
    { id: 'stars', name: '夜航星图' },
    { id: 'city', name: '万家灯火' },
    { id: 'field', name: '旷野远方' }
  ];

  function uid() {
    idCounter += 1;
    return 'mk' + idCounter.toString(36) + '_';
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function f(n) {
    return (Math.round(n * 100) / 100).toString();
  }

  function rngFrom(seed) {
    var a = (Number(seed) || 1) >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function sceneExists(scene) {
    for (var i = 0; i < ART_SCENES.length; i++) if (ART_SCENES[i].id === scene) return true;
    return false;
  }

  function norm(scene) {
    return sceneExists(scene) ? scene : 'sea';
  }

  function normSeed(seed) {
    var n = Math.floor(Number(seed));
    if (!isFinite(n)) n = 1;
    return ((n % 9000) + 9000) % 9000 + 1;
  }

  function sparkle(cx, cy, r, fill, opacity) {
    var k = r * 0.16;
    return '<path d="M' + f(cx) + ' ' + f(cy - r) +
      ' Q' + f(cx + k) + ' ' + f(cy - k) + ' ' + f(cx + r) + ' ' + f(cy) +
      ' Q' + f(cx + k) + ' ' + f(cy + k) + ' ' + f(cx) + ' ' + f(cy + r) +
      ' Q' + f(cx - k) + ' ' + f(cy + k) + ' ' + f(cx - r) + ' ' + f(cy) +
      ' Q' + f(cx - k) + ' ' + f(cy - k) + ' ' + f(cx) + ' ' + f(cy - r) +
      ' Z" fill="' + fill + '" opacity="' + f(opacity) + '"/>';
  }

  function grainDef(u, freq, seedNum) {
    return '<filter id="' + u + 'grain" x="0" y="0" width="100%" height="100%">' +
      '<feTurbulence type="fractalNoise" baseFrequency="' + freq + '" numOctaves="2" seed="' + seedNum + '" result="n"/>' +
      '<feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.55 0.55 0.55 0 -0.72"/>' +
      '</filter>';
  }

  function grainRect(u, y, h, opacity) {
    return '<rect x="0" y="' + y + '" width="1080" height="' + h + '" filter="url(#' + u + 'grain)" opacity="' + opacity + '"/>';
  }

  /* =========================================================
   * 01 · 潮汐日出
   * ========================================================= */
  function sceneSea(u, seed) {
    var r = rngFrom(seed * 13 + 7);
    var sunX = 668 + (r() - 0.5) * 78;
    var sunY = 558;
    var defs = [
      '<linearGradient id="' + u + 'sky" x1="0" y1="0" x2="0" y2="1">',
      '<stop offset="0" stop-color="#0F1D38"/><stop offset="0.3" stop-color="#2B355E"/>',
      '<stop offset="0.56" stop-color="#8E6278"/><stop offset="0.76" stop-color="#DD8E70"/>',
      '<stop offset="0.92" stop-color="#F5B781"/><stop offset="1" stop-color="#F4C896"/>',
      '</linearGradient>',
      '<linearGradient id="' + u + 'sea" x1="0" y1="0" x2="0" y2="1">',
      '<stop offset="0" stop-color="#43506F"/><stop offset="0.32" stop-color="#1D2A47"/><stop offset="1" stop-color="#0A1427"/>',
      '</linearGradient>',
      '<linearGradient id="' + u + 'sun" x1="0" y1="0" x2="0" y2="1">',
      '<stop offset="0" stop-color="#FFF3D2"/><stop offset="0.55" stop-color="#FBC182"/><stop offset="1" stop-color="#F08E5D"/>',
      '</linearGradient>',
      '<radialGradient id="' + u + 'glow" cx="0.5" cy="0.5" r="0.5">',
      '<stop offset="0" stop-color="#FFD49B" stop-opacity="0.62"/><stop offset="0.55" stop-color="#F7A26E" stop-opacity="0.22"/><stop offset="1" stop-color="#F7A26E" stop-opacity="0"/>',
      '</radialGradient>',
      '<filter id="' + u + 'soft" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="11"/></filter>'
    ].join('');

    var body = [];
    body.push('<rect width="1080" height="940" fill="url(#' + u + 'sky)"/>');

    // 稀疏的星
    for (var i = 0; i < 38; i++) {
      var sx = r() * 1080, sy = r() * 330, sr = 0.7 + r() * 1.4;
      body.push('<circle cx="' + f(sx) + '" cy="' + f(sy) + '" r="' + f(sr) + '" fill="#FFE9CE" opacity="' + f(0.2 + r() * 0.55) + '"/>');
    }

    body.push('<circle cx="' + f(sunX) + '" cy="' + sunY + '" r="280" fill="url(#' + u + 'glow)"/>');

    // 薄云
    body.push('<g filter="url(#' + u + 'soft)" opacity="0.62">');
    body.push('<ellipse cx="250" cy="452" rx="250" ry="20" fill="#E7A083" opacity="0.55"/>');
    body.push('<ellipse cx="830" cy="418" rx="300" ry="24" fill="#F0AE8B" opacity="0.5"/>');
    body.push('<ellipse cx="590" cy="492" rx="380" ry="17" fill="#FFD0A4" opacity="0.58"/>');
    body.push('<ellipse cx="180" cy="520" rx="210" ry="12" fill="#3A3F68" opacity="0.5"/>');
    body.push('</g>');

    body.push('<circle cx="' + f(sunX) + '" cy="' + sunY + '" r="96" fill="url(#' + u + 'sun)"/>');

    // 远山剪影
    body.push('<path d="M0 596 C90 574 150 586 230 570 C300 556 350 580 430 578 C500 576 540 590 640 592 L640 616 L0 616 Z" fill="#3A3A60" opacity="0.55"/>');

    // 海面
    body.push('<rect x="0" y="608" width="1080" height="332" fill="url(#' + u + 'sea)"/>');
    body.push('<rect x="0" y="607" width="1080" height="2" fill="#FFD3A2" opacity="0.6"/>');

    // 日的倒影
    for (var j = 0; j < 15; j++) {
      var ry = 622 + j * 21 + r() * 4;
      var rw = 30 + j * 13 + r() * 26;
      var rx = sunX - rw / 2 + (r() - 0.5) * (10 + j * 2.2);
      var rh = 4.5 + j * 0.7;
      body.push('<rect x="' + f(rx) + '" y="' + f(ry) + '" width="' + f(rw) + '" height="' + f(rh) + '" rx="' + f(rh / 2) + '" fill="#F8BE86" opacity="' + f(Math.max(0.07, 0.56 - j * 0.032)) + '"/>');
    }

    // 波纹
    for (var w = 0; w < 8; w++) {
      var wy = 642 + w * 36 + r() * 8;
      var wx = r() * 260 - 40;
      body.push('<path d="M' + f(wx) + ' ' + f(wy) + ' q 46 -7 92 0 t 92 0" fill="none" stroke="#A9BDD6" stroke-width="2" opacity="' + f(0.08 + r() * 0.12) + '"/>');
      body.push('<path d="M' + f(520 + r() * 320) + ' ' + f(wy + 18) + ' q 54 -7 108 0 t 108 0" fill="none" stroke="#A9BDD6" stroke-width="2" opacity="' + f(0.07 + r() * 0.1) + '"/>');
    }

    // 岸边高地
    body.push('<path d="M0 736 C112 726 206 770 302 806 C380 834 432 886 488 940 L0 940 Z" fill="#0B1526"/>');
    body.push('<path d="M0 736 C112 726 206 770 302 806 C380 834 432 886 488 940" fill="none" stroke="#F5B680" stroke-opacity="0.22" stroke-width="3"/>');

    // 看海的人
    var px = 248 + (r() - 0.5) * 18;
    body.push('<g transform="translate(' + f(px - 248) + ' 0)">');
    body.push('<ellipse cx="251" cy="822" rx="34" ry="6" fill="#050B16" opacity="0.55"/>');
    body.push('<circle cx="251" cy="738" r="11.5" fill="#0A1220"/>');
    body.push('<path d="M238 753 Q251 745 264 753 L270 800 L260 800 L258 819 L246 819 L244 800 L233 800 Z" fill="#0A1220"/>');
    body.push('<path d="M262 756 C280 750 289 767 306 758" fill="none" stroke="#DA643D" stroke-width="5" stroke-linecap="round"/>');
    body.push('<path d="M243 820 L258 820 L260 827 L241 827 Z" fill="#060D19"/>');
    body.push('</g>');

    // 飞鸟
    var birds = [[826, 356, 1.0], [882, 328, 0.8], [930, 372, 0.65], [262, 352, 0.55]];
    birds.forEach(function (b) {
      body.push('<path d="M0 0 q 9 -8 18 0 q 9 -8 18 0" transform="translate(' + b[0] + ' ' + b[1] + ') scale(' + b[2] + ')" fill="none" stroke="#1B233E" stroke-width="3" stroke-linecap="round" opacity="0.72"/>');
    });

    return { defs: defs, body: body.join('') };
  }

  /* =========================================================
   * 02 · 山谷回声
   * ========================================================= */
  function pine(x, y, s, fill) {
    return '<g transform="translate(' + f(x) + ' ' + f(y) + ') scale(' + f(s) + ')">' +
      '<rect x="-4" y="-26" width="8" height="54" fill="' + fill + '"/>' +
      '<polygon points="0,-132 -32,-62 32,-62" fill="' + fill + '"/>' +
      '<polygon points="0,-98 -42,-22 42,-22" fill="' + fill + '"/>' +
      '<polygon points="0,-58 -52,26 52,26" fill="' + fill + '"/>' +
      '</g>';
  }

  function sceneMountain(u, seed) {
    var r = rngFrom(seed * 19 + 11);
    var sunX = 318 + (r() - 0.5) * 56;
    var sunY = 238;
    var defs = [
      '<linearGradient id="' + u + 'sky" x1="0" y1="0" x2="0" y2="1">',
      '<stop offset="0" stop-color="#F3E5CE"/><stop offset="0.48" stop-color="#DFE4D4"/>',
      '<stop offset="0.8" stop-color="#B4C9B9"/><stop offset="1" stop-color="#96B3A3"/>',
      '</linearGradient>',
      '<radialGradient id="' + u + 'sunGlow" cx="0.5" cy="0.5" r="0.5">',
      '<stop offset="0" stop-color="#FFF6DC" stop-opacity="0.95"/><stop offset="0.5" stop-color="#FFF1CE" stop-opacity="0.32"/><stop offset="1" stop-color="#FFF1CE" stop-opacity="0"/>',
      '</radialGradient>',
      '<linearGradient id="' + u + 'trail" x1="0" y1="0" x2="0" y2="1">',
      '<stop offset="0" stop-color="#F8ECD8"/><stop offset="0.55" stop-color="#E3D2B6"/><stop offset="1" stop-color="#BFA98A"/>',
      '</linearGradient>',
      '<linearGradient id="' + u + 'fog" x1="0" y1="0" x2="0" y2="1">',
      '<stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/><stop offset="0.5" stop-color="#FFF9EE" stop-opacity="0.75"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>',
      '</linearGradient>',
      '<filter id="' + u + 'mist" x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="24"/></filter>',
      '<radialGradient id="' + u + 'lamp" cx="0.5" cy="0.5" r="0.5">',
      '<stop offset="0" stop-color="#FFD489" stop-opacity="0.85"/><stop offset="0.5" stop-color="#FFC76F" stop-opacity="0.25"/><stop offset="1" stop-color="#FFC76F" stop-opacity="0"/>',
      '</radialGradient>'
    ].join('');

    var body = [];
    body.push('<rect width="1080" height="940" fill="url(#' + u + 'sky)"/>');
    body.push('<circle cx="' + f(sunX) + '" cy="' + sunY + '" r="210" fill="url(#' + u + 'sunGlow)"/>');
    body.push('<circle cx="' + f(sunX) + '" cy="' + sunY + '" r="66" fill="#FFF7E2" opacity="0.96"/>');

    // 远山
    body.push('<path d="M0 556 L120 428 L228 506 L340 372 L470 498 L602 414 L724 514 L846 404 L958 494 L1080 438 L1080 940 L0 940 Z" fill="#A9BFB3"/>');
    body.push('<path d="M340 372 L372 412 L352 406 L340 422 L326 404 L310 412 Z" fill="#E8F0E8" opacity="0.6"/>');
    body.push('<path d="M846 404 L878 444 L858 438 L846 454 L832 436 L814 444 Z" fill="#E8F0E8" opacity="0.55"/>');

    // 中景山
    body.push('<path d="M0 650 L154 512 L304 624 L432 520 L562 636 L702 536 L854 646 L1002 552 L1080 612 L1080 940 L0 940 Z" fill="#739687"/>');
    body.push('<path d="M0 660 C200 620 360 668 560 636 C760 604 900 654 1080 620 L1080 720 L0 740 Z" fill="url(#' + u + 'fog)" opacity="0.75"/>');

    // 近景山
    body.push('<path d="M0 764 L178 636 L334 744 L520 614 L704 776 L884 654 L1080 782 L1080 940 L0 940 Z" fill="#486E60"/>');
    body.push('<ellipse cx="540" cy="700" rx="560" ry="42" fill="#FFF8EC" opacity="0.34" filter="url(#' + u + 'mist)"/>');

    // 山间小径
    body.push('<path d="M494 642 C552 690 408 728 480 772 C548 814 360 850 414 892 C448 920 300 934 258 940 L716 940 C662 904 660 884 606 852 C548 818 646 772 594 738 C552 704 594 672 562 642 Z" fill="url(#' + u + 'trail)" opacity="0.94"/>');
    body.push('<path d="M512 650 C552 692 432 730 494 772 C552 810 402 852 452 892 C482 916 372 932 342 938" fill="none" stroke="#FFF9EE" stroke-width="2.5" opacity="0.5"/>');

    // 暖灯小屋
    var cx = 792, cy = 716;
    body.push('<ellipse cx="' + cx + '" cy="' + (cy + 8) + '" rx="92" ry="50" fill="url(#' + u + 'lamp)"/>');
    body.push('<rect x="' + (cx - 28) + '" y="' + (cy - 28) + '" width="58" height="40" fill="#3B2E25"/>');
    body.push('<polygon points="' + (cx - 38) + ',' + (cy - 26) + ' ' + cx + ',' + (cy - 54) + ' ' + (cx + 38) + ',' + (cy - 26) + '" fill="#251D18"/>');
    body.push('<rect x="' + (cx + 10) + '" y="' + (cy - 48) + '" width="9" height="22" fill="#2B211B"/>');
    body.push('<rect x="' + (cx - 9) + '" y="' + (cy - 16) + '" width="15" height="15" rx="1" fill="#F8C772"/>');
    body.push('<circle cx="' + (cx - 1) + '" cy="' + (cy - 8) + '" r="34" fill="url(#' + u + 'lamp)" opacity="0.85"/>');
    // 炊烟
    body.push('<g fill="none" stroke="#F4ECDD" stroke-linecap="round" opacity="0.42">');
    body.push('<path d="M' + (cx + 15) + ' ' + (cy - 52) + ' c -10 -12 12 -20 2 -34 c -8 -12 10 -18 4 -32" stroke-width="7"/>');
    body.push('<path d="M' + (cx + 22) + ' ' + (cy - 74) + ' c -8 -8 8 -16 2 -26" stroke-width="5" opacity="0.6"/>');
    body.push('</g>');

    // 近景山坡与松树
    body.push('<path d="M0 838 C150 798 310 846 470 900 C560 928 620 938 660 940 L0 940 Z" fill="#223A32"/>');
    body.push('<path d="M1080 822 C948 808 860 858 772 940 L1080 940 Z" fill="#1C322B"/>');
    body.push(pine(108, 892, 1.0, '#152A24'));
    body.push(pine(196, 864, 0.66, '#1B332C'));
    body.push(pine(966, 886, 0.86, '#132721'));
    body.push(pine(1032, 852, 0.6, '#1A312A'));

    // 飞鸟
    var birds = [[540, 286, 0.9], [596, 266, 0.65], [486, 318, 0.55]];
    birds.forEach(function (b) {
      body.push('<path d="M0 0 q 9 -8 18 0 q 9 -8 18 0" transform="translate(' + b[0] + ' ' + b[1] + ') scale(' + b[2] + ')" fill="none" stroke="#4C6159" stroke-width="3" stroke-linecap="round" opacity="0.7"/>');
    });

    // 前景草
    for (var i = 0; i < 26; i++) {
      var gx = r() * 1080, gy = 936, gh = 14 + r() * 26;
      body.push('<path d="M' + f(gx) + ' ' + gy + ' q ' + f(-5 + r() * 10) + ' ' + f(-gh * 0.6) + ' ' + f(-9 + r() * 18) + ' ' + f(-gh) + '" fill="none" stroke="#3C5C50" stroke-width="1.8" opacity="0.65"/>');
    }

    return { defs: defs, body: body.join('') };
  }

  /* =========================================================
   * 03 · 夜航星图
   * ========================================================= */
  function sceneStars(u, seed) {
    var r = rngFrom(seed * 23 + 5);
    var defs = [
      '<linearGradient id="' + u + 'sky" x1="0" y1="0" x2="0" y2="1">',
      '<stop offset="0" stop-color="#070D20"/><stop offset="0.4" stop-color="#101C3D"/>',
      '<stop offset="0.74" stop-color="#24325E"/><stop offset="1" stop-color="#584E7C"/>',
      '</linearGradient>',
      '<linearGradient id="' + u + 'water" x1="0" y1="0" x2="0" y2="1">',
      '<stop offset="0" stop-color="#1E2E55"/><stop offset="0.5" stop-color="#0E1B38"/><stop offset="1" stop-color="#071022"/>',
      '</linearGradient>',
      '<radialGradient id="' + u + 'planet" cx="0.36" cy="0.3" r="0.8">',
      '<stop offset="0" stop-color="#FFF3D6"/><stop offset="0.55" stop-color="#EBCB9B"/><stop offset="1" stop-color="#C7976B"/>',
      '</radialGradient>',
      '<radialGradient id="' + u + 'warm" cx="0.5" cy="0.5" r="0.5">',
      '<stop offset="0" stop-color="#FFD487" stop-opacity="0.85"/><stop offset="0.5" stop-color="#FFC06A" stop-opacity="0.24"/><stop offset="1" stop-color="#FFC06A" stop-opacity="0"/>',
      '</radialGradient>',
      '<filter id="' + u + 'neb" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="46"/></filter>',
      '<clipPath id="' + u + 'planetClip"><circle cx="846" cy="272" r="106"/></clipPath>'
    ].join('');

    var body = [];
    body.push('<rect width="1080" height="940" fill="url(#' + u + 'sky)"/>');

    // 星云
    body.push('<g filter="url(#' + u + 'neb)">');
    body.push('<ellipse cx="230" cy="210" rx="250" ry="150" fill="#6B4C9C" opacity="0.34"/>');
    body.push('<ellipse cx="560" cy="420" rx="310" ry="130" fill="#2C6E86" opacity="0.24"/>');
    body.push('<ellipse cx="120" cy="560" rx="220" ry="120" fill="#8A4A7B" opacity="0.22"/>');
    body.push('</g>');

    // 星海
    for (var i = 0; i < 170; i++) {
      var x = r() * 1080, y = r() * 700;
      var big = r();
      if (big > 0.93) {
        body.push(sparkle(x, y, 5 + r() * 4, '#FFF3D9', 0.55 + r() * 0.4));
      } else {
        body.push('<circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + f(0.6 + r() * 1.5) + '" fill="' + (r() > 0.78 ? '#FFE2B0' : '#EAF0FF') + '" opacity="' + f(0.25 + r() * 0.65) + '"/>');
      }
    }

    // 星座（北斗之形）
    var cons = [[268, 300], [354, 252], [452, 288], [530, 342], [652, 368], [708, 432], [616, 468]];
    body.push('<polyline points="' + cons.map(function (p) { return p[0] + ',' + p[1]; }).join(' ') + '" fill="none" stroke="#E4BE7C" stroke-width="1.8" opacity="0.56"/>');
    body.push('<line x1="354" y1="252" x2="500" y2="190" stroke="#E4BE7C" stroke-width="1.4" opacity="0.34"/>');
    body.push('<line x1="500" y1="190" x2="604" y2="208" stroke="#E4BE7C" stroke-width="1.4" opacity="0.34"/>');
    cons.concat([[500, 190], [604, 208]]).forEach(function (p) {
      body.push('<circle cx="' + p[0] + '" cy="' + p[1] + '" r="13" fill="#FFE1A6" opacity="0.13"/>');
      body.push('<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4" fill="#FFF1D2"/>');
    });
    body.push(sparkle(500, 190, 12, '#FFF2D8', 0.9));

    // 带环行星
    body.push('<g transform="rotate(-24 846 272)">');
    body.push('<ellipse cx="846" cy="272" rx="172" ry="36" fill="none" stroke="#EBCB9A" stroke-width="5" opacity="0.38"/>');
    body.push('<ellipse cx="846" cy="272" rx="150" ry="28" fill="none" stroke="#EBCB9A" stroke-width="2" opacity="0.3"/>');
    body.push('</g>');
    body.push('<circle cx="846" cy="272" r="126" fill="url(#' + u + 'warm)" opacity="0.25"/>');
    body.push('<circle cx="846" cy="272" r="106" fill="url(#' + u + 'planet)"/>');
    body.push('<g clip-path="url(#' + u + 'planetClip)" opacity="0.5">');
    body.push('<path d="M730 226 Q846 258 962 226" fill="none" stroke="#D8A573" stroke-width="16"/>');
    body.push('<path d="M726 304 Q846 334 966 304" fill="none" stroke="#C99567" stroke-width="13"/>');
    body.push('<circle cx="798" cy="310" r="18" fill="#C79569" opacity="0.55"/>');
    body.push('<circle cx="884" cy="236" r="12" fill="#FFF6E0" opacity="0.5"/>');
    body.push('<circle cx="898" cy="340" r="22" fill="#F9E4C2" opacity="0.28"/>');
    body.push('</g>');
    body.push('<path d="M752 272 A98 98 0 0 1 884 186" fill="none" stroke="#FFF9EA" stroke-width="4" opacity="0.38" stroke-linecap="round"/>');
    body.push('<g transform="rotate(-24 846 272)">');
    body.push('<path d="M674 272 A172 36 0 0 0 1018 272" fill="none" stroke="#EBCB9A" stroke-width="5" opacity="0.58"/>');
    body.push('</g>');

    // 流星
    body.push('<line x1="906" y1="106" x2="760" y2="232" stroke="#FFF2D8" stroke-width="2.4" stroke-linecap="round" opacity="0.7"/>');
    body.push('<line x1="930" y1="142" x2="868" y2="196" stroke="#FFF2D8" stroke-width="1.4" stroke-linecap="round" opacity="0.35"/>');
    body.push(sparkle(760, 232, 7, '#FFF6E4', 0.95));
    body.push('<line x1="192" y1="92" x2="140" y2="136" stroke="#FFF2D8" stroke-width="1.8" stroke-linecap="round" opacity="0.45"/>');
    body.push(sparkle(140, 136, 4, '#FFF6E4', 0.8));

    // 海面
    body.push('<rect x="0" y="756" width="1080" height="184" fill="url(#' + u + 'water)"/>');
    body.push('<rect x="0" y="756" width="1080" height="1.5" fill="#B9A8D6" opacity="0.45"/>');
    for (var j = 0; j < 16; j++) {
      var gx = r() * 1080, gy = 772 + r() * 150, gw = 20 + r() * 60;
      body.push('<line x1="' + f(gx) + '" y1="' + f(gy) + '" x2="' + f(gx + gw) + '" y2="' + f(gy) + '" stroke="#D8C9F0" stroke-width="1.6" opacity="' + f(0.08 + r() * 0.14) + '"/>');
    }

    // 小纸船
    body.push('<circle cx="430" cy="792" r="86" fill="url(#' + u + 'warm)"/>');
    for (var k = 0; k < 8; k++) {
      var y = 824 + k * 8, w = 86 - k * 9;
      body.push('<rect x="' + f(430 - w / 2 - k * 1.5) + '" y="' + y + '" width="' + f(w) + '" height="3.5" rx="1.75" fill="#FFD085" opacity="' + f(0.42 - k * 0.04) + '"/>');
    }
    body.push('<path d="M350 804 L504 804 L474 838 L384 838 Z" fill="#F6E9D4"/>');
    body.push('<path d="M350 804 L504 804 L496 815 L358 815 Z" fill="#E7CFAB"/>');
    body.push('<line x1="430" y1="698" x2="430" y2="806" stroke="#F1DFC4" stroke-width="3.5" stroke-linecap="round"/>');
    body.push('<path d="M420 712 L420 797 L358 797 Z" fill="#FAF0DF"/>');
    body.push('<path d="M440 732 L440 797 L494 797 Z" fill="#ECD8B6"/>');
    body.push('<path d="M430 698 L460 707 L430 716 Z" fill="#DC6541"/>');
    body.push('<circle cx="430" cy="789" r="24" fill="url(#' + u + 'warm)"/>');
    body.push('<circle cx="430" cy="789" r="8.5" fill="#FFD382"/>');

    // 远岸与前景
    body.push('<path d="M0 770 C100 752 180 766 250 780 C170 792 70 790 0 800 Z" fill="#081023"/>');
    body.push('<path d="M1080 764 C990 752 920 768 860 784 C960 794 1020 786 1080 796 Z" fill="#081023"/>');
    body.push('<path d="M0 866 C130 852 250 888 356 940 L0 940 Z" fill="#050C1A"/>');
    for (var m = 0; m < 16; m++) {
      var rx = 20 + m * 20 + r() * 10, rh = 34 + r() * 52;
      body.push('<path d="M' + f(rx) + ' 940 q ' + f(-4 + r() * 16) + ' ' + f(-rh * 0.55) + ' ' + f(-10 + r() * 24) + ' ' + f(-rh) + '" fill="none" stroke="#172B47" stroke-width="2.2" opacity="0.9"/>');
    }

    return { defs: defs, body: body.join('') };
  }

  /* =========================================================
   * 04 · 万家灯火
   * ========================================================= */
  function sceneCity(u, seed) {
    var r = rngFrom(seed * 29 + 17);
    var defs = [
      '<linearGradient id="' + u + 'sky" x1="0" y1="0" x2="0" y2="1">',
      '<stop offset="0" stop-color="#11152D"/><stop offset="0.32" stop-color="#2A2B50"/>',
      '<stop offset="0.6" stop-color="#69496A"/><stop offset="0.82" stop-color="#CC7861"/>',
      '<stop offset="1" stop-color="#F2B37C"/>',
      '</linearGradient>',
      '<linearGradient id="' + u + 'haze" x1="0" y1="0" x2="0" y2="1">',
      '<stop offset="0" stop-color="#F4A770" stop-opacity="0"/><stop offset="1" stop-color="#F6B27B" stop-opacity="0.42"/>',
      '</linearGradient>',
      '<linearGradient id="' + u + 'water" x1="0" y1="0" x2="0" y2="1">',
      '<stop offset="0" stop-color="#26304E"/><stop offset="0.45" stop-color="#141D36"/><stop offset="1" stop-color="#090F1E"/>',
      '</linearGradient>',
      '<radialGradient id="' + u + 'lamp" cx="0.5" cy="0.5" r="0.5">',
      '<stop offset="0" stop-color="#FFD88F" stop-opacity="0.9"/><stop offset="0.45" stop-color="#FFC370" stop-opacity="0.3"/><stop offset="1" stop-color="#FFC370" stop-opacity="0"/>',
      '</radialGradient>'
    ].join('');

    var body = [];
    body.push('<rect width="1080" height="940" fill="url(#' + u + 'sky)"/>');

    for (var s = 0; s < 46; s++) {
      body.push('<circle cx="' + f(r() * 1080) + '" cy="' + f(r() * 280) + '" r="' + f(0.6 + r() * 1.2) + '" fill="#FFE9D0" opacity="' + f(0.2 + r() * 0.5) + '"/>');
    }

    // 月牙
    body.push('<circle cx="866" cy="168" r="46" fill="#F9E6C0"/>');
    body.push('<circle cx="884" cy="154" r="42" fill="#20244A"/>');
    body.push(sparkle(770, 196, 6, '#FFE9C4', 0.8));
    body.push(sparkle(942, 246, 4, '#FFE9C4', 0.65));

    // 晚霞云带
    body.push('<g opacity="0.5">');
    body.push('<ellipse cx="260" cy="498" rx="300" ry="18" fill="#B56470"/>');
    body.push('<ellipse cx="760" cy="532" rx="360" ry="16" fill="#DD8A73"/>');
    body.push('<ellipse cx="420" cy="574" rx="420" ry="14" fill="#F3B181" opacity="0.7"/>');
    body.push('</g>');

    // 建筑群
    function addRow(opt) {
      var x = -24;
      while (x < 1092) {
        var w = opt.minW + r() * (opt.maxW - opt.minW);
        var h = opt.minH + r() * (opt.maxH - opt.minH);
        var top = opt.baseY - h;
        var fill = opt.colors[Math.floor(r() * opt.colors.length)];
        body.push('<rect x="' + f(x) + '" y="' + f(top) + '" width="' + f(w) + '" height="' + f(h + 4) + '" fill="' + fill + '"/>');
        if (opt.roof && r() < 0.38) {
          body.push('<rect x="' + f(x + w * 0.2) + '" y="' + f(top - 10 - r() * 8) + '" width="' + f(w * 0.24) + '" height="14" fill="' + fill + '"/>');
        }
        if (opt.spire && r() < 0.24) {
          body.push('<rect x="' + f(x + w * 0.5) + '" y="' + f(top - 26 - r() * 24) + '" width="2" height="34" fill="' + fill + '"/>');
        }
        if (opt.windows) {
          var padX = opt.padX, padTop = opt.padTop;
          var cols = Math.max(1, Math.floor((w - padX * 2 + opt.gapX) / (opt.winW + opt.gapX)));
          var usableH = opt.baseY - top - padTop - 8;
          var rows = Math.max(1, Math.floor((usableH + opt.gapY) / (opt.winH + opt.gapY)));
          var totalW = cols * opt.winW + (cols - 1) * opt.gapX;
          var startX = x + (w - totalW) / 2;
          for (var row = 0; row < rows; row++) {
            for (var col = 0; col < cols; col++) {
              if (r() > opt.litProb) continue;
              var warm = r() > 0.14;
              var wx = startX + col * (opt.winW + opt.gapX);
              var wy = top + padTop + row * (opt.winH + opt.gapY);
              body.push('<rect x="' + f(wx) + '" y="' + f(wy) + '" width="' + opt.winW + '" height="' + opt.winH + '" fill="' + (warm ? '#F6C573' : '#BFD7EA') + '" opacity="' + f(0.5 + r() * 0.45) + '"/>');
            }
          }
        }
        x += w + opt.gap * (0.35 + r() * 0.75);
      }
    }

    // 远景
    addRow({
      baseY: 786, minH: 76, maxH: 178, minW: 26, maxW: 52, gap: 4,
      colors: ['#5C4869', '#654E70', '#554266'], roof: false, spire: true, windows: null
    });
    body.push('<rect x="0" y="626" width="1080" height="164" fill="url(#' + u + 'haze)" opacity="0.75"/>');

    // 中景
    addRow({
      baseY: 786, minH: 150, maxH: 310, minW: 48, maxW: 88, gap: 8,
      colors: ['#322C52', '#2B2749', '#38304F'], roof: true, spire: true,
      windows: true, padX: 7, padTop: 12, winW: 4.5, winH: 7, gapX: 6, gapY: 8, litProb: 0.4
    });

    // 近景
    addRow({
      baseY: 788, minH: 210, maxH: 392, minW: 76, maxW: 132, gap: 12,
      colors: ['#191628', '#141221', '#1D182C'], roof: true, spire: true,
      windows: true, padX: 11, padTop: 16, winW: 7, winH: 10, gapX: 9, gapY: 12, litProb: 0.46
    });

    // 江面
    body.push('<rect x="0" y="786" width="1080" height="154" fill="url(#' + u + 'water)"/>');
    body.push('<rect x="0" y="785" width="1080" height="2" fill="#F5BC88" opacity="0.4"/>');

    // 倒影
    for (var i = 0; i < 86; i++) {
      var x = r() * 1080, y = 792 + r() * 88;
      var len = 8 + r() * 52, hgt = 2 + r() * 4;
      var col = r() > 0.3 ? '#F5C170' : '#9C90C9';
      body.push('<rect x="' + f(x) + '" y="' + f(y) + '" width="' + f(len) + '" height="' + f(hgt) + '" rx="' + f(hgt / 2) + '" fill="' + col + '" opacity="' + f(0.08 + r() * 0.26) + '"/>');
    }
    body.push('<line x1="866" y1="800" x2="840" y2="868" stroke="#F9E6C0" stroke-width="5" opacity="0.16" stroke-linecap="round"/>');
    body.push('<line x1="884" y1="804" x2="904" y2="862" stroke="#F9E6C0" stroke-width="4" opacity="0.12" stroke-linecap="round"/>');

    // 滨江步道与栏杆
    body.push('<rect x="0" y="894" width="1080" height="46" fill="#0A0A14"/>');
    body.push('<rect x="0" y="892" width="1080" height="3" fill="#262A3F"/>');
    body.push('<line x1="0" y1="872" x2="1080" y2="872" stroke="#0A0A14" stroke-width="4"/>');
    for (var p = 20; p < 1080; p += 68) {
      body.push('<line x1="' + p + '" y1="868" x2="' + p + '" y2="898" stroke="#0A0A14" stroke-width="4"/>');
    }

    // 路灯
    body.push('<circle cx="176" cy="690" r="96" fill="url(#' + u + 'lamp)"/>');
    body.push('<line x1="152" y1="892" x2="152" y2="712" stroke="#080912" stroke-width="6" stroke-linecap="round"/>');
    body.push('<path d="M152 718 Q152 686 176 686" fill="none" stroke="#080912" stroke-width="5" stroke-linecap="round"/>');
    body.push('<path d="M164 686 L188 686 L182 702 L170 702 Z" fill="#0B0C16"/>');
    body.push('<circle cx="176" cy="696" r="8" fill="#FFD88D"/>');

    // 看灯的人
    body.push('<g>');
    body.push('<ellipse cx="242" cy="903" rx="22" ry="4" fill="#000000" opacity="0.5"/>');
    body.push('<circle cx="242" cy="814" r="9" fill="#07070E"/>');
    body.push('<path d="M232 826 Q242 820 252 826 L256 876 L249 876 L248 898 L235 898 L234 876 L228 876 Z" fill="#07070E"/>');
    body.push('<path d="M250 830 C262 824 268 840 280 832" fill="none" stroke="#B85A3C" stroke-width="4" stroke-linecap="round"/>');
    body.push('</g>');

    return { defs: defs, body: body.join('') };
  }

  /* =========================================================
   * 05 · 旷野远方
   * ========================================================= */
  function cubicPoint(p0, p1, p2, p3, t) {
    var u = 1 - t;
    return {
      x: u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      y: u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]
    };
  }

  function sceneField(u, seed) {
    var r = rngFrom(seed * 31 + 3);
    var sunX = 756 + (r() - 0.5) * 60;
    var defs = [
      '<linearGradient id="' + u + 'sky" x1="0" y1="0" x2="0" y2="1">',
      '<stop offset="0" stop-color="#F8E4C8"/><stop offset="0.42" stop-color="#F3CFA9"/>',
      '<stop offset="0.72" stop-color="#E7B28B"/><stop offset="1" stop-color="#CFC3A6"/>',
      '</linearGradient>',
      '<radialGradient id="' + u + 'sunGlow" cx="0.5" cy="0.5" r="0.5">',
      '<stop offset="0" stop-color="#FFF0C6" stop-opacity="0.95"/><stop offset="0.52" stop-color="#FFE0A8" stop-opacity="0.35"/><stop offset="1" stop-color="#FFE0A8" stop-opacity="0"/>',
      '</radialGradient>',
      '<linearGradient id="' + u + 'hills" x1="0" y1="0" x2="0" y2="1">',
      '<stop offset="0" stop-color="#C2B78E"/><stop offset="1" stop-color="#A79D76"/>',
      '</linearGradient>',
      '<filter id="' + u + 'cloud" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="6"/></filter>'
    ].join('');

    var body = [];
    body.push('<rect width="1080" height="940" fill="url(#' + u + 'sky)"/>');
    body.push('<circle cx="' + f(sunX) + '" cy="512" r="250" fill="url(#' + u + 'sunGlow)"/>');
    body.push('<circle cx="' + f(sunX) + '" cy="512" r="96" fill="#FFE8B8" opacity="0.92"/>');

    // 云
    body.push('<g filter="url(#' + u + 'cloud)">');
    body.push('<ellipse cx="188" cy="152" rx="150" ry="34" fill="#FFF7E8" opacity="0.7"/>');
    body.push('<ellipse cx="280" cy="190" rx="190" ry="30" fill="#FFF5E3" opacity="0.55"/>');
    body.push('<ellipse cx="820" cy="130" rx="130" ry="24" fill="#FFF7E8" opacity="0.5"/>');
    body.push('<ellipse cx="540" cy="308" rx="240" ry="18" fill="#FFF1DA" opacity="0.45"/>');
    body.push('</g>');

    // 远山
    body.push('<path d="M0 620 C160 592 280 612 420 600 C560 588 680 606 820 592 C940 582 1020 604 1080 596 L1080 668 L0 668 Z" fill="url(#' + u + 'hills)"/>');

    // 层叠田野
    body.push('<path d="M0 642 C220 622 420 656 620 632 C820 610 960 640 1080 628 L1080 722 C860 706 660 736 420 714 C260 698 120 720 0 704 Z" fill="#DABC80"/>');
    body.push('<path d="M0 710 C240 690 480 734 700 704 C870 682 980 716 1080 700 L1080 812 C850 788 600 832 340 804 C200 788 90 812 0 796 Z" fill="#C09D5E"/>');
    body.push('<path d="M0 798 C260 774 520 832 760 796 C920 772 1000 804 1080 792 L1080 940 L0 940 Z" fill="#8E7045"/>');
    // 田垄
    for (var d = 0; d < 9; d++) {
      var y0 = 660 + d * 22;
      body.push('<path d="M0 ' + y0 + ' C 260 ' + (y0 - 16 + r() * 10) + ' 520 ' + (y0 + 22) + ' 1080 ' + (y0 - 4 + r() * 12) + '" fill="none" stroke="#F3D8A3" stroke-width="2" opacity="0.16"/>');
    }

    // 铁轨（透视收束到地平线）
    var left = [[608, 626], [578, 704], [330, 808], [198, 940]];
    var right = [[619, 626], [636, 712], [654, 826], [602, 940]];
    var t;
    for (t = 0.07; t <= 0.97; t += 0.052) {
      var a = cubicPoint(left[0], left[1], left[2], left[3], t);
      var b = cubicPoint(right[0], right[1], right[2], right[3], t);
      body.push('<line x1="' + f(a.x) + '" y1="' + f(a.y) + '" x2="' + f(b.x) + '" y2="' + f(b.y) + '" stroke="#3B2B1C" stroke-width="' + f(1.2 + 8 * t * t) + '" opacity="' + f(0.48 + 0.25 * t) + '"/>');
    }
    body.push('<path d="M608 626 C578 704 330 808 198 940" fill="none" stroke="#2B2118" stroke-width="6" stroke-linecap="round"/>');
    body.push('<path d="M619 626 C636 712 654 826 602 940" fill="none" stroke="#2B2118" stroke-width="6" stroke-linecap="round"/>');
    body.push('<path d="M609.5 634 C582 706 340 812 214 934" fill="none" stroke="#F5DCAE" stroke-width="1.6" opacity="0.5"/>');
    body.push('<path d="M624 634 C638 712 655 820 614 934" fill="none" stroke="#F5DCAE" stroke-width="1.6" opacity="0.5"/>');

    // 远方的小火车与炊烟
    body.push('<g>');
    body.push('<rect x="598" y="609" width="28" height="12" rx="2" fill="#3A2D28"/>');
    body.push('<rect x="603" y="601" width="13" height="9" rx="1.5" fill="#4A3A31"/>');
    body.push('<rect x="611" y="594" width="4" height="8" fill="#3A2D28"/>');
    body.push('<circle cx="605" cy="622" r="2.6" fill="#211813"/><circle cx="619" cy="622" r="2.6" fill="#211813"/>');
    var smoke = [[611, 588, 4], [606, 578, 6], [598, 566, 8], [587, 552, 10], [572, 540, 12]];
    smoke.forEach(function (p, i) {
      body.push('<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + p[2] + '" fill="#FFF6E7" opacity="' + f(0.62 - i * 0.09) + '"/>');
    });
    body.push('</g>');

    // 右侧的树
    body.push('<ellipse cx="860" cy="812" rx="125" ry="20" fill="#4F3B27" opacity="0.3"/>');
    body.push('<path d="M842 812 C846 770 852 730 848 690 C845 662 854 634 868 614" fill="none" stroke="#3A2A1C" stroke-width="17" stroke-linecap="round"/>');
    body.push('<path d="M850 704 C824 680 804 658 792 634" fill="none" stroke="#3A2A1C" stroke-width="9" stroke-linecap="round"/>');
    body.push('<path d="M852 684 C880 662 902 650 920 630" fill="none" stroke="#3A2A1C" stroke-width="9" stroke-linecap="round"/>');
    body.push('<path d="M848 738 C874 722 894 716 914 704" fill="none" stroke="#3A2A1C" stroke-width="7" stroke-linecap="round"/>');
    var leaves = [[786, 628, 66, '#B95835'], [870, 584, 86, '#D07C44'], [936, 634, 68, '#C4683B'], [826, 676, 72, '#D98F52'], [902, 690, 62, '#B55534'], [744, 670, 46, '#CC7441'], [962, 692, 42, '#D58B4F'], [862, 646, 56, '#E0A05B']];
    leaves.forEach(function (c) {
      body.push('<circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + c[2] + '" fill="' + c[3] + '"/>');
    });
    body.push('<g opacity="0.5">');
    for (var lf = 0; lf < 10; lf++) {
      var lx = 742 + r() * 230, ly = 710 + r() * 116;
      body.push('<ellipse cx="' + f(lx) + '" cy="' + f(ly) + '" rx="4.5" ry="2.2" fill="' + (lf % 2 ? '#D5813F' : '#E2A35F') + '" transform="rotate(' + f(-40 + r() * 80) + ' ' + f(lx) + ' ' + f(ly) + ')"/>');
    }
    body.push('</g>');

    // 前景暗坡
    body.push('<path d="M0 940 L0 848 C120 860 228 900 336 940 Z" fill="#5B452D"/>');
    body.push('<path d="M1080 940 L1080 834 C986 854 906 902 838 940 Z" fill="#4C3A27"/>');

    // 麦穗与草
    for (var g = 0; g < 46; g++) {
      var onLeft = g % 2 === 0;
      var gx = onLeft ? r() * 310 : 790 + r() * 290;
      var gy = 942;
      var gh = 34 + r() * 54;
      var bend = -14 + r() * 28;
      var col = r() > 0.45 ? '#D5AF6B' : '#6A5233';
      body.push('<path d="M' + f(gx) + ' ' + gy + ' Q ' + f(gx + bend * 0.4) + ' ' + f(gy - gh * 0.55) + ' ' + f(gx + bend) + ' ' + f(gy - gh) + '" fill="none" stroke="' + col + '" stroke-width="2.2" opacity="0.72"/>');
      body.push('<ellipse cx="' + f(gx + bend) + '" cy="' + f(gy - gh - 5) + '" rx="3.4" ry="8.5" fill="' + col + '" opacity="0.75" transform="rotate(' + f(bend * 0.8) + ' ' + f(gx + bend) + ' ' + f(gy - gh) + ')"/>');
    }

    // 飞鸟
    var birds = [[316, 316, 0.9], [372, 288, 0.72], [430, 326, 0.58], [250, 356, 0.5]];
    birds.forEach(function (b) {
      body.push('<path d="M0 0 q 9 -8 18 0 q 9 -8 18 0" transform="translate(' + b[0] + ' ' + b[1] + ') scale(' + b[2] + ')" fill="none" stroke="#6F5848" stroke-width="3" stroke-linecap="round" opacity="0.72"/>');
    });

    return { defs: defs, body: body.join('') };
  }

  var BUILDERS = { sea: sceneSea, mountain: sceneMountain, stars: sceneStars, city: sceneCity, field: sceneField };

  function sceneMarkup(scene, seed, u) {
    var id = norm(scene);
    var sd = normSeed(seed);
    var built = BUILDERS[id](u, sd);
    return { defs: built.defs, body: built.body };
  }

  /* 仅画面，不含文字。用于缩略图、意象选择。 */
  function renderArt(scene, seed, opts) {
    opts = opts || {};
    var u = uid();
    var built = sceneMarkup(scene, seed, u);
    var grain = opts.grain === false ? '' : grainDef(u, '0.85', 7) + grainRect(u, 0, 940, 0.11);
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 940" role="img" aria-label="' + esc(sceneName(scene)) + '配图" preserveAspectRatio="xMidYMid slice">' +
      '<defs>' + built.defs + '</defs>' + built.body + grain + '</svg>';
  }

  function sceneName(scene) {
    var id = norm(scene);
    for (var i = 0; i < ART_SCENES.length; i++) if (ART_SCENES[i].id === id) return ART_SCENES[i].name;
    return '时间胶囊';
  }

  function wrapText(text, perLine, maxLines) {
    var chars = Array.from(String(text == null ? '' : text).replace(/\s+/g, ' ').trim());
    if (!chars.length) return [];
    var lines = [];
    var truncated = false;
    for (var i = 0; i < chars.length; i += perLine) {
      if (lines.length === maxLines) { truncated = true; break; }
      lines.push(chars.slice(i, i + perLine).join(''));
    }
    if (chars.length > perLine * maxLines) truncated = true;
    if (truncated && lines.length) {
      var last = Array.from(lines[lines.length - 1]);
      last = last.slice(0, Math.max(1, perLine - 1));
      lines[lines.length - 1] = last.join('') + '…';
    }
    return lines;
  }

  function dotDate(dateStr) {
    return String(dateStr || '').replace(/-/g, '.');
  }

  /* 完整明信片：画面 + 纸面题签 + 印章 + 编号（1080 × 1350）。 */
  function renderPostcard(spec, meta, opts) {
    opts = opts || {};
    spec = spec || {};
    meta = meta || {};
    var scene = norm(spec.scene);
    var seed = normSeed(spec.seed);
    var u = uid();
    var built = sceneMarkup(scene, seed, u);

    var title = meta.title || '写给十年后的自己';
    var created = meta.date || '';
    var openDate = meta.openDate || (created ? (Number(created.slice(0, 4)) + 10) + created.slice(4) : '');
    var serial = meta.serial || '';
    var excerpt = meta.excerpt || '';
    if (!excerpt && Array.isArray(meta.paragraphs)) excerpt = meta.paragraphs.join(' ');
    if (excerpt.length > 64) excerpt = excerpt.slice(0, 64) + '…';

    var titleLines = wrapText(title, 13, 2);
    var excerptLines = wrapText(excerpt, 28, 2);

    var titleStart = 1046;
    var titleLH = 68;
    var titleSize = 58;
    var t = [];
    titleLines.forEach(function (line, i) {
      t.push('<text x="72" y="' + (titleStart + i * titleLH) + '" font-family="' + SERIF + '" font-size="' + titleSize + '" font-weight="700" fill="#241C15" letter-spacing="1">' + esc(line) + '</text>');
    });
    var afterTitle = titleStart + Math.max(0, titleLines.length - 1) * titleLH;
    var exY = afterTitle + 44;
    excerptLines.forEach(function (line, i) {
      t.push('<text x="73" y="' + (exY + i * 36) + '" font-family="' + SERIF + '" font-size="26" font-weight="400" fill="#6E5F50" letter-spacing="0.4">' + esc(line) + '</text>');
    });

    var year = created ? created.slice(0, 4) : '';
    var openYear = openDate ? openDate.slice(0, 4) : '';
    var overline = 'TIME CAPSULE' + (year && openYear ? '  ·  ' + year + ' → ' + openYear : '');

    var footer = [];
    footer.push('<line x1="72" y1="1222" x2="1008" y2="1222" stroke="#2A2018" stroke-opacity="0.14" stroke-width="1.5"/>');
    // 印章：十年之约
    footer.push('<rect x="72" y="1238" width="64" height="64" rx="7" fill="#C6532F"/>');
    footer.push('<rect x="77" y="1243" width="54" height="54" rx="4" fill="none" stroke="#FFF3E3" stroke-opacity="0.6" stroke-width="1.6"/>');
    footer.push('<g font-family="' + SERIF + '" font-size="21" font-weight="700" fill="#FFF5E8" text-anchor="middle">');
    footer.push('<text x="90" y="1263">十</text><text x="118" y="1263">年</text>');
    footer.push('<text x="90" y="1290">之</text><text x="118" y="1290">约</text></g>');
    var footer1 = (created ? '封存于 ' + dotDate(created) : '封存于今天') + '  ·  写给十年后的自己';
    var footer2 = (openDate ? '开启于 ' + dotDate(openDate) : '开启于十年后') + (serial ? '  ·  NO. ' + serial : '');
    footer.push('<text x="154" y="1262" font-family="' + SANS + '" font-size="20" font-weight="600" fill="#43372D" letter-spacing="0.8">' + esc(footer1) + '</text>');
    footer.push('<text x="154" y="1291" font-family="' + SANS + '" font-size="17" font-weight="400" fill="#8B7B6A" letter-spacing="1">' + esc(footer2) + '</text>');
    footer.push('<text x="1008" y="1264" text-anchor="end" font-family="' + SERIF + '" font-size="25" font-weight="700" fill="#C6532F" letter-spacing="2">MARK 印</text>');
    footer.push('<text x="1008" y="1292" text-anchor="end" font-family="' + SANS + '" font-size="12" font-weight="500" fill="#9B8B79" letter-spacing="3.2">TIME CAPSULE</text>');

    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1350" role="img" aria-label="' + esc(title) + ' · 时间胶囊明信片">' +
      '<defs>' + built.defs + grainDef(u, '0.85', 11) + '</defs>' +
      '<rect width="1080" height="1350" fill="#F6EFE3"/>' +
      built.body +
      grainRect(u, 0, 940, 0.12) +
      '<rect x="0" y="940" width="1080" height="410" fill="#F6EFE3"/>' +
      grainRect(u, 940, 410, 0.055) +
      '<rect x="0" y="938" width="1080" height="2" fill="#2A2018" opacity="0.1"/>' +
      '<rect x="16" y="16" width="1048" height="1318" rx="4" fill="none" stroke="#2A2018" stroke-opacity="0.1" stroke-width="1.5"/>' +
      '<text x="73" y="986" font-family="' + SANS + '" font-size="19" font-weight="600" fill="#A08F7C" letter-spacing="4.2">' + esc(overline) + '</text>' +
      t.join('') +
      footer.join('') +
      '</svg>';

    if (opts && opts.wrap) return svg;
    return svg;
  }

  /* 浏览器端：把明信片导出为 1080×1350 PNG 并触发下载。 */
  function downloadPostcard(spec, meta, filename) {
    return new Promise(function (resolve, reject) {
      if (typeof document === 'undefined' || typeof Image === 'undefined') {
        reject(new Error('当前环境不支持导出图片'));
        return;
      }
      var svg = renderPostcard(spec, meta, {});
      var url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      var img = new Image();
      img.onload = function () {
        try {
          var canvas = document.createElement('canvas');
          canvas.width = 1080;
          canvas.height = 1350;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#F6EFE3';
          ctx.fillRect(0, 0, 1080, 1350);
          ctx.drawImage(img, 0, 0, 1080, 1350);
          canvas.toBlob(function (blob) {
            if (!blob) { reject(new Error('图片生成失败')); return; }
            var blobUrl = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = blobUrl;
            a.download = filename || 'mark-time-capsule.png';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(blobUrl); }, 4000);
            resolve(true);
          }, 'image/png');
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = function () { reject(new Error('图片渲染失败')); };
      img.src = url;
    });
  }

  return {
    ART_SCENES: ART_SCENES,
    renderArt: renderArt,
    renderPostcard: renderPostcard,
    downloadPostcard: downloadPostcard,
    wrapText: wrapText,
    sceneName: sceneName
  };
});
