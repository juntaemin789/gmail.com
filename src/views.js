'use strict';
const U = require('./util');
const e = U.escapeHtml;

const SITE = '광고마당';

function layout({ user, isAdmin, title, body, flash }) {
  const nav = [
    isAdmin ? '<a href="/admin">관리자</a>' : '',
    user
      ? `<a href="/me">내 광고</a>
         <form method="post" action="/logout" class="inline"><button class="link">로그아웃</button></form>`
      : '<a href="/login">로그인</a>',
    '<a class="btn small" href="/advertise">광고하기</a>'
  ].join('');
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(title ? `${title} - ${SITE}` : `${SITE} - 우리 동네 가게·서비스 광고 모음`)}</title>
<meta name="description" content="가게, 학원, 쇼핑몰, 서비스 광고를 한곳에서. 누구나 쉽게 광고를 올리고 손님을 만나세요.">
<link rel="stylesheet" href="/style.css">
</head>
<body>
<header class="site"><div class="inner">
  <a class="logo" href="/">📢 ${SITE}</a>
  <nav>${nav}</nav>
</div></header>
<main>
${flash ? `<div class="flash">${e(flash)}</div>` : ''}
${body}
</main>
<footer class="site"><div class="inner">
  <a href="/advertise">광고 안내·요금</a> · <a href="/policy">게재 기준·환불 규정</a><br>
  ${SITE}에 실린 광고의 내용과 상품·서비스에 대한 책임은 각 광고주에게 있습니다.
</div></footer>
<script src="/app.js" defer></script>
</body>
</html>`;
}

function message(title, text) {
  return `<div class="card empty"><h1>${e(title)}</h1><p>${e(text)}</p><a class="btn" href="/">처음으로</a></div>`;
}

function options(list, selected, placeholder) {
  return (placeholder ? `<option value="">${e(placeholder)}</option>` : '') +
    list.map((v) => `<option${v === selected ? ' selected' : ''}>${e(v)}</option>`).join('');
}

// 이미지가 없을 때 쓰는 색 블록
function thumb(ad, cls) {
  if (ad.has_image) return `<img class="${cls}" src="/img/${ad.id}" alt="" loading="lazy">`;
  const hue = (ad.id * 47) % 360;
  return `<div class="${cls} ph" style="--h:${hue}"><span>${U.CATEGORY_ICON[ad.category] || '📢'}</span></div>`;
}

function adCard(ad) {
  const hot = ad.tier !== 'basic';
  return `<a class="card ad${hot ? ' hot' : ''}" href="/ads/${ad.id}">
  ${thumb(ad, 'ad-thumb')}
  <div class="ad-body">
    <div class="ad-top"><span class="badge">${e(ad.category)}</span>${hot ? '<span class="badge gold">추천</span>' : ''}</div>
    <h2>${e(ad.title)}</h2>
    <p>${e(ad.summary)}</p>
  </div>
</a>`;
}

function home({ banners, ads, filters }) {
  const bannerHtml = banners.length ? `<section class="banners" aria-label="추천 광고">
  ${banners.map((ad) => `<a class="banner" href="/ads/${ad.id}">
    ${thumb(ad, 'banner-img')}
    <div class="banner-text"><span class="badge gold">AD</span><strong>${e(ad.title)}</strong><span>${e(ad.summary)}</span></div>
  </a>`).join('')}
</section>` : '';

  const chips = ['', ...U.CATEGORIES].map((c) => {
    const params = new URLSearchParams();
    if (c) params.set('category', c);
    if (filters.q) params.set('q', filters.q);
    const qs = params.toString();
    return `<a class="chip${c === filters.category ? ' on' : ''}" href="/${qs ? '?' + qs : ''}">${c ? `${U.CATEGORY_ICON[c]} ${e(c)}` : '전체'}</a>`;
  }).join('');

  const list = ads.length
    ? `<div class="ad-grid">${ads.map(adCard).join('')}</div>`
    : `<div class="card empty">
        <p>${filters.q || filters.category ? '조건에 맞는 광고가 없습니다.' : '아직 게재 중인 광고가 없습니다.'}</p>
        <a class="btn" href="/advertise">첫 광고 올리기 (3일 무료)</a>
      </div>`;

  return `${bannerHtml}
