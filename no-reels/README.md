# 인스타 릴스 차단

인스타그램 **웹**에서 DM·스토리는 그대로 쓰고 릴스만 막습니다. 인스타그램 **앱**에는 적용되지 않으므로, 휴대폰에서는 앱을 지우고 브라우저로 접속해야 효과가 있습니다.

| 막는 것 | 그대로 두는 것 |
|---|---|
| 릴스 탭과 릴스 주소 (DM 화면으로 이동) | DM |
| 프로필의 릴스 탭·릴스 썸네일 | 스토리(동영상 포함)·하이라이트 |
| 홈 피드의 동영상 게시물 | 사진 게시물 |
| 탐색 탭의 추천 게시물, 릴스 링크 클릭 | 검색, 알림 |

## 설치

**아이폰** — App Store에서 `Userscripts` 앱 설치 → 앱에서 스크립트 폴더 지정 → 그 폴더에 `no-reels.user.js` 저장 → 설정 앱의 Safari 확장 프로그램에서 Userscripts를 켜고 instagram.com 허용 → Safari로 instagram.com 접속

**안드로이드** — Firefox 설치 → 부가 기능에서 `Tampermonkey` 설치 → 새 스크립트에 `no-reels.user.js` 내용을 붙여넣고 저장 → Firefox로 instagram.com 접속

**PC (Chrome·Edge·Whale)** — `chrome://extensions` → 개발자 모드 켜기 → "압축해제된 확장 프로그램을 로드합니다" → 이 `no-reels` 폴더 선택

인스타그램이 화면 구조를 바꾸면 일부가 다시 보일 수 있습니다.
