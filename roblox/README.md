# 🌋 용암 탈출 오비 (Lava Escape Obby)

로블록스용 장애물 코스(오비) 게임입니다. **맵 전체를 스크립트가 자동으로 만들기 때문에** 직접 블록을 쌓을 필요가 없습니다.

## 게임 내용

| 스테이지 | 장애물 |
|---|---|
| 1 | 점프 연습 – 지그재그 발판 |
| 2 | 용암 징검다리 |
| 3 | 좌우로 움직이는 발판 |
| 4 | 회전하는 빨간 막대 (점프로 피하기) |
| 5 | 밟으면 사라지는 유리 발판 |
| 6 | 트러스 타고 24칸 올라가기 |
| 7 | 좁은 외줄 타기 |
| 8 | 좌우로 밀어내는 컨베이어 벨트 |
| 9 | 위아래로 내려찍는 프레스 기계 |
| 10 | 마지막 계단 → 🏆 FINISH |

- **체크포인트**: 죽으면 마지막으로 밟은 스테이지에서 부활
- **코인**: 스테이지마다 떠 있는 금화 수집 (15초 후 다시 생김), 완주 시 +50
- **스킵**: 25코인으로 다음 스테이지로 건너뛰기
- **타이머 / 최고 기록 / 완주 횟수** 표시, 리더보드에 Stage·Coins·Wins 표시
- **자동 저장** (DataStore) – 다시 접속해도 진행도 유지

## 실행 방법

### 방법 A: 파일 바로 열기 (가장 쉬움)
1. [Roblox Studio](https://create.roblox.com/) 설치
2. `LavaEscapeObby.rbxlx` 파일을 Studio로 열기
3. 상단 **▶ Play(F5)** 클릭

### 방법 B: 스크립트 복사-붙여넣기
1. Studio에서 **새로 만들기 → Baseplate**
2. 탐색기(Explorer)의 `ServerScriptService` 에 **Script** 추가 → `src/server/ObbyServer.server.luau` 내용 붙여넣기
3. `StarterPlayer > StarterPlayerScripts` 에 **LocalScript** 추가 → `src/client/ObbyClient.client.luau` 내용 붙여넣기
4. **▶ Play** (기본 Baseplate는 스크립트가 자동으로 지웁니다)

### 방법 C: Rojo (개발자용)
```bash
rojo serve      # Studio의 Rojo 플러그인과 실시간 동기화
rojo build -o LavaEscapeObby.rbxlx
```

## 진행도 저장 켜기
저장 기능은 게임을 **로블록스에 게시**해야 동작합니다.
1. File → Publish to Roblox
2. Home → Game Settings → Security → **Enable Studio Access to API Services** 켜기

(켜지 않아도 게임은 정상 동작하며, 출력 창에 "저장 실패" 경고만 뜹니다.)

## 수정하기
`ObbyServer.server.luau` 맨 위의 `Config` 에서 스킵 가격, 코인 보상, 부활 시간 등을 바꿀 수 있습니다.
새 스테이지를 추가하려면 `stages[11] = function(f, s) ... end` 를 만들면 됩니다
(시작점 `s` 를 받아 다음 체크포인트 위치를 반환).
