# Football Archive 2.0

1. 최신 main의 운영 지침, 배포 설정과 평가 데이터를 점검하고 승인·공개 상태를 그대로 보존한다.
2. 홈, 대회 내비게이션, 시즌 Overview, 공통 전술판 및 목록을 정리하고 탭별 필터와 연령 집계를 검증한다.
3. 대회 원본의 라운드와 진출 기록을 이용해 경기 탐색을 만들고, 시즌 범위와 출처를 갖춘 엠블럼 및 득점 자료를 연결한다.
4. 시즌 파일에서 선수 검색 및 커리어 데이터를 생성하고, 같은 선수의 여러 시즌과 대회별 기록을 비교할 수 있도록 한다.
5. 데이터 검증과 실제 브라우저 검사를 실행한 뒤 GitHub PR 검사와 GitHub Pages 배포를 확인한다.

GitHub Pages는 main의 루트에서 기존 URL로 배포한다. 이 작업의 출발점은 `af03b8584e67634f9a7665d050865ce3a5dcca40`이다. World Class와 World Best XI는 27개 시즌, Hall of Fame은 78명을 확인했다. 분데스리가 2008–2017 검수 PR #59는 별도 작업이다.

## 화면과 데이터

홈과 모든 주요 페이지는 같은 내비게이션, 다크 UI, 티어, 선수 검색을 사용한다. 시즌 Overview 및 상세 화면은 공통 전술판을 공유한다. 월드컵은 개최국과 대회별 테마를 적용한다. 국내 리그의 순위표와 유럽대항전의 라운드·몰수·승부차기 자료는 시즌 원본을 참조한다.

국내 리그와 유럽대항전의 연령은 해당 시즌 종료 연도 6월 30일, 월드컵은 실제 개막일 기준이다. 확인할 수 없는 생년월일은 연령 필터와 평균 계산에서 제외한다. 통계에서 보류한 숫자나 값이 없는 항목은 대시로 표시한다. 원본에서 확인된 0은 숫자로 유지한다.

선수 검색은 기존 시즌·선수 ID의 링크를 보존한다. 원어명과 유효한 생년월일이 함께 일치하는 경우에 연결하며, World 인덱스의 검증된 별칭도 사용한다. 동명이인, 생년월일 누락, 한 시즌에서 충돌하는 식별자는 별도 프로필로 유지한다. 국가는 수록 선수의 국가대표 이력과 원본 국적 필드에서 가져온다. 평가 및 경기의 공개·검수 상태는 파일에 유지한다.

```sh
node scripts/build-player-directory.mjs
node --test scripts/test-archive-2.mjs scripts/test-hall-of-fame.mjs
node scripts/audit-global-player-structure.mjs
node scripts/verify-world-integration.mjs
```

브라우저 검증은 정적 서버를 띄운 뒤 Playwright가 설치된 터미널에서 `SITE=http://127.0.0.1:8765/ node scripts/smoke-archive-2.mjs`로 실행한다. 선수 검색 색인은 첫 검색 시 로드한다. 프로필과 비교는 해당 선수에 필요한 색인 조각과 상세 조각만 가져온다. 홈은 시즌 JSON을 미리 불러오지 않는다.

## 역사 자료 범위

선수 색인은 시즌 파일 203개, 수록 기록 31,387건과 프로필 8,190개를 포함한다. 생년월일이 유효하지 않은 행 91건과 자동 연결을 피한 식별 충돌 행 12건이 포함된다.

[엠블럼 이력](../data/emblems.json)은 팀 24개, 팀 엠블럼 버전 35개, 대회 로고·워드마크 버전 22개, 선수 사진 3개의 출처·적용 시즌·사용권을 기록한다. 엠블럼이 확인되지 않은 시즌에는 약칭을 표시한다. 2010년에는 대회 시기에 도입된 FIFA World Cup 워드마크를 사용한다.

### 경기 득점자 확보 범위

| 대회 | 확보 경기 | 미확인 경기 |
| --- | ---: | ---: |
| FIFA World Cup | 488 | 0 |
| UEFA Champions League | 18 | 3,679 |
| UEFA Cup / Europa League | 21 | 5,356 |
| UEFA Conference League | 5 | 778 |

월드컵 자료를 재생성하려면 Fjelstul 데이터베이스의 `matches.csv`, `goals.csv`와 OpenFootball 2026 `worldcup.json`을 준비해 `python scripts/build-scorers.py MATCHES GOALS WORLD_CUP_2026`을 실행한다. 유럽대항전은 경기별 출처를 붙여 독립 JSON을 갱신한다. 스크립트가 시즌 원본 스코어와 비교한 뒤 전체 집계를 다시 만든다. [출처와 사용 조건](../data/scorers/README.md)
