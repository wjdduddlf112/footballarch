# Football Archive 2.0.2 릴리스

작업 브랜치는 `codex/football-archive-2-0-2`입니다. 2.0.1 기준 main은 `882b133508f86f1dbe4429217d6847eeca66b2dc`입니다. 첫 신원 정정은 PR #86의 `47f2be03d7ea999b45285fe11d175a9c076a8cd8`에 배포됐습니다. [실서비스](https://wjdduddlf112.github.io/footballarch/) · [PR #86](https://github.com/wjdduddlf112/footballarch/pull/86) · [후속 PR #87](https://github.com/wjdduddlf112/footballarch/pull/87) · [진행 기록과 체크포인트](FOOTBALL_ARCHIVE_2_0_2_PROGRESS.md)

## 선수 원본과 통합 ID

- 203개 시즌의 원본 31,402행과 수록 31,387행, World 선수 385명, 기존 프로필 7,912개를 검사했습니다. 최종 프로필은 7,781개입니다. 2.0.1 대비 시즌 원본 생년월일 195행을 수정했습니다. 기존 잘못된 값 128건과 누락 보완 67건입니다. World 통합 원본에서도 호나우두의 생년월일을 사용자 확정 표준과 일치시켰습니다.
- 4명 이상에게 한 날짜가 반복된 8개 집단은 UCL 2005–06 및 2006–07에 있었습니다. UCL 2006–07 최초 입력의 맨유 18명에게는 반데르사르 생년월일이 반복됐습니다. 팀 단위 복제 흔적을 Git 이력에서 확인했고, 당시 생성 코드의 정확한 경로는 남아 있지 않습니다. [발생 커밋](https://github.com/wjdduddlf112/footballarch/commit/18a61f278defb77552f61c9835afb08bfd810a1c) · [전수 감사](../audit/football-archive-2-0-2-player-scan.json)
- 최종 시즌 날짜 집중, 동명·동일 날짜의 통합 ID 분리, 원본·파생 생년월일 충돌, 비정상 연령 및 프로필 링크 유실은 각 0건입니다. 같은 팀·같은 날짜 98그룹 중 76개는 별개 선수로 확인했고, 22개와 생년월일 누락 24건은 보류했습니다. [날짜 근거](../audit/player-birth-resolution-2-0-2.json) · [잔여 날짜와 표준](../audit/player-homonym-resolution-2-0-2.json)
- 동명 그룹 196개는 통합 108개, 별개 선수 확인 35개, 일부 통합 3개, 보류 50개입니다. 기존 통합 258개는 자동 검사에서 오병합을 발견하지 못했습니다. Danilo, Pantxi Sirieix, Jhon Durán, Domenico Morfeo의 이름 변형은 일치하는 생년월일·이력 및 선수 ID와 연결했습니다. 사용자 확정 표준 34명 중 23명은 기존 결과와 일치했고 11명에 표준을 추가 반영했습니다. [원본 이름 및 날짜 정정](../audit/player-source-corrections-2-0-2.json) · [동명 그룹](../audit/player-identity-followup-2-0-2.json) · [사용자 확정 표준 적용](../audit/player-dob-standard-migration-2-0-2.json)
- 박지성은 등록일 1981-02-25, 양력 1981-03-30으로 구분했습니다. 한글과 원어 검색은 한 프로필을 표시합니다. 기존 14건과 UCL 기록 1건, 월드컵 2002·2010, 대한민국, PSV, 사진, 예전 프로필 주소를 유지했습니다. UCL 2006–07 시즌 나이는 26세입니다. [Premier League 선수 기록](https://www.premierleague.com/en/players/12882/park-ji-sung/overview) · [선수 사진 출처](https://commons.wikimedia.org/wiki/File:Park_Ji-sung_G20_Seoul_Summit_Ambassador_(cropped).jpg)
- 이름·생년월일·구단 이력을 대조해 시민권 진술 134명분을 저장했고 처음으로 국가가 표시된 선수는 114명입니다. 대표팀 이력은 별도 필드를 사용합니다. 제공처 요청 제한을 포함한 미확인 기록은 5,955명입니다. [국적 감사](../audit/player-nationality-review-2-0-2.json)
- World Class 1,077시즌 선정, World Best XI 297시즌 선정, 명예의 전당 78명을 유지했습니다. 기존 평가, 소속팀 원본 ID, 승점, 순위, 경기와 기록 ID를 대조했습니다.

## 구단과 이미지

- 기존 구단 ID 885개는 통합 구단 639개, 추가 별칭 245개, 시즌 문맥으로 식별하는 ID 1개로 매핑됩니다. 초기 한국어 동명 174그룹·412개 ID에서 158개 그룹을 묶었고 16개 그룹과 별도 CSKA 사례를 보류했습니다. 기존 PR #85의 대응표를 재사용해 10개 그룹을 추가했고 마카비 하이파·텔아비브는 시즌별 명칭과 올바른 표장을 사용합니다. [구단 신원 감사](../audit/club-identity-review-2-0-2.json) · [PR #85](https://github.com/wjdduddlf112/footballarch/pull/85)
- 베르통언의 토트넘은 프로필과 비교에서 한 번 표시됩니다. 대표 선수 6명의 구단 이력은 Archive 수록 기간과 확인된 전체 커리어를 나누고, 임대·재입단을 표시합니다. 한국어 미확정 ID 100개 가운데 18개를 보완했습니다. [구단명 검토](../audit/club-localization-followup-2-0-2.json)
- 후보 6,975/7,220구단·시즌(96.6%), 역사 엠블럼 1,060/7,220(14.7%), 약칭 대체 245/7,220(3.4%)입니다. 미확보 후보는 통합 구단 96개입니다. 실제 순위·경기·선수 데이터에 등장하는 조합 중 미확보는 147/5,476입니다. [엠블럼 감사](../audit/club-emblem-loading-2-0-2.json)
- 로컬 파일 595/595 존재 및 Chromium 디코딩을 확인했습니다. 원격 240개는 HTTPS 응답·디코딩 221개, 404 응답 11개, 요청 제한 8개입니다. Cloud Chromium에서는 원격 인증 경로 제한이 있었고, 모든 이미지 후보 조합에서 확인된 로컬 이미지로 표시됩니다.
- 맨시티 2013–14 독수리 문양, 2016–17 원형, 베르통언 프로필의 토트넘을 실제 디코딩과 문양 경계로 확인했습니다. 여백이 큰 8개 이미지를 추가 정규화했고 가로로 긴 저해상도 표장 2개는 검토 목록에 남겼습니다. 국가대표팀 국기와 월드컵 공식 심볼 7개를 보존했습니다.
- 사진은 362명입니다. 이번 후속 작업에서 116명을 추가했고, 명예의 전당 56/78명, World Best XI 90/143명, World Class 207/385명입니다. 출처·라이선스를 기록한 WebP를 지연 로딩합니다. [사진 검토](../audit/portrait-review-2-0-2.json)

## 득점자와 이전 커리어

- 107경기를 추가해 10,345경기 중 5,854경기의 득점자를 확인했습니다. 경기별 출처와 전사 자료를 연결하고 날짜, 양쪽 구단, 스코어, 시간, 자책골·페널티킥, 연장·승부차기 구분을 점검했습니다. 미확인 4,491경기의 대회별·시즌별 집계가 남아 있습니다. [득점 기록](../data/scorers/index.json)
- 이전 성인 커리어를 선정 선수 4명에게 추가했습니다. 총 1,128명, 활동 기간 3,134건, 시즌별 리그 기록 3,340행입니다. 우선 조사 선수 29명의 이전 커리어는 근거가 더 필요합니다. [이전 커리어 검토](../audit/early-career-review-2-0-2.json)

## 시즌 감사와 검증

- UEFA 8개 및 분데스리가 2개 감사의 과거 선수 후보군과 현행 게시 스냅샷 차이를 조정했습니다. Ligue 1의 레거시 브라우저 검사 7개와 La Liga의 검사 6개를 현재 시즌·프로필 경로로 갱신했습니다. 기존 구조, 후보 수, 선수 출전 근거, 경기·대진과 현재 UI를 확인합니다.
- UEFA Best XI 불일치 13건 중 6건은 독립 평가 메타데이터와 과거 가져오기 분포의 차이였습니다. 남은 7건은 잠정 XI 전술과 포지션별 순위의 차이입니다. 원래 선정과 차이 사유를 기록했고 평가 변경에는 추가 근거가 필요합니다. [XI 비교 감사](../audit/uefa-xi-selection-discrepancies-2-0-2.json)
- 핵심 변경은 `data/player-master.json`, `data/player-dob-standard.json`, `data/club-master.json`, `data/emblems.json`, `data/players/`와 시즌 원본·감사·공통 UI입니다. Node 자동 테스트 15개, 관련 구조 감사 38개, 유럽대항전과 분데스리가 및 Ligue 1 Chromium 브라우저를 확인했습니다. GitHub Actions와 Pages 최종 결과는 [진행 기록](FOOTBALL_ARCHIVE_2_0_2_PROGRESS.md)에서 확인합니다.
