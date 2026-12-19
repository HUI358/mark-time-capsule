'use strict';

/**
 * Mark 印 · 时间胶囊 — HTTP 服务（零运行时依赖）
 * 静态页面 + JSON API + SQLite 持久化。
 *
 * 权限模型（三把钥匙）：
 *   1. 管理钥匙 ownerToken：只在封存时返回给本人设备，库中只存 SHA-256；可编辑、公开授权、回信、写卡记录。
 *   2. 专属令牌 privateToken：出现在 /c/<privateToken>，只读；默认仅凭此链接可见，可写入私密 NFC 卡。
 *   3. 公开令牌 publicToken：仅当本人明确同意公开（publicConsent=true）后才生效；撤回公开时轮换，旧链接立即失效。
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { URL } = require('node:url');
const core = require('../public/js/core.js');
const { CapsuleStore, hashToken } = require('./db.js');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const DEFAULT_DB_PATH = path.join(__dirname, '..', 'data', 'mark.sqlite');
const TOKEN_RE = /^[A-Za-z0-9_-]{16,96}$/;
const MAX_JSON_BYTES = 64 * 1024;
const REACTION_KEYS = core.REACTIONS.map((r) => r.key);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

function newToken() {
  return crypto.randomBytes(24).toString('base64url');
}

function newId() {
  return crypto.randomUUID();
}

function nowIso() {
  return new Date().toISOString();
}

function serialOf(id) {
  return 'MK-' + String(id).replace(/-/g, '').slice(0, 6).toUpperCase();
}

function safeEqualHex(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function contentHashOf(data) {
  return crypto.createHash('sha256').update(JSON.stringify({
    title: data.title,
    paragraphs: data.paragraphs,
    image: { scene: data.image.scene, seed: data.image.seed },
    signature: data.signature
  }), 'utf8').digest('hex');
}

function ownerTokenMatches(capsule, req) {
  const token = req.headers['x-owner-token'];
  if (typeof token !== 'string' || token.length < 16 || token.length > 200) return false;
  return safeEqualHex(hashToken(token), capsule.ownerTokenHash);
}

function normalizeAnswersServer(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, core.LIMITS.answersMax).map((item) => {
    const a = item && typeof item === 'object' ? item : {};
    return {
      id: String(a.id || '').slice(0, 20),
      label: String(a.label || '').slice(0, 20),
      step: String(a.step || '').slice(0, 4),
      question: String(a.question || '').slice(0, 200),
      text: core.normalizeAnswer(String(a.text || '')).slice(0, core.LIMITS.answerMax)
    };
  });
}

function ownerView(store, c) {
  return {
    id: c.id,
    serial: serialOf(c.id),
    title: c.title,
    paragraphs: c.paragraphs,
    answers: c.answers,
    image: c.image,
    signature: c.signature,
    createdDate: c.createdDate,
    openDate: c.openDate,
    isPublic: c.isPublic,
    publicConsentAt: c.publicConsentAt,
    revision: c.revision,
    confirmedAt: c.confirmedAt,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    sealedAt: c.createdAt,
    nfcWrittenAt: c.nfcWrittenAt,
    nfcWriteCount: c.nfcWriteCount,
    viewCount: c.viewCount,
    role: 'owner',
    privateUrl: '/c/' + c.privateToken,
    publicUrl: c.isPublic ? '/c/' + c.publicToken : null,
    publicToken: c.isPublic ? c.publicToken : null,
    reactions: store.getReactions(c.id),
    replies: store.listReplies(c.id)
  };
}

/* 读者视角：永远不包含管理信息、原话来源、回信、公开令牌。 */
function readView(store, c, role) {
  return {
    id: c.id,
    serial: serialOf(c.id),
    title: c.title,
    paragraphs: c.paragraphs,
    image: c.image,
    signature: c.signature,
    createdDate: c.createdDate,
    openDate: c.openDate,
    isPublic: role === 'visitor' ? true : c.isPublic,
    revision: c.revision,
    createdAt: c.createdAt,
    sealedAt: c.createdAt,
    nfcWriteCount: c.nfcWriteCount,
    viewCount: c.viewCount,
    role: role,
    reactions: store.getReactions(c.id),
    replies: []
  };
}

