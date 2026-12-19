/**
 * 后端接口与数据存储测试（server/server.js + server/db.js + SQLite）
 * 每个用例文件启动独立的临时数据库（:memory: 或临时文件），不触碰 data/mark.sqlite。
 * 运行：npm test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const core = require('../public/js/core.js');
const { createApp } = require('../server/server.js');
const { hashToken } = require('../server/db.js');

const TODAY = core.todayString();
const sampleParagraphs = [
  '最近在学着早睡，虽然还没有成功。',
  '想守住的是每周末给奶奶打个电话。',
  '正在攒钱去一趟敦煌，看一次真正的星空。',
  '别把日子过成待办清单。'
];

function letterPayload(overrides = {}) {
  return {
    title: '别把日子过成待办清单',
    paragraphs: sampleParagraphs,
    answers: [
      { id: 'now', label: '此刻', step: '01', question: '此刻的你，正过着怎样的日子？', text: '最近在学着早睡，虽然还没有成功' },
      { id: 'keep', label: '守住', step: '02', question: '这十年，你最想守住的是什么？', text: '想守住的是每周末给奶奶打个电话' },
      { id: 'hope', label: '盼望', step: '03', question: '你正在为什么事咬牙坚持？', text: '正在攒钱去一趟敦煌' },
      { id: 'word', label: '一句话', step: '04', question: '只能记住今天的一句话，你希望是哪一句？', text: '别把日子过成待办清单' }
    ],
    image: { scene: 'stars', seed: 1234 },
    createdDate: TODAY,
    visibility: 'private',
    publicConsent: false,
    confirmed: true,
    ...overrides
  };
}

async function startApp() {
  const app = createApp({ dbPath: ':memory:' });
  const addr = await app.listen(0, '127.0.0.1');
  const base = 'http://127.0.0.1:' + addr.port;
  return { app, base };
}

async function call(base, method, pathname, options = {}) {
  const headers = { ...(options.headers || {}) };
  let body;
  if (options.rawBody !== undefined) {
    body = options.rawBody;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json';
    body = JSON.stringify(options.body);
  }
  if (options.ownerToken) headers['x-owner-token'] = options.ownerToken;
  const res = await fetch(base + pathname, { method, headers, body });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_e) { /* not json */ }
  return { status: res.status, headers: res.headers, text, json };
}

async function seal(base, overrides = {}) {
  const res = await call(base, 'POST', '/api/capsules', { body: letterPayload(overrides) });
  assert.equal(res.status, 201, res.text);
  return res.json;
}

test('健康检查与数据库统计', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());
  const res = await call(base, 'GET', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.storage, 'sqlite');
  assert.deepEqual(res.json.stats, { capsules: 0, publicCapsules: 0, replies: 0 });
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
});

test('静态资源：首页、胶囊页路由、字体与目录穿越防护', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());

  const home = await call(base, 'GET', '/');
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type'), /text\/html/);
  assert.match(home.text, /Mark 印/);
  assert.equal(home.headers.get('x-robots-tag'), 'noindex, nofollow');

  const capsulePage = await call(base, 'GET', '/c/some-token-value-123456');
  assert.equal(capsulePage.status, 200);
  assert.match(capsulePage.text, /id="capsuleView"/);

  assert.equal((await call(base, 'GET', '/css/style.css')).status, 200);
  assert.equal((await call(base, 'GET', '/js/app.js')).status, 200);
  const font = await call(base, 'GET', '/assets/fonts/NotoSerifSC-sub.woff2');
  assert.equal(font.status, 200);
  assert.equal(font.headers.get('content-type'), 'font/woff2');

  // 目录穿越与不存在的文件
  const traversal = await call(base, 'GET', '/..%2fserver%2fdb.js');
  assert.ok([403, 404].includes(traversal.status), 'status=' + traversal.status);
  assert.ok(!traversal.text.includes('CapsuleStore'));
  assert.equal((await call(base, 'GET', '/assets/fonts/not-exist.woff2')).status, 404);

  // 静态资源不接受 POST
  const postHome = await call(base, 'POST', '/', { rawBody: 'x' });
  assert.equal(postHome.status, 405);

  // 未知接口
  const unknown = await call(base, 'GET', '/api/nope');
  assert.equal(unknown.status, 404);
  assert.equal(unknown.json.error, 'NOT_FOUND');
  const wrongMethod = await call(base, 'DELETE', '/api/capsules');
  assert.equal(wrongMethod.status, 405);
});

