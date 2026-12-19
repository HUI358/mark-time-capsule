/**
 * 共享核心逻辑测试（public/js/core.js）
 * 运行：npm test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const core = require('../public/js/core.js');

test('常量：3 分钟会话、5 种配图意象、3 种回应', () => {
  assert.equal(core.SESSION_SECONDS, 180);
  assert.deepEqual(core.SCENE_IDS, ['sea', 'mountain', 'stars', 'city', 'field']);
  assert.equal(core.QUESTIONS.length, 4);
  assert.deepEqual(core.REACTIONS.map((r) => r.key), ['received', 'hug', 'keep']);
  assert.equal(core.DEMO_PUBLIC_TOKEN, 'demo_public_2036_mark_ying');
});

test('normalizeAnswer / charLength：折叠空白、按码点计数', () => {
  assert.equal(core.normalizeAnswer('  你好   世界 \n 呀 '), '你好 世界 呀');
  assert.equal(core.normalizeAnswer(null), '');
  assert.equal(core.charLength('你好🌙'), 3);
  assert.equal(core.charLengthNoSpace('你 好\n🌙'), 3);
  assert.equal(core.charLength(''), 0);
});

test('truncate：超长才截断，按码点不拆 emoji', () => {
  assert.equal(core.truncate('一二三四', 2), '一二…');
  assert.equal(core.truncate('一二', 2), '一二');
  assert.equal(core.truncate('🌙🌙🌙', 2, '...'), '🌙🌙...');
});

test('ensureEndPunctuation：句末补句号，已有标点不重复', () => {
  assert.equal(core.ensureEndPunctuation('慢慢来'), '慢慢来。');
  assert.equal(core.ensureEndPunctuation('慢慢来。'), '慢慢来。');
  assert.equal(core.ensureEndPunctuation('你还好吗？'), '你还好吗？');
  assert.equal(core.ensureEndPunctuation('别怕！'), '别怕！');
  assert.equal(core.ensureEndPunctuation('等等，'), '等等。');
  assert.equal(core.ensureEndPunctuation('“记得吃饭”'), '“记得吃饭”');
  assert.equal(core.ensureEndPunctuation('记得吃饭…'), '记得吃饭…');
  assert.equal(core.ensureEndPunctuation('记得吃饭 '), '记得吃饭。');
  assert.equal(core.ensureEndPunctuation(''), '');
});

test('日期：合法性、十年后开启日、闰年与中文格式', () => {
  assert.equal(core.isValidDateString('2026-12-19'), true);
  assert.equal(core.isValidDateString('2026-02-29'), false);
  assert.equal(core.isValidDateString('2028-02-29'), true);
  assert.equal(core.isValidDateString('2026-13-01'), false);
  assert.equal(core.isValidDateString('2026-1-1'), false);
  assert.equal(core.isValidDateString(20261219), false);

  assert.equal(core.addYearsToDate('2026-12-19', 10), '2036-12-19');
  assert.equal(core.addYearsToDate('2028-02-29', 10), '2038-02-28');
  assert.equal(core.addYearsToDate('2026-12-19', 0), '2026-12-19');

  assert.equal(core.formatChineseDate('2026-12-19'), '2026 年 12 月 19 日');
  assert.equal(core.formatDotDate('2026-12-19'), '2026.12.19');
  assert.equal(core.formatChineseDate('bad'), 'bad');

  assert.equal(core.daysBetween('2026-12-19', '2036-12-19'), 3653); // 含 2028 / 2032 / 2036 三个闰日
  assert.equal(core.daysBetween('2026-12-19', '2026-12-18'), 0);
});

test('formatTimer：mm:ss 且不为负', () => {
  assert.equal(core.formatTimer(180), '03:00');
  assert.equal(core.formatTimer(59), '00:59');
  assert.equal(core.formatTimer(0), '00:00');
  assert.equal(core.formatTimer(-5), '00:00');
  assert.equal(core.formatTimer('75'), '01:15');
});

test('deriveTitle：取第 4 问首句作标题，过长截断，空缺回退', () => {
  assert.equal(core.deriveTitle('别怕，慢慢来。你当年没有白熬的夜。', '2036'), '别怕，慢慢来');
  assert.equal(core.deriveTitle('别怕，慢慢来。', '2036'), '别怕，慢慢来');
  assert.equal(core.deriveTitle('“慢慢来。”', '2036'), '慢慢来');
  assert.equal(core.deriveTitle('   ', '2036'), '写给 2036 年的自己');
  assert.equal(core.deriveTitle('', '2036'), '写给 2036 年的自己');
  const long = '一'.repeat(40);
  assert.equal(core.deriveTitle(long, '2036'), '一'.repeat(23) + '…');
});

test('composeLetter：只加称呼落款与标点，原话一段不改、顺序不变', () => {
  const answers = [
    '最近在学着早睡，虽然还没有成功',
    '想守住的是每周末给奶奶打个电话',
    '正在攒钱去一趟敦煌',
    '别怕，慢慢来。你当年熬过的夜都算数'
  ];
  const letter = core.composeLetter(answers, { date: '2026-12-19' });
  assert.ok(letter);
  assert.equal(letter.title, '别怕，慢慢来');
  assert.equal(letter.salutation, '致 2036 年的我：');
  assert.equal(letter.signature, '2026 年的你');
  assert.equal(letter.openDate, '2036-12-19');
  assert.equal(letter.openYear, '2036');
  assert.equal(letter.currentYear, '2026');
  assert.equal(letter.dateLabel, '2026 年 12 月 19 日');
  assert.deepEqual(letter.paragraphs, [
    '最近在学着早睡，虽然还没有成功。',
    '想守住的是每周末给奶奶打个电话。',
    '正在攒钱去一趟敦煌。',
    '别怕，慢慢来。你当年熬过的夜都算数。'
  ]);
  // 每一段去掉自动补的句末标点后，必须与用户原话完全一致
  letter.paragraphs.forEach((p, i) => {
    assert.equal(p.replace(/。$/, ''), answers[i]);
  });
  assert.equal(letter.verbatimCount, 4);
  assert.equal(letter.sourceAnswers.length, 4);
  assert.equal(letter.sourceAnswers[0].label, '此刻');
  assert.equal(letter.sourceAnswers[3].step, '04');
  assert.ok(letter.totalChars > 0);
});

test('composeLetter：跳过与「再补一句」、以及没有任何内容时返回 null', () => {
  const letter = core.composeLetter(['', '', '正在准备考试', '', '对了，记得带伞', '还有，早点睡'], { date: '2026-12-19' });
  assert.ok(letter);
  assert.deepEqual(letter.paragraphs, ['正在准备考试。', '对了，记得带伞。', '还有，早点睡。']);
  assert.equal(letter.title, '写给 2036 年的自己'); // 第 4 问跳过 → 用回退标题
  assert.equal(letter.sourceAnswers.length, 6); // 4 题 + 2 句补充
  assert.equal(letter.sourceAnswers[4].label, '补一句');
  assert.equal(letter.sourceAnswers[5].text, '还有，早点睡');

  assert.equal(core.composeLetter(['', '', '', ''], { date: '2026-12-19' }), null);
  assert.equal(core.composeLetter([], { date: '2026-12-19' }), null);
  assert.equal(core.composeLetter('不是数组'), null);
});

test('composeLetter：对象式 answers 也按题号顺序整理', () => {
  const letter = core.composeLetter({ word: '慢慢来', now: '最近在跑步', extra: ['最后一句'] }, { date: '2026-12-19' });
  assert.deepEqual(letter.paragraphs, ['最近在跑步。', '慢慢来。', '最后一句。']);
  assert.equal(letter.title, '慢慢来');
});

test('splitParagraphs：按空行分段、去空白', () => {
  assert.deepEqual(core.splitParagraphs('第一段\n\n第二段\n\n\n第三段'), ['第一段', '第二段', '第三段']);
  assert.deepEqual(core.splitParagraphs('  第一段  \r\n第二段  '), ['第一段', '第二段']);
  assert.deepEqual(core.splitParagraphs('  \n '), []);
});

test('validateLetter：标题、段落数、空段、单段长度、总字数、最少字数', () => {
  assert.equal(core.validateLetter({ title: '慢慢来', paragraphs: ['这是一段足够长的正文内容。'] }).ok, true);

  const empty = core.validateLetter({ title: '', paragraphs: [] });
  assert.equal(empty.ok, false);
  assert.equal(empty.errors.length, 2);

  assert.equal(core.validateLetter({ title: '   ', paragraphs: ['这是一段足够长的正文。'] }).ok, false);
  assert.equal(core.validateLetter({ title: '一'.repeat(61), paragraphs: ['这是一段足够长的正文。'] }).ok, false);
  assert.equal(core.validateLetter({ title: '慢慢来', paragraphs: ['短'] }).ok, false);

  const blankSeg = core.validateLetter({ title: '慢慢来', paragraphs: ['这是一段足够长的正文。', '   '] });
  assert.equal(blankSeg.ok, false);
  assert.ok(blankSeg.errors.some((e) => e.includes('第 2 段')));

  const many = core.validateLetter({ title: '慢慢来', paragraphs: Array.from({ length: 13 }, (_, i) => '第' + (i + 1) + '段内容。') });
  assert.equal(many.ok, false);
  assert.ok(many.errors.some((e) => e.includes('最多')));

  const longOne = core.validateLetter({ title: '慢慢来', paragraphs: ['字'.repeat(501)] });
  assert.equal(longOne.ok, false);
  assert.ok(longOne.errors.some((e) => e.includes('第 1 段')));

  const tooBig = core.validateLetter({ title: '慢慢来', paragraphs: Array.from({ length: 9 }, () => '字'.repeat(480)) });
  assert.equal(tooBig.ok, false);
  assert.ok(tooBig.errors.some((e) => e.includes('4000')));
});

test('buildShareText / buildExcerpt：可直接粘贴的纯文本', () => {
  const text = core.buildShareText({
    salutation: '致 2036 年的我：',
    paragraphs: ['第一段。', '第二段。'],
    signature: '2026 年的你',
    date: '2026-12-19'
  });
  assert.equal(text, '致 2036 年的我：\n\n第一段。\n\n第二段。\n\n—— 2026 年的你 · 2026 年 12 月 19 日');
  assert.equal(core.buildShareText(null), '');

  assert.equal(core.buildExcerpt(['第一段。', '第二段。'], 5), '第一段。 …');
  assert.equal(core.buildExcerpt(['第一段。', '第二段。'], 6), '第一段。 第…');
  assert.equal(core.buildExcerpt(['短句。']), '短句。');
  assert.equal(core.buildExcerpt([], 10), '');
});

test('配图参数：场景归一、种子范围、轮换与标题派生', () => {
  assert.equal(core.normalizeSceneId('stars'), 'stars');
  assert.equal(core.normalizeSceneId('unknown'), 'sea');
  assert.equal(core.normalizeSceneId(undefined), 'sea');

  assert.equal(core.normalizeSeed(0), 1);
  assert.equal(core.normalizeSeed(8999), 9000);
  assert.equal(core.normalizeSeed(9000), 1);
  assert.equal(core.normalizeSeed(-1), 9000);
  assert.equal(core.normalizeSeed('abc'), 2);
  assert.equal(core.normalizeSeed(undefined), 2);
  assert.equal(core.normalizeSeed(null), 1);
  // 任何输入归一后都落在 1..9000
  for (const n of [-99999, -1, 0, 1, 2, 17, 880, 8999, 9000, 123456, 3.7]) {
    const v = core.normalizeSeed(n);
    assert.ok(Number.isInteger(v) && v >= 1 && v <= 9000, 'seed ' + n + ' -> ' + v);
  }

  assert.deepEqual(core.normalizeImageSpec({ scene: 'city', seed: 123 }), { scene: 'city', seed: 124 });
  assert.deepEqual(core.normalizeImageSpec({ scene: 'stars', seed: 0 }), { scene: 'stars', seed: 1 });
  assert.deepEqual(core.normalizeImageSpec(null), { scene: 'sea', seed: 2 });
  assert.deepEqual(core.normalizeImageSpec({ scene: 'x', seed: 9000 }), { scene: 'sea', seed: 1 });

  assert.equal(core.nextScene('sea'), 'mountain');
  assert.equal(core.nextScene('field'), 'sea');
  assert.equal(core.nextScene('bogus'), 'mountain');

  assert.equal(core.sceneInfo('stars').name, '夜航星图');
  assert.equal(core.sceneInfo('bogus').id, 'sea');

  // 同一段文字 → 同一个种子；不同文字大概率不同
  assert.equal(core.seedFromText('别怕，慢慢来'), core.seedFromText('别怕，慢慢来'));
  const s = core.seedFromText('别怕，慢慢来');
  assert.ok(s >= 1 && s <= 9000);
  assert.notEqual(core.seedFromText('别怕，慢慢来'), core.seedFromText('别怕，慢慢来。'));
});

test('progressOf：按已作答的题数计算进度', () => {
  assert.deepEqual(core.progressOf([]), { done: 0, total: 4, percent: 0 });
  assert.deepEqual(core.progressOf(['有', '', '也有', '']), { done: 2, total: 4, percent: 50 });
  assert.deepEqual(core.progressOf(['1', '2', '3', '4', '多出来的不算']), { done: 4, total: 4, percent: 100 });
});

test('withShareCode：为站内链接保留公网访问分享码', () => {
  assert.equal(core.withShareCode('/c/abc', 'CODE1'), '/c/abc?sharecode=CODE1');
  assert.equal(core.withShareCode('/', 'CODE1'), '/?sharecode=CODE1');
  assert.equal(core.withShareCode('/c/abc?x=1', 'CODE1'), '/c/abc?x=1&sharecode=CODE1');
  assert.equal(core.withShareCode('/c/abc#top', 'CODE1'), '/c/abc?sharecode=CODE1#top');
  // 已有分享码不重复追加（幂等）
  assert.equal(core.withShareCode('/c/abc?sharecode=CODE1', 'CODE1'), '/c/abc?sharecode=CODE1');
  assert.equal(core.withShareCode(core.withShareCode('/c/abc', 'CODE1'), 'CODE1'), '/c/abc?sharecode=CODE1');
  // 没有分享码（本地运行）原样返回
  assert.equal(core.withShareCode('/c/abc', ''), '/c/abc');
  assert.equal(core.withShareCode('/c/abc', null), '/c/abc');
  assert.equal(core.withShareCode('', 'CODE1'), '');
  // 特殊字符会做 URL 编码
  assert.equal(core.withShareCode('/c/abc', 'a b&c'), '/c/abc?sharecode=a%20b%26c');
});