function ownerSummary(store, c) {
  return {
    id: c.id,
    serial: serialOf(c.id),
    title: c.title,
    excerpt: core.buildExcerpt(c.paragraphs, 48),
    createdDate: c.createdDate,
    openDate: c.openDate,
    isPublic: c.isPublic,
    revision: c.revision,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    sealedAt: c.createdAt,
    nfcWrittenAt: c.nfcWrittenAt,
    nfcWriteCount: c.nfcWriteCount,
    viewCount: c.viewCount,
    role: 'owner',
    privateUrl: '/c/' + c.privateToken,
    publicUrl: c.isPublic ? '/c/' + c.publicToken : null,
    publicToken: c.isPublic ? c.publicToken : null,
    reactions: store.getReactions(c.id)
  };
}

class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details || null;
  }
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const contentType = String(req.headers['content-type'] || '');
    if (!/^application\/json\b/i.test(contentType)) {
      reject(new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', '请求需要使用 JSON 格式。'));
      req.resume();
      return;
    }
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > MAX_JSON_BYTES) {
      reject(new HttpError(413, 'PAYLOAD_TOO_LARGE', '内容太长了，请精简一些。'));
      req.resume();
      return;
    }
    let size = 0;
    const chunks = [];
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > MAX_JSON_BYTES) {
        done = true;
        reject(new HttpError(413, 'PAYLOAD_TOO_LARGE', '内容太长了，请精简一些。'));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(new HttpError(400, 'BAD_JSON', '请求内容格式不正确。'));
        }
        resolve(parsed);
      } catch (_err) {
        reject(new HttpError(400, 'BAD_JSON', '请求内容不是合法的 JSON。'));
      }
    });
    req.on('error', () => {
      if (done) return;
      done = true;
      reject(new HttpError(400, 'REQUEST_ERROR', '请求读取失败。'));
    });
  });
}

function baseHeaders(extra) {
  return Object.assign({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  }, extra || {});
}

function sendJson(res, status, payload, extraHeaders) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, baseHeaders(Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow'
  }, extraHeaders || {})));
  res.end(body);
}

function sendError(res, status, code, message, extra) {
  sendJson(res, status, Object.assign({ error: code, message: message }, extra || {}));
}

function sendText(res, status, text, extra) {
  const body = Buffer.from(text, 'utf8');
  res.writeHead(status, baseHeaders(Object.assign({
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store'
  }, extra || {})));
  res.end(body);
}

function servedDateDiff(dateStr) {
  const a = Date.parse(dateStr + 'T00:00:00Z');
  const b = Date.parse(core.todayString() + 'T00:00:00Z');
  return Math.abs(a - b) / 86400000;
}

function validateCreatePayload(body) {
  if (body.confirmed !== true) {
    throw new HttpError(400, 'NEED_CONFIRMATION', '必须由本人确认后，才能封存这封信。');
  }
  const title = core.normalizeAnswer(body.title);
  if (!Array.isArray(body.paragraphs)) {
    throw new HttpError(400, 'INVALID_LETTER', '正文格式不正确。');
  }
  const paragraphs = body.paragraphs.map((p) => core.normalizeAnswer(p)).filter(Boolean);
  const checked = core.validateLetter({ title, paragraphs });
  if (!checked.ok) {
    throw new HttpError(400, 'INVALID_LETTER', checked.errors[0], checked.errors);
  }
  const createdDate = body.createdDate === undefined ? core.todayString() : String(body.createdDate);
  if (!core.isValidDateString(createdDate)) {
    throw new HttpError(400, 'INVALID_DATE', '写信日期格式不正确。');
  }
  if (servedDateDiff(createdDate) > 1.5) {
    throw new HttpError(400, 'INVALID_DATE', '写信日期需要是今天。');
  }
  const isPublic = body.visibility === 'public';
  if (body.visibility !== undefined && body.visibility !== 'private' && body.visibility !== 'public') {
    throw new HttpError(400, 'INVALID_VISIBILITY', '可见范围只能是仅本人可见或同意公开。');
  }
  if (isPublic && body.publicConsent !== true) {
    throw new HttpError(400, 'NEED_PUBLIC_CONSENT', '公开胶囊必须由本人单独勾选同意，默认不会公开。');
  }
  return {
    title,
    paragraphs,
    answers: normalizeAnswersServer(body.answers),
    image: core.normalizeImageSpec(body.image),
    createdDate,
    openDate: core.addYearsToDate(createdDate, 10),
    signature: createdDate.slice(0, 4) + ' 年的你',
    isPublic
  };
}