test('封存校验：未确认 / 空正文 / 非法可见范围 / 公开未单独同意 / 日期不对 / 非 JSON / 超大请求', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());

  const noConfirm = await call(base, 'POST', '/api/capsules', { body: letterPayload({ confirmed: false }) });
  assert.equal(noConfirm.status, 400);
  assert.equal(noConfirm.json.error, 'NEED_CONFIRMATION');

  const emptyLetter = await call(base, 'POST', '/api/capsules', { body: letterPayload({ paragraphs: [] }) });
  assert.equal(emptyLetter.status, 400);
  assert.equal(emptyLetter.json.error, 'INVALID_LETTER');
  assert.ok(Array.isArray(emptyLetter.json.details) && emptyLetter.json.details.length > 0);

  const shortLetter = await call(base, 'POST', '/api/capsules', { body: letterPayload({ paragraphs: ['短'] }) });
  assert.equal(shortLetter.status, 400);

  const badVis = await call(base, 'POST', '/api/capsules', { body: letterPayload({ visibility: 'friends' }) });
  assert.equal(badVis.status, 400);
  assert.equal(badVis.json.error, 'INVALID_VISIBILITY');

  const publicNoConsent = await call(base, 'POST', '/api/capsules', { body: letterPayload({ visibility: 'public', publicConsent: false }) });
  assert.equal(publicNoConsent.status, 400);
  assert.equal(publicNoConsent.json.error, 'NEED_PUBLIC_CONSENT');

  const publicTruthy = await call(base, 'POST', '/api/capsules', { body: letterPayload({ visibility: 'public', publicConsent: 'yes' }) });
  assert.equal(publicTruthy.status, 400, '只接受布尔 true 的同意');

  const badDate = await call(base, 'POST', '/api/capsules', { body: letterPayload({ createdDate: '2026-13-40' }) });
  assert.equal(badDate.status, 400);
  assert.equal(badDate.json.error, 'INVALID_DATE');

  const oldDate = await call(base, 'POST', '/api/capsules', { body: letterPayload({ createdDate: '2024-01-01' }) });
  assert.equal(oldDate.status, 400);
  assert.equal(oldDate.json.error, 'INVALID_DATE');

  const notJson = await call(base, 'POST', '/api/capsules', { rawBody: 'title=x', headers: { 'Content-Type': 'text/plain' } });
  assert.equal(notJson.status, 415);

  const badJson = await call(base, 'POST', '/api/capsules', { rawBody: '{oops', headers: { 'Content-Type': 'application/json' } });
  assert.equal(badJson.status, 400);
  assert.equal(badJson.json.error, 'BAD_JSON');

  const tooBig = await call(base, 'POST', '/api/capsules', {
    rawBody: JSON.stringify(letterPayload({ padding: 'x'.repeat(70 * 1024) })),
    headers: { 'Content-Type': 'application/json' }
  });
  assert.equal(tooBig.status, 413);

  // 一封信都没有落库
  assert.deepEqual(app.store.stats(), { capsules: 0, publicCapsules: 0, replies: 0 });
});

