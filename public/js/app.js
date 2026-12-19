/*!
 * Mark 印 · 时间胶囊 — 前端应用
 * 原生 JS，无框架、无构建：路由 / 对话 / 原话编辑 / 配图 / 确认封存 / 对话式胶囊页 / NFC / 主题。
 */
(function () {
  'use strict';

  var C = window.MarkCore;
  var Art = window.MarkArt;
  if (!C || !Art) {
    document.body.insertAdjacentHTML('beforeend', '<p style="padding:24px;text-align:center">核心脚本没有加载成功，请刷新页面重试。</p>');
    return;
  }

  var LS_THEME = 'mark.theme.v1';
  var LS_RECORDS = 'mark.capsules.v1';
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var state = {
    theme: document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light',
    view: 'home',
    builder: null,
    capsule: null,     // { data, pageToken, ownerToken, justSealed }
    revealSeq: 0,
    revealTimer: null,
    nfc: { target: 'private', supported: false, flash: null },
    edit: null,
    modalStack: [],
    toastTimer: null
  };
  var chatFlow = 0;

  /* ============================================================
   * 基础工具
   * ============================================================ */
  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function ico(name) {
    return '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }
  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }
  function toast(message) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { el.classList.remove('is-show'); }, 2600);
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function formatDateTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function tokenFromUrl(url) {
    if (!url) return null;
    var parts = String(url).split('/').filter(Boolean);
    return parts.length ? parts[parts.length - 1] : null;
  }

  /* ---------- 公网分享码（托管平台访问口令） ----------
   * 公网访问地址形如 https://xxx/?sharecode=…：先带分享码打开一次，平台会给这台电脑
   * 种下访问 cookie；但如果把地址栏里的链接复制给另一台电脑 / 手机，链接里必须带着
   * sharecode 才放行。所以站内所有页面跳转（/、/c/<token>）与对外链接（NFC 写入地址、
   * 二维码内容）都自动保留当前位置的 sharecode；本地运行（没有该参数）时保持原样。 */
  var SHARE_CODE = (function () {
    try { return new URLSearchParams(location.search).get('sharecode') || ''; } catch (_e) { return ''; }
  })();
  function withShare(path) {
    return C.withShareCode(path, SHARE_CODE);
  }
  function shareUrl(path) {
    return location.origin + withShare(path);
  }
  function dot(dateStr) { return C.formatDotDate(dateStr); }
  function openYearOf(dateStr) {
    var d = dateStr && C.isValidDateString(dateStr) ? dateStr : C.todayString();
    return C.addYearsToDate(d, 10).slice(0, 4);
  }
  function countChars(paragraphs) {
    return (paragraphs || []).reduce(function (n, p) { return n + C.charLengthNoSpace(p); }, 0);
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (_e) { /* ignore */ }
    ta.remove();
  }
  function downloadBlob(content, filename, mime) {
    var blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'application/octet-stream' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function filenameSafe(name) {
    return String(name || '时间胶囊').replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 30) || '时间胶囊';
  }

  /* ============================================================
   * 主题
   * ============================================================ */
  function applyTheme(theme, persist) {
    var t = theme === 'dark' ? 'dark' : 'light';
    state.theme = t;
    document.documentElement.setAttribute('data-theme', t);
    var toggle = $('#themeToggle');
    if (toggle) {
      toggle.setAttribute('aria-checked', t === 'dark' ? 'true' : 'false');
      toggle.setAttribute('title', t === 'dark' ? '切换为浅色主题' : '切换为深色主题');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#12100E' : '#F4EEE3');
    if (persist !== false) {
      try { localStorage.setItem(LS_THEME, t); } catch (_e) { /* ignore */ }
    }
  }
  function toggleTheme() {
    applyTheme(state.theme === 'light' ? 'dark' : 'light', true);
  }

  /* ============================================================
   * 本机记录（管理钥匙只在浏览器本地）
   * ============================================================ */
  function loadRecords() {
    try {
      var arr = JSON.parse(localStorage.getItem(LS_RECORDS) || '[]');
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (r) { return r && typeof r.ownerToken === 'string' && r.ownerToken.length >= 16; });
    } catch (_e) { return []; }
  }
  function saveRecords(arr) {
    try { localStorage.setItem(LS_RECORDS, JSON.stringify((arr || []).slice(0, 80))); } catch (_e) { /* ignore */ }
    updateMineCount();
  }
  function findRecordByToken(token) {
    return loadRecords().find(function (r) {
      return r.privateToken === token || (r.publicToken && r.publicToken === token);
    }) || null;
  }
  function findRecordByOwner(ownerToken) {
    return loadRecords().find(function (r) { return r.ownerToken === ownerToken; }) || null;
  }
  function upsertRecord(ownerToken, fields) {
    var arr = loadRecords();
    var rec = arr.find(function (r) { return r.ownerToken === ownerToken; });
    if (!rec) {
      rec = { ownerToken: ownerToken };
      arr.unshift(rec);
    }
    Object.keys(fields).forEach(function (k) {
      if (fields[k] !== undefined) rec[k] = fields[k];
    });
    rec.savedAt = Date.now();
    saveRecords(arr);
  }
  function recordFromCapsule(ownerToken, capsule) {
    return {
      id: capsule.id,
      ownerToken: ownerToken,
      privateToken: tokenFromUrl(capsule.privateUrl),
      publicToken: capsule.publicUrl ? tokenFromUrl(capsule.publicUrl) : null,
      title: capsule.title,
      createdAt: capsule.createdAt
    };
  }
  function updateMineCount() {
    var badge = $('#mineCount');
    if (!badge) return;
    var n = loadRecords().length;
    badge.textContent = n > 9 ? '9+' : String(n);
    badge.hidden = n === 0;
  }

  /* ============================================================
   * API
   * ============================================================ */
  function apiRequest(path, options) {
    options = options || {};
    var headers = {};
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.token) headers['x-owner-token'] = options.token;
    return fetch(path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: 'no-store'
    }).catch(function () {
      var err = new Error('连不上本地服务。请确认终端里的 npm start 还在运行。');
      err.offline = true;
      throw err;
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if (!res.ok) {
          var msg = (data && data.message) || ('请求没有成功（' + res.status + '）');
          var err = new Error(msg);
          err.status = res.status;
          err.code = data && data.error;
          throw err;
        }
        return data;
      });
    });
  }
  var API = {
    create: function (payload) { return apiRequest('/api/capsules', { method: 'POST', body: payload }); },
    getByToken: function (token, ownerToken) {
      return apiRequest('/api/capsules/by-token/' + encodeURIComponent(token), { token: ownerToken || null });
    },
    mine: function (ownerTokens) { return apiRequest('/api/capsules/mine', { method: 'POST', body: { ownerTokens: ownerTokens } }); },
    patch: function (id, ownerToken, payload) { return apiRequest('/api/capsules/' + encodeURIComponent(id), { method: 'PATCH', token: ownerToken, body: payload }); },
    reply: function (id, ownerToken, body) { return apiRequest('/api/capsules/' + encodeURIComponent(id) + '/replies', { method: 'POST', token: ownerToken, body: { body: body } }); },
    react: function (id, token, reaction) { return apiRequest('/api/capsules/' + encodeURIComponent(id) + '/reactions', { method: 'POST', body: { token: token, reaction: reaction } }); },
    nfc: function (id, ownerToken, payload) { return apiRequest('/api/capsules/' + encodeURIComponent(id) + '/nfc', { method: 'POST', token: ownerToken, body: payload }); }
  };

  /* ============================================================
   * 模态框管理
   * ============================================================ */
  var FOCUSABLE = 'button:not([disabled]):not([hidden]), [href]:not([hidden]), input:not([disabled]):not([hidden]), textarea:not([disabled]):not([hidden]), [tabindex]:not([tabindex="-1"])';
  function openModal(id) {
    var m = document.getElementById(id);
    if (!m || !m.hidden) return;
    if (!state.modalStack.some(function (x) { return x.id === id; })) {
      state.modalStack.push({ id: id, prev: document.activeElement });
    }
    m.hidden = false;
    document.body.classList.add('modal-open');
    setTimeout(function () {
      var card = m.querySelector('.modal-card, .drawer, .lightbox-card') || m;
      var f = card.querySelector(FOCUSABLE);
      if (f) { try { f.focus({ preventScroll: true }); } catch (_e) { /* ignore */ } }
    }, 60);
  }
  function closeModal(id) {
    var m = document.getElementById(id);
    if (!m || m.hidden) return;
    m.hidden = true;
    var idx = -1;
    for (var i = state.modalStack.length - 1; i >= 0; i--) if (state.modalStack[i].id === id) { idx = i; break; }
    var entry = idx >= 0 ? state.modalStack.splice(idx, 1)[0] : null;
    if (!state.modalStack.length) document.body.classList.remove('modal-open');
    if (entry && entry.prev && typeof entry.prev.focus === 'function') {
      try { entry.prev.focus({ preventScroll: true }); } catch (_e) { /* ignore */ }
    }
  }
  function closeAllModals() {
    state.modalStack.slice().reverse().forEach(function (x) { closeModal(x.id); });
  }
  function bindModalBasics() {
    document.addEventListener('click', function (e) {
      var closer = e.target.closest('[data-close]');
      if (closer) closeModal(closer.getAttribute('data-close'));
    });
    document.addEventListener('keydown', function (e) {
      if (!state.modalStack.length) return;
      var top = state.modalStack[state.modalStack.length - 1];
      var modal = document.getElementById(top.id);
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal(top.id);
        return;
      }
      if (e.key === 'Tab' && modal) {
        var list = $$(FOCUSABLE, modal).filter(function (el) { return el.offsetParent !== null; });
        if (!list.length) return;
        var first = list[0], last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
  }

  /* ============================================================
   * 视图与路由
   * ============================================================ */
  function showView(name) {
    ['home', 'builder', 'capsule'].forEach(function (v) {
      var el = document.getElementById(v + 'View');
      if (el) el.classList.toggle('hidden', v !== name);
    });
    document.body.setAttribute('data-view', name);
    state.view = name;
  }
  function updateHomeState() {
    var label = '开始这 3 分钟';
    var b = state.builder;
    if (b) {
      if (b.stage === 'seal') label = '继续完成封存';
      else if (b.stage === 'editor') label = '继续整理那封信';
      else if (b.chat && b.chat.completed) label = '继续整理那封信';
      else if (b.chat && b.chat.started) label = '继续这 3 分钟';
      else label = '继续写这封信';
    }
    var el = $('#startBtnText');
    if (el) el.textContent = label;
  }
  function showHome() {
    stopChatTimer();
    cancelReveal();
    state.capsule = null;
    showView('home');
    updateHomeState();
    window.scrollTo(0, 0);
  }
  function navigate(path) {
    path = withShare(path);
    if (location.pathname + location.search === path) { route(); return; }
    history.pushState({}, '', path);
    route();
  }
  function goHome(push) {
    stopChatTimer();
    closeAllModals();
    if (push !== false && location.pathname !== '/') history.pushState({}, '', withShare('/'));
    showHome();
  }
  function route() {
    closeAllModals();
    var m = location.pathname.match(/^\/c\/([^/]+)\/?$/);
    if (m) {
      var token = m[1];
      try { token = decodeURIComponent(token); } catch (_e) { /* ignore */ }
      loadCapsule(token);
    } else if (location.pathname === '/' || location.pathname === '/index.html') {
      showHome();
    } else {
      history.replaceState({}, '', withShare('/'));
      showHome();
    }
  }
  function initHomeArt() {
    var d = C.composeLetter(C.SAMPLE.answers, { date: C.SAMPLE.date });
    if (!d) return;
    var seed = C.seedFromText(d.title + '|' + d.paragraphs.join('|'));
    var host = $('#heroPostcard');
    if (host) {
      host.innerHTML = Art.renderPostcard(
        { scene: C.SAMPLE.scene, seed: seed },
        { title: d.title, excerpt: d.paragraphs[0], date: d.date, openDate: d.openDate, serial: 'MK-2036A4' }
      );
    }
    var demo = $('#demoLink');
    if (demo) demo.setAttribute('href', withShare('/c/' + C.DEMO_PUBLIC_TOKEN));
  }

  /* ============================================================
   * 写信工作台：阶段切换
   * ============================================================ */
  function newBuilder() {
    return {
      stage: 'chat',
      chat: {
        started: false, typing: false, completed: false, mode: 'idle', qIndex: -1,
        answers: ['', '', '', ''], extras: [], skipped: [false, false, false, false],
        remaining: C.SESSION_SECONDS, timerId: null
      },
      draft: null,
      original: null,
      image: null,
      visibility: 'private',
      publicConsent: false,
      confirmTruth: false,
      busy: false
    };
  }
  function setStage(name) {
    var b = state.builder;
    if (b) b.stage = name;
    ['chat', 'editor', 'seal'].forEach(function (s) {
      var el = document.getElementById('stage' + s.charAt(0).toUpperCase() + s.slice(1));
      if (el) el.classList.toggle('hidden', s !== name);
    });
    var step = name === 'chat' ? 1 : name === 'editor' ? 2 : 3;
    $$('#stepper .stepper-item').forEach(function (li) {
      var n = Number(li.getAttribute('data-step'));
      li.classList.toggle('is-active', n === step);
      li.classList.toggle('is-done', n < step);
    });
  }
  function startFreshBuilder() {
    cancelReveal();
    if (location.pathname !== '/') history.pushState({}, '', withShare('/'));
    state.capsule = null;
    closeAllModals();
    state.builder = newBuilder();
    showView('builder');
    setStage('chat');
    resetChatUI();
    window.scrollTo(0, 0);
  }
  function resumeBuilder() {
    var b = state.builder;
    if (!b) { startFreshBuilder(); return; }
    if (location.pathname !== '/') history.pushState({}, '', withShare('/'));
    showView('builder');
    setStage(b.stage);
    if (b.stage === 'chat') {
      if (b.chat.started && !b.chat.completed && b.chat.remaining > 0) startChatTimer();
      updateTimerUI();
    }
    window.scrollTo(0, 0);
  }
  function handleWriteIntent() {
    if (state.builder) resumeBuilder(); else startFreshBuilder();
  }
  function exitBuilder() {
    stopChatTimer();
    if (location.pathname !== '/') history.pushState({}, '', withShare('/'));
    showHome();
    toast(state.builder ? '已经替你留着，想继续时点「继续写这封信」。' : '');
  }

  /* ============================================================
   * 阶段 1：与小印对话
   * ============================================================ */
  function resetChatUI() {
    var b = state.builder;
    var chat = b.chat;
    chatFlow += 1;
    if (chat.timerId) { clearInterval(chat.timerId); chat.timerId = null; }
    chat.started = false; chat.typing = false; chat.completed = false; chat.mode = 'idle'; chat.qIndex = -1;
    chat.answers = ['', '', '', '']; chat.extras = []; chat.skipped = [false, false, false, false];
    chat.remaining = C.SESSION_SECONDS;
    $('#chatBody').innerHTML = '';
    $('#chatInput').value = '';
    $('#chatInput').disabled = false;
    $('#chatInput').maxLength = 220;
    $('#chatInput').placeholder = '用你自己的话说…';
    autoGrowChat();
    updateCharCount();
    $('#starterRow').hidden = true;
    $('#starterRow').innerHTML = '';
    $('#chatComposer').classList.add('is-hidden');
    $('#skipBtn').hidden = true;
    $('#chatSend').disabled = true;
    $('#chatStepPill').textContent = '准备开始';
    appendBotHtml(
      '<p class="b-prompt">嗨，我是小印，你的时间邮差。</p>' +
      '<p class="b-sub">接下来 3 分钟，我不替你写，只负责把你心里的话问出来。你只管用自己的话说，想到哪儿说到哪儿。</p>',
      '小印 · 时间邮差',
      '<button class="btn btn-primary" type="button" data-chat-act="start">' + ico('arrow-right') + '准备好了，开始</button>'
    );
    renderQList();
    updateTimerUI();
  }
  function scrollChat() {
    var body = $('#chatBody');
    requestAnimationFrame(function () { body.scrollTop = body.scrollHeight; });
  }
  function appendBotHtml(innerHtml, name, actionsHtml) {
    var body = $('#chatBody');
    var row = document.createElement('div');
    row.className = 'msg msg--bot';
    row.innerHTML =
      '<span class="msg-avatar">印</span>' +
      '<div class="msg-content"><span class="msg-name">' + esc(name || '小印') + '</span>' +
      '<div class="bubble">' + innerHtml + (actionsHtml ? '<div class="b-actions">' + actionsHtml + '</div>' : '') + '</div></div>';
    body.appendChild(row);
    scrollChat();
    return row;
  }
  function appendBotSimple(text) {
    return appendBotHtml(esc(text), '小印');
  }
  function appendUserBubble(text) {
    var body = $('#chatBody');
    var row = document.createElement('div');
    row.className = 'msg msg--user';
    row.innerHTML = '<div class="msg-content"><span class="msg-name">你</span><div class="bubble">' + esc(text) + '</div></div>';
    body.appendChild(row);
    scrollChat();
    return row;
  }
  function showChatTyping() {
    hideChatTyping();
    var body = $('#chatBody');
    var row = document.createElement('div');
    row.className = 'typing-row';
    row.id = 'chatTyping';
    row.innerHTML = '<span class="msg-avatar">印</span><div class="typing-bubble"><span class="typing-dots"><i></i><i></i><i></i></span></div>';
    body.appendChild(row);
    scrollChat();
  }
  function hideChatTyping() {
    var el = $('#chatTyping');
    if (el) el.remove();
  }
  function disableChatActions() {
    $$('#chatBody [data-chat-act]').forEach(function (btn) { btn.disabled = true; });
  }
  function setChatComposer(question) {
    var composer = $('#chatComposer');
    composer.classList.remove('is-hidden');
    var input = $('#chatInput');
    input.disabled = false;
    input.maxLength = question.maxLength || 220;
    input.placeholder = question.placeholder || '用你自己的话说…';
    updateCharCount();
    $('#chatSend').disabled = !C.normalizeAnswer(input.value);
    renderStarters(question.starters || []);
    autoGrowChat();
  }
  function renderStarters(list) {
    var row = $('#starterRow');
    if (!list || !list.length) { row.hidden = true; row.innerHTML = ''; return; }
    row.hidden = false;
    row.innerHTML = '<span class="starter-label">' + ico('spark') + '起个头，接着写：</span>' +
      list.map(function (s) {
        return '<button class="starter-chip" type="button" data-starter="' + esc(s) + '">' + esc(s) + '…</button>';
      }).join('');
  }
  function updateCharCount() {
    var input = $('#chatInput');
    $('#charCount').textContent = C.charLength(input.value) + ' / ' + (input.maxLength > 0 ? input.maxLength : 220);
  }
  function autoGrowChat() {
    var input = $('#chatInput');
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 118) + 'px';
  }
  function focusChatInput() {
    try {
      var fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
      if (fine) $('#chatInput').focus({ preventScroll: true });
    } catch (_e) { /* ignore */ }
  }
  function askQuestion(chat, q, flow, delay) {
    chat.typing = true;
    $('#chatComposer').classList.add('is-hidden');
    $('#starterRow').hidden = true;
    showChatTyping();
    return wait(delay === undefined ? 420 : delay).then(function () {
      if (flow !== chatFlow) return;
      hideChatTyping();
      appendBotHtml(
        '<p class="b-prompt">' + esc(q.prompt) + '</p><p class="b-sub">' + esc(q.sub) + '</p>',
        '小印 · 时间邮差'
      );
      chat.typing = false;
      if (q.id === 'extra') {
        chat.mode = 'extra';
        chat.qIndex = 4;
        $('#skipBtn').hidden = true;
        $('#chatStepPill').textContent = '再补一句';
      } else {
        chat.mode = 'base';
        chat.qIndex = C.QUESTIONS.indexOf(q);
        $('#skipBtn').hidden = chat.qIndex === 0;
        $('#chatStepPill').textContent = q.step + ' / 04 · ' + q.label;
      }
      setChatComposer(q);
      renderQList();
      focusChatInput();
    });
  }
  function startChat() {
    var b = state.builder;
    if (!b || b.chat.started) return;
    var chat = b.chat;
    chat.started = true;
    chat.remaining = C.SESSION_SECONDS;
    var flow = chatFlow;
    startChatTimer();
    disableChatActions();
    appendUserBubble('准备好了。');
    askQuestion(chat, C.QUESTIONS[0], flow, 380);
  }
  function finalChatPrompt(chat, flow, delay) {
    chat.typing = true;
    showChatTyping();
    return wait(delay === undefined ? 420 : delay).then(function () {
      if (flow !== chatFlow) return;
      hideChatTyping();
      chat.mode = 'final';
      chat.typing = false;
      chat.completed = true;
      $('#chatComposer').classList.add('is-hidden');
      $('#starterRow').hidden = true;
      $('#skipBtn').hidden = true;
      $('#chatStepPill').textContent = '4 问已完成';
      var openYear = openYearOf(C.todayString());
      var extraBtn = chat.extras.length < 2
        ? '<button class="btn btn-ghost" type="button" data-chat-act="extra">再补一句</button>'
        : '';
      appendBotHtml(
        '<p class="b-prompt">' + (chat.extras.length ? '好，该说的都在这里了。' : '你说的这些，已经足够像你。') + '</p>' +
        '<p class="b-sub">要我把它整理成一封写给 ' + esc(openYear) + ' 年的信吗？只加称呼和落款，其余全是你的原话。</p>',
        '小印 · 时间邮差',
        '<button class="btn btn-primary" type="button" data-chat-act="finish">' + ico('spark') + '整理成信</button>' + extraBtn
      );
      renderQList();
    });
  }
  function sendChatAnswer() {
    var b = state.builder;
    if (!b) return;
    var chat = b.chat;
    if (!chat.started || chat.typing || (chat.mode !== 'base' && chat.mode !== 'extra')) return;
    var input = $('#chatInput');
    var val = C.normalizeAnswer(input.value);
    if (!val) {
      input.focus();
      toast('先写一点点，再点发送。');
      return;
    }
    var flow = chatFlow;
    var mode = chat.mode;
    var qi = chat.qIndex;
    chat.typing = true;
    if (mode === 'base') chat.answers[qi] = val; else chat.extras.push(val);
    input.value = '';
    input.disabled = true;
    autoGrowChat();
    updateCharCount();
    $('#chatSend').disabled = true;
    $('#starterRow').hidden = true;
    $('#chatComposer').classList.add('is-hidden');
    $('#skipBtn').hidden = true;
    appendUserBubble(val);
    renderQList();
    $('#chatStepPill').textContent = mode === 'extra' ? '补一句' : C.QUESTIONS[qi].step + ' / 04 · 已记下';
    showChatTyping();
    wait(400).then(function () {
      if (flow !== chatFlow) return;
      hideChatTyping();
      var ack = mode === 'extra' ? '好，这句也放进去。' : C.ACKS[(qi + chat.extras.length) % C.ACKS.length];
      appendBotSimple(ack);
      if (mode === 'base' && qi < C.QUESTIONS.length - 1) {
        return wait(280).then(function () {
          if (flow !== chatFlow) return;
          return askQuestion(chat, C.QUESTIONS[qi + 1], flow, 300);
        });
      }
      return wait(280).then(function () {
        if (flow !== chatFlow) return;
        return finalChatPrompt(chat, flow, 320);
      });
    });
  }
  function skipChatQuestion() {
    var b = state.builder;
    if (!b) return;
    var chat = b.chat;
    if (chat.typing || chat.mode !== 'base' || chat.qIndex <= 0) return;
    var flow = chatFlow;
    var qi = chat.qIndex;
    chat.typing = true;
    chat.skipped[qi] = true;
    $('#skipBtn').hidden = true;
    $('#chatComposer').classList.add('is-hidden');
    $('#starterRow').hidden = true;
    appendUserBubble('这题先跳过。');
    renderQList();
    showChatTyping();
    wait(360).then(function () {
      if (flow !== chatFlow) return;
      hideChatTyping();
      appendBotSimple('没关系，空着也是回答。');
      return wait(260).then(function () {
        if (flow !== chatFlow) return;
        if (qi < C.QUESTIONS.length - 1) return askQuestion(chat, C.QUESTIONS[qi + 1], flow, 280);
        return finalChatPrompt(chat, flow, 300);
      });
    });
  }
  function renderQList() {
    var host = $('#qProgressList');
    var b = state.builder;
    if (!host || !b) return;
    var chat = b.chat;
    host.innerHTML = C.QUESTIONS.map(function (q, i) {
      var status = 'pending';
      if (chat.answers[i]) status = 'done';
      else if (chat.skipped[i]) status = 'skipped';
      else if (chat.started && chat.mode === 'base' && i === chat.qIndex) status = 'active';
      var cls = 'q-' + status;
      var inner = status === 'done' ? ico('check') : status === 'skipped' ? '—' : q.step;
      var label = status === 'active' ? '正在聊' : status === 'done' ? '已记下' : status === 'skipped' ? '跳过' : '';
      return '<li class="' + cls + '"><span class="q-index">' + inner + '</span><span>' + esc(q.label) + '</span>' +
        (label ? '<span class="q-state">' + label + '</span>' : '') + '</li>';
    }).join('');
  }
  function startChatTimer() {
    var b = state.builder;
    if (!b) return;
    var chat = b.chat;
    if (chat.timerId) { clearInterval(chat.timerId); chat.timerId = null; }
    if (chat.remaining <= 0) { updateTimerUI(); return; }
    chat.timerId = setInterval(function () {
      if (!state.builder || state.builder.chat !== chat) { clearInterval(chat.timerId); return; }
      chat.remaining = Math.max(0, chat.remaining - 1);
      if (chat.remaining <= 0) {
        clearInterval(chat.timerId);
        chat.timerId = null;
      }
      updateTimerUI();
    }, 1000);
    updateTimerUI();
  }
  function stopChatTimer() {
    var b = state.builder;
    if (b && b.chat.timerId) {
      clearInterval(b.chat.timerId);
      b.chat.timerId = null;
    }
  }
  function updateTimerUI() {
    var b = state.builder;
    var rem = b ? b.chat.remaining : C.SESSION_SECONDS;
    var started = b ? b.chat.started : false;
    var text = C.formatTimer(rem);
    $('#timerDigits').textContent = text;
    $('#mobileTimer').textContent = text;
    $('#timerBar').style.width = Math.max(0, Math.min(100, rem / C.SESSION_SECONDS * 100)) + '%';
    var box = $('.timer-box');
    box.classList.toggle('is-urgent', started && rem > 0 && rem <= 30);
    box.classList.toggle('is-up', started && rem <= 0);
    var hint = '准备好了就开始，不用赶。';
    if (started) {
      if (rem <= 0) hint = '时间到了，说完这一句再整理也不迟。';
      else if (rem <= 30) hint = '快到 3 分钟了，说完这句就好。';
      else if (rem <= 90) hint = '不着急，按你的节奏说。';
      else hint = '慢慢说，我在听。';
    }
    $('#timerHint').textContent = hint;
  }
  function handleChatBodyClick(e) {
    var btn = e.target.closest('[data-chat-act]');
    if (!btn || btn.disabled) return;
    var b = state.builder;
    if (!b) return;
    var act = btn.getAttribute('data-chat-act');
    if (act === 'start') {
      startChat();
    } else if (act === 'extra') {
      disableChatActions();
      var flow = chatFlow;
      $('#chatStepPill').textContent = '再补一句';
      askQuestion(b.chat, C.EXTRA_QUESTION, flow, 360);
    } else if (act === 'finish') {
      if (b.chat.typing) return;
      if (b.draft) { setStage('editor'); window.scrollTo(0, 0); return; }
      disableChatActions();
      var f = chatFlow;
      b.chat.typing = true;
      showChatTyping();
      stopChatTimer();
      wait(380).then(function () {
        if (f !== chatFlow) return;
        hideChatTyping();
        b.chat.typing = false;
        openEditorFromChat();
      });
    }
  }
  function openEditorFromChat() {
    var b = state.builder;
    if (!b) return;
    var chat = b.chat;
    if (!b.draft) {
      var draft = C.composeLetter(chat.answers.concat(chat.extras), { date: C.todayString() });
      if (!draft) { toast('至少留下一句话，小印才能帮你整理成信。'); return; }
      b.draft = draft;
      b.original = { title: draft.title, paragraphs: draft.paragraphs.slice() };
      b.image = null;
      b.visibility = 'private';
      b.publicConsent = false;
      b.confirmTruth = false;
      renderEditor();
    }
    chat.completed = true;
    stopChatTimer();
    setStage('editor');
    window.scrollTo(0, 0);
  }

  /* ============================================================
   * 阶段 2：原话整理与编辑
   * ============================================================ */
  function renderEditor() {
    var b = state.builder;
    var d = b.draft;
    var o = b.original;
    $('#sourceNotes').innerHTML = d.sourceAnswers.map(function (a) {
      var has = !!C.normalizeAnswer(a.text);
      return '<li class="note-item' + (has ? '' : ' is-skipped') + '">' +
        '<div class="note-head"><span class="note-step">' + esc(a.step) + '</span><span>' + esc(a.label) + '</span></div>' +
        '<p class="note-text">' + (has ? esc(a.text) : '这题你选择了跳过。') + '</p></li>';
    }).join('');
    $('#paperDate').textContent = C.formatChineseDate(d.date);
    $('#paperSalutation').textContent = d.salutation;
    $('#paperSignature').textContent = '—— ' + d.signature;
    $('#paperSignDate').textContent = '写于 ' + C.formatChineseDate(d.date);
    $('#editorTitle').value = d.title;
    $('#letterBody').value = d.paragraphs.join('\n\n');
    $('#editorError').hidden = true;
    updateEditorLive();
  }
  function collectEditor() {
    return {
      title: C.normalizeAnswer($('#editorTitle').value),
      paragraphs: C.splitParagraphs($('#letterBody').value)
    };
  }
  function updateEditorLive() {
    var b = state.builder;
    if (!b || !b.original) return;
    var cur = collectEditor();
    $('#editorCount').textContent = countChars(cur.paragraphs) + ' 字 · ' + cur.paragraphs.length + ' 段';
    var same = cur.title === b.original.title && JSON.stringify(cur.paragraphs) === JSON.stringify(b.original.paragraphs);
    var badge = $('#verbatimBadge');
    badge.classList.toggle('is-edited', !same);
    badge.innerHTML = ico(same ? 'check' : 'edit') + '<span>' + (same ? '原话整理 · 未改一字' : '已按你的修改更新') + '</span>';
    $('#editorError').hidden = true;
  }
  function editorNext() {
    var b = state.builder;
    if (!b) return;
    var cur = collectEditor();
    var checked = C.validateLetter(cur);
    if (!checked.ok) {
      var err = $('#editorError');
      err.textContent = checked.errors[0];
      err.hidden = false;
      if (!cur.title) $('#editorTitle').focus(); else $('#letterBody').focus();
      return;
    }
    b.draft.title = cur.title;
    b.draft.paragraphs = cur.paragraphs;
    if (!b.image) {
      b.image = { scene: 'sea', seed: C.seedFromText(cur.title + '|' + cur.paragraphs.join('|')) };
    }
    renderSeal();
    setStage('seal');
    window.scrollTo(0, 0);
  }
  function backToEditor() {
    setStage('editor');
    window.scrollTo(0, 0);
  }
  function editorBackToChat() {
    var b = state.builder;
    if (!b) return;
    setStage('chat');
    $('#chatComposer').classList.add('is-hidden');
    $$('#chatBody [data-chat-act]').forEach(function (btn) { btn.disabled = true; });
    // 只允许「整理成信」回到已经整理好的信，避免在编辑后再次追加原话。
    var finishBtns = $$('#chatBody [data-chat-act="finish"]');
    if (finishBtns.length) finishBtns[finishBtns.length - 1].disabled = false;
    requestAnimationFrame(function () { $('#chatBody').scrollTop = $('#chatBody').scrollHeight; });
  }

  /* ============================================================
   * 阶段 3：配图与封存
   * ============================================================ */
  function postcardMeta(c, serial) {
    return {
      title: c.title,
      excerpt: (c.paragraphs && c.paragraphs[0]) || '',
      date: c.createdDate || c.date,
      openDate: c.openDate,
      serial: serial || ''
    };
  }
  function renderSceneOptions(container, selected, seed, inputName) {
    container.innerHTML = C.SCENES.map(function (s, i) {
      var on = s.id === selected;
      return '<label class="scene-option' + (on ? ' is-selected' : '') + '" data-scene="' + s.id + '">' +
        '<input type="radio" name="' + esc(inputName) + '" value="' + s.id + '"' + (on ? ' checked' : '') + '>' +
        '<span class="scene-thumb">' + Art.renderArt(s.id, C.normalizeSeed(seed + i * 137), { grain: false }) + '</span>' +
        '<span class="scene-name">' + esc(s.name) + '</span></label>';
    }).join('');
  }
  function syncSceneSelection(container, scene) {
    $$('.scene-option', container).forEach(function (opt) {
      var on = opt.getAttribute('data-scene') === scene;
      opt.classList.toggle('is-selected', on);
      var input = opt.querySelector('input');
      if (input) input.checked = on;
    });
  }
  function renderSeal() {
    var b = state.builder;
    if (!b) return;
    var d = b.draft;
    if (!b.image) b.image = { scene: 'sea', seed: C.seedFromText(d.title + '|' + d.paragraphs.join('|')) };
    renderSceneOptions($('#sceneGrid'), b.image.scene, b.image.seed, 'scenePick');
    $('#summaryTitle').textContent = d.title;
    $('#summaryMeta').textContent = d.salutation.replace(/：$/, '') + ' · ' + C.formatChineseDate(d.date) + ' 封存 · ' + d.paragraphs.length + ' 段 ' + countChars(d.paragraphs) + ' 字';
    $('#summaryExcerpt').textContent = d.paragraphs[0] || '';
    updatePostcardPreview();
    updateSealUI();
  }
  function updatePostcardPreview() {
    var b = state.builder;
    if (!b) return;
    var d = b.draft;
    $('#postcardPreview').innerHTML = Art.renderPostcard(b.image, postcardMeta(d, ''));
    var info = C.sceneInfo(b.image.scene);
    $('#sceneCaption').textContent = info.name + ' · ' + info.tagline;
  }
  function updateSealUI() {
    var b = state.builder;
    if (!b) return;
    var isPublic = b.visibility === 'public';
    $$('#visibilityGrid .visibility-card').forEach(function (card) {
      var on = card.getAttribute('data-vis') === b.visibility;
      card.classList.toggle('is-selected', on);
      var input = card.querySelector('input');
      if (input) input.checked = on;
    });
    $('#publicConsentWrap').hidden = !isPublic;
    $('#publicConsent').checked = !!b.publicConsent;
    $('#confirmTruth').checked = !!b.confirmTruth;
    var ok = b.confirmTruth && (!isPublic || b.publicConsent);
    $('#sealBtn').disabled = !ok;
    var hint;
    if (!b.confirmTruth) hint = '请先勾选上面的本人确认。';
    else if (isPublic && !b.publicConsent) hint = '公开需要你单独勾选同意公开。';
    else if (isPublic) hint = '已确认。封存后会同时生成专属链接和公开链接。';
    else hint = '已确认。封存后只有拿着专属链接或 NFC 卡的人能读。';
    $('#sealHint').textContent = hint;
  }
  function openSealModal() {
    var b = state.builder;
    if (!b) return;
    var d = b.draft;
    var isPublic = b.visibility === 'public';
    if (!b.confirmTruth || (isPublic && !b.publicConsent)) return;
    var info = C.sceneInfo(b.image.scene);
    var rows = [
      ['收信人', d.openYear + ' 年的你（十年后开启）'],
      ['标题', d.title],
      ['篇幅', d.paragraphs.length + ' 段 · ' + countChars(d.paragraphs) + ' 字'],
      ['配图', info.name + ' · ' + info.en],
      ['可见范围', isPublic ? '同意公开（公开链接任何人可读）' : '仅本人可见（专属只读链接 + 私密 NFC 卡）'],
      ['封存日期', C.formatChineseDate(d.date)]
    ];
    $('#sealModalSummary').innerHTML = rows.map(function (r) {
      return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>';
    }).join('');
    $('#sealModalNote').textContent = isPublic
      ? '你已单独同意公开。公开后可以在「编辑与隐私」里随时撤回，撤回后旧的公开链接立即失效。'
      : '这封信默认仅本人可见，不会出现在任何公开列表。之后想公开，仍然需要你单独勾选同意。';
    $('#sealError').hidden = true;
    var btn = $('#sealConfirmBtn');
    btn.disabled = false;
    btn.innerHTML = '<span>确认封存</span>' + ico('check');
    openModal('sealModal');
  }
  function submitSeal() {
    var b = state.builder;
    if (!b || b.busy) return;
    var btn = $('#sealConfirmBtn');
    var errEl = $('#sealError');
    errEl.hidden = true;
    b.busy = true;
    btn.disabled = true;
    btn.innerHTML = '<span>正在盖上时间邮戳…</span>' + ico('clock');
    var isPublic = b.visibility === 'public';
    var payload = {
      title: b.draft.title,
      paragraphs: b.draft.paragraphs,
      answers: b.draft.sourceAnswers,
      image: { scene: b.image.scene, seed: b.image.seed },
      createdDate: b.draft.date,
      visibility: b.visibility,
      publicConsent: isPublic ? !!b.publicConsent : false,
      confirmed: true
    };
    API.create(payload).then(function (res) {
      b.busy = false;
      upsertRecord(res.ownerToken, recordFromCapsule(res.ownerToken, res.capsule));
      closeModal('sealModal');
      stopChatTimer();
      state.builder = null;
      state.capsule = { data: res.capsule, pageToken: res.privateToken, ownerToken: res.ownerToken, justSealed: true };
      updateHomeState();
      history.pushState({}, '', withShare(res.privateUrl));
      showView('capsule');
      renderCapsule({ instant: false, justSealed: true });
      toast('信已封存。它只属于你，默认仅本人可见。');
    }).catch(function (err) {
      b.busy = false;
      btn.disabled = false;
      btn.innerHTML = '<span>确认封存</span>' + ico('check');
      errEl.textContent = '封存没有成功：' + (err.message || '请稍后再试。');
      errEl.hidden = false;
    });
  }
  function shuffleScene() {
    var b = state.builder;
    if (!b) return;
    b.image = { scene: C.nextScene(b.image.scene), seed: C.normalizeSeed(b.image.seed + 1) };
    renderSceneOptions($('#sceneGrid'), b.image.scene, b.image.seed, 'scenePick');
    updatePostcardPreview();
  }

  /* ============================================================
   * 最终页面：对话式胶囊
   * ============================================================ */
  function cancelReveal() {
    state.revealSeq += 1;
    if (state.revealTimer) { clearTimeout(state.revealTimer); state.revealTimer = null; }
  }
  function renderLoading(message) {
    var host = $('#capsuleView');
    host.innerHTML = '<div class="capsule-page"><div class="state-card"><div class="spinner"></div><h2>' + esc(message || '正在取回时间胶囊…') + '</h2><p>稍等片刻，小印正在拆封。</p></div></div>';
  }
  function renderCapsuleError(title, message) {
    var host = $('#capsuleView');
    host.innerHTML = '<div class="capsule-page"><div class="state-card">' +
      '<div class="state-icon">' + ico('mail') + '</div>' +
      '<h2>' + esc(title || '没有找到这枚胶囊') + '</h2>' +
      '<p>' + esc(message || '它可能还没有公开，或者链接不完整。') + '</p>' +
      '<button class="btn btn-primary" type="button" data-cap-act="home">' + ico('arrow-left') + '回到首页</button>' +
      '</div></div>';
  }
  function loadCapsule(token, preloaded) {
    cancelReveal();
    closeAllModals();
    if (state.builder) stopChatTimer();
    state.capsule = null;
    showView('capsule');
    renderLoading();
    window.scrollTo(0, 0);
    var rec = findRecordByToken(token);
    var ownerToken = preloaded ? preloaded.ownerToken : (rec ? rec.ownerToken : null);
    var request = preloaded && preloaded.data
      ? Promise.resolve({ capsule: preloaded.data })
      : API.getByToken(token, ownerToken);
    request.then(function (res) {
      var capsule = res.capsule;
      var isOwner = capsule.role === 'owner';
      if (isOwner) {
        upsertRecord(ownerToken, recordFromCapsule(ownerToken, capsule));
      }
      state.capsule = {
        data: capsule,
        pageToken: token,
        ownerToken: isOwner ? ownerToken : null,
        justSealed: !!(preloaded && preloaded.justSealed)
      };
      renderCapsule({ instant: false, justSealed: state.capsule.justSealed });
    }).catch(function (err) {
      if (err && err.status === 404) {
        renderCapsuleError('这枚胶囊不在这里', '可能链接不完整，或者它尚未公开。只有专属链接、或经本人同意公开后的公开链接，才能打开这枚胶囊。');
      } else {
        renderCapsuleError('胶囊暂时打不开', err && err.message ? err.message : '请稍后再试。');
      }
    });
  }
  function capsuleStatusInfo(c) {
    if (c.role === 'owner') {
      return c.isPublic
        ? { cls: 'public', icon: 'globe', text: '已公开' }
        : { cls: 'private', icon: 'lock', text: '仅本人可见' };
    }
    if (c.role === 'reader') return { cls: 'reader', icon: 'shield', text: '专属只读' };
    return { cls: 'public', icon: 'globe', text: '已公开' };
  }
  function footnoteFor(role, isPublic) {
    if (role === 'owner') {
      return isPublic
        ? '你已同意公开：任何拿到公开链接的人都能查看。可随时在「编辑与隐私」里撤回，撤回后旧公开链接立即失效。'
        : '这枚胶囊仅凭专属链接可见，不会出现在任何公开地方。公开必须由你单独同意；管理钥匙只存在你的这台设备里。';
    }
    if (role === 'reader') return '你正在凭专属只读链接阅读这封信。它不会出现在任何公开地方，你也没有修改权限。';
    return '这是一枚经书写者本人同意公开的时间胶囊。文字与配图归书写者所有，请温柔对待。';
  }
  function buildDialogueItems(c) {
    var items = [];
    items.push({
      type: 'bot',
      html: '<p class="b-prompt">信已封存。十年后的今天，它会原封不动地交到你手上。</p>' +
        '<p class="b-sub">现在，我把 ' + esc(c.createdDate.slice(0, 4)) + ' 年的你写下的字，一字不改地读给你听。</p>'
    });
    items.push({ type: 'divider', text: C.formatChineseDate(c.createdDate) + ' · 写下的那一刻' });
    c.paragraphs.forEach(function (text, i) {
      items.push({ type: 'letter', text: text, index: i, total: c.paragraphs.length });
    });
    items.push({ type: 'postcard' });
    items.push({ type: 'stamp' });
    items.push({ type: 'bot', html: '<p>信读完了。接下来的十年，慢慢走。</p>' });
    if (c.replies && c.replies.length) {
      items.push({ type: 'divider', text: '后来，读信的你写下' });
      c.replies.forEach(function (r) { items.push({ type: 'reply', reply: r }); });
    }
    return items;
  }
  function dialogueItemHtml(item, c) {
    if (item.type === 'bot') {
      return '<div class="msg msg--in"><span class="msg-avatar">印</span><div class="msg-content">' +
        '<span class="msg-name">小印 · 时间邮差</span><div class="bubble">' + item.html + '</div></div></div>';
    }
    if (item.type === 'divider') {
      return '<div class="chat-divider"><span>' + ico('clock') + esc(item.text) + '</span></div>';
    }
    if (item.type === 'letter') {
      return '<div class="msg msg--out"><div class="msg-content">' +
        '<span class="msg-name">' + esc(c.createdDate.slice(0, 4)) + ' 年的你<i></i>第 ' + (item.index + 1) + ' 段 · 共 ' + item.total + ' 段</span>' +
        '<div class="bubble bubble--letter">' + esc(item.text) + '</div></div></div>';
    }
    if (item.type === 'postcard') {
      var scene = C.sceneInfo(c.image.scene);
      return '<div class="postcard-msg"><span class="msg-name">随信附一张图<i></i>' + esc(scene.name) + '</span>' +
        '<button class="postcard-msg-btn" type="button" data-open-postcard aria-label="查看明信片大图">' +
        Art.renderPostcard(c.image, postcardMeta(c, c.serial)) + '</button>' +
        '<span class="postcard-msg-cap">' + ico('image') + '轻触看大图 · 可保存为 1080 × 1350 明信片</span></div>';
    }
    if (item.type === 'stamp') {
      return '<div class="capsule-stamp"><span class="mini-seal"><span>十</span><span>年</span><span>之</span><span>约</span></span>' +
        '<div><strong>封存编号 ' + esc(c.serial) + ' · ' + esc(dot(c.createdDate)) + ' 封存</strong>' +
        '<span>开启日 ' + esc(dot(c.openDate)) + ' · 内容归书写者所有</span></div></div>';
    }
    if (item.type === 'reply') {
      return '<div class="msg msg--in msg--reply"><span class="msg-avatar">读</span><div class="msg-content">' +
        '<span class="msg-name">读信的你 · ' + esc(formatDateTime(item.reply.createdAt)) + '</span>' +
        '<div class="bubble">' + esc(item.reply.body) + '</div></div></div>';
    }
    return '';
  }
  function renderCapsule(options) {
    options = options || {};
    var sc = state.capsule;
    if (!sc) return;
    var c = sc.data;
    var owner = c.role === 'owner';
    var st = capsuleStatusInfo(c);
    var closeYear = c.createdDate.slice(0, 4);
    var openY = c.openDate.slice(0, 4);

    var reactionsHtml = C.REACTIONS.map(function (r) {
      return '<button class="reaction-chip" type="button" data-reaction="' + r.key + '">' + ico(r.icon) +
        '<span>' + esc(r.label) + '</span><b>' + (c.reactions && c.reactions[r.key] || 0) + '</b></button>';
    }).join('') + '<span class="reaction-hint">轻触留个回应 · 会计入这枚胶囊</span>';

    var composerHtml;
    if (owner) {
      composerHtml = '<form class="cw-composer" id="replyForm" autocomplete="off">' +
        '<div class="cw-composer-box">' +
        '<input id="replyInput" type="text" maxlength="280" placeholder="此刻读完，想留一句什么？会存进这枚胶囊…" aria-label="写一句回信">' +
        '<button class="cw-send" id="replySend" type="submit" disabled aria-label="保存回信">' + ico('send') + '</button>' +
        '</div></form>';
    } else {
      var tip = c.role === 'reader' ? '这是只读页面 · 你也可以写一封给十年后的自己' : '读完了？也可以写一封给十年后的自己';
      composerHtml = '<div class="cw-composer cw-composer--visitor">' +
        '<span class="cw-visitor-text">' + ico('shield') + esc(tip) + '</span>' +
        '<button class="btn btn-primary" type="button" data-cap-act="write">写一封信' + ico('arrow-right') + '</button>' +
        '</div>';
    }

    var tools = [
      '<button class="tool-btn" type="button" data-cap-act="replay">' + ico('replay') + '重播对话</button>',
      '<button class="tool-btn" type="button" data-cap-act="download">' + ico('download') + '下载配图</button>',
      '<button class="tool-btn" type="button" data-cap-act="copy">' + ico('copy') + '复制全文</button>'
    ];
    if (owner) {
      tools.push('<button class="tool-btn tool-btn--primary" type="button" data-cap-act="nfc">' + ico('nfc') + '写入 NFC 卡</button>');
      tools.push('<button class="tool-btn" type="button" data-cap-act="edit">' + ico('edit') + '编辑与隐私</button>');
    } else {
      tools.push('<button class="tool-btn tool-btn--primary" type="button" data-cap-act="write">' + ico('edit') + '我也写一封</button>');
    }

    var html =
      '<div class="capsule-page">' +
        '<div class="capsule-meta-row">' +
          '<button class="capsule-back" type="button" data-cap-act="home">' + ico('arrow-left') + '首页</button>' +
          '<span class="capsule-serial">封存编号 ' + esc(c.serial) + ' · ' + (owner ? '本人管理页' : c.role === 'reader' ? '专属只读页' : '公开阅读页') + '</span>' +
          '<span class="capsule-status capsule-status--' + st.cls + '">' + ico(st.icon) + st.text + '</span>' +
        '</div>' +
        '<div class="capsule-stage">' +
          '<span class="capsule-rail capsule-rail--left" aria-hidden="true">TIME CAPSULE · ' + esc(closeYear) + ' → ' + esc(openY) + '</span>' +
          '<span class="capsule-rail capsule-rail--right" aria-hidden="true">写给十年后的自己</span>' +
          '<div class="chat-window capsule-window" id="capsuleWindow">' +
            '<header class="cw-head">' +
              '<div class="cw-id">' +
                '<div class="cw-avatars"><span class="cw-avatar cw-avatar--now">印</span><span class="cw-avatar cw-avatar--future">' + esc(openY) + '</span></div>' +
                '<div class="cw-title"><h1 title="' + esc(c.title) + '">' + esc(c.title) + '</h1>' +
                  '<div class="cw-sub"><span>' + esc(dot(c.createdDate)) + ' 封存</span><i></i><span>' + esc(dot(c.openDate)) + ' 开启</span><i class="cw-sub-extra"></i><span class="cw-sub-extra">跨越十年的对话</span></div>' +
                '</div>' +
              '</div>' +
              '<div class="cw-head-right">' +
                '<button class="cw-skip" id="cwSkipBtn" type="button" title="直接显示全部对话" aria-label="直接显示全部对话">' + ico('check') + '<span>显示全部</span></button>' +
                '<span class="cw-status cw-status--' + st.cls + '" title="' + esc(st.text) + '">' + ico(st.icon) + '<span class="cw-status-text">' + st.text + '</span></span>' +
              '</div>' +
            '</header>' +
            '<div class="cw-body" id="cwBody" aria-live="polite"></div>' +
            '<div class="cw-reactions" id="cwReactions">' + reactionsHtml + '</div>' +
            composerHtml +
          '</div>' +
        '</div>' +
        '<div class="capsule-toolbar">' + tools.join('') + '</div>' +
        '<p class="capsule-footnote">' + ico('shield') + ' ' + esc(footnoteFor(c.role, c.isPublic)) + '</p>' +
      '</div>';

    $('#capsuleView').innerHTML = html;
    bindCapsuleDynamic();
    startReveal({ instant: !!options.instant });
  }
  function bindCapsuleDynamic() {
    var form = $('#replyForm');
    if (form) {
      form.addEventListener('submit', handleReplySubmit);
      var input = $('#replyInput');
      input.addEventListener('input', function () {
        $('#replySend').disabled = !C.normalizeAnswer(input.value);
      });
    }
  }
  function revealDelay(ms) {
    return new Promise(function (resolve) {
      state.revealTimer = setTimeout(resolve, ms);
    });
  }
  function afterRevealInstantly() {
    var body = $('#cwBody');
    if (body) body.setAttribute('data-reveal', 'done');
    var skip = $('#cwSkipBtn');
    if (skip) skip.hidden = true;
  }
  function startReveal(options) {
    options = options || {};
    var sc = state.capsule;
    if (!sc) return;
    var c = sc.data;
    var body = $('#cwBody');
    if (!body) return;
    cancelReveal();
    var seq = state.revealSeq;
    var items = buildDialogueItems(c);
    sc.items = items;
    var skipBtn = $('#cwSkipBtn');
    body.removeAttribute('data-reveal');
    body.innerHTML = '';
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var instant = !!options.instant || reduce;
    if (instant) {
      body.innerHTML = items.map(function (it) { return dialogueItemHtml(it, c); }).join('');
      afterRevealInstantly();
      body.scrollTop = body.scrollHeight;
      return;
    }
    if (skipBtn) skipBtn.hidden = false;

    (function step(i) {
      if (seq !== state.revealSeq) return;
      if (i >= items.length) {
        afterRevealInstantly();
        return;
      }
      var it = items[i];
      var nextDelay = 220;
      var run = function () {
        if (seq !== state.revealSeq) return;
        body.insertAdjacentHTML('beforeend', dialogueItemHtml(it, c));
        body.scrollTop = body.scrollHeight;
        if (it.type === 'letter') nextDelay = 430;
        else if (it.type === 'postcard') nextDelay = 600;
        else if (it.type === 'stamp') nextDelay = 460;
        else if (it.type === 'bot') nextDelay = 310;
        else nextDelay = 180;
        state.revealTimer = setTimeout(function () { step(i + 1); }, nextDelay);
      };
      if (it.type === 'bot') {
        body.insertAdjacentHTML('beforeend', '<div class="typing-row typing-row--capsule" id="cwTyping"><span class="msg-avatar">印</span><div class="typing-bubble"><span class="typing-dots"><i></i><i></i><i></i></span></div></div>');
        body.scrollTop = body.scrollHeight;
        state.revealTimer = setTimeout(function () {
          var t = $('#cwTyping');
          if (t) t.remove();
          run();
        }, 330);
      } else {
        run();
      }
    })(0);
  }
  function skipReveal() {
    var sc = state.capsule;
    if (!sc) return;
    cancelReveal();
    var body = $('#cwBody');
    if (!body) return;
    var items = sc.items || buildDialogueItems(sc.data);
    body.innerHTML = items.map(function (it) { return dialogueItemHtml(it, sc.data); }).join('');
    afterRevealInstantly();
    body.scrollTop = body.scrollHeight;
  }
  function handleCapsuleClick(e) {
    var homeBtn = e.target.closest('[data-cap-act="home"]');
    if (homeBtn) { goHome(true); return; }
    var sc = state.capsule;
    if (!sc) return;
    var reactionBtn = e.target.closest('[data-reaction]');
    if (reactionBtn) { handleReaction(reactionBtn); return; }
    var postcardBtn = e.target.closest('[data-open-postcard]');
    if (postcardBtn) { openLightbox(); return; }
    var actBtn = e.target.closest('[data-cap-act]');
    if (!actBtn) return;
    var act = actBtn.getAttribute('data-cap-act');
    if (act === 'replay') { startReveal({ instant: false }); }
    else if (act === 'download') { downloadCapsulePostcard(); }
    else if (act === 'copy') { copyCapsuleText(); }
    else if (act === 'nfc') { openNfcModal(); }
    else if (act === 'edit') { openEditModal(); }
    else if (act === 'write') { startFreshBuilder(); }
  }
  function handleReaction(btn) {
    var sc = state.capsule;
    if (!sc) return;
    var key = btn.getAttribute('data-reaction');
    if (!key || btn.dataset.busy === '1') return;
    btn.dataset.busy = '1';
    API.react(sc.data.id, sc.pageToken, key).then(function (res) {
      sc.data.reactions = res.reactions;
      $$('#cwReactions [data-reaction]').forEach(function (chip) {
        var k = chip.getAttribute('data-reaction');
        var b = chip.querySelector('b');
        if (b) b.textContent = String((res.reactions && res.reactions[k]) || 0);
      });
      btn.classList.remove('is-pop');
      void btn.offsetWidth;
      btn.classList.add('is-pop');
    }).catch(function (err) {
      toast(err.message || '回应没有保存成功，请再试一次。');
    }).finally(function () { delete btn.dataset.busy; });
  }
  function handleReplySubmit(e) {
    e.preventDefault();
    var sc = state.capsule;
    if (!sc || sc.data.role !== 'owner' || !sc.ownerToken) return;
    var input = $('#replyInput');
    var text = C.normalizeAnswer(input.value);
    if (!text) return;
    var btn = $('#replySend');
    btn.disabled = true;
    API.reply(sc.data.id, sc.ownerToken, text).then(function (res) {
      var reply = res.reply;
      sc.data.replies = sc.data.replies || [];
      var wasEmpty = sc.data.replies.length === 0;
      sc.data.replies.push(reply);
      if (!sc.items) sc.items = buildDialogueItems(sc.data);
      if (wasEmpty) sc.items.push({ type: 'divider', text: '后来，读信的你写下' });
      sc.items.push({ type: 'reply', reply: reply });
      var body = $('#cwBody');
      if (body) {
        if (wasEmpty) body.insertAdjacentHTML('beforeend', dialogueItemHtml({ type: 'divider', text: '后来，读信的你写下' }, sc.data));
        body.insertAdjacentHTML('beforeend', dialogueItemHtml({ type: 'reply', reply: reply }, sc.data));
        body.scrollTop = body.scrollHeight;
      }
      input.value = '';
      input.blur();
      toast('回信已存进这枚胶囊。');
    }).catch(function (err) {
      toast(err.message || '回信没有保存成功，请再试一次。');
      btn.disabled = !C.normalizeAnswer(input.value);
    });
  }
  function copyCapsuleText() {
    var sc = state.capsule;
    if (!sc) return;
    var text = C.buildShareText(sc.data);
    copyText(text).then(function () { toast('全文已复制，可以粘贴到任何你想放的地方。'); });
  }
  function downloadCapsulePostcard() {
    var sc = state.capsule;
    if (!sc) return;
    var c = sc.data;
    Art.downloadPostcard(c.image, postcardMeta(c, c.serial), '时间胶囊-' + filenameSafe(c.title) + '.png').then(function () {
      toast('明信片已开始下载（1080 × 1350）。');
    }).catch(function (err) {
      toast((err && err.message) || '图片导出失败，请换一个浏览器再试。');
    });
  }
  function openLightbox() {
    var sc = state.capsule;
    if (!sc) return;
    var c = sc.data;
    $('#lightboxArt').innerHTML = Art.renderPostcard(c.image, postcardMeta(c, c.serial));
    $('#lightboxTitle').textContent = '「' + c.title + '」· ' + C.sceneInfo(c.image.scene).name;
    openModal('lightboxModal');
  }

  /* ============================================================
   * NFC 写入面板
   * ============================================================ */
  function nfcUrlFor(target) {
    var sc = state.capsule;
    if (!sc) return '';
    var c = sc.data;
    var path = target === 'public' && c.publicUrl ? c.publicUrl : c.privateUrl;
    return shareUrl(path);
  }
  function makeQr(url) {
    if (typeof window.qrcode !== 'function') return null;
    try {
      var qr = window.qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      return qr.createDataURL(6, 2);
    } catch (_e) { return null; }
  }
  function openNfcModal() {
    var sc = state.capsule;
    if (!sc || sc.data.role !== 'owner') return;
    state.nfc.supported = typeof window.NDEFReader !== 'undefined';
    state.nfc.target = 'private';
    state.nfc.flash = null;
    renderNfc();
    openModal('nfcModal');
  }
  function renderNfc() {
    var sc = state.capsule;
    if (!sc) return;
    var c = sc.data;
    var target = state.nfc.target;
    if (target === 'public' && !c.isPublic) state.nfc.target = target = 'private';
    var opts = [
      { id: 'private', icon: 'lock', title: '专属只读卡', small: '默认 · 只有拿到卡或链接的人能读', disabled: false },
      { id: 'public', icon: 'globe', title: '公开卡', small: c.isPublic ? '任何人可读 · 你已同意公开' : '未同意公开，暂不可用', disabled: !c.isPublic }
    ];
    $('#nfcTarget').innerHTML = opts.map(function (o) {
      var on = o.id === target;
      return '<label class="nfc-target-opt' + (on ? ' is-selected' : '') + (o.disabled ? ' is-disabled' : '') + '">' +
        '<input type="radio" name="nfcTarget" value="' + o.id + '"' + (on ? ' checked' : '') + (o.disabled ? ' disabled' : '') + '>' +
        '<strong>' + ico(o.icon) + esc(o.title) + '</strong><small>' + esc(o.small) + '</small></label>';
    }).join('');

    var url = nfcUrlFor(target);
    $('#nfcUrl').textContent = url;
    $('#nfcTargetDesc').textContent = target === 'public'
      ? '公开链接：任何拿到这张卡或链接的人都能查看。'
      : '专属只读链接：不会公开，也不能编辑；任何拿到卡片或链接的人都能阅读。';

    var qr = makeQr(url);
    if (qr) {
      $('#nfcQr').innerHTML = '<img src="' + qr + '" alt="胶囊只读链接二维码">';
      var dl = $('#nfcQrDownload');
      dl.href = qr;
      dl.hidden = false;
    } else {
      $('#nfcQr').innerHTML = '';
      $('#nfcQrDownload').hidden = true;
    }

    var writeBtn = $('#nfcWriteBtn');
    writeBtn.disabled = !state.nfc.supported;
    $('#nfcWriteLabel').textContent = state.nfc.supported
      ? (target === 'public' ? '写入 NFC 公开卡' : '写入 NFC 专属卡')
      : '当前设备不支持直接写卡';
    $('#nfcSupport').innerHTML = state.nfc.supported
      ? ico('nfc') + ' 已检测到 Web NFC：把空白 NFC 卡贴到手机背面，点上方按钮即可写入。'
      : ico('shield') + ' 直接写卡需要支持 NFC 的安卓手机 Chrome（HTTPS 或 localhost）。电脑上可以复制链接或保存二维码，到手机上写入。';
    $('#nfcTip').textContent = target === 'public'
      ? '公开卡写入的是公开链接，任何人可读；你可以在「编辑与隐私」里随时撤回公开，撤回后这张卡立即失效。'
      : '专属卡写入的是只读链接，不包含管理钥匙。请像保管钥匙一样保管这张卡：谁拿到卡，谁就能读到这封信。';

    var statusEl = $('#nfcStatus');
    if (state.nfc.flash) {
      statusEl.innerHTML = ico(state.nfc.flash.ok ? 'check' : 'shield') + '<span>' + esc(state.nfc.flash.text) + '</span>';
      statusEl.classList.toggle('is-error', !state.nfc.flash.ok);
      statusEl.hidden = false;
    } else if (c.nfcWrittenAt) {
      statusEl.innerHTML = ico('check') + '<span>已记录写卡 ' + (c.nfcWriteCount || 1) + ' 次，最近一次：' + esc(formatDateTime(c.nfcWrittenAt)) + '</span>';
      statusEl.classList.remove('is-error');
      statusEl.hidden = false;
    } else {
      statusEl.hidden = true;
    }
  }
  function webNfcWrite() {
    var sc = state.capsule;
    if (!sc || !state.nfc.supported) return;
    var target = state.nfc.target;
    var url = nfcUrlFor(target);
    state.nfc.flash = { ok: true, text: '正在等待 NFC 卡靠近手机背面…' };
    renderNfc();
    $('#nfcWriteBtn').disabled = true;
    try {
      var ndef = new window.NDEFReader();
      ndef.write({ records: [{ recordType: 'url', data: url }] }).then(function () {
        return API.nfc(sc.data.id, sc.ownerToken, { channel: 'webnfc', target: target });
      }).then(function (res) {
        state.capsule.data = res.capsule;
        state.nfc.flash = { ok: true, text: '写入成功！现在用手机碰一下这张卡，就能打开这封只读的信。' };
        renderNfc();
        toast('已写入 NFC 卡。');
      }).catch(function (err) {
        state.nfc.flash = { ok: false, text: '写入没有完成：' + (err && err.message ? err.message : '请确认卡片贴在手机背面后再试一次。') };
        renderNfc();
      });
    } catch (err) {
      state.nfc.flash = { ok: false, text: '写入没有开始：' + (err && err.message ? err.message : '请确认浏览器支持 Web NFC。') };
      renderNfc();
    }
  }
  function manualNfcDone() {
    var sc = state.capsule;
    if (!sc || !sc.ownerToken) return;
    var target = state.nfc.target;
    API.nfc(sc.data.id, sc.ownerToken, { channel: 'manual', target: target }).then(function (res) {
      state.capsule.data = res.capsule;
      state.nfc.flash = { ok: true, text: '已记录：你在其他设备上完成了写卡。这枚胶囊一共被写入 NFC 卡 ' + res.capsule.nfcWriteCount + ' 次。' };
      renderNfc();
      toast('写卡记录已保存。');
    }).catch(function (err) {
      state.nfc.flash = { ok: false, text: err.message || '写卡记录没有保存成功。' };
      renderNfc();
    });
  }

  /* ============================================================
   * 编辑与隐私
   * ============================================================ */
  function openEditModal() {
    var sc = state.capsule;
    if (!sc || sc.data.role !== 'owner') return;
    var c = sc.data;
    state.edit = {
      scene: c.image.scene,
      seed: c.image.seed,
      visibility: c.isPublic ? 'public' : 'private',
      existingPublic: !!c.isPublic,
      leftPublic: false,
      publicConsent: !!c.isPublic
    };
    $('#editTitle').value = c.title;
    $('#editBody').value = c.paragraphs.join('\n\n');
    renderSceneOptions($('#editSceneGrid'), c.image.scene, c.image.seed, 'editScenePick');
    $$('#editVisibilityGrid .visibility-card').forEach(function (card) {
      var on = card.getAttribute('data-vis') === state.edit.visibility;
      card.classList.toggle('is-selected', on);
      var input = card.querySelector('input');
      if (input) input.checked = on;
    });
    $('#editConfirm').checked = false;
    $('#editError').hidden = true;
    updateEditUI();
    openModal('editModal');
  }
  function updateEditUI() {
    var ed = state.edit;
    if (!ed) return;
    $$('#editVisibilityGrid .visibility-card').forEach(function (card) {
      var on = card.getAttribute('data-vis') === ed.visibility;
      card.classList.toggle('is-selected', on);
      var input = card.querySelector('input');
      if (input) input.checked = on;
    });
    var isPublic = ed.visibility === 'public';
    $('#editPublicConsentWrap').hidden = !isPublic;
    $('#editPublicConsent').checked = !!ed.publicConsent;
    var canSave = $('#editConfirm').checked && (!isPublic || ed.publicConsent);
    $('#editSaveBtn').disabled = !canSave;
  }
  function submitEdit(e) {
    e.preventDefault();
    var sc = state.capsule;
    var ed = state.edit;
    if (!sc || !ed || !sc.ownerToken) return;
    var errEl = $('#editError');
    errEl.hidden = true;
    if (!$('#editConfirm').checked) return;
    var title = C.normalizeAnswer($('#editTitle').value);
    var paragraphs = C.splitParagraphs($('#editBody').value);
    var checked = C.validateLetter({ title: title, paragraphs: paragraphs });
    if (!checked.ok) {
      errEl.textContent = checked.errors[0];
      errEl.hidden = false;
      return;
    }
    var isPublic = ed.visibility === 'public';
    var payload = {
      title: title,
      paragraphs: paragraphs,
      image: { scene: ed.scene, seed: ed.seed },
      visibility: ed.visibility,
      publicConsent: isPublic ? !!ed.publicConsent : false,
      confirmed: true
    };
    var btn = $('#editSaveBtn');
    var oldHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>正在保存…</span>';
    API.patch(sc.data.id, sc.ownerToken, payload).then(function (res) {
      var updated = res.capsule;
      sc.data = updated;
      upsertRecord(sc.ownerToken, recordFromCapsule(sc.ownerToken, updated));
      var privateTok = tokenFromUrl(updated.privateUrl);
      var stillValid = sc.pageToken === privateTok || (updated.isPublic && sc.pageToken === tokenFromUrl(updated.publicUrl));
      if (!stillValid) {
        sc.pageToken = privateTok;
        history.replaceState({}, '', withShare(updated.privateUrl));
      }
      closeModal('editModal');
      renderCapsule({ instant: true });
      toast(updated.isPublic ? '已保存。这枚胶囊现在可以凭公开链接查看。' : '已保存。这枚胶囊仅凭专属链接可见。');
    }).catch(function (err) {
      btn.disabled = false;
      btn.innerHTML = oldHtml;
      errEl.textContent = err.message || '保存没有成功，请再试一次。';
      errEl.hidden = false;
    });
  }

  /* ============================================================
   * 我的胶囊（抽屉）
   * ============================================================ */
  function renderMineEmpty() {
    $('#mineList').innerHTML = '<div class="mine-empty"><strong>还没有封存过信</strong>写下的第一封，会出现在这里。<br><button class="btn btn-primary btn-sm" type="button" data-mine-write style="margin-top:12px">' + ico('edit') + '去写一封</button></div>';
  }
  function openMineModal() {
    openModal('mineModal');
    refreshMine();
  }
  function refreshMine() {
    var records = loadRecords();
    if (!records.length) { renderMineEmpty(); return; }
    $('#mineList').innerHTML = '<div class="mine-empty">正在取回你的胶囊…</div>';
    API.mine(records.map(function (r) { return r.ownerToken; })).then(function (res) {
      var items = res.capsules || [];
      // 用服务端返回的专属令牌回填本机记录（标题、公开令牌等）
      var byPrivate = {};
      items.forEach(function (it) { byPrivate[tokenFromUrl(it.privateUrl)] = it; });
      var changed = false;
      records.forEach(function (r) {
        var it = byPrivate[r.privateToken];
        if (it) {
          if (r.id !== it.id || r.title !== it.title || (r.publicToken || null) !== (it.publicToken || null)) { changed = true; r.id = it.id; r.title = it.title; r.publicToken = it.publicToken || null; r.createdAt = it.createdAt; }
        }
      });
      if (changed) saveRecords(records);
      if (!items.length) { renderMineEmpty(); return; }
      state.mine = { items: items };
      $('#mineList').innerHTML = items.map(function (it, idx) {
        return '<article class="mine-item" data-mine-idx="' + idx + '" role="button" tabindex="0" aria-label="打开胶囊：' + esc(it.title) + '">' +
          '<div class="mine-item-head"><h3 class="mine-item-title">' + esc(it.title) + '</h3>' +
          '<span class="badge badge--' + (it.isPublic ? 'public' : 'private') + '">' + ico(it.isPublic ? 'globe' : 'lock') + (it.isPublic ? '已公开' : '仅本人可见') + '</span></div>' +
          '<p class="mine-item-excerpt">' + esc(it.excerpt) + '</p>' +
          '<div class="mine-item-meta"><span>' + esc(dot(it.createdDate)) + ' 封存</span><span>' + (it.viewCount || 0) + ' 次打开</span>' + (it.nfcWriteCount ? '<span>NFC × ' + it.nfcWriteCount + '</span>' : '') + '</div>' +
          '<button class="mine-item-del" type="button" data-mine-del="' + idx + '" title="只从本机列表移除，不会删除云端胶囊">仅从列表移除</button>' +
          '</article>';
      }).join('');
    }).catch(function (err) {
      $('#mineList').innerHTML = '<div class="mine-empty"><strong>暂时取不回列表</strong>' + esc(err.message || '请稍后再试。') + '<br><button class="text-btn" type="button" data-mine-retry style="margin-top:10px">再试一次</button></div>';
    });
  }
  function handleMineClick(e) {
    var retry = e.target.closest('[data-mine-retry]');
    if (retry) { refreshMine(); return; }
    if (e.target.closest('[data-mine-write]')) { startFreshBuilder(); return; }
    var del = e.target.closest('[data-mine-del]');
    if (del) {
      e.stopPropagation();
      var idx = Number(del.getAttribute('data-mine-del'));
      var item = state.mine && state.mine.items ? state.mine.items[idx] : null;
      if (!item) return;
      var privateTok = tokenFromUrl(item.privateUrl);
      var arr = loadRecords().filter(function (r) { return r.privateToken !== privateTok; });
      saveRecords(arr);
      refreshMine();
      toast('已从本机列表移除，云端胶囊不受影响。');
      return;
    }
    var card = e.target.closest('[data-mine-idx]');
    if (card) {
      var i = Number(card.getAttribute('data-mine-idx'));
      var it = state.mine && state.mine.items ? state.mine.items[i] : null;
      if (!it) return;
      closeModal('mineModal');
      navigate(it.privateUrl);
    }
  }
  function handleMineKey(e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var card = e.target.closest('[data-mine-idx]');
    if (!card || e.target.closest('[data-mine-del]')) return;
    e.preventDefault();
    card.click();
  }
  function backupMine() {
    var records = loadRecords();
    if (!records.length) { toast('还没有可备份的胶囊。'); return; }
    var payload = { app: 'mark-time-capsule', version: 1, exportedAt: new Date().toISOString(), note: '此文件包含管理钥匙，请只存放在你信任的设备上。', records: records };
    downloadBlob(JSON.stringify(payload, null, 2), 'mark-capsules-backup-' + C.todayString() + '.json', 'application/json');
    toast('管理备份已导出，请妥善保管。');
  }
  function importMine(file) {
    if (!file) return;
    file.text().then(function (text) {
      var data = JSON.parse(text);
      var incoming = Array.isArray(data) ? data : (data && Array.isArray(data.records) ? data.records : []);
      var valid = incoming.filter(function (r) { return r && typeof r.ownerToken === 'string' && r.ownerToken.length >= 16; });
      if (!valid.length) { toast('这个文件里没有可导入的胶囊记录。'); return; }
      var arr = loadRecords();
      valid.forEach(function (r) {
        if (!arr.some(function (x) { return x.ownerToken === r.ownerToken; })) arr.push({
          ownerToken: r.ownerToken, privateToken: r.privateToken || null, publicToken: r.publicToken || null,
          id: r.id || null, title: r.title || '', createdAt: r.createdAt || null, savedAt: Date.now()
        });
      });
      saveRecords(arr);
      refreshMine();
      toast('已导入 ' + valid.length + ' 条记录。');
    }).catch(function () {
      toast('导入失败：请选择由本工具导出的备份文件。');
    });
  }

  /* ============================================================
   * 事件绑定与启动
   * ============================================================ */
  function bindGlobal() {
    window.addEventListener('scroll', function () {
      document.body.setAttribute('data-scrolled', window.scrollY > 8 ? 'true' : 'false');
    }, { passive: true });
    window.addEventListener('popstate', function () { route(); });
    document.addEventListener('click', function (e) {
      var a = e.target.closest('a[href^="/c/"]');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank') return;
      e.preventDefault();
      navigate(a.getAttribute('href'));
    });
    $('#brandLink').addEventListener('click', function (e) {
      e.preventDefault();
      goHome(true);
    });
    $('#themeToggle').addEventListener('click', toggleTheme);
    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      var onScheme = function (ev) {
        var saved = null;
        try { saved = localStorage.getItem(LS_THEME); } catch (_e) { /* ignore */ }
        if (!saved) applyTheme(ev.matches ? 'dark' : 'light', false);
      };
      if (mq.addEventListener) mq.addEventListener('change', onScheme);
    }
  }
  function bindHome() {
    $('#startBtn').addEventListener('click', handleWriteIntent);
    $('#navWrite').addEventListener('click', handleWriteIntent);
    $('#navMine').addEventListener('click', openMineModal);
    $('#navHow').addEventListener('click', function () {
      if (state.view !== 'home') {
        goHome(true);
        setTimeout(function () {
          var el = $('#how');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
      } else {
        var how = $('#how');
        if (how) how.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }
  function bindChat() {
    $('#builderExit').addEventListener('click', exitBuilder);
    $('#chatBody').addEventListener('click', handleChatBodyClick);
    $('#chatSend').addEventListener('click', sendChatAnswer);
    $('#skipBtn').addEventListener('click', skipChatQuestion);
    var input = $('#chatInput');
    input.addEventListener('input', function () {
      autoGrowChat();
      updateCharCount();
      $('#chatSend').disabled = !C.normalizeAnswer(input.value);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        sendChatAnswer();
      }
    });
    $('#starterRow').addEventListener('click', function (e) {
      var chip = e.target.closest('[data-starter]');
      if (!chip) return;
      var text = chip.getAttribute('data-starter') || '';
      input.value = text;
      autoGrowChat();
      updateCharCount();
      $('#chatSend').disabled = !C.normalizeAnswer(input.value);
      try { input.focus({ preventScroll: true }); input.setSelectionRange(text.length, text.length); } catch (_e) { /* ignore */ }
    });
  }
  function bindEditor() {
    $('#editorTitle').addEventListener('input', updateEditorLive);
    $('#letterBody').addEventListener('input', updateEditorLive);
    $('#editorNext').addEventListener('click', editorNext);
    $('#editorBackChat').addEventListener('click', editorBackToChat);
    $('#backToEditor').addEventListener('click', backToEditor);
  }
  function bindSeal() {
    $('#sceneGrid').addEventListener('change', function (e) {
      var input = e.target.closest('input[name="scenePick"]');
      if (!input || !state.builder) return;
      state.builder.image.scene = input.value;
      syncSceneSelection($('#sceneGrid'), input.value);
      updatePostcardPreview();
    });
    $('#shuffleScene').addEventListener('click', shuffleScene);
    $('#visibilityGrid').addEventListener('change', function (e) {
      var input = e.target.closest('input[name="visibility"]');
      if (!input || !state.builder) return;
      state.builder.visibility = input.value === 'public' ? 'public' : 'private';
      if (state.builder.visibility === 'private') state.builder.publicConsent = false;
      updateSealUI();
    });
    $('#publicConsent').addEventListener('change', function (e) {
      if (!state.builder) return;
      state.builder.publicConsent = e.target.checked;
      updateSealUI();
    });
    $('#confirmTruth').addEventListener('change', function (e) {
      if (!state.builder) return;
      state.builder.confirmTruth = e.target.checked;
      updateSealUI();
    });
    $('#sealBtn').addEventListener('click', openSealModal);
    $('#sealConfirmBtn').addEventListener('click', submitSeal);
  }
  function bindCapsule() {
    $('#capsuleView').addEventListener('click', handleCapsuleClick);
    // cwSkipBtn 在每次渲染时重建，用容器委托。
    $('#capsuleView').addEventListener('click', function (e) {
      if (e.target.closest('#cwSkipBtn')) skipReveal();
    });
    $('#lightboxDownload').addEventListener('click', downloadCapsulePostcard);
  }
  function bindNfc() {
    $('#nfcTarget').addEventListener('change', function (e) {
      var input = e.target.closest('input[name="nfcTarget"]');
      if (!input || input.disabled) return;
      state.nfc.target = input.value === 'public' ? 'public' : 'private';
      state.nfc.flash = null;
      renderNfc();
    });
    $('#nfcWriteBtn').addEventListener('click', webNfcWrite);
    $('#nfcCopyBtn').addEventListener('click', function () {
      var url = nfcUrlFor(state.nfc.target);
      copyText(url).then(function () { toast('链接已复制，去手机上打开或写入 NFC 卡吧。'); });
    });
    $('#nfcManualBtn').addEventListener('click', manualNfcDone);
  }
  function bindEdit() {
    $('#editSceneGrid').addEventListener('change', function (e) {
      var input = e.target.closest('input[name="editScenePick"]');
      if (!input || !state.edit) return;
      state.edit.scene = input.value;
      syncSceneSelection($('#editSceneGrid'), input.value);
    });
    $('#editVisibilityGrid').addEventListener('change', function (e) {
      var input = e.target.closest('input[name="editVisibility"]');
      if (!input || !state.edit) return;
      var val = input.value === 'public' ? 'public' : 'private';
      if (val === 'private') {
        state.edit.leftPublic = true;
        state.edit.publicConsent = false;
      } else {
        state.edit.publicConsent = !!(state.edit.existingPublic && !state.edit.leftPublic);
      }
      state.edit.visibility = val;
      updateEditUI();
    });
    $('#editPublicConsent').addEventListener('change', function (e) {
      if (!state.edit) return;
      state.edit.publicConsent = e.target.checked;
      updateEditUI();
    });
    $('#editConfirm').addEventListener('change', updateEditUI);
    $('#editForm').addEventListener('submit', submitEdit);
  }
  function bindMine() {
    $('#mineList').addEventListener('click', handleMineClick);
    $('#mineList').addEventListener('keydown', handleMineKey);
    $('#mineBackupBtn').addEventListener('click', backupMine);
    $('#mineImportInput').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      importMine(file);
      e.target.value = '';
    });
  }
  function init() {
    initHomeArt();
    bindGlobal();
    bindHome();
    bindChat();
    bindEditor();
    bindSeal();
    bindCapsule();
    bindModalBasics();
    bindNfc();
    bindEdit();
    bindMine();
    applyTheme(state.theme, false);
    updateMineCount();
    document.body.setAttribute('data-scrolled', window.scrollY > 8 ? 'true' : 'false');
    route();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
