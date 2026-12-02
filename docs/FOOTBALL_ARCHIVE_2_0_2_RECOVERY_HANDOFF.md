# 2.0.2 후속 검수와 감독 구축 인계

기준 main: 2be11b60bbc4c2899df7f485499a869f7fa486b4 (PR #87 병합).
생년월일 보류 24행: 같은 브랜치 audit/FOOTBALL_AUDIT_DOB_REMAINING_24_PATCH.json. 정확한 파일, 선수 ID, 기존 null, 정정일, 출처를 기록했다. 실제 원본 적용 및 테스트는 아직 수행하지 않았다.

## UEFA Best XI 7건 — 1차 검토
아래 기록은 병합된 원본 data/ucl-{season}.json의 선수별 기록 및 rank/tier와 게시 bestXi를 대조한 것이다. 출전량·등급은 저장소 값이며 독립 3시즌 평가 전체를 완료한 것이 아니다. 순위 1위가 자동 선정되는 것은 아니지만 예외는 구체적으로 입증해야 한다. 최종 재평가 전 자동 적용하지 않는다.

| 시즌·슬롯 | 게시 선수 → 검토 권고 | 근거 |
|---|---|---|
| 2001-02 RB | Míchel Salgado → Cafu 우선 검토 | Cafu A0 1위, 10경기 864분 2골; Salgado A- 3위, 14경기 1164분. 출전량 이점 외에 Salgado를 우선할 독립적 전술 근거 부족. |
| 2001-02 CB | Fernando Hierro → Sami Hyypiä 우선 검토 | Hyypiä A+ 1위, 13경기 1086분; Hierro A0 3위, 14경기 1148분. Lúcio 유지. 배급 역할만으로 등급 차이를 뒤집기 어려움. |
| 2001-02 DM | Claude Makélélé 유지 가능 | Roy Keane A+ 1위 12경기 938분; Makélélé A+ 2위 13경기 1126분. 베론·발라크와 수비 균형을 고려한 예외가 가능하나 최근 3시즌 독립 비교 필요. |
| 2002-03 RB | Javier Zanetti 유지 가능 | Thuram A+ 1위 15경기 1340분; Zanetti A+ 2위 16경기 1440분. 동일 티어, 측면 전진·수비 역할 예외 가능. |
| 2002-03 CM | Andrea Pirlo → Patrick Vieira 우선 검토 | Vieira A+ 1위 12경기 1016분; Pirlo A0 3위 12경기 860분. 이미 DM Makélélé와 CM Seedorf가 있으므로 밀란 조합 재현만으로 상위 선수를 제외하기 어려움. |
| 2004-05 RW | Luis García → Luís Figo 우선 검토 | Figo A+ 1위 8경기 4골 5도움; García A0 2위 12경기 5골, 도움 미확인. UEFA 공식 도움 통계 https://www.uefa.com/uefachampionsleague/history/seasons/2004/statistics/ ; 이전 시즌 포함 검증 필요. |
| 2020-21 CB | Antonio Rüdiger 유지 가능 | Azpilicueta A+ 2위 11경기 965분; Rüdiger A+ 3위 11경기 922분. UEFA 투표 115 대 78은 Azpilicueta 우위, 둘 모두 23인 선정. 다만 Dias와 4백 중앙수비 조합에서 Rüdiger의 실제 역할 적합성을 확인해 유지할 수 있음. https://www.uefa.com/uefachampionsleague/news/026c-1317b6ce9b50-6dbaaa42282d-1000--champions-league-defender-of-the-season-ruben-dias/ ; https://www.uefa.com/uefachampionsleague/news/0269-12688c451cdd-b6efcb4ce948-1000--uefa-champions-league-squad-of-the-season/ |

7건의 권고는 확정 수정값이 아니다. 60:30:10에 따른 독립 3시즌 활약 및 전술 비교를 마치고 순위, XI, 예외 근거와 파생 데이터의 정합성을 검증할 것. 임의로 검증 기준을 완화하지 말 것.

## 감독 구축 — 후속 기능 설계 초안 (승인 전, 구현하지 않음)
- 선수 수정 완료 이후 독립 작업으로 진행. 기존 203 대회 시즌 및 기존 후보 구단 기준에 맞춘다. 월드컵은 참가팀/대표팀 감독 범위를 기존 대회 정책에 맞춘다.
- Manager Master: 안정 managerId, 한글/원어명, 생년월일, 국적, 별칭, 선수 ID와 선택적 연결, 출처. 선수와 감독 평가 ID는 분리한다.
- Tenure: clubId 또는 nationalTeamId, 부임/퇴임일, 감독/임시감독 구분, 출처. 공동 감독/시즌 중 교체를 정확하게 처리한다. 경기별 감독 귀속과 실제 재임일이 다를 때 근거 보존.
- Competition season: managerId, competition, season, clubId, matches, W/D/L, goalsFor/goalsAgainst, league points(리그만), winRate, pointsPerGame(리그 또는 명시된 3-1-0 환산), 주요 전술, sourceRefs. 연장/승부차기 처리 기준 명시.
- 평가 후보: 대상 구단에서 실제 지휘한 감독. 단기 임시감독은 기록하되 평가 표본의 적격성 별도 검토. 시즌 중 이적/교체는 팀별 기록 분리, 동일 감독 세계 평가 중복 금지.
- 평가안: 대상 60%, 직전 30%, 2시즌 전 10%. 팀 성적·기대 대비 성과 35%, 전술 및 경기 운영 30%, 선수 활용과 팀 개선 20%, 꾸준함·경쟁 수준 15%를 정성적 기준으로 제안. 정량 근거 부족 시 숫자 점수 창작 금지. 구단 전력·예산·부상 등을 보정하고 이후 성과 소급 금지.
- 대회별 S~D, 세계 통합 후보 S~A-, 국내 60%/유럽 40%(UCL 1.0/UEL 0.8/UECL 0.6) 및 기회 부재 0점 처리 금지. 대표팀/월드컵과 세계 클럽 감독 평가의 합산 방식은 사용자 확정 전 별도 유지.
- 대회 Best Manager, 시즌 World Class Manager, World Best Manager 1명, Manager Hall of Fame(월드클래스 5시즌 이상, 잠정 제안). 기존 선수 세계 평가와 분리, XI 화면의 감독 연결은 선택 필드.
- UI: 감독 디렉터리, 검색, 통합 프로필, 팀별 시즌 기록·전술·티어·순위, 세계 감독 및 명예의 전당 탭. 모바일/접근성 기존 UI 유지.
- 검증: ID 유일성, 경기별 감독 귀속, W+D+L=경기수, 출전 시즌/부임·퇴임 범위, 출처 존재, World/Hall 집계, 선수 기록 보존. 샘플 1시즌 검증 후 확장. 