test('封存私密胶囊：三把钥匙、只存哈希、默认不公开、十年后开启', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());

  const created = await seal(base, { image: { scene: 'bogus', seed: 1234 } });
  assert.equal(created.capsule.role, 'owner');
  assert.equal(created.capsule.isPublic, false);
  assert.equal(created.publicUrl, null);
  assert.equal(created.capsule.publicUrl, null);
  assert.equal(created.capsule.publicToken, null);
  assert.equal(created.privateUrl, '/c/' + created.privateToken);
  assert.ok(created.ownerToken.length >= 32);
  assert.notEqual(created.ownerToken, created.privateToken);
  assert.equal(created.capsule.openDate, core.addYearsToDate(TODAY, 10));
  assert.equal(created.capsule.signature, TODAY.slice(0, 4) + ' 年的你');
  assert.equal(created.capsule.revision, 1);
  assert.ok(created.capsule.confirmedAt);
  assert.deepEqual(created.capsule.image, { scene: 'sea', seed: 1235 }); // 未知场景回退为 sea，种子归一
  assert.equal(created.capsule.answers.length, 4);
  assert.match(created.capsule.serial, /^MK-[0-9A-F]{6}$/);

  // 数据库里只有管理钥匙的 SHA-256，没有明文
  const row = app.store.getById(created.capsule.id);
  assert.equal(row.ownerTokenHash, hashToken(created.ownerToken));
  assert.ok(!JSON.stringify(row).includes(created.ownerToken));
  const dump = app.store.db.prepare('SELECT * FROM capsules').all();
  assert.ok(!JSON.stringify(dump).includes(created.ownerToken), '库中不应出现管理钥匙明文');

  // 专家面板：审计流水
  const actions = app.store.db.prepare('SELECT action FROM audit_log WHERE capsule_id = ? ORDER BY id').all(created.capsule.id).map((r) => r.action);
  assert.deepEqual(actions, ['sealed']);
  assert.equal(app.store.db.prepare('SELECT COUNT(*) AS n FROM audit_log WHERE action = ?').get('public_consent_granted').n, 0);
});

test('读取权限：主人 / 专属读者 / 未授权，字段最小化与浏览次数', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());
  const created = await seal(base);
  const id = created.capsule.id;

  // 读者（无管理钥匙）
  const reader = await call(base, 'GET', '/api/capsules/by-token/' + created.privateToken);
  assert.equal(reader.status, 200);
  assert.equal(reader.json.capsule.role, 'reader');
  assert.equal(reader.json.capsule.title, '别把日子过成待办清单');
  assert.deepEqual(reader.json.capsule.paragraphs, sampleParagraphs);
  assert.equal(reader.json.capsule.answers, undefined);
  assert.equal(reader.json.capsule.privateUrl, undefined);
  assert.equal(reader.json.capsule.publicToken, undefined);
  assert.equal(reader.json.capsule.ownerTokenHash, undefined);
  assert.equal(reader.json.capsule.isPublic, false);
  assert.ok(!reader.text.includes(created.ownerToken));
  assert.ok(!reader.text.includes('来源') && !reader.text.includes('"answers"'));

  // 错误的管理钥匙 → 仍是读者
  const wrongOwner = await call(base, 'GET', '/api/capsules/by-token/' + created.privateToken, { ownerToken: 'x'.repeat(32) });
  assert.equal(wrongOwner.json.capsule.role, 'reader');

  // 主人带管理钥匙
  const owner = await call(base, 'GET', '/api/capsules/by-token/' + created.privateToken, { ownerToken: created.ownerToken });
  assert.equal(owner.status, 200);
  assert.equal(owner.json.capsule.role, 'owner');
  assert.equal(owner.json.capsule.answers.length, 4);
  assert.equal(owner.json.capsule.privateUrl, created.privateUrl);

  // 浏览次数：三次读取都计入
  assert.equal(owner.json.capsule.viewCount, 3);
  assert.equal(app.store.getById(id).viewCount, 3);

  // 非法 / 不存在的令牌
  assert.equal((await call(base, 'GET', '/api/capsules/by-token/short')).status, 404);
  assert.equal((await call(base, 'GET', '/api/capsules/by-token/' + 'a'.repeat(32))).status, 404);

  // 私密胶囊的公开令牌不生效
  const privateRow = app.store.getById(id);
  const sneaky = await call(base, 'GET', '/api/capsules/by-token/' + privateRow.publicToken);
  assert.equal(sneaky.status, 404);
});

