# Club identity crosswalk

Preserve season-level IDs, results and historical crests. `data/club-master.json` maps known aliases to an existing canonical ID for display and grouping. `maccabi` is explicitly context-sensitive. A known wrong Tel Aviv crest is suppressed. Ambiguous historical clubs are held for review. This change does not regenerate the static player directory or replace original team IDs in data files. Source names and existing season image URLs remain the historical reference. Do not automatically merge based solely on a logo or normalized name.

Baseline: 882b133508f86f1dbe4429217d6847eeca66b2dc

Repository-level mapping groups: 143; redirected IDs: 175.
World labels previously absent from derived mapping: 30; recoverable by crosswalk: 30; unresolved world labels: 0 (65 labels checked).
