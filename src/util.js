'use strict';
const crypto = require('node:crypto');

// 광고 상품과 가격. 가격을 바꾸려면 여기만 고치면 됩니다. (원, 부가세 포함)
//  tier: basic = 일반 목록 / premium = 목록 맨 위 고정 + 강조 / banner = 메인 상단 배너 + 목록 맨 위
const PLANS = [
  { key: 'trial', name: '무료 체험 3일', tier: 'basic', days: 3, price: 0, note: '계정당 첫 광고 1회' },
  { key: 'basic7', name: '일반 7일', tier: 'basic', days: 7, price: 9900, note: '광고 목록에 노출' },
  { key: 'basic30', name: '일반 30일', tier: 'basic', days: 30, price: 29000, note: '광고 목록에 노출' },
  { key: 'premium7', name: '상단 고정 7일', tier: 'premium', days: 7, price: 29000, note: '목록 맨 위 + 강조 표시' },
  { key: 'premium30', name: '상단 고정 30일', tier: 'premium', days: 30, price: 79000, note: '목록 맨 위 + 강조 표시' },
  { key: 'banner7', name: '메인 배너 7일', tier: 'banner', days: 7, price: 49000, note: '첫 화면 큰 배너 + 목록 맨 위' }
];
const planByKey = (key) => PLANS.find((p) => p.key === key) || null;

const TIER_LABEL = { basic: '일반', premium: '상단 고정', banner: '메인 배너' };

const CATEGORIES = ['음식점·카페', '쇼핑·온라인몰', '학원·교육', '뷰티·미용', '병원·건강', '부동산',
  '인테리어·생활', '자동차', '여행·숙박', '구인·채용', '행사·이벤트', '앱·서비스', '기타'];

const CATEGORY_ICON = {
  '음식점·카페': '🍽', '쇼핑·온라인몰': '🛍', '학원·교육': '📚', '뷰티·미용': '💇', '병원·건강': '🏥',
  '부동산': '🏠', '인테리어·생활': '🛋', '자동차': '🚗', '여행·숙박': '✈️', '구인·채용': '💼',
  '행사·이벤트': '🎉', '앱·서비스': '📱', '기타': '📢'
};

function escapeHtml(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function hashPassword(password, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPassword(password, salt, expectedHex) {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function normalizeEmail(v) {
  const s = String(v || '').trim().toLowerCase();
  return s.length <= 100 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
}

function normalizePhone(v) {
  const digits = String(v || '').replace(/\D/g, '');
  return /^0\d{8,10}$/.test(digits) ? digits : null;
}

function formatPhone(p) {
  if (!p) return '';
  if (p.startsWith('02')) return p.length === 10 ? `02-${p.slice(2, 6)}-${p.slice(6)}` : `02-${p.slice(2, 5)}-${p.slice(5)}`;
  return p.length === 11 ? `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}` : `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}`;
}

// http/https 주소만 허용. 'www.example.com'처럼 쓰면 https://를 붙여 줍니다.
function normalizeUrl(v) {
  let s = String(v || '').trim();
  if (!s) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname.includes('.')) return null;
    return s.length <= 500 ? u.href : null;
  } catch {
    return null;
  }
}

// 'data:image/jpeg;base64,...' → { buf, type }. 실제 파일 내용(매직 바이트)으로 형식을 확인합니다.
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;
function parseImageDataUrl(v) {
  const m = /^data:image\/[a-z+]+;base64,([A-Za-z0-9+/=]+)$/.exec(String(v || ''));
  if (!m) return null;
  const buf = Buffer.from(m[1], 'base64');
  if (!buf.length || buf.length > MAX_IMAGE_BYTES) return null;
  let type = null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) type = 'image/jpeg';
  else if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) type = 'image/png';
  else if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') type = 'image/webp';
  else if (buf.subarray(0, 4).toString('latin1') === 'GIF8') type = 'image/gif';
  return type ? { buf, type } : null;
}

function won(n) { return Number(n) === 0 ? '무료' : Number(n).toLocaleString('ko-KR') + '원'; }

// 한국 시간으로 날짜·시각 표시
function kst(ms) { return new Date(Number(ms) + 9 * 3600 * 1000); }
function formatDate(ms) {
  const d = kst(ms);
  return `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()}`;
}
function formatDateTime(ms) {
  const d = kst(ms);
  return `${formatDate(ms)} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
function monthStartKST(now) {
  const d = kst(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 9 * 3600 * 1000;
}

function daysLeft(endsAt, now) { return Math.max(0, Math.ceil((endsAt - now) / 86400000)); }

function percent(part, whole) { return whole ? (part / whole * 100).toFixed(1) + '%' : '-'; }

module.exports = {
  PLANS, planByKey, TIER_LABEL, CATEGORIES, CATEGORY_ICON, MAX_IMAGE_BYTES,
  escapeHtml, hashPassword, verifyPassword, safeEqual, normalizeEmail, normalizePhone, formatPhone,
  normalizeUrl, parseImageDataUrl, won, formatDate, formatDateTime, monthStartKST, daysLeft, percent
};