<form class="search" method="get" action="/">
  ${filters.category ? `<input type="hidden" name="category" value="${e(filters.category)}">` : ''}
  <input type="search" name="q" value="${e(filters.q)}" placeholder="가게 이름, 상품, 서비스 검색" aria-label="검색">
  <button class="btn">검색</button>
</form>
<div class="chips">${chips}</div>
${list}
<a class="card cta" href="/advertise">
  <strong>내 가게도 여기에 광고하고 싶다면?</strong>
  <span>첫 광고 3일 무료 · 일반 7일 ${U.won(U.planByKey('basic7').price)}부터 →</span>
</a>`;
}

function adDetail({ ad, live, isOwner }) {
  const statusNote = !live ? `<div class="error">이 광고는 현재 게재 중이 아닙니다. (광고주·관리자에게만 보이는 화면)</div>` : '';
  const actions = [
    ad.link_url ? `<a class="btn" href="/go/${ad.id}" target="_blank" rel="sponsored nofollow noopener">홈페이지 방문하기</a>` : '',
    ad.contact ? `<a class="btn outline" href="tel:${e(ad.contact)}">📞 ${e(U.formatPhone(ad.contact))}</a>` : ''
  ].join('');
  return `${statusNote}
<article class="card detail">
  ${thumb(ad, 'detail-img')}
  <div class="ad-top"><span class="badge">${e(ad.category)}</span><span class="badge gray">광고</span></div>
  <h1>${e(ad.title)}</h1>
  <p class="lead">${e(ad.summary)}</p>
  ${ad.body ? `<div class="desc">${e(ad.body)}</div>` : ''}
  <div class="actions">${actions}</div>
</article>
${isOwner ? `<p class="center"><a href="/me">← 내 광고 관리로</a></p>` : ''}
${live && !isOwner ? `<details class="report">
  <summary>이 광고 신고하기</summary>
  <form method="post" action="/ads/${ad.id}/report">
    <input name="reason" maxlength="300" placeholder="예: 허위 광고, 사기 의심, 불법 상품" required>
    <button class="btn small outline">신고</button>
  </form>
</details>` : ''}`;
}

function planCard(p, name, checked) {
  return `<label class="plan${p.disabled ? ' disabled' : ''}">
  <input type="radio" name="${name}" value="${p.key}"${checked ? ' checked' : ''}${p.disabled ? ' disabled' : ''} required>
  <span class="plan-name">${e(p.name)}</span>
  <span class="plan-price">${e(U.won(p.price))}</span>
  <span class="plan-note">${e(p.disabled || p.note)}</span>
</label>`;
}

function advertise({ user, stats, bannerLeft, bannerSlots }) {
  const rows = U.PLANS.map((p) => `<tr><td>${e(p.name)}</td><td>${e(p.note)}</td><td class="num">${e(U.won(p.price))}</td></tr>`).join('');
  return `<section class="hero">
  <h1>우리 가게, 여기서 알리세요</h1>
  <p>사진 한 장과 소개 몇 줄이면 오늘 바로 광고를 올릴 수 있어요.<br>첫 광고는 <strong>3일 무료</strong>입니다.</p>
  <a class="btn" href="${user ? '/ads/new' : '/signup'}">${user ? '광고 올리기' : '광고주 가입하고 시작하기'}</a>
</section>

<div class="stat-row">
  <div class="stat"><b>${stats.live_count.toLocaleString('ko-KR')}</b><span>지금 게재 중인 광고</span></div>
  <div class="stat"><b>${stats.allImpressions.toLocaleString('ko-KR')}</b><span>누적 광고 노출 수</span></div>
  <div class="stat"><b>${bannerLeft}/${bannerSlots}</b><span>남은 메인 배너 자리</span></div>
</div>

<h2 class="section-title">요금</h2>
<div class="card table-wrap"><table>
  <thead><tr><th>상품</th><th>노출 위치</th><th class="num">가격</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
<p class="hint">가격은 부가세 포함입니다. 게재가 끝나기 전에 같은 상품으로 연장하면 끝나는 날부터 이어서 늘어납니다.</p></div>

