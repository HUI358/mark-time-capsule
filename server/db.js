'use strict';

/**
 * Mark 印 · 时间胶囊 — 数据访问层（SQLite，Node 内置 node:sqlite）
 * 只负责落库、查库与事务；HTTP 校验与权限编排在 server.js。
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token || ''), 'utf8').digest('hex');
}

function parseJson(value, fallback) {
  try {
    const parsed = JSON.parse(value);
    return parsed == null ? fallback : parsed;
  } catch (_err) {
    return fallback;
  }
}

function rowToCapsule(row) {
  if (!row) return null;
  return {
    id: row.id,
    ownerTokenHash: row.owner_token_hash,
    privateToken: row.private_token,
    publicToken: row.public_token,
    title: row.title,
    paragraphs: parseJson(row.paragraphs_json, []),
    answers: parseJson(row.answers_json, []),
    image: parseJson(row.image_json, { scene: 'sea', seed: 1 }),
    signature: row.signature,
    createdDate: row.created_date,
    openDate: row.open_date,
    isPublic: row.is_public === 1,
    publicConsentAt: row.public_consent_at || null,
    revision: row.revision,
    confirmedAt: row.confirmed_at,
    confirmedTextHash: row.confirmed_text_hash,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    nfcWrittenAt: row.nfc_written_at || null,
    nfcWriteCount: row.nfc_write_count,
    viewCount: row.view_count
  };
}

function rowToReply(row) {
  return { id: row.id, body: row.body, createdAt: row.created_at };
}

class CapsuleStore {
  constructor(dbPath) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
    this.db.exec(schema);
  }

  close() {
    try { this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);'); } catch (_err) { /* ignore */ }
    this.db.close();
  }

  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try { this.db.exec('ROLLBACK'); } catch (_e) { /* ignore */ }
      throw err;
    }
  }

  audit(capsuleId, action, detail, createdAt) {
    this.db.prepare(
      'INSERT INTO audit_log (capsule_id, action, detail_json, created_at) VALUES (?, ?, ?, ?)'
    ).run(capsuleId || null, action, JSON.stringify(detail || {}), createdAt || new Date().toISOString());
  }

  createCapsule(data) {
    return this.transaction(() => {
      this.db.prepare(`
        INSERT INTO capsules (
          id, owner_token_hash, private_token, public_token,
          title, paragraphs_json, answers_json, image_json, signature,
          created_date, open_date, is_public, public_consent_at,
          revision, confirmed_at, confirmed_text_hash,
          created_at, updated_at, nfc_written_at, nfc_write_count, view_count
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, NULL, 0, 0)
      `).run(
        data.id,
        data.ownerTokenHash,
        data.privateToken,
        data.publicToken,
        data.title,
        JSON.stringify(data.paragraphs),
        JSON.stringify(data.answers || []),
        JSON.stringify(data.image),
        data.signature,
        data.createdDate,
        data.openDate,
        data.isPublic ? 1 : 0,
        data.isPublic ? data.publicConsentAt : null,
        data.confirmedAt,
        data.confirmedTextHash,
        data.createdAt,
        data.createdAt
      );
      this.audit(data.id, 'sealed', {
        isPublic: !!data.isPublic,
        paragraphs: data.paragraphs.length,
        scene: data.image.scene,
        revision: 1
      }, data.createdAt);
      if (data.isPublic) {
        this.audit(data.id, 'public_consent_granted', { via: 'seal' }, data.confirmedAt);
      }
      return this.getById(data.id);
    });
  }

  getById(id) {
    return rowToCapsule(this.db.prepare('SELECT * FROM capsules WHERE id = ?').get(id));
  }

  getByOwnerHash(hash) {
    return rowToCapsule(this.db.prepare('SELECT * FROM capsules WHERE owner_token_hash = ?').get(hash));
  }

  getByPrivateToken(token) {
    return rowToCapsule(this.db.prepare('SELECT * FROM capsules WHERE private_token = ?').get(token));
  }

  getActiveByPublicToken(token) {
    return rowToCapsule(this.db.prepare(
      'SELECT * FROM capsules WHERE public_token = ? AND is_public = 1 AND public_consent_at IS NOT NULL'
    ).get(token));
  }

  listByOwnerHashes(hashes) {
    if (!hashes.length) return [];
    const placeholders = hashes.map(() => '?').join(',');
    const rows = this.db.prepare(
      `SELECT * FROM capsules WHERE owner_token_hash IN (${placeholders}) ORDER BY created_at DESC, id ASC LIMIT 100`
    ).all(...hashes);
    return rows.map(rowToCapsule);
  }

  incrementViews(id) {
    this.db.prepare('UPDATE capsules SET view_count = view_count + 1 WHERE id = ?').run(id);
    const row = this.db.prepare('SELECT view_count FROM capsules WHERE id = ?').get(id);
    return row ? row.view_count : 0;
  }

  updateContent(id, fields) {
    return this.transaction(() => {
      this.db.prepare(`
        UPDATE capsules
           SET title = ?, paragraphs_json = ?, image_json = ?, signature = ?,
               confirmed_at = ?, confirmed_text_hash = ?, revision = revision + 1, updated_at = ?
         WHERE id = ?
      `).run(
        fields.title,
        JSON.stringify(fields.paragraphs),
        JSON.stringify(fields.image),
        fields.signature,
        fields.confirmedAt,
        fields.confirmedTextHash,
        fields.updatedAt,
        id
      );
      this.audit(id, 'content_updated', {
        paragraphs: fields.paragraphs.length,
        scene: fields.image.scene,
        revision: fields.revision
      }, fields.updatedAt);
      return this.getById(id);
    });
  }

  grantPublicConsent(id, now) {
    const updated = this.transaction(() => {
      this.db.prepare(
        'UPDATE capsules SET is_public = 1, public_consent_at = ?, updated_at = ? WHERE id = ?'
      ).run(now, now, id);
      this.audit(id, 'public_consent_granted', { via: 'edit' }, now);
      return this.getById(id);
    });
    return updated;
  }

  revokePublic(id, newPublicToken, now) {
    return this.transaction(() => {
      // 撤回公开时同时轮换公开令牌，之前流出去的公开链接立即失效。
      this.db.prepare(
        'UPDATE capsules SET is_public = 0, public_consent_at = NULL, public_token = ?, updated_at = ? WHERE id = ?'
      ).run(newPublicToken, now, id);
      this.audit(id, 'public_revoked', { publicTokenRotated: true }, now);
      return this.getById(id);
    });
  }

  deleteCapsule(id, now) {
    return this.transaction(() => {
      const info = this.db.prepare('DELETE FROM capsules WHERE id = ?').run(id);
      this.audit(id, 'deleted', {}, now);
      return info.changes > 0;
    });
  }

  /* ---------- 回信 ---------- */

  addReply(capsuleId, reply, now) {
    return this.transaction(() => {
      this.db.prepare('INSERT INTO replies (id, capsule_id, body, created_at) VALUES (?, ?, ?, ?)')
        .run(reply.id, capsuleId, reply.body, reply.createdAt || now);
      this.audit(capsuleId, 'reply_added', { replyId: reply.id }, now || reply.createdAt);
      return this.getReply(reply.id);
    });
  }

  getReply(id) {
    const row = this.db.prepare('SELECT * FROM replies WHERE id = ?').get(id);
    return row ? rowToReply(row) : null;
  }

  listReplies(capsuleId) {
    return this.db.prepare('SELECT * FROM replies WHERE capsule_id = ? ORDER BY created_at ASC, rowid ASC LIMIT 100')
      .all(capsuleId).map(rowToReply);
  }

  /* ---------- 表态 ---------- */

  addReaction(capsuleId, reaction, now) {
    return this.transaction(() => {
      this.db.prepare(`
        INSERT INTO reactions (capsule_id, reaction, count, updated_at) VALUES (?, ?, 1, ?)
        ON CONFLICT(capsule_id, reaction) DO UPDATE SET count = count + 1, updated_at = excluded.updated_at
      `).run(capsuleId, reaction, now);
      this.audit(capsuleId, 'reaction_added', { reaction }, now);
      return this.getReactions(capsuleId);
    });
  }

  getReactions(capsuleId) {
    const counts = { received: 0, hug: 0, keep: 0 };
    const rows = this.db.prepare('SELECT reaction, count FROM reactions WHERE capsule_id = ?').all(capsuleId);
    rows.forEach((r) => {
      if (Object.prototype.hasOwnProperty.call(counts, r.reaction)) counts[r.reaction] = r.count;
    });
    return counts;
  }

  /* ---------- NFC 写卡记录 ---------- */

  recordNfcWrite(id, channel, target, now) {
    return this.transaction(() => {
      this.db.prepare(`
        UPDATE capsules SET nfc_written_at = ?, nfc_write_count = nfc_write_count + 1 WHERE id = ?
      `).run(now, id);
      this.audit(id, 'nfc_written', { channel, target }, now);
      return this.getById(id);
    });
  }

  stats() {
    const capsules = this.db.prepare('SELECT COUNT(*) AS n FROM capsules').get().n;
    const publicCapsules = this.db.prepare('SELECT COUNT(*) AS n FROM capsules WHERE is_public = 1').get().n;
    const replies = this.db.prepare('SELECT COUNT(*) AS n FROM replies').get().n;
    return { capsules, publicCapsules, replies };
  }
}

module.exports = { CapsuleStore, hashToken, SCHEMA_PATH };
