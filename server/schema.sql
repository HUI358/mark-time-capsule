-- Mark 印 · 时间胶囊 — SQLite 数据结构
-- 运行时会由 server/db.js 自动执行本文件（幂等）。

PRAGMA foreign_keys = ON;

-- 一枚胶囊 = 一封写给十年后的信
CREATE TABLE IF NOT EXISTS capsules (
  id                  TEXT PRIMARY KEY,                 -- UUID v4
  owner_token_hash    TEXT NOT NULL UNIQUE,             -- 管理钥匙的 SHA-256（不落明文）
  private_token       TEXT NOT NULL UNIQUE,             -- 专属只读链接令牌（默认仅凭链接可见）
  public_token        TEXT NOT NULL UNIQUE,             -- 公开链接令牌（仅在同意公开后生效；撤回时轮换）
  title               TEXT NOT NULL,
  paragraphs_json     TEXT NOT NULL,                    -- JSON 字符串数组
  answers_json        TEXT NOT NULL,                    -- JSON 原话来源：[{id,label,step,question,text}]
  image_json          TEXT NOT NULL,                    -- JSON 配图参数：{scene, seed}
  signature           TEXT NOT NULL,
  created_date        TEXT NOT NULL,                    -- YYYY-MM-DD 写信日
  open_date           TEXT NOT NULL,                    -- YYYY-MM-DD 十年后可开启日
  is_public           INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0, 1)),
  public_consent_at   TEXT,                             -- 本人同意公开的时间；为空 = 未同意公开
  revision            INTEGER NOT NULL DEFAULT 1,       -- 内容修订号
  confirmed_at        TEXT NOT NULL,                    -- 本人最近一次确认文字的时间
  confirmed_text_hash TEXT NOT NULL,                    -- 确认时正文的 SHA-256（标题 + 段落）
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL,
  nfc_written_at      TEXT,                             -- 最近一次写入 NFC 卡的时间
  nfc_write_count     INTEGER NOT NULL DEFAULT 0,
  view_count          INTEGER NOT NULL DEFAULT 0,
  CHECK (is_public = 0 OR (public_consent_at IS NOT NULL AND public_consent_at <> ''))
);

CREATE INDEX IF NOT EXISTS idx_capsules_created_at ON capsules (created_at DESC);

-- 读信的人留下的回信（仅管理钥匙持有者可写；不对外公开）
CREATE TABLE IF NOT EXISTS replies (
  id          TEXT PRIMARY KEY,
  capsule_id  TEXT NOT NULL REFERENCES capsules (id) ON DELETE CASCADE,
  body        TEXT NOT NULL,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_replies_capsule ON replies (capsule_id, created_at);

-- 读信表态计数（属于胶囊本身，不记录任何访客身份）
CREATE TABLE IF NOT EXISTS reactions (
  capsule_id  TEXT NOT NULL REFERENCES capsules (id) ON DELETE CASCADE,
  reaction    TEXT NOT NULL CHECK (reaction IN ('received', 'hug', 'keep')),
  count       INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (capsule_id, reaction)
);

-- 审计流水：只记录动作与必要信息，绝不写入任何令牌或正文
CREATE TABLE IF NOT EXISTS audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  capsule_id  TEXT,
  action      TEXT NOT NULL,
  detail_json TEXT NOT NULL DEFAULT '{}',
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_capsule ON audit_log (capsule_id, created_at);