<h2 class="section-title">진행 순서</h2>
<ol class="steps card">
  <li><b>광고 작성</b> — 제목, 소개, 사진, 홈페이지·전화번호를 입력하고 상품을 고릅니다.</li>
  <li><b>입금</b> — 안내되는 계좌로 입금합니다. (무료 체험은 생략)</li>
  <li><b>확인·게재</b> — 입금과 광고 내용을 확인한 뒤 게재합니다. 보통 영업일 기준 하루 안에 처리됩니다.</li>
  <li><b>성과 확인</b> — 내 광고 화면에서 노출 수, 조회 수, 홈페이지 클릭 수를 볼 수 있습니다.</li>
</ol>
<p class="muted center">불법·선정적·허위 광고는 게재되지 않습니다. <a href="/policy">게재 기준 보기</a></p>`;
}

function policy() {
  return `<article class="card prose">
<h1>광고 게재 기준·환불 규정</h1>
<h2>게재할 수 없는 광고</h2>
<ul>
  <li>불법 도박, 불법 대출·대부 중개, 다단계·유사수신, 불법 의약품</li>
  <li>성인·선정적 내용, 혐오·차별 표현</li>
  <li>사실과 다르거나 소비자를 속이는 내용 (가짜 할인, 과장된 효과 등)</li>
  <li>타인의 상표·저작물·초상을 허락 없이 쓴 광고</li>
  <li>관련 법령상 신고·허가가 필요한 업종인데 이를 갖추지 않은 광고</li>
</ul>
<p>위 기준에 해당하거나 신고가 접수되어 확인된 광고는 게재 중이라도 내려질 수 있으며, 이 경우 환불되지 않습니다.</p>
<h2>환불</h2>
<ul>
  <li>게재 전에 신청을 취소하거나, 검토 결과 게재가 거절되면 입금액 전액을 환불합니다.</li>
  <li>게재가 시작된 뒤 광고주가 직접 광고를 내린 경우, 남은 기간은 환불되지 않습니다.</li>
  <li>사이트 장애로 24시간 이상 광고가 노출되지 않으면 그 기간만큼 게재 기간을 늘려 드립니다.</li>
</ul>
<h2>광고 성과 수치</h2>
<p>노출 수는 목록·배너에 광고가 표시된 횟수, 조회 수는 광고 상세 화면이 열린 횟수, 클릭 수는 '홈페이지 방문하기'를 누른 횟수입니다. 검색엔진 로봇 등 자동 방문은 최대한 제외하지만 완전하지 않을 수 있습니다.</p>
</article>`;
}

function signup({ values, error }) {
  return `<div class="card narrow">
<h1>광고주 회원가입</h1>
<p class="muted">광고를 올리고 성과를 확인하려면 가입이 필요합니다. 광고를 보기만 할 때는 가입하지 않아도 됩니다.</p>
${error ? `<p class="error">${e(error)}</p>` : ''}
<form method="post" action="/signup">
  <label>상호 또는 이름<input name="name" value="${e(values.name)}" maxlength="30" required></label>
  <label>이메일 (로그인 아이디)<input type="email" name="email" value="${e(values.email)}" maxlength="100" required autocomplete="email"></label>
  <label>연락처<input name="phone" value="${e(values.phone)}" inputmode="tel" placeholder="01012345678" required></label>
  <p class="hint">입금 확인이나 광고 검토 관련 연락에만 쓰며, 광고에 공개되지 않습니다.</p>
  <label>비밀번호 (8자 이상)<input type="password" name="password" minlength="8" maxlength="100" required autocomplete="new-password"></label>
  <label class="check"><input type="checkbox" name="agree" value="1" required> <a href="/policy" target="_blank">광고 게재 기준·환불 규정</a>에 동의합니다</label>
  <button class="btn block">가입하기</button>
</form>
<p class="center muted">이미 가입하셨나요? <a href="/login">로그인</a></p>
</div>`;
}

function login({ next, values = {}, error }) {
  return `<div class="card narrow">
<h1>로그인</h1>
${error ? `<p class="error">${e(error)}</p>` : ''}
<form method="post" action="/login?next=${encodeURIComponent(next)}">
  <label>이메일<input type="email" name="email" value="${e(values.email)}" required autocomplete="email"></label>
  <label>비밀번호<input type="password" name="password" required autocomplete="current-password"></label>
  <button class="btn block">로그인</button>
