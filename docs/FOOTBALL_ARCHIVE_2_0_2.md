# Football Archive 2.0.2 신원 정정 릴리스

기준 main은 `882b133508f86f1dbe4429217d6847eeca66b2dc`입니다. 작업 브랜치는 `codex/football-archive-2-0-2`입니다. 기존 자료 집계와 후속 과제는 [진행 기록](FOOTBALL_ARCHIVE_2_0_2_PROGRESS.md)에 있습니다.

## 선수 원본과 통합 ID

- 203개 시즌의 원본 선수 행 31,402개와 수록 행 31,387개, World 선수 385명과 기존 프로필 7,912개를 검사했습니다. 시즌에서 4명 이상의 생년월일이 동일하게 반복된 8개 집단은 UCL 2005–06, 2006–07에서 발견됐습니다.
- [18a61f2](https://github.com/wjdduddlf112/footballarch/commit/18a61f278defb77552f61c9835afb08bfd810a1c)의 UCL 2006–07 신규 후보 중 맨유 18명의 생년월일이 1970-10-29로 반복됐습니다. 생성기 코드는 해당 커밋에 없어서 정확한 코드 경로는 확인되지 않았습니다. 대런 플레처의 UCL 2003–04 원본에도 같은 오류가 확인됐습니다.
- 원본 생년월일 46건과 이름 변형 4쌍을 정정했습니다. PSV와 브라질, 리그와 대표팀, 구단 경력, 개별 선수 출처를 대조한 Danilo, Pantxi Sirieix, Jhon Durán, Domenico Morfeo의 정정 전후 값은 [근거 목록](../audit/player-source-corrections-2-0-2.json)에 있습니다.
- 수록 행 수는 31,387건이고 프로필은 7,912개에서 7,873개로 줄었습니다. 기존 시즌 선수 ID와 정정 전 프로필 주소는 별칭이나 리다이렉트로 유지됩니다. World Class 1,077건, World Best XI 297건, Hall of Fame 78명과 기존 평가 입력을 보존했습니다.
- 생년월일이 같은 코쿠와 반데르사르는 별도 ID를 사용합니다. 남은 팀 내 동일 날짜 그룹 97개와 기존 동명 그룹의 개별 검증, 이전 통합 258명의 역오병합 검토는 후속 범위입니다. [전수 감사 후보](../audit/football-archive-2-0-2-player-scan.json)

## 박지성

박지성의 등록일은 1981-02-25입니다. Player Master에는 양력 표기 1981-03-30을 별도로 기록했습니다. 기존 14개 행과 2006–07 UCL 1개 행을 ID `p-5d7b099fb83ce75bcb2a`에 연결했습니다. UCL 수록 기록은 시즌 기준 26세로 계산됩니다. 대한민국, 월드컵 2002·2010, PSV 이력, 옛 1970년생 프로필 주소, 사진과 라이선스를 확인했습니다. [Premier League 선수 기록](https://www.premierleague.com/en/players/12882/park-ji-sung/overview) · [등록일과 양력 출처](https://en.wikipedia.org/wiki/Park_Ji-sung#cite_note-8) · [사진 출처](https://commons.wikimedia.org/wiki/File:Park_Ji-sung_G20_Seoul_Summit_Ambassador_(cropped).jpg)

## 검증 및 범위

Node 테스트 12개와 전체 시즌 구조 및 World 통합 검증을 실행했습니다. 로컬 Chromium에서 80개 경로를 시험했고 박지성 회귀는 320·390·768·1440px에서 통과했습니다. 배포 검증은 PR을 통해 추적합니다.

변경 사항은 선수 원본 8개, `data/player-master.json`, `data/players/`, 사진 카탈로그와 신규 이미지 18개, 신원 감사 및 회귀 테스트입니다. Club Master, 엠블럼 정규화·추가 수집, 별도 시즌 감사 수정, 전체 커리어·득점자·한국어 구단명 보완은 [후속 체크리스트](FOOTBALL_ARCHIVE_2_0_2_PROGRESS.md)에 기록했습니다. 이번 릴리스는 핵심 선수 원본 오류와 프로필 회귀에 집중했습니다.
