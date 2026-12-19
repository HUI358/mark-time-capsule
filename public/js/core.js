/*!
 * Mark 印 · 时间胶囊 — 共享核心逻辑（浏览器 / Node 通用）
 * 只放纯函数与常量：对话脚本、原话整理、日期、校验、配图参数。
 * 不依赖 DOM，不访问网络。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MarkCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var SESSION_SECONDS = 180; // 3 分钟
  var DEMO_PUBLIC_TOKEN = 'demo_public_2036_mark_ying';
  var SCENE_IDS = ['sea', 'mountain', 'stars', 'city', 'field'];

  var LIMITS = {
    titleMin: 1,
    titleMax: 60,
    paragraphsMin: 1,
    paragraphsMax: 12,
    paragraphMax: 500,
    totalMax: 4000,
    answersMax: 8,
    answerMax: 300,
    replyMax: 280,
    replyMin: 1
  };

  /* 小印的四个问题。题面、提示与「起个头」都指向用户自己的话。 */
  var QUESTIONS = [
    {
      id: 'now',
      step: '01',
      label: '此刻',
      short: '此刻的日子',
      prompt: '先不急着想十年。此刻的你，正过着怎样的日子？',
      sub: '不用总结。写一件最近反复出现的小事，或一种说不上来的状态就好。',
      starters: ['最近的我，一直在', '这阵子最常想的是', '现在的日子，像'],
      placeholder: '用你自己的话说，越具体越好…',
      maxLength: 220
    },
    {
      id: 'keep',
      step: '02',
      label: '守住',
      short: '想守住的东西',
      prompt: '这十年，你最想守住的是什么？',
      sub: '可以是一个人、一个习惯，也可以是心里那点不肯灭的东西。',
      starters: ['我最想守住的，是', '无论过多久，我都希望自己别忘了', '有一样东西，我不想弄丢：'],
      placeholder: '想到什么就写什么…',
      maxLength: 220
    },
    {
      id: 'hope',
      step: '03',
      label: '盼望',
      short: '正在熬的事',
      prompt: '你正在为什么事咬牙坚持？或者，此刻最大的盼望是什么？',
      sub: '不必宏大。一件正在熬的事、一个很小的盼头，都算。',
      starters: ['现在的我，正在为', '我在等', '说真的，我很盼着'],
      placeholder: '此刻心里最先冒出来的那句话…',
      maxLength: 220
    },
    {
      id: 'word',
      step: '04',
      label: '一句话',
      short: '最想留的一句话',
      prompt: '如果十年后的你，只能记住今天的一句话，你希望是哪一句？',
      sub: '可以是一句叮嘱、一个提问，或只有你们才懂的约定。这句话也会成为信的标题。',
      starters: ['别怕，', '记得，', '十年后的你，', '答应我，'],
      placeholder: '写下最想让 TA 记住的那一句…',
      maxLength: 120
    }
  ];

  var EXTRA_QUESTION = {
    id: 'extra',
    step: '+',
    label: '再补一句',
    prompt: '好。那就在信的最后，再加一句想一起装进去的话。',
    sub: '一句就够。不想补了，也可以直接整理成信。',
    starters: ['还有，', '对了，', '最后想说的是，'],
    placeholder: '最后再加一句…',
    maxLength: 220
  };

  var ACKS = [
    '嗯，我记下了。',
    '这句很好，我原样留着。',
    '我在听，你接着说。',
    '收到了，这就是你的话。'
  ];

  var SCENES = [
    { id: 'sea', name: '潮汐日出', en: 'TIDE', tagline: '把话交给海，潮水会替你记得。' },
    { id: 'mountain', name: '山谷回声', en: 'VALLEY', tagline: '你喊出去的话，山谷会替你存着。' },
    { id: 'stars', name: '夜航星图', en: 'STARS', tagline: '循着一点光，慢慢也能走到天亮。' },
    { id: 'city', name: '万家灯火', en: 'CITY', tagline: '总有一盏灯，是留给你的。' },
    { id: 'field', name: '旷野远方', en: 'FIELD', tagline: '路还长，别急着一次看完。' }
  ];

  var REACTIONS = [
    { key: 'received', label: '我收到了', icon: 'check' },
    { key: 'hug', label: '抱抱那时的我', icon: 'heart' },
    { key: 'keep', label: '慢慢来，不着急', icon: 'spark' }
  ];

  var SAMPLE = {
    answers: [
      '最近总在深夜改方案，嘴上说没事，心里其实有点慌，但第二天还是会照常起床。',
      '我想守住那点不肯敷衍的心气，还有周末陪家人吃一顿不赶时间的饭。',
      '正在把一个小想法一点点做出来，盼着它哪天能自己站稳。',
      '别怕，慢慢来。你当年没有白熬的夜。'
    ],
    scene: 'sea',
    date: '2026-12-19'
  };

  /* ---------- 文本与日期工具 ---------- */

  function normalizeAnswer(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function codePoints(text) {
    return Array.from(String(text || ''));
  }

  function charLength(text) {
    return codePoints(text).length;
  }

  function charLengthNoSpace(text) {
    return codePoints(String(text || '').replace(/\s+/g, '')).length;
  }

  function truncate(text, max, ellipsis) {
    var chars = codePoints(text);
    if (chars.length <= max) return text;
    return chars.slice(0, max).join('') + (ellipsis === undefined ? '…' : ellipsis);
  }

  function ensureEndPunctuation(text) {
    var t = normalizeAnswer(text).replace(/[，,、；;：:]+$/, '');
    if (!t) return '';
    if (/[\u3002\uff01\uff1f.!?\u2026~～”’」』】）)]$/.test(t)) return t;
    return t + '。';
  }

  function isLeapYear(y) {
    return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  }

  function isValidDateString(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    var parts = value.split('-').map(Number);
    var y = parts[0], m = parts[1], d = parts[2];
    if (y < 2000 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return d <= last;
  }

  function todayString(date) {
    var d = date instanceof Date ? date : new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function addYearsToDate(dateStr, years) {
    var parts = String(dateStr).split('-').map(Number);
    var y = parts[0] + Number(years || 0);
    var m = parts[1];
    var d = parts[2];
    var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return y + '-' + String(m).padStart(2, '0') + '-' + String(Math.min(d, last)).padStart(2, '0');
  }

  function formatChineseDate(dateStr) {
    if (!isValidDateString(dateStr)) return String(dateStr || '');
    var p = dateStr.split('-').map(Number);
    return p[0] + ' 年 ' + p[1] + ' 月 ' + p[2] + ' 日';
  }

  function formatDotDate(dateStr) {
    if (!isValidDateString(dateStr)) return String(dateStr || '');
    return dateStr.replace(/-/g, '.');
  }

  function daysBetween(fromStr, toStr) {
    var a = Date.parse(fromStr + 'T00:00:00Z');
    var b = Date.parse(toStr + 'T00:00:00Z');
    if (isNaN(a) || isNaN(b)) return 0;
    return Math.max(0, Math.round((b - a) / 86400000));
  }

  function formatTimer(totalSeconds) {
    var s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }

  /* ---------- 原话整理 ---------- */

  function deriveTitle(wordAnswer, openYear) {
    var fallback = '写给 ' + (openYear || '十年后') + ' 年的自己';
    var t = normalizeAnswer(wordAnswer);
    if (!t) return fallback;
    t = t.replace(/^[\s“”"'‘’「」『』《》【】]+/, '').replace(/[\s“”"'‘’「」『』《》【】]+$/, '');
    // 如果是一整段，只取第一句作标题；问句/感叹句保留原标点。
    var firstCut = t.split('。');
    if (firstCut[0] && normalizeAnswer(firstCut[0])) t = normalizeAnswer(firstCut[0]);
    t = t.replace(/[，,、；;：:\s]+$/, '');
    if (!t) return fallback;
    if (charLength(t) > 24) t = truncate(t, 23);
    return t;
  }

  function composeLetter(answersInput, options) {
    options = options || {};
    var date = isValidDateString(options.date) ? options.date : todayString();
    var openDate = addYearsToDate(date, 10);
    var openYear = openDate.slice(0, 4);
    var currentYear = date.slice(0, 4);

    var list = [];
    if (Array.isArray(answersInput)) {
      list = answersInput.map(normalizeAnswer);
    } else if (answersInput && typeof answersInput === 'object') {
      list = QUESTIONS.map(function (q) { return normalizeAnswer(answersInput[q.id]); });
      var extras = Array.isArray(answersInput.extra) ? answersInput.extra : (answersInput.extra ? [answersInput.extra] : []);
      extras.forEach(function (x) { list.push(normalizeAnswer(x)); });
    }

    var baseAnswers = list.slice(0, QUESTIONS.length);
    while (baseAnswers.length < QUESTIONS.length) baseAnswers.push('');
    var extraAnswers = list.slice(QUESTIONS.length).map(normalizeAnswer).filter(Boolean).slice(0, LIMITS.answersMax - QUESTIONS.length);

    var paragraphs = [];
    baseAnswers.forEach(function (a) {
      if (a) paragraphs.push(ensureEndPunctuation(a));
    });
    extraAnswers.forEach(function (a) {
      paragraphs.push(ensureEndPunctuation(a));
    });

    if (!paragraphs.length) return null;

    var sourceAnswers = [];
    QUESTIONS.forEach(function (q, i) {
      sourceAnswers.push({
        id: q.id,
        label: q.label,
        step: q.step,
        question: q.prompt,
        text: baseAnswers[i]
      });
    });
    extraAnswers.forEach(function (text, i) {
      sourceAnswers.push({
        id: 'extra-' + i,
        label: '补一句',
        step: '+',
        question: EXTRA_QUESTION.prompt,
        text: text
      });
    });

    var verbatimCount = paragraphs.length;
    var title = deriveTitle(baseAnswers[3], openYear);
    var salutation = '致 ' + openYear + ' 年的我：';
    var signature = currentYear + ' 年的你';
    var dateLabel = formatChineseDate(date);

    return {
      title: title,
      salutation: salutation,
      paragraphs: paragraphs,
      signature: signature,
      date: date,
      dateLabel: dateLabel,
      openDate: openDate,
      openYear: openYear,
      currentYear: currentYear,
      sourceAnswers: sourceAnswers,
      verbatimCount: verbatimCount,
      totalChars: paragraphs.reduce(function (n, p) { return n + charLengthNoSpace(p); }, 0)
    };
  }

  function splitParagraphs(text) {
    return String(text || '')
      .replace(/\r\n?/g, '\n')
      .split(/\n+/)
      .map(normalizeAnswer)
      .filter(Boolean);
  }

  function validateLetter(input) {
    var errors = [];
    input = input || {};
    var title = normalizeAnswer(input.title);
    if (charLength(title) < LIMITS.titleMin) errors.push('给这封信起个标题吧。');
    if (charLength(title) > LIMITS.titleMax) errors.push('标题请控制在 ' + LIMITS.titleMax + ' 字以内。');
    if (!Array.isArray(input.paragraphs) || input.paragraphs.length < LIMITS.paragraphsMin) {
      errors.push('信的内容不能为空。');
    } else {
      if (input.paragraphs.length > LIMITS.paragraphsMax) errors.push('正文最多 ' + LIMITS.paragraphsMax + ' 段。');
      var total = 0;
      input.paragraphs.forEach(function (p, i) {
        var t = normalizeAnswer(p);
        if (!t) errors.push('第 ' + (i + 1) + ' 段是空的。');
        if (charLength(t) > LIMITS.paragraphMax) errors.push('第 ' + (i + 1) + ' 段超过了 ' + LIMITS.paragraphMax + ' 字。');
        total += charLength(t);
      });
      if (total > LIMITS.totalMax) errors.push('全文请控制在 ' + LIMITS.totalMax + ' 字以内。');
      if (total > 0 && total < 6) errors.push('再多写一点点吧，至少留下 6 个字。');
    }
    return { ok: errors.length === 0, errors: errors };
  }

  function buildShareText(capsule) {
    if (!capsule) return '';
    var lines = [];
    if (capsule.salutation) lines.push(capsule.salutation);
    lines.push('');
    (capsule.paragraphs || []).forEach(function (p, i, arr) {
      lines.push(p);
      if (i < arr.length - 1) lines.push('');
    });
    lines.push('');
    var sig = '—— ' + (capsule.signature || '');
    if (capsule.date) sig += ' · ' + formatChineseDate(capsule.date);
    lines.push(sig);
    return lines.join('\n');
  }

  function buildExcerpt(paragraphs, max) {
    var joined = (paragraphs || []).join(' ');
    return truncate(joined, max || 46);
  }

  /* ---------- 分享链接：给站内路径附加访问分享码 ----------
   * 公网托管平台要求首次访问带 ?sharecode=…；从站内复制出去的链接（胶囊页、NFC 地址）
   * 都带上它，另一台电脑 / 手机才能直接打开。没有分享码时原样返回。 */
  function withShareCode(path, code) {
    if (!path) return '';
    if (!code) return String(path);
    var s = String(path);
    var hashAt = s.indexOf('#');
    var hash = hashAt >= 0 ? s.slice(hashAt) : '';
    var base = hashAt >= 0 ? s.slice(0, hashAt) : s;
    if (/[?&]sharecode=/.test(base)) return s;
    return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'sharecode=' + encodeURIComponent(code) + hash;
  }

  /* ---------- 配图参数 ---------- */

  function normalizeSceneId(scene) {
    return SCENE_IDS.indexOf(scene) >= 0 ? scene : 'sea';
  }

  function normalizeSeed(seed) {
    var n = Math.floor(Number(seed));
    if (!isFinite(n)) n = 1;
    n = ((n % 9000) + 9000) % 9000;
    return n + 1;
  }

  function normalizeImageSpec(input) {
    input = input || {};
    return { scene: normalizeSceneId(input.scene), seed: normalizeSeed(input.seed) };
  }

  function nextScene(scene) {
    var i = SCENE_IDS.indexOf(normalizeSceneId(scene));
    return SCENE_IDS[(i + 1) % SCENE_IDS.length];
  }

  function sceneInfo(scene) {
    var id = normalizeSceneId(scene);
    for (var i = 0; i < SCENES.length; i++) if (SCENES[i].id === id) return SCENES[i];
    return SCENES[0];
  }

  function hashText(text) {
    var h = 2166136261;
    var s = String(text || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function seedFromText(text) {
    return (hashText(text) % 9000) + 1;
  }

  function progressOf(answers) {
    var list = answers || [];
    var done = 0;
    for (var i = 0; i < QUESTIONS.length; i++) if (normalizeAnswer(list[i])) done++;
    return { done: done, total: QUESTIONS.length, percent: Math.round((done / QUESTIONS.length) * 100) };
  }

  return {
    VERSION: VERSION,
    SESSION_SECONDS: SESSION_SECONDS,
    DEMO_PUBLIC_TOKEN: DEMO_PUBLIC_TOKEN,
    SCENE_IDS: SCENE_IDS,
    LIMITS: LIMITS,
    QUESTIONS: QUESTIONS,
    EXTRA_QUESTION: EXTRA_QUESTION,
    ACKS: ACKS,
    SCENES: SCENES,
    REACTIONS: REACTIONS,
    SAMPLE: SAMPLE,
    normalizeAnswer: normalizeAnswer,
    charLength: charLength,
    charLengthNoSpace: charLengthNoSpace,
    truncate: truncate,
    ensureEndPunctuation: ensureEndPunctuation,
    isValidDateString: isValidDateString,
    todayString: todayString,
    addYearsToDate: addYearsToDate,
    formatChineseDate: formatChineseDate,
    formatDotDate: formatDotDate,
    daysBetween: daysBetween,
    formatTimer: formatTimer,
    deriveTitle: deriveTitle,
    composeLetter: composeLetter,
    splitParagraphs: splitParagraphs,
    validateLetter: validateLetter,
    buildShareText: buildShareText,
    buildExcerpt: buildExcerpt,
    withShareCode: withShareCode,
    normalizeSceneId: normalizeSceneId,
    normalizeSeed: normalizeSeed,
    normalizeImageSpec: normalizeImageSpec,
    nextScene: nextScene,
    sceneInfo: sceneInfo,
    hashText: hashText,
    seedFromText: seedFromText,
    progressOf: progressOf
  };
});