</form>
<p class="center muted">처음이신가요? <a href="/signup">광고주 회원가입</a></p>
</div>`;
}

function adForm({ plans, values, error }) {
  return `<div class="card">
<h1>광고 올리기</h1>
${error ? `<p class="error">${e(error)}</p>` : ''}
<form method="post" action="/ads" id="ad-form">
  <label>광고 제목 <span class="muted">(40자)</span><input name="title" value="${e(values.title)}" maxlength="40" required placeholder="예: 강남역 3분, 수제버거 전문점 OO버거"></label>
  <label>한 줄 소개 <span class="muted">(80자)</span><input name="summary" value="${e(values.summary)}" maxlength="80" required placeholder="예: 오픈 기념 전 메뉴 20% 할인 중!"></label>
  <label>분류<select name="category" required>${options(U.CATEGORIES, values.category, '선택하세요')}</select></label>
  <label>대표 사진 <span class="muted">(선택)</span>
    <input type="file" accept="image/*" id="image-file">
  </label>
  <input type="hidden" name="image" id="image-data" value="${e(values.image)}">
  <div id="image-preview" class="preview">${values.image ? `<img src="${e(values.image)}" alt="">` : ''}</div>
  <p class="hint">가로로 긴 사진이 잘 어울립니다. 자동으로 줄여서 올라갑니다.</p>
  <label>자세한 설명 <span class="muted">(선택, 2000자)</span><textarea name="body" rows="6" maxlength="2000" placeholder="영업시간, 위치, 메뉴·가격, 이벤트 내용 등">${e(values.body)}</textarea></label>
  <div class="row">
    <label>홈페이지·SNS 주소<input name="link_url" value="${e(values.link_url)}" maxlength="500" placeholder="https://"></label>
    <label>문의 전화번호<input name="contact" value="${e(values.contact)}" inputmode="tel" placeholder="0212345678"></label>
  </div>
  <p class="hint">둘 중 하나는 꼭 입력해 주세요. 전화번호는 광고에 공개됩니다.</p>

  <h2 class="section-title">광고 상품</h2>
  <div class="plans">${plans.map((p) => planCard(p, 'plan', p.key === values.plan && !p.disabled)).join('')}</div>
  <label>입금자명 <span class="muted">(유료 상품)</span><input name="depositor" value="${e(values.depositor)}" maxlength="20"></label>
  <label class="check"><input type="checkbox" name="agree" value="1" required> <a href="/policy" target="_blank">광고 게재 기준</a>을 지키며, 광고 내용에 대한 책임이 저에게 있음을 확인합니다</label>
  <button class="btn block">신청하기</button>
</form>
</div>`;
}

function adStatus(item, now) {
  const { ad, pending, live } = item;
  if (ad.status === 'review') return '<span class="badge">입금·검토 대기</span>';
  if (ad.status === 'rejected') return '<span class="badge red">게재 거절</span>';
  if (ad.status === 'removed') return '<span class="badge red">게재 중단</span>';
  if (live) return `<span class="badge green">게재 중 · ${U.daysLeft(ad.ends_at, now)}일 남음</span>`;
  return `<span class="badge gray">기간 종료</span>${pending ? ' <span class="badge">연장 대기</span>' : ''}`;
}

function bankBox(order, bank) {
  if (order.price === 0) return '<p class="muted">무료 체험 신청입니다. 내용 검토 후 게재됩니다.</p>';
  const acct = bank.account
    ? `${e(bank.name)} <b>${e(bank.account)}</b> (예금주 ${e(bank.holder)})`
    : '<span class="error">입금 계좌가 아직 설정되지 않았습니다. 사이트 운영자에게 문의해 주세요.</span>';
  return `<div class="bank">
  <div>입금 계좌: ${acct}</div>
  <div>입금액: <b>${e(U.won(order.price))}</b> · 입금자명: <b>${e(order.depositor)}</b></div>
  <div class="hint">입금자명이 다르면 확인이 늦어질 수 있습니다.</div>