test('公开胶囊：必须单独同意，公开链接任何人可读，主人仍可识别', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());
  const created = await seal(base, { visibility: 'public', publicConsent: true });
  assert.equal(created.capsule.isPublic, true);
  assert.ok(created.capsule.publicConsentAt);
  assert.ok(created.publicUrl && created.publicUrl.startsWith('/c/'));
  assert.equal(created.capsule.publicUrl, created.publicUrl);
  const publicToken = created.publicUrl.slice(3);
  assert.notEqual(publicToken, created.privateToken);

  const visitor = await call(base, 'GET', '/api/capsules/by-token/' + publicToken);
  assert.equal(visitor.status, 200);
  assert.equal(visitor.json.capsule.role, 'visitor');
  assert.equal(visitor.json.capsule.isPublic, true);
  assert.equal(visitor.json.capsule.publicToken, undefined);
  assert.equal(visitor.json.capsule.privateUrl, undefined);
  assert.equal(visitor.json.capsule.answers, undefined);

  const ownerViaPublic = await call(base, 'GET', '/api/capsules/by-token/' + publicToken, { ownerToken: created.ownerToken });
  assert.equal(ownerViaPublic.json.capsule.role, 'owner');

  const ownerViaPrivate = await call(base, 'GET', '/api/capsules/by-token/' + created.privateToken, { ownerToken: created.ownerToken });
  assert.equal(ownerViaPrivate.json.capsule.role, 'owner');
  assert.equal(ownerViaPrivate.json.capsule.isPublic, true);

  const readerViaPrivate = await call(base, 'GET', '/api/capsules/by-token/' + created.privateToken);
  assert.equal(readerViaPrivate.json.capsule.role, 'reader');
  assert.equal(readerViaPrivate.json.capsule.isPublic, true);

  const actions = app.store.db.prepare('SELECT action FROM audit_log WHERE capsule_id = ? ORDER BY id').all(created.capsule.id).map((r) => r.action);
  assert.deepEqual(actions, ['sealed', 'public_consent_granted']);
});

test('修改与隐私：无钥匙 403、改内容要重新确认、公开要单独同意、撤回公开后旧链接立即失效', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());
  const created = await seal(base);
  const id = created.capsule.id;
  const patch = (body, token) => call(base, 'PATCH', '/api/capsules/' + id, { body, ownerToken: token });

  // 权限
  assert.equal((await patch({ title: '改名' })).status, 403);
  assert.equal((await patch({ title: '改名' }, 'y'.repeat(32))).status, 403);
  assert.equal((await patch({ title: '改名' }, created.privateToken)).status, 403, '专属只读令牌不能当管理钥匙');

  // 改内容必须 confirmed: true
  const noConfirm = await patch({ title: '先把日子过得像自己' }, created.ownerToken);
  assert.equal(noConfirm.status, 400);
  assert.equal(noConfirm.json.error, 'NEED_CONFIRMATION');

  const weird = await patch({ title: '' }, created.ownerToken);
  assert.equal(weird.status, 400); // 有 confirmed 但内容不合法
  const confirmedBad = await patch({ title: '', confirmed: true }, created.ownerToken);
  assert.equal(confirmedBad.status, 400);
  assert.equal(confirmedBad.json.error, 'INVALID_LETTER');
  assert.equal(app.store.getById(id).revision, 1, '校验失败不应落库');

  // 合法修改
  const okEdit = await patch({
    title: '先把日子过得像自己',
    paragraphs: ['最近在学着早睡。', '想守住的是每周末给奶奶打个电话。', '正在攒钱去一趟敦煌。', '别把日子过成待办清单。'],
    image: { scene: 'mountain', seed: 88 },
    confirmed: true
  }, created.ownerToken);
  assert.equal(okEdit.status, 200);
  assert.equal(okEdit.json.capsule.title, '先把日子过得像自己');
  assert.equal(okEdit.json.capsule.revision, 2);
  assert.deepEqual(okEdit.json.capsule.image, { scene: 'mountain', seed: 89 });
  assert.notEqual(app.store.getById(id).confirmedTextHash, app.store.getById(id).ownerTokenHash);
  assert.equal(app.store.getById(id).confirmedTextHash.length, 64);

  // 只改配图也要确认（内容变更）
  const sceneOnly = await patch({ image: { scene: 'city', seed: 5 } }, created.ownerToken);
  assert.equal(sceneOnly.status, 400);
  const sceneOk = await patch({ image: { scene: 'city', seed: 5 }, confirmed: true }, created.ownerToken);
  assert.equal(sceneOk.status, 200);
  assert.equal(sceneOk.json.capsule.revision, 3);

  // 公开：必须单独同意
  const pubNo = await patch({ visibility: 'public' }, created.ownerToken);
  assert.equal(pubNo.status, 400);
  assert.equal(pubNo.json.error, 'NEED_PUBLIC_CONSENT');
  const pubOk = await patch({ visibility: 'public', publicConsent: true }, created.ownerToken);
  assert.equal(pubOk.status, 200);
  assert.equal(pubOk.json.capsule.isPublic, true);
  assert.equal(pubOk.json.capsule.revision, 3, '只改可见范围不应增加内容版本');
  const oldPublicToken = pubOk.json.capsule.publicToken;
  assert.ok(pubOk.json.capsule.publicUrl);
  assert.equal((await call(base, 'GET', '/api/capsules/by-token/' + oldPublicToken)).status, 200);

  // 撤回公开 → 轮换公开令牌，旧链接 404
  const revoke = await patch({ visibility: 'private' }, created.ownerToken);
  assert.equal(revoke.status, 200);
  assert.equal(revoke.json.capsule.isPublic, false);
  assert.equal(revoke.json.capsule.publicUrl, null);
  assert.equal((await call(base, 'GET', '/api/capsules/by-token/' + oldPublicToken)).status, 404);
  assert.notEqual(app.store.getById(id).publicToken, oldPublicToken);
  // 专属链接不受影响
  assert.equal((await call(base, 'GET', '/api/capsules/by-token/' + created.privateToken)).status, 200);

  // 撤回后想再公开，仍需重新单独同意
  assert.equal((await patch({ visibility: 'public' }, created.ownerToken)).status, 400);
  assert.equal((await patch({ visibility: 'public', publicConsent: true }, created.ownerToken)).status, 200);

  const actions = app.store.db.prepare('SELECT action FROM audit_log WHERE capsule_id = ? ORDER BY id').all(id).map((r) => r.action);
  assert.deepEqual(actions, ['sealed', 'content_updated', 'content_updated', 'public_consent_granted', 'public_revoked', 'public_consent_granted']);
});

