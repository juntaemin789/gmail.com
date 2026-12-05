'use strict';
// 실행: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { openDb } = require('../src/db');
const { createApp } = require('../server');
const U = require('../src/util');

let server, base, db;

before(async () => {
  db = openDb(':memory:');
  server = createApp(db, {
    adminPassword: 'admin-secret', bankName: '테스트은행', bankAccount: '123-456-789', bankHolder: '운영자', bannerSlots: 1
  }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

// 쿠키를 기억하는 간단한 클라이언트
function client() {
  const jar = {};
  const call = async (method, url, form) => {
    const res = await fetch(base + url, {
      method,
      redirect: 'manual',
      headers: {
        cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '),
        ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {})
      },
      body: form ? new URLSearchParams(form).toString() : undefined
    });
    for (const c of res.headers.getSetCookie()) {
      const [k, v] = c.split(';')[0].split('=');
      if (v) jar[k] = v; else delete jar[k];
    }
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, location: res.headers.get('location'), type: res.headers.get('content-type'), buf, text: buf.toString() };
  };
  return { get: (u) => call('GET', u), post: (u, f) => call('POST', u, f || {}) };
}

const signup = (c, email, name) =>
  c.post('/signup', { name, email, phone: '010-1234-5678', password: 'password1', agree: '1' });

const adForm = (over) => ({
  title: '수제버거 맛집', summary: '오픈 기념 20% 할인', body: '매일 11시~22시', category: '음식점·카페',
  link_url: 'example.com/menu', contact: '', plan: 'basic7', depositor: '홍길동', agree: '1', ...over
});

// 1x1 PNG
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const lastAdId = () => db.prepare('SELECT MAX(id) AS id FROM ads').get().id;
const pendingOrderId = (adId) => db.prepare("SELECT id FROM orders WHERE ad_id = ? AND status = 'pending'").get(adId).id;

async function adminClient() {
  const a = client();
  assert.strictEqual((await a.post('/admin/login', { password: 'wrong' })).status, 401);
  assert.strictEqual((await a.post('/admin/login', { password: 'admin-secret' })).status, 303);
  return a;
}

test('util: 주소·이미지 검증', () => {
  assert.strictEqual(U.normalizeUrl('example.com'), 'https://example.com/');
  assert.strictEqual(U.normalizeUrl('javascript:alert(1)'), null);
  assert.strictEqual(U.normalizeUrl('http://localhost'), null);
  assert.strictEqual(U.normalizePhone('02-123-4567'), '021234567');
  assert.strictEqual(U.parseImageDataUrl(PNG).type, 'image/png');
  assert.strictEqual(U.parseImageDataUrl('data:image/png;base64,' + Buffer.from('<svg>').toString('base64')), null);
});

test('유료 광고: 신청 → 입금 확인 → 게재 → 노출·클릭 집계 → 연장', async () => {
  const shop = client(), visitor = client();
  assert.strictEqual((await signup(shop, 'shop@example.com', 'OO버거')).status, 303);
  assert.strictEqual((await signup(client(), 'SHOP@example.com', '가짜')).status, 400); // 중복 이메일

  // 로그인 안 하면 광고 등록 불가
  assert.match((await visitor.post('/ads', adForm())).location, /^\/login/);

  // 등록 화면 (첫 광고는 무료 체험 선택 가능)
  const form = await shop.get('/ads/new');
  assert.strictEqual(form.status, 200);
  assert.match(form.text, /value="trial"/);

  // 잘못된 입력
  assert.strictEqual((await shop.post('/ads', adForm({ link_url: 'javascript:alert(1)' }))).status, 400);
  assert.strictEqual((await shop.post('/ads', adForm({ link_url: '', contact: '' }))).status, 400);
  assert.strictEqual((await shop.post('/ads', adForm({ image: 'data:image/png;base64,AAAA' }))).status, 400);

  const created = await shop.post('/ads', adForm({ image: PNG }));
  assert.strictEqual(created.status, 303);
  const adId = lastAdId();

  // 내 광고: 입금 안내가 보임
  const me = await shop.get('/me');
  assert.match(me.text, /123-456-789/);
  assert.match(me.text, /9,900원/);

  // 입금 확인 전에는 공개되지 않음
  assert.strictEqual((await visitor.get(`/ads/${adId}`)).status, 404);
  assert.doesNotMatch((await visitor.get('/')).text, /수제버거 맛집/);
  assert.strictEqual((await visitor.get(`/img/${adId}`)).status, 404);
  assert.strictEqual((await shop.get(`/ads/${adId}`)).status, 200); // 광고주는 미리보기 가능

  // 관리자 화면은 로그인 필요
  assert.strictEqual((await visitor.get('/admin')).location, '/admin/login');
  const admin = await adminClient();
  assert.match((await admin.get('/admin')).text, /입금 확인 필요/);
  assert.strictEqual((await admin.post(`/admin/orders/${pendingOrderId(adId)}/approve`)).status, 303);

  // 게재됨: 목록 노출, 상세 조회, 이미지, 클릭 이동
  assert.match((await visitor.get('/')).text, /수제버거 맛집/);
  assert.match((await visitor.get('/?q=수제버거')).text, /수제버거 맛집/);
  assert.doesNotMatch((await visitor.get('/?category=부동산')).text, /수제버거 맛집/);
  assert.strictEqual((await visitor.get(`/ads/${adId}`)).status, 200);
  const img = await visitor.get(`/img/${adId}`);
  assert.strictEqual(img.type, 'image/png');
  const go = await visitor.get(`/go/${adId}`);
  assert.strictEqual(go.status, 302);
  assert.strictEqual(go.location, 'https://example.com/menu');

  let ad = db.prepare('SELECT * FROM ads WHERE id = ?').get(adId);
  assert.strictEqual(ad.status, 'approved');
  assert.strictEqual(ad.impressions, 2); // 검색 결과에 안 나온 노출은 세지 않음
  assert.strictEqual(ad.views, 1);
  assert.strictEqual(ad.clicks, 1);
  assert.ok(Math.abs(ad.ends_at - (Date.now() + 7 * 86400000)) < 60000);

  // 같은 상품으로 연장하면 끝나는 날부터 이어짐
  const oldEnd = ad.ends_at;
  assert.strictEqual((await shop.post(`/ads/${adId}/renew`, { plan: 'basic7', depositor: '홍길동' })).status, 303);
  assert.strictEqual((await shop.post(`/ads/${adId}/renew`, { plan: 'basic7', depositor: '홍길동' })).location, '/me'); // 중복 신청 막힘
  assert.strictEqual(db.prepare("SELECT COUNT(*) AS n FROM orders WHERE ad_id = ? AND status = 'pending'").get(adId).n, 1);
  await admin.post(`/admin/orders/${pendingOrderId(adId)}/approve`);
  ad = db.prepare('SELECT * FROM ads WHERE id = ?').get(adId);
  assert.strictEqual(ad.ends_at, oldEnd + 7 * 86400000);

  // 매출 집계
  assert.match((await admin.get('/admin')).text, /19,800원/);

  // 기간이 끝나면 자동으로 내려감
  db.prepare('UPDATE ads SET ends_at = ? WHERE id = ?').run(Date.now() - 1000, adId);
  assert.strictEqual((await visitor.get(`/ads/${adId}`)).status, 404);
  assert.strictEqual((await visitor.get(`/go/${adId}`)).status, 404);
  assert.match((await shop.get('/me')).text, /기간 종료/);
});

test('무료 체험은 계정당 1회, 반려·취소, 신고·게재 중단', async () => {
  const shop = client(), visitor = client();
  await signup(shop, 'trial@example.com', '체험가게');

  // 첫 광고 무료 체험 (입금자명 없어도 됨)
  assert.strictEqual((await shop.post('/ads', adForm({ plan: 'trial', depositor: '', title: '체험 광고' }))).status, 303);
  const trialAd = lastAdId();
  assert.match((await shop.get('/me')).text, /무료 체험 신청입니다/);
  // 두 번째 무료 체험은 불가
  assert.strictEqual((await shop.post('/ads', adForm({ plan: 'trial', title: '또 체험' }))).status, 400);

  const admin = await adminClient();
  await admin.post(`/admin/orders/${pendingOrderId(trialAd)}/approve`);
  const ad = db.prepare('SELECT * FROM ads WHERE id = ?').get(trialAd);
  assert.ok(Math.abs(ad.ends_at - (Date.now() + 3 * 86400000)) < 60000);

  // 유료 광고 반려 → 사유가 광고주에게 보임
  await shop.post('/ads', adForm({ title: '반려될 광고' }));
  const rejectAd = lastAdId();
  await admin.post(`/admin/orders/${pendingOrderId(rejectAd)}/reject`, { reason: '과장 광고' });
  assert.match((await shop.get('/me')).text, /과장 광고/);

  // 광고주가 입금 전 취소 → 광고 삭제
  await shop.post('/ads', adForm({ title: '취소할 광고' }));
  const cancelAd = lastAdId();
  assert.strictEqual((await shop.post(`/orders/${pendingOrderId(cancelAd)}/cancel`)).status, 303);
  assert.strictEqual(db.prepare('SELECT status FROM ads WHERE id = ?').get(cancelAd).status, 'deleted');

  // 다른 사람의 신청은 취소할 수 없음
  await shop.post('/ads', adForm({ title: '남의 광고' }));
  const otherOrder = pendingOrderId(lastAdId());
  const stranger = client();
  await signup(stranger, 'stranger@example.com', '남');
  assert.strictEqual((await stranger.post(`/orders/${otherOrder}/cancel`)).status, 404);

  // 신고 → 관리자 화면에 표시 → 게재 중단
  assert.strictEqual((await visitor.post(`/ads/${trialAd}/report`, { reason: '사기 의심' })).status, 303);
  await visitor.post(`/ads/${trialAd}/report`, { reason: '중복 신고' }); // 같은 사람 중복 신고는 무시
  const adminPage = (await admin.get('/admin')).text;
  assert.match(adminPage, /신고 1건/);
  await admin.post(`/admin/ads/${trialAd}/remove`, { reason: '신고 확인' });
  assert.strictEqual((await visitor.get(`/ads/${trialAd}`)).status, 404);
  assert.match((await shop.get('/me')).text, /게재 중단/);
});

test('메인 배너 자리 제한', async () => {
  const a = client(), b = client(), visitor = client();
  await signup(a, 'banner-a@example.com', 'A');
  await signup(b, 'banner-b@example.com', 'B');
  const admin = await adminClient();

  await a.post('/ads', adForm({ plan: 'banner7', title: '배너 A' }));
  const adA = lastAdId();
  await b.post('/ads', adForm({ plan: 'banner7', title: '배너 B' }));
  const adB = lastAdId();

  await admin.post(`/admin/orders/${pendingOrderId(adA)}/approve`);
  const home = (await visitor.get('/')).text;
  assert.match(home, /class="banners"/);
  assert.match(home, /배너 A/);

  // 자리(테스트에서는 1개)가 차면 승인 불가, 새 신청도 불가
  await admin.post(`/admin/orders/${pendingOrderId(adB)}/approve`);
  assert.strictEqual(db.prepare('SELECT status FROM ads WHERE id = ?').get(adB).status, 'review');
  assert.strictEqual((await b.post('/ads', adForm({ plan: 'banner7', title: '배너 C' }))).status, 400);
  assert.match((await visitor.get('/advertise')).text, /0\/1/);
});

test('보안: 다른 사이트에서 보낸 요청 차단, 화면 출력 이스케이프', async () => {
  const res = await fetch(base + '/login', {
    method: 'POST', redirect: 'manual',
    headers: { origin: 'https://evil.example', 'content-type': 'application/x-www-form-urlencoded' },
    body: 'email=a@b.c&password=x'
  });
  assert.strictEqual(res.status, 403);

  const shop = client();
  await signup(shop, 'xss@example.com', '<b>x</b>');
  await shop.post('/ads', adForm({ title: '<script>alert(1)</script>', plan: 'basic7' }));
  const page = (await shop.get(`/ads/${lastAdId()}`)).text;
  assert.doesNotMatch(page, /<script>alert/);
  assert.match(page, /&lt;script&gt;/);
});
