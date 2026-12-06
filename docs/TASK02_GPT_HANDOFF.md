# TASK 02 보류 기록 조사 프롬프트

아래 프롬프트와 [CSV 목록](../audit/task02-held.csv)을 함께 전달한다. 목록은 TASK 02 종료 시점의 80개 선수·구단·시즌 기록에서 필드별로 펼친 181개 확인 항목이다. 출전 56건, 선발 55건, 득점 70건이며 한 선수가 여러 필드에 포함될 수 있다. 원본 감사 기록은 [task02-player-statistics.json](../audit/task02-player-statistics.json)의 `held`에 있다.

```text
Football Archive의 미확인 선수 출전, 선발, 득점 기록을 조사해 줘.

저장소는 https://github.com/wjdduddlf112/footballarch 이고 기준 브랜치는 main이다.
첨부 CSV는 TASK 02 종료 시점에 보류한 181개 필드 목록이다. 최신 main의 원본 시즌 파일과
audit/task02-player-statistics.json을 먼저 확인하고 이후 이미 확인된 필드는 건너뛰어 줘.

1. 대회, 시즌, 구단, 기존 player_id를 고정한다. 같은 시즌 이적 선수는 해당 구단에서
   기록한 값만 조사한다. 동명이인은 생년월일, 공식 경기 명단 또는 공급자 선수 ID로
   확인한다. 서로 다른 구단의 합산 기록을 대신 넣지 않는다.
2. 공식 UEFA 경기·시즌 자료, 구단 기록, 신뢰할 수 있는 역사 데이터베이스를 우선 사용한다.
   동일 대회·시즌·구단 자료를 묶어서 확인하고 공급자의 접근 제한과 이용 조건을 지킨다.
   각 필드에 실제로 확인한 링크와 표의 행 또는 경기 명단 등 근거 위치를 남긴다.
3. 저장소의 해당 시즌 본선 경기 목록과 집계 범위를 맞춘다. 예선, 다른 대회,
   승부차기, 몰수 판정으로 추가된 득점을 포함하지 않는다. 자책골은 선수의 일반 득점
   합계에 포함하지 않는다. 기록을 직접 합산했다면 경기 수와 경기 출처를 남긴다.
4. 출전은 실제로 뛴 경기, 선발은 공식 선발 명단 기준이다. 선발 <= 출전을 확인한다.
   득점 0은 해당 구단의 대회 경기 또는 신뢰할 수 있는 전수 통계로 입증된 경우만 채택한다.
   출처끼리 다른 값이 나오면 차이의 원인을 확인하고 결론을 내릴 수 없으면 보류한다.
5. 결과는 verified.csv와 held.csv로 나눈다. verified.csv의 열은
   edition,club,player_id,name,field,value,source_url,evidence_location,corroborating_url,notes
   로 한다. held.csv는 edition,club,player_id,name,field,reason,checked_urls,next_source
   로 한다. 가능한 경우 독립 출처로 교차 확인한다. 근거가 없는 숫자나 링크는 만들지 않는다.
6. 출전·선발·득점별 조사 대상, 이미 해결, 확인 완료, 보류 수를 합계와 함께 보고한다.
   저장소 변경 없이 검토 가능한 결과만 제출한다.
```