test('回信：只有主人能写，读者看不到回信，长度与空值校验', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());
  const created = await seal(base);
  const created2 = await seal(base);
  const id = created.capsule.id;

  assert.equal((await call(base, 'POST', `/api/capsules/${id}/replies`, { body: { body: '你好' } })).status, 403);
  assert.equal((await call(base, 'POST', `/api/capsules/${created2.capsule.id}/replies`, { body: { body: '你好' }, ownerToken: created.ownerToken })).status, 403);

  const empty = await call(base, 'POST', `/api/capsules/${id}/replies`, { body: { body: '   ' }, ownerToken: created.ownerToken });
  assert.equal(empty.status, 400);
  assert.equal(empty.json.error, 'EMPTY_REPLY');

  const tooLong = await call(base, 'POST', `/api/capsules/${id}/replies`, { body: { body: '字'.repeat(core.LIMITS.replyMax + 1) }, ownerToken: created.ownerToken });
  assert.equal(tooLong.status, 400);
  assert.equal(tooLong.json.error, 'REPLY_TOO_LONG');

  const r1 = await call(base, 'POST', `/api/capsules/${id}/replies`, { body: { body: '  读到这里，忽然想起那天厨房里的味道。  ' }, ownerToken: created.ownerToken });
  assert.equal(r1.status, 201);
  assert.equal(r1.json.reply.body, '读到这里，忽然想起那天厨房里的味道。');
  assert.ok(r1.json.reply.id && r1.json.reply.createdAt);
  const r2 = await call(base, 'POST', `/api/capsules/${id}/replies`, { body: { body: '第二封回信。' }, ownerToken: created.ownerToken });
  assert.equal(r2.status, 201);

  const owner = await call(base, 'GET', '/api/capsules/by-token/' + created.privateToken, { ownerToken: created.ownerToken });
  assert.equal(owner.json.capsule.replies.length, 2);
  assert.equal(owner.json.capsule.replies[0].body, '读到这里，忽然想起那天厨房里的味道。');

  const reader = await call(base, 'GET', '/api/capsules/by-token/' + created.privateToken);
  assert.deepEqual(reader.json.capsule.replies, []);

  assert.equal((await call(base, 'POST', '/api/capsules/does-not-exist/replies', { body: { body: 'x' }, ownerToken: created.ownerToken })).status, 404);
  assert.equal(app.store.listReplies(id).length, 2);
});

