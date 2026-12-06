# TASK 03 선수 출전 시간과 골키퍼 실점

[감사 원장](../audit/task03-player-playing-time.json)에 반영·보류 기록과 이전 시즌 참조 변경이 있다. 집계 단위는 시즌·대회·구단별 선수 레코드다. 같은 시즌에 이적한 선수의 기록은 구단별로 다룬다.

| 항목 | 기준 누락 | 보완 | 남은 누락 | 등록률 변화 |
| --- | ---: | ---: | ---: | ---: |
| 선수 출전 시간 | 6,135 | 4,811 | 1,324 | 80.46% → 95.78% |
| 골키퍼 실점 | 1,230 | 1,112 | 118 | 57.75% → 95.95% |

전체 집계 대상은 출전 시간 31,402개, 골키퍼 실점 2,911개다. 동일 선수·구단·대회에 연결된 이전 시즌 참조 4,496개를 갱신했다. 보류 출전 시간 중 1,070개는 공급자 총계가 서로 달랐다. 나머지는 일치하는 시즌 통계, 경기 범위, 신원 또는 출전 구간을 확인할 때까지 보류했다.

## 근거와 집계 기준

- BDFutbol 리그 구단 표의 `Min` 및 골키퍼 `GC`를 사용했다. 구단과 시즌을 확인하고, 등록된 출전·선발·득점 통계와 일치하는 선수 행을 채택했다. 세리에 A의 `leagueGoalsAgainst`는 기존 감사에서 출처가 연결된 골키퍼 개인 통계라서 표시용 `leagueGoalsConceded`에 연결했다. [BDFutbol 구단 표 예시](https://www.bdfutbol.com/en/t/t1999-003.html?t=lista)
- Transfermarkt 공개 데이터셋의 경기·선발·출전·이벤트 파일을 재사용했다. 국내 리그는 해당 구단의 경기 수 및 득실점을, 유럽대항전은 본선 경기의 날짜·양 팀·스코어를 대조했다. 교체된 골키퍼는 기록된 교체 시각과 개인 출전 시간이 합치고, 득점 시각이 교체 시각과 겹치지 않을 때만 집계했다. 경기 득점 이벤트 합계도 스코어와 대조했다. [공개 데이터셋 및 이용 조건](https://github.com/dcaribou/transfermarkt-datasets)
- 유럽대항전의 BDFutbol 경기표와 선수별 로그에서 본선 범위를 맞췄다. 출전 시간이 직접 기록된 경기 로그를 우선 확인했고, 경기표만 있는 경우 교체·퇴장·부상 이탈이 없는 선발과 명단에서 확인되는 미출전만 계산했다. 몰수·중단 경기와 골든골 등으로 종료 시각이 불명확한 항목은 필요한 근거가 있을 때까지 보류했다. [경기별 개인 로그 예시](https://www.bdfutbol.com/en/p/j1090.html?temp=2004-05)
- PAOK, 바젤, 니스, 마르세유, 볼로냐는 구단별 본선 표에서 누락된 항목을 확인했다. 출전 시간은 각 표의 정규시간과 연장전 기준 기록을 사용했다. 추가시간을 포함하는 UEFA 기술보고서는 출처별 집계 기준 비교에 사용했다. [PAOK](https://fbref.com/en/squads/5a5e7874/2021-2022/c882/PAOK-Stats-Conference-League) · [바젤](https://fbref.com/en/squads/d3d9424a/2022-2023/c882/Basel-Stats-Europa-Conference-League) · [니스](https://fbref.com/en/squads/132ebc33/2022-2023/c882/Nice-Stats-Conference-League) · [마르세유](https://fbref.com/en/squads/5725cc7b/2021-2022/c882/Marseille-Stats-Conference-League) · [볼로냐](https://fbref.com/en/squads/1d8099f8/2025-2026/c19/Bologna-Stats-Europa-League)
- 공급자 값이 충돌한 필드는 두 값과 출처를 원장에 남겼다. 미출전 0은 해당 구단의 대회 명단 또는 선수 행에서 확인된 경우에만 기록했다. 이전 시즌 참조는 동일 선수·구단·대회 범위가 확인된 빈 필드를 보완했다.

## 재실행

기준 리비전은 감사 원장의 `baseline`에 있다. 원본 표는 외부 캐시로 관리하며, 공급자 접근 제한을 확인한 뒤 필요한 구단 표 또는 선수 프로필만 요청한다. BDFutbol 캐시는 URL의 SHA-256을 파일명으로 사용한다. 새 요청에는 간격을 두고, 접근 거절 또는 요청 제한이 반환되면 해당 실행의 요청을 중단한다. Python의 `lxml`은 HTML 공급자에만 필요하다.

```sh
node scripts/read-player-playing-time-gaps.mjs > "$cache/gaps.json"
python scripts/collect-player-playing-time.py bdf --competition premierleague --competition laliga \
  --gaps "$cache/gaps.json" --cache "$cache/bdf" --output "$cache/bdf-domestic.json"
python scripts/collect-player-playing-time.py tm --gaps "$cache/gaps.json" \
  --cache "$cache/tm" --output "$cache/tm.json"
python scripts/collect-player-playing-time.py bdf-profiles --gaps "$cache/gaps.json" \
  --cache "$cache/profiles" --profiles audit/task03-bdf-profile-map.json --output "$cache/bdf-logs.json"
python scripts/collect-player-playing-time.py seriea-archive --gaps "$cache/gaps.json" \
  --output "$cache/seriea-archive.json"
```

BDFutbol의 HTML 캐시를 수집할 때는 해당 명령에 `--fetch`를 추가한다. Transfermarkt 캐시에는 `games`, `players`, `clubs`, `appearances`, `game_lineups`, `game_events`의 `.csv.gz`가 필요하다. `bdf-matches` 공급자는 기존 경기표 캐시와 `plan.json`을 읽는다. 계획의 항목은 시즌 파일, 구단 ID, `[공급자 경기 ID, 홈 구단 ID, 원정 구단 ID]` 목록 순서다. 적용된 근거는 원장의 `provenance`에 보존했다. 선수 프로필 식별자 후보는 [경기 로그 매핑](../audit/task03-bdf-profile-map.json)에 보존했다.

`apply-player-playing-time.py --base <SHA> --gaps <JSON> --proof <JSON>`에 공급자 결과마다 `--proof`를 추가한다. 결과를 반영한 뒤 `node scripts/build-player-directory.mjs`로 프로필을 갱신하고 `node scripts/verify-player-playing-time.mjs`로 출처, 표시값, 이전 시즌 참조, 기존 레코드 보존을 검증한다.

## Second pass: provider conflicts

Resolved 1070 cached minutes conflicts (La Liga 647, Premier League 423); 559 additional prior-season references filled. Cumulative minutes added: 5881; minutes remaining: 254; goalkeeper conceded remaining: 118. The original table above records the first pass. BDFutbol is preferred for La Liga because it is the existing archived squad-stat source; Transfermarkt is preferred for Premier League because its complete fixture/lineup and exact name/birth-date checks establish the league scope. All competing observations and the selection reason are retained in the cumulative ledger. Existing non-null published values are not replaced. This does not infer goalkeeper conceded or fill records without evidence.

Reproduce against the preceding first-pass revision with `python scripts/resolve-task03-minute-conflicts.py --apply`, then rebuild the player directory and run the original TASK03 verifier. The script uses the checked-in cached observations, not new network requests.

## Third pass: direct player tables

Added 21 minutes and 14 individual goalkeeper GA values; updated 6 additional references. Remaining: {'minutes': 233, 'goalsConceded': 104}. The checked-in cache records original URLs, matching appearance/start/goal or minute totals, and source methods. No team-total GA inference. Reproduce with python scripts/apply-task03-table-evidence.py --apply.
