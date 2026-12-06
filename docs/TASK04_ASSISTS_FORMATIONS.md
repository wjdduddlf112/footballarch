# TASK 04 선수 도움 및 경기별 선발 포메이션

기준 커밋은 `7fe2847c`다. 반영 범위와 공급자별 원본 SHA-256, 개별 출처, 보류 사유는 [감사 원장](../audit/task04-assists-formations.json)에 기록했다.

| 항목 | 대상 | 작업 전 확보 | 작업 후 확보 | 신규 | 미확인 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 선수 도움 | 31,402 | 8,297 (26.42%) | 10,703 (34.08%) | 2,406 | 20,699 |
| 선발 포메이션 | 44,604 | 19,720 (44.21%) | 26,018 (58.33%) | 6,298 | 18,586 |

도움의 단위는 선수·대회·시즌 레코드이며 포메이션의 단위는 경기에서 기록 대상인 팀 한쪽이다. 신규 도움 중 1,448건은 출전 및 완전한 이벤트 범위를 확인해 0으로 기록했다. 2025–26 UCL의 포메이션 33건을 채워 해당 시즌의 포메이션 누락을 모두 해소했다. 같은 시즌 UEL은 12건, UECL은 30건을 보완했고 각각 7건과 3건을 보류했다.

## 공급자 범위와 집계 기준

| 공급자 | 이번에 대조한 범위 | 인정한 증거 |
| --- | --- | --- |
| Transfermarkt / dcaribou | 주로 2012–13 이후의 유럽 리그와 대항전, 지원 월드컵 | 득점 이벤트에 공급자가 연결한 도움과 선수별 경기 통계가 일치하는 경우. 포메이션은 경기에서 공개한 선발 배치와 11명의 선발 기록을 대조했다. |
| 11footy | 유럽 5대 리그와 UEFA 대항전 및 월드컵. 대회에 따라 2001–02 이후 파일에 있는 종료 시즌을 대조했다. | 득점에 직접 연결된 도움을 사용했다. 페널티킥 및 자책골 이벤트에는 도움을 부여하지 않았다. 명시된 포메이션과 11명의 선발을 대조했다. |
| Wyscout 공개 연구 데이터 | 2017–18 유럽 5대 리그, 2018 월드컵 | 같은 팀과 경기 구간에서 다음 확인된 득점에 연결되는 도움 태그 301을 집계했다. 승부차기는 제외했다. |
| FootballEurope | 2012–17 유럽 5대 리그 | WhoScored가 표시한 선발 포메이션과 11명의 선발 기록을 대조했다. 도움 집계에는 사용하지 않았다. |

최신 두 시즌은 추가로 Transfermarkt와 11footy의 경기 통계 합계가 독립적으로 일치하는 양수 기록을 검증했다. 이 경로로 도움 0을 등록하지 않는다. 선수 식별에는 생년월일과 정규화된 이름을 사용하고, 기존 출전·선발·득점 수치가 있는 경우 공급자 집계와 대조한다. 리그는 구단별 경기와 승·무·패 및 득실, 컵은 해당 단계에서 날짜·홈 및 원정 구단·스코어가 일치하는 경기를 대조한다. 예선 및 공식 몰수 처리는 컵 집계에서 제외했다. 선발 포메이션은 공급자가 명시한 전술 배치가 있고 선발 11명이 확인된 경기에서만 등록했다.

남은 기록에는 공급자 미제공 시즌, 선발 배치 또는 득점·도움 이벤트 누락, 경기 범위 및 선수 식별 불일치가 포함된다. 원장은 도움 114건과 포메이션 10건의 상충하는 수치 또는 출처도 보존한다. StatsBomb 이벤트는 당시 저장소 이용 조건에서 재배포 제한이 있어 사용하지 않았고, Fjelstul의 위치 코드만 확인되는 경기에는 포메이션을 부여하지 않았다.

11footy의 데이터를 이 비상업 아카이브에서 사용했다. Football Archive에서 경기 및 선수 식별자를 연결하고 선발 배치를 표준 표기로 변환했으며 검증된 도움을 합산했다. [11footy 배포본](https://github.com/fm-devlab/11footy-dataset/releases/tag/11footy-2026-11-10) · [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)

Transfermarkt 경기 기록은 dcaribou의 CC0 컴파일을 사용했다. Alex Mesoudi의 CC0 FootballEurope은 WhoScored 경기 자료의 컴파일이다. [Transfermarkt 데이터](https://github.com/dcaribou/transfermarkt-datasets) · [FootballEurope](https://github.com/amesoudi/football/blob/master/FootballEurope.csv) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/)

Wyscout 이벤트는 Luca Pappalardo와 Emanuele Massucco가 공개한 연구 데이터를 사용했다. Football Archive에서 경기 및 선수 식별자를 연결하고 도움을 합산했다. [논문](https://doi.org/10.1038/s41597-019-0247-7) · [데이터](https://doi.org/10.6084/m9.figshare.c.4415000.v2) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## 재개 방법

`progress`에는 203개 대회·시즌의 전체, 신규, 미확인 기록 수가 있다. `inputs`에는 공급자별 대조 경기와 보류 유형 수 및 원본 해시가 있고, `conflicts`에는 상충한 개별 기록이 있다. `assistsChanges`와 `formationChanges`를 통해 등록 필드와 증거를 찾을 수 있다.

최신 `main`에서 새 브랜치를 만든 뒤 아래 명령으로 이미 등록된 도움을 제외한 조사 목록을 갱신한다. 수집기는 포메이션이 이미 있는 경기 팀도 건너뛴다.

```bash
cache=/path/to/task04-cache
node scripts/read-assist-gaps.mjs > "$cache/gaps.json"
python3 scripts/collect-assist-formation.py transfermarkt \
  --input "$cache/transfermarkt" --gaps "$cache/gaps.json" --output "$cache/tm-proof.json"
python3 scripts/collect-assist-formation.py 11footy \
  --competition uel --input "$cache/european-cups.europa-league.csv.zip" \
  --players "$cache/players.csv.zip" --gaps "$cache/gaps.json" --output "$cache/uel-proof.json"
```

Transfermarkt는 동일 배포본의 압축 CSV 묶음을 사용한다. 11footy는 배포본의 SHA-256 목록으로 파일을 먼저 검증한다. `wyscout`은 이벤트·경기·선수·구단 파일을 풀어 놓은 디렉터리를, `football-europe`는 gzip CSV를 받는다. 각 공급자의 결과 JSON을 캐시하고 `--proof`를 반복 지정해 함께 반영한다. 새 실행에는 별도 원장 경로를 지정하고 기존 원장은 보존한다.

```bash
ledger=audit/task04-assists-formations-followup.json
python3 scripts/apply-assist-formation.py --gaps "$cache/gaps.json" \
  --proof "$cache/tm-proof.json" --proof "$cache/uel-proof.json" --ledger "$ledger"
node scripts/verify-assist-formation-backfill.mjs "$ledger"
node scripts/build-player-directory.mjs
node scripts/build-manager-directory.mjs
node scripts/audit-world-candidate-evidence.mjs
node scripts/audit-service-completion.mjs
```
