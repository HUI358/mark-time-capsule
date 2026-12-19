#!/usr/bin/env node
/**
 * 数据库检视与备份小工具（只读 / 快照，不参与业务写入）
 *
 *   npm run db:inspect            打印表结构、行数、完整性检查、最近的胶囊与审计流水
 *   npm run db:inspect -- --json  以 JSON 输出，便于脚本消费
 *   npm run db:backup             用 VACUUM INTO 生成一致性快照到 data/backups/
 *   npm run db:backup -- <文件>   指定快照输出路径
 *
 * 数据库路径默认 data/mark.sqlite，可用环境变量 MARK_DB_PATH 覆盖。
 * 输出的胶囊摘要不包含任何令牌（管理钥匙只存哈希，专属/公开令牌不打印）。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB_PATH = process.env.MARK_DB_PATH || path.join(ROOT, 'data', 'mark.sqlite');
const TABLES = ['capsules', 'replies', 'reactions', 'audit_log'];

function die(msg) {
  console.error('[db] ' + msg);
  process.exit(1);
}

function formatBytes(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
}

function pad(text, width) {
  const s = String(text);
  // 粗略按显示宽度补空格（中文按 2 列）
  let w = 0;
  for (const ch of s) w += /[\u2E80-\uFFEF]/.test(ch) ? 2 : 1;
  return s + ' '.repeat(Math.max(0, width - w));
}

function inspect(asJson) {
  if (!fs.existsSync(DB_PATH)) die('找不到数据库文件：' + DB_PATH + '（先运行 npm run seed 或 npm start）');
  const db = new DatabaseSync(DB_PATH, { readOnly: true });
  try {
    const journal = db.prepare('PRAGMA journal_mode').get().journal_mode;
    const fk = db.prepare('PRAGMA foreign_keys').get().foreign_keys;
    const integrity = db.prepare('PRAGMA integrity_check').get().integrity_check;

    const tables = {};
    for (const name of TABLES) {
      const exists = db.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
      if (!exists) { tables[name] = null; continue; }
      const cols = db.prepare('PRAGMA table_info(' + name + ')').all().map((c) => c.name);
      const count = db.prepare('SELECT COUNT(*) AS n FROM ' + name).get().n;
      tables[name] = { columns: cols, rows: count };
    }

    const capsules = db.prepare(`
      SELECT c.id, c.title, c.created_date, c.open_date, c.is_public, c.revision,
             c.view_count, c.nfc_write_count, c.updated_at,
             (SELECT COUNT(*) FROM replies r WHERE r.capsule_id = c.id) AS reply_count
      FROM capsules c ORDER BY c.created_at DESC LIMIT 20
    `).all().map((r) => ({
      id: r.id,
      title: r.title,
      createdDate: r.created_date,
      openDate: r.open_date,
      isPublic: r.is_public === 1,
      revision: r.revision,
      views: r.view_count,
      nfcWrites: r.nfc_write_count,
      replies: r.reply_count,
      updatedAt: r.updated_at
    }));

    const reactions = db.prepare('SELECT capsule_id, reaction, count, updated_at FROM reactions ORDER BY updated_at DESC LIMIT 20').all();
    const audit = db.prepare('SELECT id, capsule_id, action, detail_json, created_at FROM audit_log ORDER BY id DESC LIMIT 12').all()
      .map((a) => ({ id: a.id, capsuleId: a.capsule_id, action: a.action, detail: JSON.parse(a.detail_json || '{}'), at: a.created_at }));

    const report = {
      database: DB_PATH,
      sizeBytes: fs.statSync(DB_PATH).size,
      journalMode: journal,
      integrity,
      tables,
      capsules,
      reactions,
      recentAudit: audit
    };

    if (asJson) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    console.log('数据库  ' + DB_PATH + '  （' + formatBytes(report.sizeBytes) + '，journal=' + journal + '，integrity=' + integrity + '）');
    if (fk !== 1) console.log('提示：当前连接未开启外键（服务运行时由 server/db.js 开启）');
    console.log('');
    console.log('表结构');
    for (const name of TABLES) {
      const t = tables[name];
      if (!t) { console.log('  ' + name + '  （不存在，尚未初始化）'); continue; }
      console.log('  ' + pad(name, 12) + pad(t.rows + ' 行', 9) + t.columns.join(', '));
    }
    console.log('');
    console.log('胶囊（最近 ' + capsules.length + ' 枚，不含任何令牌）');
    if (!capsules.length) console.log('  （空）');
    for (const c of capsules) {
      console.log('  ' + c.id.slice(0, 8) + '  ' + pad(c.title, 26) + ' 写于 ' + c.createdDate + ' → 开启 ' + c.openDate
        + '  ' + (c.isPublic ? '公开' : '私有') + '  v' + c.revision + '  浏览 ' + c.views + '  回信 ' + c.replies + '  NFC ' + c.nfcWrites);
    }
    if (reactions.length) {
      console.log('');
      console.log('回应计数');
      for (const r of reactions) console.log('  ' + r.capsule_id.slice(0, 8) + '  ' + pad(r.reaction, 10) + r.count + '  ' + r.updated_at);
    }
    console.log('');
    console.log('最近审计流水（最新 ' + audit.length + ' 条）');
    if (!audit.length) console.log('  （空）');
    for (const a of audit) {
      console.log('  #' + String(a.id).padEnd(4) + a.at + '  ' + pad(a.action, 16) + ' ' + (a.capsuleId ? a.capsuleId.slice(0, 8) : '—')
        + '  ' + JSON.stringify(a.detail));
    }
  } finally {
    db.close();
  }
}

function backup(target) {
  if (!fs.existsSync(DB_PATH)) die('找不到数据库文件：' + DB_PATH);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');
  const out = target ? path.resolve(target) : path.join(ROOT, 'data', 'backups', 'mark-' + stamp + '.sqlite');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  if (fs.existsSync(out)) die('目标文件已存在：' + out);

  const db = new DatabaseSync(DB_PATH);
  try {
    // 只允许输出路径为普通文件路径：用单引号转义后拼进 VACUUM INTO 语句
    db.exec("VACUUM INTO '" + out.replace(/'/g, "''") + "'");
  } finally {
    db.close();
  }

  // 立刻以只读方式打开快照做一次校验，确认可用
  const snap = new DatabaseSync(out, { readOnly: true });
  try {
    const integrity = snap.prepare('PRAGMA integrity_check').get().integrity_check;
    const counts = {};
    for (const name of TABLES) {
      const exists = snap.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
      if (exists) counts[name] = snap.prepare('SELECT COUNT(*) AS n FROM ' + name).get().n;
    }
    console.log('[db] 快照已生成：' + out + '（' + formatBytes(fs.statSync(out).size) + '，integrity=' + integrity + '）');
    console.log('[db] 快照内容：' + Object.entries(counts).map(([k, v]) => k + '=' + v).join('  '));
    if (integrity !== 'ok') process.exitCode = 1;
  } finally {
    snap.close();
  }
}

const args = process.argv.slice(2);
if (args[0] === 'backup') {
  backup(args[1]);
} else if (args.includes('--backup')) {
  backup(args[args.indexOf('--backup') + 1]);
} else {
  inspect(args.includes('--json'));
}
