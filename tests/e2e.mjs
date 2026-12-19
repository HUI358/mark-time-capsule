/**
 * 端到端验收脚本：真实浏览器（本机 Edge / Chrome）走完整个「Mark 印 · 时间胶囊」流程，并产出交付截图。
 *
 * 运行：
 *   npm run test:e2e     # 跑完整流程 + 断言 + 生成 screenshots/*.png
 *   npm run shots        # 只负责把 screenshots/*.png 重新拍一遍（仍会检查控制台错误）
 *
 * 说明：脚本自带一台临时服务（临时 SQLite 数据库 + 一枚公开示例胶囊），
 * 不会动 data/mark.sqlite，也不需要先 npm start。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SHOTS_DIR = path.join(ROOT, 'screenshots');
const SHOTS_ONLY = process.argv.includes('--shots-only');

const { createApp } = require('../server/server.js');
const { seedDemo } = require('../server/seed.js');
const core = require('../public/js/core.js');

// 已知噪音：Chromium 无头模式下发生过文件下载后，关闭上下文会抛出一次
// TargetClosedError（页面已关闭，属于 Playwright 内部清理时的 Promise 拒绝），
// 与页面功能无关，这里只吞掉这一种，其它未处理拒绝仍会打印出来。
process.on('unhandledRejection', (err) => {
  const msg = err && err.message ? String(err.message) : String(err);
  if ((err && err.name === 'TargetClosedError') || /Target page, context or browser has been closed/.test(msg)) return;
  console.error('[e2e] 未处理的 Promise 拒绝：', err);
});

const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };

const ANSWERS = [
  '最近在做一个自己的小产品，白天上班晚上写代码，有点累但很踏实。',
  '我想守住的是：不管多忙，每周都陪爸妈吃一顿饭，不敷衍。',
  '正在把那个小产品一点点做出来，希望它明年能自己养活自己。',
  '别怕，慢慢来。你当年熬过的夜，都算数。'
];
const EDITED_TITLE = '先把日子过得像自己';
const EDITED_BODY = [
  '最近在做一个自己的小产品，白天上班晚上写代码，有点累但很踏实。',
  '我想守住的是：不管多忙，每周都陪爸妈吃一顿饭，不敷衍。',
  '正在把那个小产品一点点做出来，希望它明年能自己养活自己。',
  '别怕，慢慢来。你当年熬过的夜，都算数。'
].join('\n\n');

let passed = 0;
const failures = [];
function check(condition, message) {
  if (condition) {
    passed += 1;
    console.log('  ✓ ' + message);
    return;
  }
  if (SHOTS_ONLY) {
    console.log('  ! ' + message + '（--shots-only 模式仅提示）');
    return;
  }
  failures.push(message);
  console.error('  ✗ ' + message);
}

function findBrowser() {
  const candidates = [
    process.env.EDGE_PATH,
    process.env.CHROME_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
  ].filter(Boolean);
  const hit = candidates.find((p) => fs.existsSync(p));
  if (!hit) throw new Error('没有找到可用的 Edge / Chrome，可用环境变量 EDGE_PATH 或 CHROME_PATH 指定浏览器路径。');
  return hit;
}

async function shot(page, name, options = {}) {
  const file = path.join(SHOTS_DIR, name);
  await page.screenshot({ path: file, animations: 'disabled', ...options });
  const kb = Math.round(fs.statSync(file).size / 1024);
  console.log('  · 截图 ' + name + '（' + kb + ' KB）');
}

async function settle(page, ms = 180) {
  await page.evaluate(() => (document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true));
  if (ms) await page.waitForTimeout(ms);
}

async function scrollCapsule(page, where) {
  await page.evaluate((w) => {
    const b = document.getElementById('cwBody');
    if (!b) return;
    b.style.scrollBehavior = 'auto';
    b.scrollTop = w === 'top' ? 0 : b.scrollHeight;
  }, where);
  await page.waitForTimeout(220);
}

async function waitComposer(page) {
  await page.waitForFunction(() => {
    const i = document.getElementById('chatInput');
    const c = document.getElementById('chatComposer');
    return !!(i && !i.disabled && c && !c.classList.contains('is-hidden'));
  }, null, { timeout: 10000 });
}

async function waitToastGone(page) {
  try {
    await page.waitForFunction(() => {
      const t = document.getElementById('toast');
      return !t || !t.classList.contains('is-show');
    }, null, { timeout: 4500 });
  } catch (_e) { /* 超时忽略：不影响后续流程 */ }
}

