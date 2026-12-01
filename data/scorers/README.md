# Match scorer supplements

The per-season files match the archive by date and home and away team IDs. Goal events count toward the recorded on-field score. The shootout score comes from the original match file.

- 2002–2022 World Cups. Fjelstul World Cup Database, © 2023 Joshua C. Fjelstul, Ph.D. The derived JSON is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/legalcode). Changes include filtering to the recorded men's editions, joining dates and participants, translating team IDs, standardizing minute notation, and projecting the scorer fields. [Source database](https://github.com/jfjelstul/worldcup)
- 2026 World Cup. OpenFootball public-domain data, joined by date and team and checked against the archive score. [Fixtures and scorers](https://github.com/openfootball/worldcup.json/blob/master/2026/worldcup.json)
- UEFA competitions. Selected final match reports and transcriptions. The source URL for each verified result is stored with the match. Supplement scope and missing match counts appear in [index.json](index.json).
