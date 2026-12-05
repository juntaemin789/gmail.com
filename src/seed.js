'use strict';
// 화면 확인용 예시 데이터. 실행: npm run seed  (실제 운영 DB에는 실행하지 마세요)
const path = require('node:path');
const { openDb } = require('./db');
const U = require('./util');

const db = openDb(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'admarket.db'));
if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n > 0) {
  console.log('이미 데이터가 있어 예시 데이터를 넣지 않았습니다.');
  process.exit(0);
}

const now = Date.now();
const DAY = 86400000;

function addUser(email, name, phone) {
  const { hash, salt } = U.hashPassword('test1234');
  return Number(db.prepare('INSERT INTO users (email, pw_hash, pw_salt, name, phone, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(email, hash, salt, name, phone, now).lastInsertRowid);
}

const u1 = addUser('burger@example.com', 'OO버거', '01011110001');
const u2 = addUser('academy@example.com', '한빛수학학원', '01011110002');

const addAd = db.prepare(`INSERT INTO ads (user_id, title, summary, body, category, link_url, contact, tier, status, starts_at, ends_at,
  impressions, views, clicks, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?, ?, ?, ?)`);
const addOrder = db.prepare(`INSERT INTO orders (ad_id, user_id, plan, tier, days, price, depositor, status, created_at, paid_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?)`);

const ads = [
  [u1, '강남역 3분, 수제버거 OO버거', '오픈 기념 전 메뉴 20% 할인 중!', '매일 11:00~22:00\n강남역 11번 출구 도보 3분\n대표 메뉴: 더블치즈버거 9,800원', '음식점·카페', 'https://example.com', '0212345678', 'banner7'],
  [u2, '중·고등 수학 소수정예 한빛학원', '반 정원 6명, 1:1 오답 관리', '중1~고3 내신·수능 대비\n무료 레벨테스트 진행 중', '학원·교육', 'https://example.com', '0311234567', 'premium30'],
  [u1, 'OO버거 단체 주문·케이터링', '20인분 이상 무료 배달', '', '음식점·카페', '', '0212345678', 'basic30'],
  [u2, '여름방학 특강 모집', '선착순 20명, 조기 등록 시 교재 무료', '', '학원·교육', 'https://example.com', '', 'basic7']
];
for (const [userId, title, summary, body, category, link, contact, planKey] of ads) {
  const plan = U.planByKey(planKey);
  const views = Math.floor(Math.random() * 300) + 20;
  const adId = Number(addAd.run(userId, title, summary, body, category, link, contact, plan.tier, now - DAY, now + (plan.days - 1) * DAY,
    views * 8, views, Math.floor(views / 5), now - DAY).lastInsertRowid);
  addOrder.run(adId, userId, plan.key, plan.tier, plan.days, plan.price, '예시', now - DAY, now - DAY);
}

console.log('예시 데이터를 넣었습니다. 광고주 계정: burger@example.com / test1234');