test('表态：凭专属或公开令牌计数，非法表态与其他胶囊的令牌被拒绝', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());
  const created = await seal(base);
  const other = await seal(base);
  const pub = await seal(base, { visibility: 'public', publicConsent: true });
  const id = created.capsule.id;
  const react = (cid, token, reaction) => call(base, 'POST', `/api/capsules/${cid}/reactions`, { body: { token, reaction } });

  assert.equal((await react(id, created.privateToken, 'hug')).status, 200);
  const again = await react(id, created.privateToken, 'hug');
  assert.deepEqual(again.json.reactions, { received: 0, hug: 2, keep: 0 });
  assert.equal((await react(id, created.privateToken, 'received')).json.reactions.received, 1);

  assert.equal((await react(id, created.privateToken, 'like')).status, 400);
  assert.equal((await react(id, 'short', 'hug')).status, 404);
  assert.equal((await react(id, other.privateToken, 'hug')).status, 404, '不能给别的胶囊表态');
  assert.equal((await react(id, created.privateToken.slice(0, -2) + 'zz', 'hug')).status, 404);

  // 公开胶囊：公开令牌可以表态
  const pubToken = pub.publicUrl.slice(3);
  const pubReact = await react(pub.capsule.id, pubToken, 'keep');
  assert.equal(pubReact.status, 200);
  assert.equal(pubReact.json.reactions.keep, 1);

  // 私密胶囊的（未生效）公开令牌不能表态
  const privRow = app.store.getById(id);
  assert.equal((await react(id, privRow.publicToken, 'hug')).status, 404);

  const reader = await call(base, 'GET', '/api/capsules/by-token/' + created.privateToken);
  assert.deepEqual(reader.json.capsule.reactions, { received: 1, hug: 2, keep: 0 });
  assert.equal((await react('no-such-capsule', created.privateToken, 'hug')).status, 404);
});

test('NFC 写卡记录：仅主人可记，公开卡需已同意公开', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());
  const created = await seal(base);
  const pub = await seal(base, { visibility: 'public', publicConsent: true });
  const id = created.capsule.id;
  const nfc = (cid, body, token) => call(base, 'POST', `/api/capsules/${cid}/nfc`, { body, ownerToken: token });

  assert.equal((await nfc(id, { channel: 'manual', target: 'private' }, created.privateToken)).status, 403);
  assert.equal((await nfc(id, { channel: 'manual', target: 'private' })).status, 403);

  const bad = await nfc(id, { channel: 'manual', target: 'public' }, created.ownerToken);
  assert.equal(bad.status, 400);
  assert.equal(bad.json.error, 'NOT_PUBLIC');
  assert.equal(app.store.getById(id).nfcWriteCount, 0);

  const ok1 = await nfc(id, { channel: 'webnfc', target: 'private' }, created.ownerToken);
  assert.equal(ok1.status, 200);
  assert.equal(ok1.json.capsule.nfcWriteCount, 1);
  assert.ok(ok1.json.capsule.nfcWrittenAt);

  const ok2 = await nfc(id, { channel: 'whatever', target: 'private' }, created.ownerToken);
  assert.equal(ok2.json.capsule.nfcWriteCount, 2);

  const okPub = await nfc(pub.capsule.id, { channel: 'manual', target: 'public' }, pub.ownerToken);
  assert.equal(okPub.status, 200);
  assert.equal(okPub.json.capsule.nfcWriteCount, 1);

  const channels = app.store.db.prepare("SELECT detail_json FROM audit_log WHERE action = 'nfc_written' ORDER BY id").all().map((r) => JSON.parse(r.detail_json));
  assert.deepEqual(channels.map((c) => c.channel), ['webnfc', 'manual', 'manual']);
  assert.deepEqual(channels.map((c) => c.target), ['private', 'private', 'public']);
});

