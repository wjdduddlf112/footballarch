# Match scorer supplements

The per-season files match the archive by date and home and away team IDs. Goal events count toward the recorded on-field score. The shootout score comes from the original match file.

- 2002–2022 World Cups. Fjelstul World Cup Database, © 2023 Joshua C. Fjelstul, Ph.D. The derived JSON is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/legalcode). Changes include filtering to the recorded men's editions, joining dates and participants, translating team IDs, standardizing minute notation, and projecting the scorer fields. [Source database](https://github.com/jfjelstul/worldcup)
- 2026 World Cup. OpenFootball public-domain data, joined by date and team and checked against the archive score. [Fixtures and scorers](https://github.com/openfootball/worldcup.json/blob/master/2026/worldcup.json)
- UEFA competitions. Selected final match reports and transcriptions. The source URL for each verified result is stored with the match. Supplement scope and missing match counts appear in [index.json](index.json).

## European season and round transcriptions

The records with a Wikipedia permanent link are adapted from English Wikipedia contributors and distributed under CC BY-SA 4.0. Each match links to its source revision and contributor history. Adaptations include extracting the scoring events, resolving club IDs and unambiguous roster names, and standardizing minute and goal-type notation. [License](https://creativecommons.org/licenses/by-sa/4.0/) · [Wikimedia terms of use, section 7](https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use)

The December 2026 batch used the English Wikipedia Action API for season, round and selected final articles. The prior Transfermarkt export and audit already cover part of the archive. OpenFootball fixtures can establish scores but the sampled UEFA JSON did not provide the missing event lists. UEFA report links in the articles and archival season sources remain available for individual disputes. [Batch audit](../../audit/uefa-scorers-wikipedia/) · [Earlier import](../../audit/uefa-scorer-batch-2-1-0.json)

Run the importer from the repository root with Python and `mwparserfromhell==0.7.2`. Give each new batch a fresh audit directory. An interrupted run resumes using the same cache and audit directories.

```sh
python scripts/import-wikipedia-uefa.py /tmp/football-scorer-cache /tmp/football-scorer-audit
```

To reproduce this batch, start with the scorer and season data at `5554b42` and the importer and revision logs from this change. Pass `--revisions audit/uefa-scorers-wikipedia` to retrieve those exact revisions, or add `--offline` with an already populated cache. Optional edition arguments restrict the run, for example `uel-2000-01`. The importer requests up to five pages per call, spaces calls at least one second apart, and stops on API errors. Each season log records the source revisions, added fixture keys and remaining fixture keys with their exclusion reasons.

The join requires competition, season, round, date, both participating club IDs and the score by side. For interrupted fixtures the source may explicitly give the archive's resumption date. Home and away may be reordered for a final, with the score and each event still keyed by club. Penalty goals count in play, own goals credit the benefiting team, and shootout kicks stay in the original fixture. Only a verified 0–0 can have an empty goal list. An unconfirmed match has no supplement entry.
