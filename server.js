'use strict';
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const { openDb } = require('./src/db');
const U = require('./src/util');
const V = require('./src/views');

const SESSION_DAYS = 30;
const DAY = 86400000;

// 이미지(BLOB)는 빼고 가져오는 광고 컬럼
const AD_COLS = `a.id, a.user_id, a.title, a.summary, a.body, a.category, a.link_url, a.contact, a.tier,
  a.status, a.reason, a.starts_at, a.ends_at, a.impressions, a.views, a.clicks, a.created_at,
  (a.image IS NOT NULL) AS has_image`;
const LIVE = `a.status = 'approved' AND a.ends_at > :now`;

function createApp(db, opts = {}) {
  const cfg = {
    adminPassword: opts.adminPassword ?? process.env.ADMIN_PASSWORD ?? '',
    bank: {
      name: opts.bankName ?? process.env.BANK_NAME ?? '',
      account: opts.bankAccount ?? process.env.BANK_ACCOUNT ?? '',
      holder: opts.bankHolder ?? process.env.BANK_HOLDER ?? ''
    },
    bannerSlots: Number(opts.bannerSlots ?? process.env.BANNER_SLOTS) || 6
  };

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  const smallBody = express.urlencoded({ extended: false, limit: '20kb' });
  const bigBody = express.urlencoded({ extended: false, limit: '3mb' }); // 이미지가 들어오는 광고 등록용
  app.use((req, res, next) => (req.method === 'POST' && req.path === '/ads' ? bigBody : smallBody)(req, res, next));
  app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

  // ---- 쿠키·세션·플래시 ----
  app.use((req, res, next) => {
    const cookies = {};
    for (const part of (req.headers.cookie || '').split(';')) {
      const i = part.indexOf('=');
      if (i > 0) {
        try { cookies[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* 잘못된 쿠키 무시 */ }
      }
    }
    req.cookies = cookies;

    res.setCookie = (name, value, maxAgeSec) => {
      const attrs = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAgeSec}`];
      if (req.secure) attrs.push('Secure');
      res.append('Set-Cookie', attrs.join('; '));
    };

    const now = Date.now();
    req.user = cookies.sid
      ? db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
          WHERE s.token = ? AND s.expires_at > ?`).get(cookies.sid, now) || null
      : null;
    req.isAdmin = Boolean(cfg.adminPassword && cookies.adm &&
      db.prepare('SELECT 1 FROM admin_sessions WHERE token = ? AND expires_at > ?').get(cookies.adm, now));

    res.flash = (msg) => res.setCookie('flash', msg, 60);
    res.page = (title, body, status) => {
      const flash = cookies.flash;
      if (flash) res.setCookie('flash', '', 0);
      res.status(status || 200).send(V.layout({ user: req.user, isAdmin: req.isAdmin, title, body, flash }));
    };
    res.back = (msg, to) => { if (msg) res.flash(msg); res.redirect(303, to); };
    next();
  });

  // ---- 다른 사이트에서 보낸 POST 차단 (CSRF) ----
  app.use((req, res, next) => {
    if (req.method !== 'POST') return next();
    const origin = req.headers.origin;
    if (origin) {
      let host = null;
      try { host = new URL(origin).host; } catch { /* 형식 오류 */ }
      if (host !== req.headers.host) return res.page('오류', V.message('요청을 처리할 수 없습니다', '잘못된 요청입니다.'), 403);
    }
    next();
  });

  const requireLogin = (req, res, next) => (req.user ? next() : res.redirect(303, `/login?next=${encodeURIComponent(req.originalUrl)}`));
  const requireAdmin = (req, res, next) => (req.isAdmin ? next() : res.redirect(303, '/admin/login'));
  const notFound = (res) => res.page('찾을 수 없음', V.message('페이지를 찾을 수 없습니다', '주소가 바뀌었거나 게재가 끝난 광고입니다.'), 404);
  const idParam = (v) => (/^\d{1,12}$/.test(v) ? Number(v) : 0);
  const text = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
  const safeNext = (v) => (typeof v === 'string' && /^\/(?![/\\])/.test(v) ? v : '/me');
  const isBot = (req) => /bot|crawl|spider|slurp|preview|monitor/i.test(req.headers['user-agent'] || '');

  function newToken() { return crypto.randomBytes(32).toString('hex'); }

  function startSession(res, userId) {
    const token = newToken();
    db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)')
      .run(token, userId, Date.now() + SESSION_DAYS * DAY);
    res.setCookie('sid', token, SESSION_DAYS * 86400);
  }

  function getAd(id) {
    return db.prepare(`SELECT ${AD_COLS} FROM ads a WHERE a.id = ?`).get(id) || null;
  }
  const isLive = (ad, now = Date.now()) => ad.status === 'approved' && ad.ends_at > now;

  function liveBannerCount(exceptAdId) {
    return db.prepare(`SELECT COUNT(*) AS n FROM ads a WHERE ${LIVE} AND a.tier = 'banner' AND a.id != :except`)
      .get({ now: Date.now(), except: exceptAdId || 0 }).n;
  }

  function canUseTrial(userId) {
    return !db.prepare("SELECT 1 FROM orders WHERE user_id = ? AND plan = 'trial' AND status != 'canceled'").get(userId);
  }

  function countImpressions(req, ads) {
    if (isBot(req) || !ads.length) return;
    const ids = [...new Set(ads.map((a) => a.id))];
    db.prepare(`UPDATE ads SET impressions = impressions + 1 WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
  }

  // ---- 홈: 광고 목록 ----
  app.get('/', (req, res) => {
    const now = Date.now();
    const filters = {
      category: U.CATEGORIES.includes(req.query.category) ? req.query.category : '',
      q: text(req.query.q, 40)
    };
    const banners = db.prepare(`SELECT ${AD_COLS} FROM ads a WHERE ${LIVE} AND a.tier = 'banner'
      ORDER BY random() LIMIT :slots`).all({ now, slots: cfg.bannerSlots });

    let where = LIVE;
    const params = { now };
    if (filters.category) { where += ' AND a.category = :category'; params.category = filters.category; }
    if (filters.q) {
      where += ' AND (instr(lower(a.title), lower(:q)) > 0 OR instr(lower(a.summary), lower(:q)) > 0)';
      params.q = filters.q;
    }
    // 상단 고정·배너 광고는 매번 순서를 섞어 공평하게, 일반 광고는 최신순
    const ads = db.prepare(`SELECT ${AD_COLS} FROM ads a WHERE ${where}
      ORDER BY (a.tier = 'basic'), CASE WHEN a.tier != 'basic' THEN random() END, a.starts_at DESC
      LIMIT 120`).all(params);

    countImpressions(req, [...banners, ...ads]);
    res.page('', V.home({ banners, ads, filters }));
  });

  // ---- 광고 상세 / 클릭 이동 / 이미지 ----
  app.get('/ads/:id', (req, res, next) => {
    if (req.params.id === 'new') return next(); // 아래 광고 등록 화면으로
    const ad = getAd(idParam(req.params.id));
    if (!ad) return notFound(res);
    const isOwner = req.user && req.user.id === ad.user_id;
    const live = isLive(ad);
    if (!live && !isOwner && !req.isAdmin) return notFound(res);
    if (live && !isOwner && !req.isAdmin && !isBot(req)) {
      db.prepare('UPDATE ads SET views = views + 1 WHERE id = ?').run(ad.id);
    }
    res.page(ad.title, V.adDetail({ ad, live, isOwner }));
  });

  app.get('/go/:id', (req, res) => {
    const ad = getAd(idParam(req.params.id));
    if (!ad || !isLive(ad) || !ad.link_url) return notFound(res);
    if (!isBot(req)) db.prepare('UPDATE ads SET clicks = clicks + 1 WHERE id = ?').run(ad.id);
    res.set('Referrer-Policy', 'origin');
    res.redirect(302, ad.link_url);
  });

  app.get('/img/:id', (req, res) => {
    const row = db.prepare('SELECT id, user_id, status, ends_at, image, image_type FROM ads WHERE id = ?').get(idParam(req.params.id));
    if (!row || !row.image) return res.status(404).end();
    const live = isLive(row);
    if (!live && !req.isAdmin && !(req.user && req.user.id === row.user_id)) return res.status(404).end();
    res.set('Content-Type', row.image_type);
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Content-Security-Policy', "default-src 'none'");
    res.set('Cache-Control', live ? 'public, max-age=3600' : 'private, no-store');
    res.send(Buffer.from(row.image));
  });

  app.post('/ads/:id/report', (req, res) => {
    const ad = getAd(idParam(req.params.id));
    if (!ad || !isLive(ad)) return notFound(res);
    const reason = text(req.body.reason, 300);
    if (!reason) return res.back('신고 사유를 적어 주세요.', `/ads/${ad.id}`);
    const reporter = crypto.createHash('sha256').update(String(req.ip) + ':' + ad.id).digest('hex').slice(0, 32);
    db.prepare('INSERT OR IGNORE INTO reports (ad_id, reporter, reason, created_at) VALUES (?, ?, ?, ?)')
      .run(ad.id, reporter, reason, Date.now());
    res.back('신고가 접수되었습니다. 확인 후 조치하겠습니다.', `/ads/${ad.id}`);
  });

  // ---- 광고주 안내·요금표, 이용 기준 ----
  app.get('/advertise', (req, res) => {
    const now = Date.now();
    const stats = db.prepare(`SELECT COUNT(*) AS live_count, COALESCE(SUM(a.impressions), 0) AS impressions
      FROM ads a WHERE ${LIVE}`).get({ now });
    const allImpressions = db.prepare('SELECT COALESCE(SUM(impressions), 0) AS n FROM ads').get().n;
    res.page('광고하기', V.advertise({
      user: req.user, stats: { ...stats, allImpressions },
      bannerLeft: Math.max(0, cfg.bannerSlots - liveBannerCount()), bannerSlots: cfg.bannerSlots
    }));
  });

  app.get('/policy', (req, res) => res.page('광고 게재 기준·환불 규정', V.policy()));

  // ---- 회원가입·로그인 ----
  app.get('/signup', (req, res) => {
    if (req.user) return res.redirect(303, '/me');
    res.page('광고주 회원가입', V.signup({ values: {} }));
  });

  app.post('/signup', (req, res) => {
    const b = req.body || {};
    const values = { name: text(b.name, 30), email: text(b.email, 100), phone: text(b.phone, 20) };
    const fail = (error) => res.page('광고주 회원가입', V.signup({ values, error }), 400);
    const email = U.normalizeEmail(b.email);
    const phone = U.normalizePhone(b.phone);
    if (!values.name) return fail('상호 또는 이름을 입력해 주세요.');
    if (!email) return fail('이메일 주소를 정확히 입력해 주세요.');
    if (!phone) return fail('연락처를 정확히 입력해 주세요. (예: 01012345678)');
    if (typeof b.password !== 'string' || b.password.length < 8 || b.password.length > 100) return fail('비밀번호는 8자 이상이어야 합니다.');
    if (b.agree !== '1') return fail('광고 게재 기준과 환불 규정에 동의해 주세요.');
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return fail('이미 가입된 이메일입니다. 로그인해 주세요.');

    const { hash, salt } = U.hashPassword(b.password);
    const info = db.prepare('INSERT INTO users (email, pw_hash, pw_salt, name, phone, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(email, hash, salt, values.name, phone, Date.now());
    startSession(res, Number(info.lastInsertRowid));
    res.back('가입을 환영합니다! 첫 광고는 3일 무료로 올릴 수 있어요.', '/ads/new');
  });

  app.get('/login', (req, res) => {
    if (req.user) return res.redirect(303, '/me');
    res.page('로그인', V.login({ next: safeNext(req.query.next) }));
  });

  const loginFails = new Map(); // ip → { count, resetAt }
  function tooManyFails(ip) {
    const rec = loginFails.get(ip);
    return rec && rec.resetAt > Date.now() && rec.count >= 10;
  }
  function recordFail(ip) {
    const now = Date.now();
    const rec = loginFails.get(ip);
    if (!rec || rec.resetAt <= now) loginFails.set(ip, { count: 1, resetAt: now + 15 * 60000 });
    else rec.count++;
  }

  app.post('/login', (req, res) => {
    const b = req.body || {};
    const next = safeNext(req.query.next);
    if (tooManyFails(req.ip)) {
      return res.page('로그인', V.login({ next, error: '로그인 시도가 너무 많습니다. 15분 뒤에 다시 시도해 주세요.' }), 429);
    }
    const email = U.normalizeEmail(b.email);
    const user = email && db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || typeof b.password !== 'string' || !U.verifyPassword(b.password, user.pw_salt, user.pw_hash)) {
      recordFail(req.ip);
      return res.page('로그인', V.login({ next, values: { email: text(b.email, 100) }, error: '이메일 또는 비밀번호가 맞지 않습니다.' }), 401);
    }
    loginFails.delete(req.ip);
    startSession(res, user.id);
    res.redirect(303, next);
  });

  app.post('/logout', (req, res) => {
    if (req.cookies.sid) db.prepare('DELETE FROM sessions WHERE token = ?').run(req.cookies.sid);
    res.setCookie('sid', '', 0);
    res.redirect(303, '/');
  });

  // ---- 광고 등록 ----
  function planChoices(userId, adId) {
    const trial = canUseTrial(userId);
    const bannerFull = liveBannerCount(adId) >= cfg.bannerSlots;
    return U.PLANS.map((p) => ({
      ...p,
      disabled: (p.key === 'trial' && (!trial || adId)) ? '무료 체험은 계정당 첫 광고 1회만 가능합니다'
        : (p.tier === 'banner' && bannerFull) ? '배너 자리가 모두 찼습니다' : ''
    }));
  }

  // 고른 상품이 지금 구매 가능한지 확인. 문제가 있으면 오류 문구를 돌려줍니다.
  function checkPlan(plan, userId, adId) {
    if (!plan) return '광고 상품을 선택해 주세요.';
    const choice = planChoices(userId, adId).find((p) => p.key === plan.key);
    return choice.disabled || '';
  }

  app.get('/ads/new', requireLogin, (req, res) => {
    const plans = planChoices(req.user.id);
    const firstOk = plans.find((p) => !p.disabled);
    res.page('광고 올리기', V.adForm({ plans, values: { plan: firstOk && firstOk.key, depositor: req.user.name } }));
  });

  app.post('/ads', requireLogin, (req, res) => {
    const b = req.body || {};
    const v = {
      title: text(b.title, 40), summary: text(b.summary, 80), body: text(b.body, 2000),
      category: b.category, link_url: text(b.link_url, 500), contact: text(b.contact, 20),
      plan: b.plan, depositor: text(b.depositor, 20), image: typeof b.image === 'string' ? b.image : ''
    };
    const plans = planChoices(req.user.id);
    const fail = (error) => res.page('광고 올리기', V.adForm({ plans, values: v, error }), 400);

    if (!v.title) return fail('광고 제목을 입력해 주세요.');
    if (!v.summary) return fail('한 줄 소개를 입력해 주세요.');
    if (!U.CATEGORIES.includes(v.category)) return fail('분류를 선택해 주세요.');
    const link = U.normalizeUrl(v.link_url);
    if (link === null) return fail('홈페이지 주소가 올바르지 않습니다. (예: https://example.com)');
    const contact = v.contact ? U.normalizePhone(v.contact) : '';
    if (contact === null) return fail('문의 전화번호가 올바르지 않습니다.');
    if (!link && !contact) return fail('홈페이지 주소나 문의 전화번호 중 하나는 꼭 입력해 주세요.');
    let image = null;
    if (v.image) {
      image = U.parseImageDataUrl(v.image);
      if (!image) { v.image = ''; return fail('이미지를 읽을 수 없습니다. JPG·PNG 파일로 다시 선택해 주세요.'); }
    }
    const plan = U.planByKey(v.plan);
    const planError = checkPlan(plan, req.user.id);
    if (planError) return fail(planError);
    if (plan.price > 0 && !v.depositor) return fail('입금자명을 입력해 주세요.');
    if (b.agree !== '1') return fail('광고 게재 기준에 동의해 주세요.');

    const now = Date.now();
    let adId;
    db.exec('BEGIN');
    try {
      adId = Number(db.prepare(`INSERT INTO ads (user_id, title, summary, body, category, link_url, contact, image, image_type, tier, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(req.user.id, v.title, v.summary, v.body, v.category, link, contact,
        image ? image.buf : null, image ? image.type : null, plan.tier, now).lastInsertRowid);
      db.prepare(`INSERT INTO orders (ad_id, user_id, plan, tier, days, price, depositor, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(adId, req.user.id, plan.key, plan.tier, plan.days, plan.price, plan.price ? v.depositor : '', now);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    res.back(plan.price
      ? '광고가 접수되었습니다. 아래 계좌로 입금해 주시면 확인 후 게재됩니다.'
      : '광고가 접수되었습니다. 검토 후 게재됩니다.', '/me');
  });

  // ---- 내 광고 (광고주 관리) ----
  app.get('/me', requireLogin, (req, res) => {
    const ads = db.prepare(`SELECT ${AD_COLS} FROM ads a WHERE a.user_id = ? AND a.status != 'deleted' ORDER BY a.id DESC`).all(req.user.id);
    const orders = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(req.user.id);
    const byAd = new Map();
    for (const o of orders) {
      if (!byAd.has(o.ad_id)) byAd.set(o.ad_id, []);
      byAd.get(o.ad_id).push(o);
    }
    const now = Date.now();
    const items = ads.map((ad) => {
      const list = byAd.get(ad.id) || [];
      return { ad, orders: list, pending: list.find((o) => o.status === 'pending') || null, live: isLive(ad, now),
        plans: ad.status === 'approved' ? planChoices(req.user.id, ad.id) : [] };
    });
    res.page('내 광고', V.myAds({ user: req.user, items, bank: cfg.bank, now }));
  });

  function ownAd(req) {
    const ad = getAd(idParam(req.params.id));
    return ad && ad.user_id === req.user.id && ad.status !== 'deleted' ? ad : null;
  }

  // 게재 연장 / 상품 변경 (승인된 광고만)
  app.post('/ads/:id/renew', requireLogin, (req, res) => {
    const ad = ownAd(req);
    if (!ad) return notFound(res);
    if (ad.status !== 'approved') return res.back('게재가 승인된 광고만 연장할 수 있습니다.', '/me');
    if (db.prepare("SELECT 1 FROM orders WHERE ad_id = ? AND status = 'pending'").get(ad.id)) {
      return res.back('이미 입금 확인을 기다리는 신청이 있습니다.', '/me');
    }
    const plan = U.planByKey(req.body.plan);
    const planError = checkPlan(plan, req.user.id, ad.id);
    if (planError) return res.back(planError, '/me');
    const depositor = text(req.body.depositor, 20);
    if (!depositor) return res.back('입금자명을 입력해 주세요.', '/me');
    db.prepare(`INSERT INTO orders (ad_id, user_id, plan, tier, days, price, depositor, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(ad.id, req.user.id, plan.key, plan.tier, plan.days, plan.price, depositor, Date.now());
    res.back('연장 신청이 접수되었습니다. 입금 확인 후 바로 반영됩니다.', '/me');
  });

  app.post('/orders/:id/cancel', requireLogin, (req, res) => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(idParam(req.params.id), req.user.id);
    if (!order) return notFound(res);
    if (order.status !== 'pending') return res.back('이미 처리된 신청은 취소할 수 없습니다.', '/me');
    db.exec('BEGIN');
    db.prepare("UPDATE orders SET status = 'canceled' WHERE id = ?").run(order.id);
    // 한 번도 게재되지 않은 광고는 신청 취소와 함께 지웁니다.
    db.prepare("UPDATE ads SET status = 'deleted' WHERE id = ? AND status = 'review'").run(order.ad_id);
    db.exec('COMMIT');
    res.back('신청을 취소했습니다. 이미 입금하셨다면 고객센터로 환불을 요청해 주세요.', '/me');
  });

  app.post('/ads/:id/delete', requireLogin, (req, res) => {
    const ad = ownAd(req);
    if (!ad) return notFound(res);
    if (db.prepare("SELECT 1 FROM orders WHERE ad_id = ? AND status = 'pending'").get(ad.id)) {
      return res.back('입금 대기 중인 신청을 먼저 취소해 주세요.', '/me');
    }
    db.prepare("UPDATE ads SET status = 'deleted' WHERE id = ?").run(ad.id);
    res.back('광고를 내렸습니다.', '/me');
  });

  // ---- 관리자 ----
  app.get('/admin/login', (req, res) => {
    if (req.isAdmin) return res.redirect(303, '/admin');
    res.page('관리자 로그인', V.adminLogin({ configured: Boolean(cfg.adminPassword) }));
  });

  app.post('/admin/login', (req, res) => {
    if (!cfg.adminPassword) return res.page('관리자 로그인', V.adminLogin({ configured: false }), 400);
    if (tooManyFails(req.ip)) {
      return res.page('관리자 로그인', V.adminLogin({ configured: true, error: '시도가 너무 많습니다. 15분 뒤에 다시 시도해 주세요.' }), 429);
    }
    if (!U.safeEqual(String(req.body.password || ''), cfg.adminPassword)) {
      recordFail(req.ip);
      return res.page('관리자 로그인', V.adminLogin({ configured: true, error: '비밀번호가 맞지 않습니다.' }), 401);
    }
    loginFails.delete(req.ip);
    const token = newToken();
    db.prepare('INSERT INTO admin_sessions (token, expires_at) VALUES (?, ?)').run(token, Date.now() + 7 * DAY);
    res.setCookie('adm', token, 7 * 86400);
    res.redirect(303, '/admin');
  });

  app.post('/admin/logout', (req, res) => {
    if (req.cookies.adm) db.prepare('DELETE FROM admin_sessions WHERE token = ?').run(req.cookies.adm);
    res.setCookie('adm', '', 0);
    res.redirect(303, '/');
  });

  app.get('/admin', requireAdmin, (req, res) => {
    const now = Date.now();
    const pending = db.prepare(`SELECT o.*, a.title, a.summary, a.category, a.link_url, a.contact, a.status AS ad_status,
        a.ends_at, (a.image IS NOT NULL) AS has_image, u.name AS user_name, u.email, u.phone
      FROM orders o JOIN ads a ON a.id = o.ad_id JOIN users u ON u.id = o.user_id
      WHERE o.status = 'pending' ORDER BY o.id`).all();
    const reports = db.prepare(`SELECT a.id, a.title, a.status, COUNT(*) AS n, group_concat(r.reason, ' / ') AS reasons
      FROM reports r JOIN ads a ON a.id = r.ad_id WHERE r.resolved = 0 GROUP BY a.id ORDER BY n DESC`).all();
    const live = db.prepare(`SELECT ${AD_COLS}, u.name AS user_name FROM ads a JOIN users u ON u.id = a.user_id
      WHERE ${LIVE} ORDER BY a.ends_at`).all({ now });
    const revenue = db.prepare(`SELECT
        COALESCE(SUM(price), 0) AS total,
        COALESCE(SUM(CASE WHEN paid_at >= :month THEN price END), 0) AS month,
        COUNT(CASE WHEN price > 0 THEN 1 END) AS paid_count
      FROM orders WHERE status = 'paid'`).get({ month: U.monthStartKST(now) });
    const userCount = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
    res.page('관리자', V.admin({ pending, reports, live, revenue, userCount, bank: cfg.bank,
      bannerLeft: Math.max(0, cfg.bannerSlots - liveBannerCount()), now }));
  });

  app.post('/admin/orders/:id/approve', requireAdmin, (req, res) => {
    const order = db.prepare("SELECT * FROM orders WHERE id = ? AND status = 'pending'").get(idParam(req.params.id));
    if (!order) return res.back('이미 처리된 신청입니다.', '/admin');
    const ad = getAd(order.ad_id);
    if (!ad || !['review', 'approved'].includes(ad.status)) return res.back('광고가 삭제되었거나 내려진 상태입니다. 반려 처리해 주세요.', '/admin');
    if (order.tier === 'banner' && liveBannerCount(ad.id) >= cfg.bannerSlots) {
      return res.back('메인 배너 자리가 모두 찼습니다. 반려하고 환불하거나, 자리가 날 때까지 기다려 주세요.', '/admin');
    }
    const now = Date.now();
    // 같은 상품으로 게재 중이면 끝나는 날부터 이어서 연장, 아니면 지금부터 새로 시작
    const continues = isLive(ad, now) && ad.tier === order.tier;
    const start = continues ? ad.ends_at : now;
    db.exec('BEGIN');
    db.prepare("UPDATE orders SET status = 'paid', paid_at = ? WHERE id = ?").run(now, order.id);
    db.prepare(`UPDATE ads SET status = 'approved', reason = '', tier = ?, ends_at = ?,
      starts_at = CASE WHEN ? THEN starts_at ELSE ? END WHERE id = ?`)
      .run(order.tier, start + order.days * DAY, continues ? 1 : 0, now, ad.id);
    db.exec('COMMIT');
    res.back(`'${ad.title}' 광고를 게재했습니다.`, '/admin');
  });

  app.post('/admin/orders/:id/reject', requireAdmin, (req, res) => {
    const order = db.prepare("SELECT * FROM orders WHERE id = ? AND status = 'pending'").get(idParam(req.params.id));
    if (!order) return res.back('이미 처리된 신청입니다.', '/admin');
    const reason = text(req.body.reason, 200) || '광고 게재 기준에 맞지 않습니다.';
    db.exec('BEGIN');
    db.prepare("UPDATE orders SET status = 'rejected', reason = ? WHERE id = ?").run(reason, order.id);
    db.prepare("UPDATE ads SET status = 'rejected', reason = ? WHERE id = ? AND status = 'review'").run(reason, order.ad_id);
    db.exec('COMMIT');
    res.back('반려했습니다. 입금된 금액이 있다면 환불해 주세요.', '/admin');
  });

  app.post('/admin/ads/:id/remove', requireAdmin, (req, res) => {
    const ad = getAd(idParam(req.params.id));
    if (!ad) return notFound(res);
    const reason = text(req.body.reason, 200) || '광고 게재 기준 위반';
    db.exec('BEGIN');
    db.prepare("UPDATE ads SET status = 'removed', reason = ? WHERE id = ?").run(reason, ad.id);
    db.prepare('UPDATE reports SET resolved = 1 WHERE ad_id = ?').run(ad.id);
    db.exec('COMMIT');
    res.back('광고를 내렸습니다.', '/admin');
  });

  app.post('/admin/ads/:id/dismiss-reports', requireAdmin, (req, res) => {
    db.prepare('UPDATE reports SET resolved = 1 WHERE ad_id = ?').run(idParam(req.params.id));
    res.back('신고를 처리 완료로 표시했습니다.', '/admin');
  });

  app.use((req, res) => notFound(res));
  app.use((err, req, res, _next) => {
    if (err.type === 'entity.too.large') {
      return res.page('오류', V.message('내용이 너무 큽니다', '이미지를 더 작은 파일로 바꿔서 다시 시도해 주세요.'), 413);
    }
    console.error(err);
    res.page('오류', V.message('잠시 문제가 생겼습니다', '잠시 후 다시 시도해 주세요.'), 500);
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const db = openDb(process.env.DB_PATH || path.join(__dirname, 'data', 'admarket.db'));
  if (!process.env.ADMIN_PASSWORD) console.warn('⚠ ADMIN_PASSWORD 환경 변수가 없어 관리자 화면(/admin)을 쓸 수 없습니다.');
  createApp(db).listen(port, () => console.log(`광고마당 서버 실행 중: http://localhost:${port}`));
}

module.exports = { createApp };
