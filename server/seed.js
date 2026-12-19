'use strict';

/**
 * 生成一枚「公开示例胶囊」，供首页「先看一封示例胶囊」与验收演示使用。
 * 示例为自拟内容，并明确标记已同意公开；真实用户的胶囊永远默认「仅本人可见」。
 *
 * 用法：node server/seed.js  （或 npm run seed）
 */

const crypto = require('node:crypto');
const path = require('node:path');
const core = require('../public/js/core.js');
const { CapsuleStore, hashToken } = require('./db.js');

const DB_PATH = process.env.MARK_DB_PATH || path.join(__dirname, '..', 'data', 'mark.sqlite');
const DEMO_ID = '2036a433-7b1e-4c5d-9f00-000000000033';

function seedDemo(store) {
  const existing = store.getActiveByPublicToken(core.DEMO_PUBLIC_TOKEN);
  if (existing) return { created: false, capsule: existing };

  const now = new Date().toISOString();
  const today = core.todayString();
  const draft = core.composeLetter(core.SAMPLE.answers, { date: today });
  const image = core.normalizeImageSpec({
    scene: core.SAMPLE.scene,
    seed: core.seedFromText(draft.title + '|' + draft.paragraphs.join('|'))
  });
  const record = {
    id: DEMO_ID,
    ownerTokenHash: hashToken('demo-owner-key-discarded-' + crypto.randomBytes(16).toString('hex')),
    privateToken: crypto.randomBytes(24).toString('base64url'),
    publicToken: core.DEMO_PUBLIC_TOKEN,
    title: draft.title,
    paragraphs: draft.paragraphs,
    answers: draft.sourceAnswers,
    image: image,
    signature: draft.signature,
    createdDate: draft.date,
    openDate: draft.openDate,
    isPublic: true,
    publicConsentAt: now,
    confirmedAt: now,
    confirmedTextHash: '',
    createdAt: now
  };
  record.confirmedTextHash = crypto.createHash('sha256').update(JSON.stringify({
    title: record.title,
    paragraphs: record.paragraphs,
    image: record.image,
    signature: record.signature
  })).digest('hex');
  const capsule = store.createCapsule(record);
  store.audit(capsule.id, 'seeded_demo', { note: '公开示例胶囊（自拟内容）', isPublic: true }, now);
  return { created: true, capsule: store.getById(capsule.id) };
}

if (require.main === module) {
  const store = new CapsuleStore(DB_PATH);
  const result = seedDemo(store);
  const stats = store.stats();
  store.close();
  console.log(result.created ? '[seed] 已创建公开示例胶囊' : '[seed] 公开示例胶囊已存在，未重复创建');
  console.log('[seed] 示例公开链接：/c/' + core.DEMO_PUBLIC_TOKEN);
  console.log('[seed] 当前数据库：' + DB_PATH + '（胶囊 ' + stats.capsules + ' 枚，公开 ' + stats.publicCapsules + ' 枚）');
}

module.exports = { seedDemo, DEMO_ID };