test('我的胶囊：凭管理钥匙批量取回摘要，不泄露正文与令牌', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());
  const a = await seal(base, { title: '第一封' });
  const b = await seal(base, { title: '第二封', visibility: 'public', publicConsent: true });
  const other = await seal(base, { title: '别人的' });

  const res = await call(base, 'POST', '/api/capsules/mine', { body: { ownerTokens: [a.ownerToken, b.ownerToken, 'bad', other.privateToken] } });
  assert.equal(res.status, 200);
  assert.equal(res.json.capsules.length, 2);
  const titles = res.json.capsules.map((c) => c.title).sort();
  assert.deepEqual(titles, ['第一封', '第二封']);
  res.json.capsules.forEach((c) => {
    assert.equal(c.role, 'owner');
    assert.equal(c.paragraphs, undefined);
    assert.equal(c.answers, undefined);
    assert.ok(c.excerpt);
    assert.ok(c.privateUrl);
    assert.ok(!res.text.includes('ownerTokenHash'));
  });
  const second = res.json.capsules.find((c) => c.title === '第二封');
  assert.ok(second.publicUrl && second.publicUrl.startsWith('/c/'));

  const none = await call(base, 'POST', '/api/capsules/mine', { body: { ownerTokens: [] } });
  assert.deepEqual(none.json.capsules, []);
  const notArray = await call(base, 'POST', '/api/capsules/mine', { body: { ownerTokens: 'nope' } });
  assert.deepEqual(notArray.json.capsules, []);
});

test('删除：仅主人可删，删除后胶囊与回信一并消失', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());
  const created = await seal(base);
  const id = created.capsule.id;
  await call(base, 'POST', `/api/capsules/${id}/replies`, { body: { body: '回信' }, ownerToken: created.ownerToken });
  await call(base, 'POST', `/api/capsules/${id}/reactions`, { body: { token: created.privateToken, reaction: 'hug' } });

  assert.equal((await call(base, 'DELETE', '/api/capsules/' + id)).status, 403);
  assert.equal((await call(base, 'DELETE', '/api/capsules/' + id, { ownerToken: 'z'.repeat(32) })).status, 403);
  assert.equal(app.store.stats().capsules, 1);

  const del = await call(base, 'DELETE', '/api/capsules/' + id, { ownerToken: created.ownerToken });
  assert.equal(del.status, 200);
  assert.equal(del.json.ok, true);
  assert.deepEqual(app.store.stats(), { capsules: 0, publicCapsules: 0, replies: 0 });
  assert.equal((await call(base, 'GET', '/api/capsules/by-token/' + created.privateToken)).status, 404);
  assert.equal(app.store.db.prepare('SELECT COUNT(*) AS n FROM replies').get().n, 0);
  assert.equal(app.store.db.prepare("SELECT COUNT(*) AS n FROM reactions").get().n, 0);
  assert.equal((await call(base, 'DELETE', '/api/capsules/' + id, { ownerToken: created.ownerToken })).status, 404);
  const actions = app.store.db.prepare('SELECT action FROM audit_log WHERE capsule_id = ? ORDER BY id').all(id).map((r) => r.action);
  assert.deepEqual(actions, ['sealed', 'reply_added', 'reaction_added', 'deleted']);
});

test('持久化到磁盘：重启服务后胶囊仍在（临时文件数据库）', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mark-tc-'));
  const dbPath = path.join(dir, 'test.sqlite');

  const app1 = createApp({ dbPath });
  const addr1 = await app1.listen(0, '127.0.0.1');
  const base1 = 'http://127.0.0.1:' + addr1.port;
  const created = await seal(base1, { visibility: 'public', publicConsent: true });
  await app1.close();

  assert.ok(fs.existsSync(dbPath));
  const app2 = createApp({ dbPath });
  const addr2 = await app2.listen(0, '127.0.0.1');
  t.after(() => app2.close());
  const base2 = 'http://127.0.0.1:' + addr2.port;
  t.after(async () => {
    await app2.close();
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch (_e) { /* Windows 下偶发占用，忽略临时目录 */ }
  });

  const owner = await call(base2, 'GET', '/api/capsules/by-token/' + created.privateToken, { ownerToken: created.ownerToken });
  assert.equal(owner.status, 200);
  assert.equal(owner.json.capsule.role, 'owner');
  assert.equal(owner.json.capsule.title, '别把日子过成待办清单');
  assert.equal(owner.json.capsule.isPublic, true);
  assert.equal((await call(base2, 'GET', '/api/capsules/by-token/' + created.publicUrl.slice(3))).status, 200);
  assert.equal(app2.store.stats().capsules, 1);
  assert.equal(app2.store.stats().publicCapsules, 1);
});
