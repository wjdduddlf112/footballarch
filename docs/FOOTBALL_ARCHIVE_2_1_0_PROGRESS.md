# Football Archive 2.1.0 진행 기록

- 작업 브랜치 `codex/football-archive-2-1-0`
- 시작 기준 main `eeb878fd970eee0af7bee6fe88c20fb0e427ef82`
- 기준 병합 [PR #88](https://github.com/wjdduddlf112/footballarch/pull/88)
- 기존 2.0.2 안정화 PR #87은 `2be11b60bbc4c2899df7f485499a869f7fa486b4`로 병합됐습니다. [PR #87](https://github.com/wjdduddlf112/footballarch/pull/87)
- [실서비스](https://wjdduddlf112.github.io/footballarch/)

| ID | 상태 | 범위 |
| --- | --- | --- |
| INIT | VERIFIED | 원격 main과 #87/#88 상태 대조, README와 기존 2.0·2.0.2 기록 및 인계 확인, 브랜치와 진행 기록 생성 |
| P1-PR89 | IN_PROGRESS | UEFA XI 7건 내용·후보와 전술 근거 검증, 취소 검사 재실행, 정상 검사 후 병합 |
| P1-PR90 | IN_PROGRESS | PR #89 의존 관계, 동일 날짜 22그룹과 이전 커리어 19명·26시즌 기록 확인, 정상 검사 후 병합 |
| P1-LEGACY | TODO | #84·#85·#59 및 #1~#5·#12·#29 최신 main과 항목별 대조, 대체 근거·잔여 유효 범위 기록 |
| P1-IDENTITY | TODO | #88 누락 24행 및 17개 ID 통합, 파생 참조·이전 주소·World/Hall 보존 검증, 동명·구단·한국어 이름 잔여 조사 |
| P2-WORLD | TODO | 8,294건의 기존 추정/검토 근거 대조, 실제 시즌·포지션·이전 시즌 및 공식 평가 정책 확인, 3구간 평가 검토 |
| P2-XI-HALL | TODO | 27개 시즌 XI와 5시즌 명예의 전당 기준 재생성·평가 정합성 검증 |
| P3-NATIONALITY | TODO | 출생 국가·국적·복수국적·대표팀 독립 조사, 미확인 정보는 공란 유지 |
| P3-SCORERS | TODO | 미확인 이벤트의 날짜·득점·연장·승부차기·출처와 스코어 일치 대조 |
| P3-CAREER | TODO | 선정 선수부터 실제 커리어, 재입단, 임대 및 시즌별 출전 기록 보완, #90 자료 재사용 |
| P4-CRESTS | TODO | 실제 등장 팀의 누락 표시, 역사 엠블럼, 출처·사용권·중복·디코딩 검증 |
| P4-PHOTOS | TODO | Hall → World XI → World Class 순으로 동일성·출처·라이선스 확인된 사진 보완 |
| P5-MANAGERS | IN_PROGRESS | 독립 감독 ID, 실제 재임·경기 귀속·통계, 1시즌 검증 후 27시즌과 수록 월드컵으로 확장 |
| P5-EVALUATION | TODO | 시기·기대·전술·선수 활용 근거를 바탕으로 대회 및 세계 감독 평가와 감독 Hall 구축 |
| P6-UI | IN_PROGRESS | 감독 디렉터리·프로필·검색·비교, 기존 시즌·전술판·World·Hall·구단 화면 통합 |
| P7-VERIFY | TODO | Node·데이터 참조·Chromium·WebKit 및 320/390/768/1440 화면 회귀 |
| P8-DEPLOY | TODO | 독립적으로 완료된 변경을 PR·CI·main·Pages에서 검증, 최종 보고서 작성 |

상태는 TODO, IN_PROGRESS, IMPLEMENTED, VERIFIED, DEFERRED, BLOCKED 중 하나입니다. 마지막 원격 체크포인트는 이 문서의 최신 원격 커밋으로 확인합니다. 재개 시 `git ls-remote origin refs/heads/codex/football-archive-2-1-0`을 실행합니다.

## 시작 체크포인트

PR #89와 #90은 모두 열려 있고 일반 PR 검사가 취소됐습니다. #90은 #89를 조상으로 포함합니다. #89 검사부터 재실행하고 병합 후 #90에서 독립 변경과 남은 검사를 확인합니다. 기존 2.0.2 감사 및 감독 설계 초안을 재사용합니다.

## 2002 월드컵 감독 시범판

- 원격 시작 체크포인트 `92492d062875bc40202578634fe0f8306313cad9`
- 2002 월드컵 64경기를 Fjelstul 감독 기용 원본과 경기 ID·날짜·상대·스코어로 대조했습니다. 감독 33명을 별도 ID로 연결했고, 스웨덴의 공동 감독 2명에게 실제 4경기씩 연결했습니다.
- 히딩크의 대한민국 7경기, 3승 2무 2패, 승부차기 승리 1회를 검증했습니다. 통계는 연장 포함·승부차기 별도이며 출처가 없는 실제 부임일을 표시하지 않습니다.
- 감독 이름·국적·팀·시즌·대회·티어 검색, 프로필, 비교를 구현했습니다. Node 검사 2개 및 Chromium 320·390·768·1440px 화면을 통과했습니다. 나머지 월드컵과 클럽 대회의 실제 경기·감독 자료로 확장합니다. [Fjelstul 원본과 라이선스](https://github.com/jfjelstul/worldcup)