</div>`;
}

function myAds({ user, items, bank, now }) {
  if (!items.length) {
    return `<h1>내 광고</h1><div class="card empty"><p>아직 올린 광고가 없습니다.</p><a class="btn" href="/ads/new">첫 광고 올리기 (3일 무료)</a></div>`;
  }
  const cards = items.map((item) => {
    const { ad, pending } = item;
    const ctr = U.percent(ad.clicks, ad.views);
    const history = item.orders.map((o) => `<li>${e(U.formatDate(o.created_at))} · ${e((U.planByKey(o.plan) || {}).name || o.plan)} · ${e(U.won(o.price))} ·
      ${{ pending: '입금 대기', paid: '완료', canceled: '취소', rejected: `반려${o.reason ? ` (${e(o.reason)})` : ''}` }[o.status]}</li>`).join('');
    const renew = ad.status === 'approved' && !pending ? `<details class="renew">
      <summary>${item.live ? '기간 연장·상품 변경' : '다시 게재하기'}</summary>
      <form method="post" action="/ads/${ad.id}/renew">
        <div class="plans">${item.plans.filter((p) => p.price > 0).map((p, i) => planCard(p, 'plan', i === 0 && !p.disabled)).join('')}</div>
        <label>입금자명<input name="depositor" value="${e(user.name)}" maxlength="20" required></label>
        <button class="btn small">신청하기</button>
      </form>
    </details>` : '';
    return `<div class="card my-ad">
  <div class="my-ad-head">
    ${adStatus(item, now)}
    <span class="muted">${e(U.TIER_LABEL[ad.tier])}${item.live ? ` · ${e(U.formatDate(ad.ends_at))}까지` : ''}</span>
  </div>
  <h2><a href="/ads/${ad.id}">${e(ad.title)}</a></h2>
  ${ad.reason && ['rejected', 'removed'].includes(ad.status) ? `<p class="error">사유: ${e(ad.reason)}</p>` : ''}
  <div class="stat-row small">
    <div class="stat"><b>${ad.impressions.toLocaleString('ko-KR')}</b><span>노출</span></div>
    <div class="stat"><b>${ad.views.toLocaleString('ko-KR')}</b><span>조회</span></div>
    <div class="stat"><b>${ad.clicks.toLocaleString('ko-KR')}</b><span>클릭 (${ctr})</span></div>
  </div>
  ${pending ? `${bankBox(pending, bank)}
    <form method="post" action="/orders/${pending.id}/cancel" class="inline"><button class="link">신청 취소</button></form>` : ''}
  ${renew}
  <details><summary>결제 내역</summary><ul class="history">${history}</ul></details>
  ${!pending && ad.status === 'approved' ? `<form method="post" action="/ads/${ad.id}/delete" class="right" data-confirm="광고를 내리면 남은 기간은 환불되지 않습니다. 내리시겠어요?"><button class="link">광고 내리기</button></form>` : ''}
</div>`;
  }).join('');
  return `<div class="title-row"><h1>내 광고</h1><a class="btn small" href="/ads/new">새 광고</a></div>
<p class="muted">클릭률은 광고를 열어 본 사람 중 홈페이지를 방문한 비율입니다.</p>
${cards}`;
}

function adminLogin({ configured, error }) {
  return `<div class="card narrow">