function createApp(options) {
  options = options || {};
  const dbPath = options.dbPath || process.env.MARK_DB_PATH || DEFAULT_DB_PATH;
  const publicDir = options.publicDir ? path.resolve(options.publicDir) : PUBLIC_DIR;
  const store = new CapsuleStore(dbPath);

  async function handleApi(req, res, url) {
    const { pathname } = url;
    const method = req.method || 'GET';

    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        service: 'mark-time-capsule',
        version: core.VERSION,
        storage: 'sqlite',
        stats: store.stats(),
        time: nowIso()
      });
    }

    if (pathname === '/api/capsules' && method === 'POST') {
      const body = await readJson(req);
      const data = validateCreatePayload(body);
      const now = nowIso();
      const ownerToken = newToken();
      const privateToken = newToken();
      const publicToken = newToken();
      const record = {
        id: newId(),
        ownerTokenHash: hashToken(ownerToken),
        privateToken,
        publicToken,
        title: data.title,
        paragraphs: data.paragraphs,
        answers: data.answers,
        image: data.image,
        signature: data.signature,
        createdDate: data.createdDate,
        openDate: data.openDate,
        isPublic: data.isPublic,
        publicConsentAt: data.isPublic ? now : null,
        confirmedAt: now,
        confirmedTextHash: '',
        createdAt: now
      };
      record.confirmedTextHash = contentHashOf(record);
      const row = store.createCapsule(record);
      return sendJson(res, 201, {
        capsule: ownerView(store, row),
        ownerToken,
        privateToken,
        privateUrl: '/c/' + privateToken,
        publicUrl: row.isPublic ? '/c/' + row.publicToken : null
      });
    }

    if (pathname === '/api/capsules/mine' && method === 'POST') {
      const body = await readJson(req);
      const tokens = Array.isArray(body.ownerTokens) ? body.ownerTokens : [];
      if (tokens.length > 100) throw new HttpError(400, 'TOO_MANY_TOKENS', '一次最多查询 100 枚胶囊。');
      const hashes = Array.from(new Set(tokens
        .filter((t) => typeof t === 'string' && TOKEN_RE.test(t))
        .map((t) => hashToken(t))));
      const rows = store.listByOwnerHashes(hashes);
      return sendJson(res, 200, { capsules: rows.map((row) => ownerSummary(store, row)) });
    }

    let match = pathname.match(/^\/api\/capsules\/by-token\/([^/]+)$/);
    if (match && method === 'GET') {
      let token;
      try { token = decodeURIComponent(match[1]); } catch (_e) { throw new HttpError(400, 'BAD_TOKEN', '链接格式不正确。'); }
      if (!TOKEN_RE.test(token)) throw new HttpError(404, 'NOT_FOUND', '没有找到这枚时间胶囊。');
      let row = store.getByPrivateToken(token);
      if (row) {
        const owner = ownerTokenMatches(row, req);
        const views = store.incrementViews(row.id);
        row = Object.assign({}, row, { viewCount: views });
        return sendJson(res, 200, { capsule: owner ? ownerView(store, row) : readView(store, row, 'reader') });
      }
      row = store.getActiveByPublicToken(token);
      if (row) {
        const owner = ownerTokenMatches(row, req);
        const views = store.incrementViews(row.id);
        row = Object.assign({}, row, { viewCount: views });
        return sendJson(res, 200, { capsule: owner ? ownerView(store, row) : readView(store, row, 'visitor') });
      }
      throw new HttpError(404, 'NOT_FOUND', '没有找到这枚时间胶囊，或它尚未公开。');
    }

    match = pathname.match(/^\/api\/capsules\/([^/]+)\/replies$/);
    if (match && method === 'POST') {
      const body = await readJson(req);
      const capsule = store.getById(match[1]);
      if (!capsule) throw new HttpError(404, 'NOT_FOUND', '没有找到这枚时间胶囊。');
      if (!ownerTokenMatches(capsule, req)) {
        throw new HttpError(403, 'FORBIDDEN', '只有持有管理钥匙的本人可以写回信。');
      }
      const text = core.normalizeAnswer(body.body);
      if (!text) throw new HttpError(400, 'EMPTY_REPLY', '回信内容不能为空。');
      if (core.charLength(text) > core.LIMITS.replyMax) {
        throw new HttpError(400, 'REPLY_TOO_LONG', '回信请控制在 ' + core.LIMITS.replyMax + ' 字以内。');
      }
      const now = nowIso();
      const reply = store.addReply(capsule.id, { id: newId(), body: text, createdAt: now }, now);
      return sendJson(res, 201, { reply });
    }

    match = pathname.match(/^\/api\/capsules\/([^/]+)\/reactions$/);
    if (match && method === 'POST') {
      const body = await readJson(req);
      const token = typeof body.token === 'string' ? body.token : '';
      const reaction = String(body.reaction || '');
      if (!REACTION_KEYS.includes(reaction)) {
        throw new HttpError(400, 'INVALID_REACTION', '不认识这种表态。');
      }
      if (!TOKEN_RE.test(token)) throw new HttpError(404, 'NOT_FOUND', '没有找到这枚时间胶囊。');
      let capsule = store.getByPrivateToken(token);
      if (!capsule) capsule = store.getActiveByPublicToken(token);
      if (!capsule || capsule.id !== match[1]) throw new HttpError(404, 'NOT_FOUND', '没有找到这枚时间胶囊。');
      const counts = store.addReaction(capsule.id, reaction, nowIso());
      return sendJson(res, 200, { reactions: counts });
    }

    match = pathname.match(/^\/api\/capsules\/([^/]+)\/nfc$/);
    if (match && method === 'POST') {
      const body = await readJson(req);
      const capsule = store.getById(match[1]);
      if (!capsule) throw new HttpError(404, 'NOT_FOUND', '没有找到这枚时间胶囊。');
      if (!ownerTokenMatches(capsule, req)) {
        throw new HttpError(403, 'FORBIDDEN', '只有持有管理钥匙的本人可以记录写卡。');
      }
      const channel = body.channel === 'webnfc' ? 'webnfc' : 'manual';
      const target = body.target === 'public' ? 'public' : 'private';
      if (target === 'public' && !capsule.isPublic) {
        throw new HttpError(400, 'NOT_PUBLIC', '尚未同意公开，不能写入公开卡。');
      }
      const updated = store.recordNfcWrite(capsule.id, channel, target, nowIso());
      return sendJson(res, 200, { capsule: ownerView(store, updated) });
    }

    match = pathname.match(/^\/api\/capsules\/([^/]+)$/);
    if (match && (method === 'PATCH' || method === 'DELETE')) {
      const capsule = store.getById(match[1]);
      if (!capsule) throw new HttpError(404, 'NOT_FOUND', '没有找到这枚时间胶囊。');
      if (!ownerTokenMatches(capsule, req)) {
        throw new HttpError(403, 'FORBIDDEN', '只有持有管理钥匙的本人可以修改这枚胶囊。');
      }
      if (method === 'DELETE') {
        store.deleteCapsule(capsule.id, nowIso());
        return sendJson(res, 200, { ok: true });
      }

      const body = await readJson(req);
      const now = nowIso();

      // 1) 计算内容变更并完成全部校验，校验不过不落任何一笔写入。
      let nextTitle = capsule.title;
      let nextParagraphs = capsule.paragraphs;
      let nextImage = capsule.image;
      if (body.title !== undefined) nextTitle = core.normalizeAnswer(body.title);
      if (body.paragraphs !== undefined) {
        if (!Array.isArray(body.paragraphs)) throw new HttpError(400, 'INVALID_LETTER', '正文格式不正确。');
        nextParagraphs = body.paragraphs.map((p) => core.normalizeAnswer(p)).filter(Boolean);
      }
      if (body.image !== undefined) nextImage = core.normalizeImageSpec(body.image);
      const nextSignature = capsule.createdDate.slice(0, 4) + ' 年的你';
      const contentChanged = nextTitle !== capsule.title ||
        JSON.stringify(nextParagraphs) !== JSON.stringify(capsule.paragraphs) ||
        nextImage.scene !== capsule.image.scene || nextImage.seed !== capsule.image.seed ||
        nextSignature !== capsule.signature;
      if (contentChanged) {
        if (body.confirmed !== true) {
          throw new HttpError(400, 'NEED_CONFIRMATION', '修改文字或配图后，需要本人再次确认才能保存。');
        }
        const checked = core.validateLetter({ title: nextTitle, paragraphs: nextParagraphs });
        if (!checked.ok) throw new HttpError(400, 'INVALID_LETTER', checked.errors[0], checked.errors);
      }

      let nextVisibility = capsule.isPublic ? 'public' : 'private';
      if (body.visibility !== undefined) {
        if (body.visibility !== 'private' && body.visibility !== 'public') {
          throw new HttpError(400, 'INVALID_VISIBILITY', '可见范围只能是仅本人可见或同意公开。');
        }
        nextVisibility = body.visibility;
      }
      const grantingPublic = nextVisibility === 'public' && !capsule.isPublic;
      if (grantingPublic && body.publicConsent !== true) {
        throw new HttpError(400, 'NEED_PUBLIC_CONSENT', '公开胶囊必须由本人单独勾选同意。');
      }
      const revokingPublic = nextVisibility === 'private' && capsule.isPublic;

      // 2) 应用变更。
      let row = capsule;
      if (contentChanged) {
        const newRevision = capsule.revision + 1;
        row = store.updateContent(capsule.id, {
          title: nextTitle,
          paragraphs: nextParagraphs,
          image: nextImage,
          signature: nextSignature,
          confirmedAt: now,
          confirmedTextHash: contentHashOf({ title: nextTitle, paragraphs: nextParagraphs, image: nextImage, signature: nextSignature }),
          updatedAt: now,
          revision: newRevision
        });
      }
      if (grantingPublic) {
        row = store.grantPublicConsent(capsule.id, now);
      } else if (revokingPublic) {
        row = store.revokePublic(capsule.id, newToken(), now);
      }
      row = store.getById(capsule.id) || row;
      return sendJson(res, 200, { capsule: ownerView(store, row) });
    }

    if (pathname.startsWith('/api/')) {
      if (['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) {
        throw new HttpError(method === 'GET' ? 404 : 405, method === 'GET' ? 'NOT_FOUND' : 'METHOD_NOT_ALLOWED', '接口不存在或方法不支持。');
      }
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', '方法不支持。');
    }
    throw new HttpError(404, 'NOT_FOUND', '接口不存在。');
  }

  function serveFile(req, res, filePath, options) {
    const opts = options || {};
    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) return sendText(res, 404, '404 · 没有找到这个页面');
      const ext = path.extname(filePath).toLowerCase();
      const headers = baseHeaders({
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': stat.size,
        'Cache-Control': opts.cache || 'no-cache'
      });
      if (opts.noindex) headers['X-Robots-Tag'] = 'noindex, nofollow';
      res.writeHead(200, headers);
      if (req.method === 'HEAD') return res.end();
      const stream = fs.createReadStream(filePath);
      stream.on('error', () => { try { res.destroy(); } catch (_e) { /* ignore */ } });
      stream.pipe(res);
    });
  }

  function handleStatic(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendText(res, 405, '405 · 方法不支持', { Allow: 'GET, HEAD' });
    }
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch (_e) { return sendText(res, 400, '400 · 地址格式不正确'); }
    if (pathname === '/' || pathname === '/index.html' || /^\/c\/[^/]+\/?$/.test(pathname)) {
      const indexPath = path.join(publicDir, 'index.html');
      return serveFile(req, res, indexPath, { cache: 'no-cache', noindex: true });
    }
    if (pathname === '/favicon.ico') {
      return serveFile(req, res, path.join(publicDir, 'assets', 'favicon.svg'), { cache: 'public, max-age=86400' });
    }
    if (pathname.includes('\0')) return sendText(res, 400, '400 · 地址格式不正确');
    const rel = pathname.replace(/^\/+/, '');
    const filePath = path.resolve(publicDir, rel);
    if (!(filePath === publicDir || filePath.startsWith(publicDir + path.sep))) {
      return sendText(res, 403, '403 · 禁止访问');
    }
    const cache = /[\\/]assets[\\/]fonts[\\/]/.test(filePath) || /[\\/]assets[\\/]art[\\/]/.test(filePath)
      ? 'public, max-age=604800'
      : 'no-cache';
    return serveFile(req, res, filePath, { cache });
  }

  const server = http.createServer((req, res) => {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch (_err) {
      return sendText(res, 400, '400 · 请求地址不正确');
    }
    if (url.pathname.startsWith('/api/')) {
      Promise.resolve()
        .then(() => handleApi(req, res, url))
        .catch((err) => {
          if (res.headersSent) { try { res.end(); } catch (_e) { /* ignore */ } return; }
          if (err instanceof HttpError) {
            sendError(res, err.status, err.code, err.message, err.details ? { details: err.details } : null);
          } else {
            console.error('[api] unexpected error:', err && err.message ? err.message : err);
            sendError(res, 500, 'INTERNAL_ERROR', '服务刚刚开了个小差，请稍后再试。');
          }
        });
      return;
    }
    handleStatic(req, res, url);
  });

  return {
    server,
    store,
    listen(port, host) {
      return new Promise((resolve, reject) => {
        const onError = (err) => { server.removeListener('listening', onListening); reject(err); };
        const onListening = () => { server.removeListener('error', onError); resolve(server.address()); };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(port === undefined ? 8787 : port, host || '127.0.0.1');
      });
    },
    close() {
      return new Promise((resolve) => {
        server.close(() => {
          try { store.close(); } catch (_e) { /* ignore */ }
          resolve();
        });
        if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      });
    }
  };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8787);
  // 托管/容器环境会注入 PORT，此时默认绑定 0.0.0.0 以便公网反向代理访问；
  // 本机直接 `npm start`（未设 PORT）仍只监听 127.0.0.1，避免无意暴露。
  const host = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
  const app = createApp();
  app.listen(port, host).then(() => {
    console.log('[mark-time-capsule] 服务已启动：http://' + (host === '0.0.0.0' ? '0.0.0.0' : host) + ':' + port + (host === '0.0.0.0' ? '（监听全部网卡，可由反向代理转发）' : ''));
    console.log('[mark-time-capsule] 数据库：' + (process.env.MARK_DB_PATH || DEFAULT_DB_PATH));
  }).catch((err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.error('[mark-time-capsule] 端口 ' + port + ' 已被占用。可以换一个端口：PORT=8790 npm start');
    } else {
      console.error('[mark-time-capsule] 启动失败：', err);
    }
    process.exit(1);
  });
  const shutdown = () => {
    app.close().then(() => process.exit(0)).catch(() => process.exit(1));
    setTimeout(() => process.exit(1), 3000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createApp, contentHashOf, serialOf, TOKEN_RE, DEFAULT_DB_PATH };
