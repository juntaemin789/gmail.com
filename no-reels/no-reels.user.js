// ==UserScript==
// @name         인스타 릴스 차단
// @namespace    no-reels
// @version      1.0.0
// @description  인스타그램 웹에서 DM과 스토리는 그대로 두고 릴스만 막습니다.
// @match        https://www.instagram.com/*
// @match        https://instagram.com/*
// @run-at       document-start
// @grant        none
// @noframes
// ==/UserScript==

(() => {
  'use strict';

  const SAFE_PAGE = '/direct/inbox/'; // 릴스 주소로 들어가면 대신 열 화면
  const root = document.documentElement;

  // /reels/, /reel/ID/, /사용자/reels/, /사용자/reel/ID/, /share/reel/ID/
  // 스토리와 DM 주소는 절대 막지 않는다.
  function isReels(path) {
    if (/^\/(stories|direct|accounts)(\/|$)/.test(path)) return false;
    return /^\/([^/]+\/)?reels?(\/|$)/.test(path);
  }

  function pageType(path) {
    if (isReels(path)) return 'reels';
    if (path === '/') return 'feed';
    if (/^\/explore\/?$/.test(path)) return 'explore';
    return 'other';
  }

  const style = document.createElement('style');
  style.textContent = `
    /* 릴스 메뉴, 프로필의 릴스 탭, 릴스 썸네일 */
    a[href^="/reels/"], a[href$="/reels/"], a[href*="/reel/"] { display: none !important; }

    /* 이동하기 전에 릴스가 잠깐 보이는 것 방지 */
    html[data-nr-page="reels"] body { display: none !important; }

    /* 탐색 탭의 추천 게시물 (검색은 그대로) */
    html[data-nr-page="explore"] main a[href*="/p/"] { display: none !important; }

    /* 홈 피드의 동영상 게시물 */
    html[data-nr-page="feed"] article[data-nr-video] > *,
    html[data-nr-page="feed"] article:has(video) > * { display: none !important; }
    html[data-nr-page="feed"] article[data-nr-video]::before,
    html[data-nr-page="feed"] article:has(video)::before {
      content: "릴스를 숨겼어요"; display: block; padding: 16px;
      text-align: center; font-size: 13px; opacity: .5;
    }
  `;
  root.appendChild(style);

  let lastPath = null;
  function check() {
    if (!style.isConnected) root.appendChild(style);
    const path = location.pathname;
    if (path === lastPath) return;
    lastPath = path;
    const type = pageType(path);
    root.dataset.nrPage = type;
    if (type === 'reels') {
      document.querySelectorAll('video').forEach((v) => v.pause());
      location.replace(SAFE_PAGE);
    }
  }

  // DM으로 받은 링크를 포함해 릴스로 가는 클릭 차단
  function blockClick(e) {
    const link = e.target.closest?.('a[href]');
    if (!link) return;
    const url = new URL(link.href, location.href);
    if (/(^|\.)instagram\.com$/.test(url.hostname) && isReels(url.pathname)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }
  window.addEventListener('click', blockClick, true);
  window.addEventListener('auxclick', blockClick, true);

  // 숨긴 동영상에서 소리만 나는 것 방지
  document.addEventListener('play', (e) => {
    check();
    const type = root.dataset.nrPage;
    const article = e.target.closest?.('article');
    if (type === 'reels' || (type === 'feed' && article)) {
      if (article) article.dataset.nrVideo = '';
      e.target.pause();
    }
  }, true);

  // 인스타는 새로고침 없이 화면을 바꾸므로 주소 변화를 계속 확인
  check();
  new MutationObserver(check).observe(root, { childList: true, subtree: true });
  window.addEventListener('popstate', check);
  setInterval(check, 300);
})();