async function waitRevealDone(page) {
  await page.waitForSelector('#cwBody[data-reveal="done"]', { state: 'attached', timeout: 30000 });
  await settle(page, 200);
}

function wire(page, tag, errors) {
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    if (/the server responded with a status of 404/i.test(text)) return; // 预期内的 404（不存在页 / 无头请求）
    errors.push('[' + tag + '][console] ' + text);
  });
  page.on('pageerror', (e) => errors.push('[' + tag + '][pageerror] ' + (e && e.message)));
  page.on('response', (r) => {
    if (r.status() >= 400 && !(tag === '404' && r.status() === 404)) {
      errors.push('[' + tag + '][http ' + r.status() + '] ' + r.url());
    }
  });
}

async function run() {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  for (const f of fs.readdirSync(SHOTS_DIR)) {
    if (/^(0\d|1\d|2\d|3\d|_smoke)-.*\.png$/.test(f) || f === 'sample-postcard.png') fs.unlinkSync(path.join(SHOTS_DIR, f));
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mark-e2e-'));
  const dbPath = path.join(tmpDir, 'e2e.sqlite');
  const app = createApp({ dbPath });
  seedDemo(app.store);
  const addr = await app.listen(0, '127.0.0.1');
  const base = 'http://127.0.0.1:' + addr.port;
  const demoUrl = base + '/c/' + core.DEMO_PUBLIC_TOKEN;
  console.log('临时服务：' + base + '  数据库：' + dbPath);

  const executablePath = findBrowser();
  console.log('浏览器：' + executablePath);
  const browser = await chromium.launch({ executablePath, headless: true });
  const errors = [];
  const owner = { url: '' };

  try {
    /* ============================================================
     * 1. 桌面端完整流程：首页 → 对话 → 原话编辑 → 配图封存 → 对话式胶囊页
     * ============================================================ */
    console.log('\n[1/7] 桌面端完整流程');
    const ctx = await browser.newContext({ viewport: DESKTOP, locale: 'zh-CN', colorScheme: 'light' });
    const page = await ctx.newPage();
    wire(page, 'flow', errors);

    await page.goto(base + '/', { waitUntil: 'networkidle' });
    await settle(page, 250);
    check(await page.locator('#homeView').isVisible(), '首页可见');
    check(await page.locator('#heroPostcard svg').count() === 1, '首页主视觉已渲染明信片');
    await shot(page, '01-home-light.png');

    // 明暗主题切换
    await page.click('#themeToggle');
    await page.waitForTimeout(380);
    check(await page.getAttribute('html', 'data-theme') === 'dark', '点击切换按钮后进入深色主题');
    check(await page.evaluate(() => localStorage.getItem('mark.theme.v1')) === 'dark', '主题偏好写入 localStorage');
    await shot(page, '02-home-dark.png');
    await page.click('#themeToggle');
    await page.waitForTimeout(380);
    check(await page.getAttribute('html', 'data-theme') === 'light', '再次点击回到浅色主题');
    await shot(page, '03-home-full-light.png', { fullPage: true });

    // 开始写信
    await page.click('#startBtn');
    await page.waitForSelector('#builderView:not(.hidden)');
    await page.waitForSelector('[data-chat-act="start"]');
    await settle(page);
    await page.click('[data-chat-act="start"]');

    for (let i = 0; i < ANSWERS.length; i++) {
      await waitComposer(page);
      await page.fill('#chatInput', ANSWERS[i]);
      await page.click('#chatSend');
    }
    await page.waitForSelector('#chatBody [data-chat-act="finish"]:not([disabled])', { timeout: 12000 });
    await settle(page);
    await shot(page, '04-chat-light.png');

    // 整理成信 → 原话编辑
    await page.locator('#chatBody [data-chat-act="finish"]:not([disabled])').last().click();
    await page.waitForSelector('#stageEditor:not(.hidden)', { timeout: 8000 });
    await settle(page, 250);
    check((await page.inputValue('#editorTitle')).length > 0, '整理后的信有标题：' + (await page.inputValue('#editorTitle')));
    check((await page.textContent('#verbatimBadge')).includes('原话整理 · 未改一字'), '刚整理完标记为「原话整理 · 未改一字」');
    const bodyText = await page.inputValue('#letterBody');
    check(ANSWERS.every((a) => bodyText.includes(a.replace(/[。.]$/, ''))), '四段正文都来自用户原话');
    await shot(page, '05-editor-light.png');

    await page.click('#themeToggle');
    await page.waitForTimeout(380);
    await shot(page, '06-editor-dark.png');
    await page.click('#themeToggle');
    await page.waitForTimeout(380);

    // 改标题与正文 → 标记更新
    await page.fill('#editorTitle', EDITED_TITLE);
    await page.fill('#letterBody', EDITED_BODY);
    await page.waitForTimeout(200);
    check((await page.textContent('#verbatimBadge')).includes('已按你的修改更新'), '修改文字后标记为「已按你的修改更新」');
    await page.click('#editorNext');
    await page.waitForSelector('#stageSeal:not(.hidden)');
    await settle(page, 300);

    // 配图与封存
    await page.click('#sceneGrid .scene-option[data-scene="stars"]');
    await page.waitForTimeout(250);
    check((await page.textContent('#sceneCaption')).startsWith('夜航星图'), '切换配图意象后说明文字同步更新');
    await shot(page, '07-seal-light.png');

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await settle(page, 250);
    check(await page.isDisabled('#sealBtn'), '未勾选本人确认前，封存按钮禁用');
    await shot(page, '08-seal-confirm-light.png');

    // 选择公开：必须单独同意
    await page.click('#visibilityGrid .visibility-card[data-vis="public"]');
    await page.waitForTimeout(150);
    await page.click('label[for="confirmTruth"]');
    await page.waitForTimeout(150);
    check(await page.isDisabled('#sealBtn'), '公开胶囊只勾选本人确认、未同意公开时仍不可封存');
    await page.click('#publicConsentWrap');
    await page.waitForTimeout(150);
    check(!(await page.isDisabled('#sealBtn')), '本人确认 + 单独同意公开后，封存按钮可用');
    await page.click('#themeToggle');
    await page.waitForTimeout(380);
    await shot(page, '09-seal-confirm-dark.png');
    await page.click('#themeToggle');
    await page.waitForTimeout(380);

    await page.click('#sealBtn');
    await page.waitForSelector('#sealModal:not([hidden])');
    await settle(page, 300);
    check((await page.textContent('#sealModalSummary')).includes(EDITED_TITLE), '封存确认弹窗列出最终标题');
    await shot(page, '10-seal-modal.png');

    await page.click('#sealConfirmBtn');
    await page.waitForURL(/\/c\/[A-Za-z0-9_-]{16,}/, { timeout: 10000 });
    owner.url = page.url();
    await waitRevealDone(page);
    check(owner.url !== base + '/', '封存后进入专属链接 ' + owner.url.replace(base, '').slice(0, 22) + '…');
    check((await page.textContent('.capsule-serial')).includes('本人管理页'), '持有管理钥匙时显示「本人管理页」');
    check((await page.textContent('.capsule-status')).includes('已公开'), '同意公开后状态为「已公开」');
    check(await page.locator('#cwBody .msg--out').count() === 4, '对话式页面逐条呈现 4 段信件');
    check(await page.locator('#cwBody .postcard-msg').count() === 1, '信中附有明信片配图');
    check(await page.locator('.capsule-stamp').count() === 1, '信末有时光邮戳与封存编号');

    // 主人视角：浅色 / 深色
    await scrollCapsule(page, 'top');
    await shot(page, '11-capsule-owner-top-light.png');
    await scrollCapsule(page, 'bottom');
    await shot(page, '12-capsule-owner-bottom-light.png');

    await page.click('#themeToggle');
    await page.waitForTimeout(400);
    await scrollCapsule(page, 'top');
    await shot(page, '13-capsule-owner-top-dark.png');
    await scrollCapsule(page, 'bottom');
    await shot(page, '14-capsule-owner-bottom-dark.png');

    // 回信（仅主人）
    await page.fill('#replyInput', '读到这里，忽然想起那天厨房里的味道。');
    await page.click('#replySend');
    await page.waitForSelector('.msg--reply', { timeout: 8000 });
    await page.waitForTimeout(500);
    check(await page.locator('.msg--reply').count() === 1, '回信已写入对话流');
    await scrollCapsule(page, 'bottom');
    await shot(page, '15-capsule-owner-reply-dark.png');

    // NFC 面板
    await page.click('#themeToggle');
    await page.waitForTimeout(400);
    await page.click('[data-cap-act="nfc"]');
    await page.waitForSelector('#nfcModal:not([hidden])');
    await settle(page, 450);
    check(await page.locator('#nfcQr img').count() === 1, 'NFC 面板生成了只读链接二维码');
    const nfcPrivateUrl = (await page.textContent('#nfcUrl')).trim();
    check(nfcPrivateUrl.startsWith(base + '/c/') && nfcPrivateUrl === owner.url, '默认写入的是专属只读链接（不含管理钥匙）');
    check(await page.isDisabled('#nfcWriteBtn'), '电脑浏览器没有 Web NFC 时，直接写卡按钮禁用并给出说明');
    await shot(page, '16-nfc-light.png');

    // 切到公开卡（已同意公开才可选）
    await page.click('#nfcTarget label:nth-of-type(2)');
    await page.waitForTimeout(300);
    const nfcPublicUrl = (await page.textContent('#nfcUrl')).trim();
    check(nfcPublicUrl.startsWith(base + '/c/') && nfcPublicUrl !== nfcPrivateUrl, '公开卡写入的是另一条公开链接');
    await page.click('#nfcManualBtn');
    await page.waitForFunction(() => /已记录/.test(document.getElementById('nfcStatus').textContent), null, { timeout: 8000 });
    await page.waitForTimeout(300);
    check((await page.textContent('#nfcStatus')).includes('NFC 卡 1 次'), '写卡记录已保存并显示次数');
    await shot(page, '17-nfc-public-done.png');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#nfcModal', { state: 'hidden' });

    // 编辑与隐私
    await page.click('[data-cap-act="edit"]');
    await page.waitForSelector('#editModal:not([hidden])');
    await settle(page, 400);
    check(await page.inputValue('#editTitle') === EDITED_TITLE, '编辑弹窗回填了标题');
    check(await page.isDisabled('#editSaveBtn'), '编辑同样需要重新勾选确认才能保存');
    await shot(page, '18-edit-privacy-light.png');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#editModal', { state: 'hidden' });

    // 明信片大图 + 导出 PNG（1080 × 1350）
    await waitToastGone(page);
    await page.click('[data-open-postcard]');
    await page.waitForSelector('#lightboxModal:not([hidden])');
    await settle(page, 550);
    await shot(page, '19-postcard-lightbox.png');
    let dlOk = false;
    let dims = null;
    let dlName = '';
    try {
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 12000 }),
        page.click('#lightboxDownload')
      ]);
      dlName = download.suggestedFilename();
      const dlPath = path.join(tmpDir, 'postcard-export.png');
      await download.saveAs(dlPath);
      const buf = fs.readFileSync(dlPath);
      dlOk = buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      if (dlOk) {
        dims = { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
        fs.copyFileSync(dlPath, path.join(SHOTS_DIR, 'sample-postcard.png'));
      }
    } catch (e) {
      console.log('  ! 导出明信片出错：' + (e && e.message));
    }
    check(dlOk && dims && dims.w === 1080 && dims.h === 1350, '「下载这张明信片」导出 1080 × 1350 PNG（' + dlName + (dims ? '，' + dims.w + ' × ' + dims.h : '') + '）');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#lightboxModal', { state: 'hidden' });

    // 我的胶囊
    await page.click('#navMine');
    await page.waitForSelector('#mineModal:not([hidden])');
    await page.waitForSelector('.mine-item', { timeout: 8000 });
    await settle(page, 450);
    check(await page.locator('.mine-item').count() === 1, '「我的胶囊」列出本机封存的 1 枚胶囊');
    check((await page.textContent('.mine-item-title')).trim() === EDITED_TITLE, '「我的胶囊」标题与最终内容一致');
    await shot(page, '20-mine-drawer.png');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#mineModal', { state: 'hidden' });

    // 刷新后仍凭本机管理钥匙回到主人视角
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitRevealDone(page);
    check(await page.locator('[data-cap-act="nfc"]').count() === 1 && await page.locator('[data-cap-act="edit"]').count() === 1, '刷新后仍是本人管理页（可写卡、可编辑）');
    check(await page.locator('#replyForm').count() === 1 && await page.locator('.msg--reply').count() === 1, '刷新后回信仍在');
    await ctx.close();

    /* ============================================================
     * 2. 同一链接换个浏览器（没有管理钥匙）→ 专属只读页
     * ============================================================ */
    console.log('\n[2/7] 专属只读视角');
    {
      const rctx = await browser.newContext({ viewport: DESKTOP, locale: 'zh-CN' });
      const rpage = await rctx.newPage();
      wire(rpage, 'reader', errors);
      await rpage.goto(owner.url, { waitUntil: 'domcontentloaded' });
      await waitRevealDone(rpage);
      check((await rpage.textContent('.capsule-serial')).includes('专属只读页'), '无管理钥匙时显示「专属只读页」');
      check(await rpage.locator('#replyForm').count() === 0, '只读页没有回信输入框');
      check(await rpage.locator('[data-cap-act="edit"], [data-cap-act="nfc"]').count() === 0, '只读页没有编辑 / 写卡入口');
      check(await rpage.locator('.msg--reply').count() === 0, '只读页不显示主人的回信');
      check(await rpage.locator('[data-cap-act="write"]').count() >= 1, '只读页引导访客「写一封信」');
      await scrollCapsule(rpage, 'top');
      await shot(rpage, '21-capsule-reader.png');
      await rctx.close();
    }

    /* ============================================================
     * 3. 公开示例胶囊：任何人可读、可回应、可重播
     * ============================================================ */
    console.log('\n[3/7] 公开示例页（访客视角）');
    {
      const vctx = await browser.newContext({ viewport: DESKTOP, locale: 'zh-CN', colorScheme: 'light' });
      const vpage = await vctx.newPage();
      wire(vpage, 'visitor', errors);
      await vpage.goto(demoUrl, { waitUntil: 'domcontentloaded' });
      await waitRevealDone(vpage);
      check((await vpage.textContent('.capsule-serial')).includes('公开阅读页'), '未同意公开之外的人打开公开链接显示「公开阅读页」');
      check((await vpage.textContent('.capsule-status')).includes('已公开'), '公开页状态为「已公开」');
      check(await vpage.locator('#replyForm').count() === 0, '公开页不提供回信输入');
      await scrollCapsule(vpage, 'top');
      await shot(vpage, '22-capsule-public-light.png');

      // 轻触回应
      await vpage.click('[data-reaction="hug"]');
      await vpage.waitForFunction(() => Number(document.querySelector('[data-reaction="hug"] b').textContent) >= 1, null, { timeout: 8000 });
      check(Number(await vpage.textContent('[data-reaction="hug"] b')) === 1, '访客回应「抱抱那时的我」计数 +1 并落库');

      // 深色
      await vpage.click('#themeToggle');
      await vpage.waitForTimeout(400);
      await scrollCapsule(vpage, 'top');
      await shot(vpage, '23-capsule-public-dark.png');
      await scrollCapsule(vpage, 'bottom');
      await shot(vpage, '24-capsule-public-dark-bottom.png');

      // 重播对话（点击工具条）
      await vpage.click('[data-cap-act="replay"]');
      await vpage.waitForTimeout(120);
      const replaying = await vpage.evaluate(() => !document.getElementById('cwBody').hasAttribute('data-reveal'));
      check(replaying, '点击「重播对话」从头逐条重放');
      await vpage.click('#cwSkipBtn');
      await vpage.waitForSelector('#cwBody[data-reveal="done"]', { state: 'attached', timeout: 5000 });
      check(true, '「显示全部」可跳过逐条动画直接看完整封信');
      await vctx.close();
    }

    /* ============================================================
     * 4. 不存在的胶囊
     * ============================================================ */
    console.log('\n[4/7] 无效链接');
    {
      const nctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN' });
      const npage = await nctx.newPage();
      wire(npage, '404', errors);
      await npage.goto(base + '/c/this-token-does-not-exist', { waitUntil: 'domcontentloaded' });
      await npage.waitForSelector('.state-card', { timeout: 8000 });
      await settle(npage, 250);
      check((await npage.textContent('.state-card h2')).includes('这枚胶囊不在这里'), '不存在的令牌显示友好的空状态');
      await shot(npage, '25-not-found.png');
      await nctx.close();
    }

    /* ============================================================
     * 5. 手机端（390 × 844）
     * ============================================================ */
    console.log('\n[5/7] 手机端');
    {
      const mctx = await browser.newContext({ viewport: MOBILE, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'zh-CN' });
      const mpage = await mctx.newPage();
      wire(mpage, 'mobile', errors);
      await mpage.goto(base + '/', { waitUntil: 'networkidle' });
      await settle(mpage, 250);
      check(await mpage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 0, '手机端首页无横向溢出');
      await shot(mpage, '26-mobile-home.png');
      await shot(mpage, '27-mobile-home-full.png', { fullPage: true });

      await mpage.click('#startBtn');
      await mpage.click('[data-chat-act="start"]');
      await waitComposer(mpage);
      await mpage.fill('#chatInput', '最近在学着早睡，虽然还没有成功。');
      await mpage.click('#chatSend');
      await mpage.waitForTimeout(1100);
      check(await mpage.locator('.msg--bot').count() >= 2, '手机端对话流正常推进');
      await shot(mpage, '28-mobile-chat.png');

      await mpage.goto(demoUrl, { waitUntil: 'domcontentloaded' });
      await waitRevealDone(mpage);
      await scrollCapsule(mpage, 'top');
      await shot(mpage, '29-mobile-capsule.png');
      await mpage.click('#themeToggle');
      await mpage.waitForTimeout(400);
      await scrollCapsule(mpage, 'bottom');
      await shot(mpage, '30-mobile-capsule-dark.png');
      check(await mpage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 0, '手机端胶囊页无横向溢出');
      await mctx.close();
    }

    /* ============================================================
     * 6. 数据落库：公开示例的回应次数来自数据库
     * ============================================================ */
    console.log('\n[6/7] 数据存储核对');
    {
      const stats = app.store.stats();
      check(stats.capsules === 2, '数据库中共 2 枚胶囊（1 枚示例 + 1 枚流程封存），实际 ' + stats.capsules);
      check(stats.publicCapsules === 2, '其中 2 枚为本人同意公开，实际 ' + stats.publicCapsules);
      check(stats.replies === 1, '回信表 1 条，实际 ' + stats.replies);
      const demoRow = app.store.getActiveByPublicToken(core.DEMO_PUBLIC_TOKEN);
      check(demoRow && app.store.getReactions(demoRow.id).hug === 1, '示例胶囊「抱抱那时的我」回应已落库');
      const nfcRows = app.store.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'nfc_written'").get().n;
      check(nfcRows === 1, '写卡记录写入审计流水');
    }

    /* ============================================================
     * 6.5 公网分享码（?sharecode=…）：站内跳转、示例链接、NFC 地址都保留它
     * ============================================================ */
    console.log('\n[6.5/7] 分享码保留（公网托管）');
    {
      const SCODE = 'TESTCODE2026';
      const sctx = await browser.newContext({ viewport: DESKTOP, locale: 'zh-CN' });
      const sp = await sctx.newPage();
      wire(sp, 'share', errors);
      await sp.goto(base + '/?sharecode=' + SCODE, { waitUntil: 'domcontentloaded' });
      await sp.waitForFunction((code) => {
        const a = document.getElementById('demoLink');
        return a && (a.getAttribute('href') || '').includes('sharecode=' + code);
      }, SCODE, { timeout: 8000 });
      check((await sp.getAttribute('#demoLink', 'href')) === '/c/demo_public_2036_mark_ying?sharecode=' + SCODE, '首页「示例胶囊」链接带上分享码');
      await Promise.all([
        sp.waitForURL(new RegExp('/c/demo_public_2036_mark_ying\\?sharecode=' + SCODE + '$'), { timeout: 10000 }),
        sp.click('#demoLink')
      ]);
      await waitRevealDone(sp);
      check(sp.url() === base + '/c/demo_public_2036_mark_ying?sharecode=' + SCODE, '点开示例胶囊后地址栏仍保留分享码（复制到别的电脑也能打开）');
      await sp.locator('[data-cap-act="home"]').first().click();
      await sp.waitForSelector('#homeView:not(.hidden)', { timeout: 8000 });
      check(sp.url() === base + '/?sharecode=' + SCODE, '回到首页后地址栏仍保留分享码，实际 ' + sp.url().replace(base, '') + '…');
      await sctx.close();
    }

    /* ============================================================
     * 7. 收尾
     * ============================================================ */
    console.log('\n[7/7] 结果汇总');
    if (errors.length) {
      console.error('浏览器控制台 / 网络错误：');
      errors.forEach((e) => console.error('  - ' + e));
    }
    check(errors.length === 0, '全程无控制台报错、无异常网络请求');
    check(failures.length === 0, '全部断言通过（' + passed + ' 项）');
  } finally {
    await browser.close();
    await app.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 3 }); } catch (_e) { /* Windows 偶发占用，忽略 */ }
  }

  if (failures.length) {
    console.error('\n失败 ' + failures.length + ' 项：');
    failures.forEach((f) => console.error('  - ' + f));
    process.exit(1);
  }
  console.log('\n全部通过：' + passed + ' 项断言，截图输出目录 ' + SHOTS_DIR);
}

run().catch((err) => {
  console.error('\nE2E 运行出错：', err);
  process.exit(1);
});