<h1>관리자 로그인</h1>
${configured ? `${error ? `<p class="error">${e(error)}</p>` : ''}
<form method="post" action="/admin/login">
  <label>관리자 비밀번호<input type="password" name="password" required autocomplete="current-password"></label>
  <button class="btn block">로그인</button>
</form>` : '<p class="error">서버에 ADMIN_PASSWORD 환경 변수를 설정해야 관리자 화면을 쓸 수 있습니다.</p>'}
</div>`;
}

function admin({ pending, reports, live, revenue, userCount, bank, bannerLeft, now }) {
  const pendingHtml = pending.length ? pending.map((o) => `<div class="card">
  <div class="my-ad-head">
    <span class="badge${o.price ? '' : ' green'}">${o.price ? `입금 확인 필요 · ${e(U.won(o.price))}` : '무료 체험'}</span>
    <span class="muted">${e((U.planByKey(o.plan) || {}).name || o.plan)} · ${o.ad_status === 'review' ? '신규' : '연장'} · ${e(U.formatDateTime(o.created_at))}</span>
  </div>
  <h2><a href="/ads/${o.ad_id}" target="_blank">${e(o.title)}</a></h2>
  <p>${e(o.summary)}</p>
  <dl>
    <dt>광고주</dt><dd>${e(o.user_name)} · ${e(o.email)} · ${e(U.formatPhone(o.phone))}</dd>
    ${o.price ? `<dt>입금자명</dt><dd><b>${e(o.depositor)}</b></dd>` : ''}
    <dt>링크</dt><dd>${o.link_url ? `<a href="${e(o.link_url)}" target="_blank" rel="noopener noreferrer">${e(o.link_url)}</a>` : '-'}</dd>
    <dt>분류</dt><dd>${e(o.category)}${o.has_image ? ' · 사진 있음' : ''}</dd>
  </dl>
  <div class="actions">
    <form method="post" action="/admin/orders/${o.id}/approve"><button class="btn small">${o.price ? '입금 확인·게재' : '승인·게재'}</button></form>
    <form method="post" action="/admin/orders/${o.id}/reject" class="reject">
      <input name="reason" placeholder="반려 사유 (광고주에게 보임)" maxlength="200">
      <button class="btn small outline">반려</button>
    </form>
  </div>
</div>`).join('') : '<div class="card empty">처리할 신청이 없습니다.</div>';

  const reportsHtml = reports.length ? reports.map((r) => `<div class="card">
  <h2><a href="/ads/${r.id}" target="_blank">${e(r.title)}</a> <span class="badge red">신고 ${r.n}건</span></h2>
  <p class="muted">${e(r.reasons)}</p>
  <div class="actions">
    <form method="post" action="/admin/ads/${r.id}/remove" class="reject">
      <input name="reason" placeholder="게재 중단 사유" maxlength="200"><button class="btn small outline">광고 내리기</button>
    </form>
    <form method="post" action="/admin/ads/${r.id}/dismiss-reports"><button class="link">문제없음</button></form>
  </div>
</div>`).join('') : '<div class="card empty">새 신고가 없습니다.</div>';

  const liveRows = live.map((ad) => `<tr>
    <td><a href="/ads/${ad.id}" target="_blank">${e(ad.title)}</a><div class="muted">${e(ad.user_name)}</div></td>
    <td>${e(U.TIER_LABEL[ad.tier])}</td>
    <td>${e(U.formatDate(ad.ends_at))}</td>
    <td class="num">${ad.impressions} / ${ad.views} / ${ad.clicks}</td>
    <td><form method="post" action="/admin/ads/${ad.id}/remove" data-confirm="이 광고를 내릴까요?"><button class="link">내리기</button></form></td>
  </tr>`).join('');

  return `<h1>관리자</h1>
${bank.account ? '' : '<p class="error">입금 계좌(BANK_NAME, BANK_ACCOUNT, BANK_HOLDER 환경 변수)가 설정되지 않아 광고주에게 계좌가 보이지 않습니다.</p>'}
<div class="stat-row">
  <div class="stat"><b>${e(U.won(revenue.month).replace('무료', '0원'))}</b><span>이번 달 매출</span></div>
  <div class="stat"><b>${e(U.won(revenue.total).replace('무료', '0원'))}</b><span>누적 매출 (${revenue.paid_count}건)</span></div>
  <div class="stat"><b>${live.length}</b><span>게재 중 · 배너 남은 자리 ${bannerLeft}</span></div>
  <div class="stat"><b>${userCount}</b><span>광고주 수</span></div>
</div>
<h2 class="section-title">처리할 신청 (${pending.length})</h2>
${pendingHtml}
<h2 class="section-title">신고 (${reports.length})</h2>
${reportsHtml}
<h2 class="section-title">게재 중인 광고</h2>
<div class="card table-wrap">${live.length ? `<table>
  <thead><tr><th>광고</th><th>상품</th><th>종료</th><th class="num">노출/조회/클릭</th><th></th></tr></thead>
  <tbody>${liveRows}</tbody></table>` : '<p class="muted">게재 중인 광고가 없습니다.</p>'}</div>
<form method="post" action="/admin/logout" class="center"><button class="link">관리자 로그아웃</button></form>`;
}

module.exports = { layout, message, home, adDetail, advertise, policy, signup, login, adForm, myAds, adminLogin, admin };
