# European scorer import, December 2026

The baseline was main at `5554b42ac45153bdd3e224a57fdaa7284f28025f`. The 59 completed European archive editions through 2025–26 contain 9,731 fixtures. Two UCL editions were already complete. The other 57 edition files in this directory list the Wikipedia revision IDs checked, all new archive keys and all held keys. The 3,325 added fixtures contain 9,773 on-field goals. The importer checks each team's count separately. Previously covered fixtures and the 2026–27 editions were excluded. [Importer and reproduction instructions](../../data/scorers/README.md)

| Competition | Fixtures | Previously covered | Added | Now covered | Held |
| --- | ---: | ---: | ---: | ---: | ---: |
| Champions League | 3,625 | 2,955 | 668 | 3,623 | 2 |
| UEFA Cup / Europa League | 5,377 | 3,052 | 2,321 | 5,373 | 4 |
| Conference League | 729 | 392 | 336 | 728 | 1 |

## Held fixtures

| Edition | Match | Reason |
| --- | --- | --- |
| UCL 2004–05 | Roma – Dynamo Kyiv, Inter – Milan | Both awarded 0–3. Each source box lists one on-field goal. |
| UEFA Cup 1999–00 | Servette – Aris | The box records extra time and a 97th-minute winner. The archive explicitly sets extra time to false. The score agrees at 1–2. [Match report](https://www.uefa.com/uefaeuropaleague/match/56957/) |
| UEFA Cup 2000–01 | Celta Vigo – Red Star | The award is 3–0. The archive records the played score as 5–3. |
| UEFA Cup 2001–02 | Rapid București – Paris Saint-Germain | The award is 0–3. The source lists one extra-time goal. |
| UEL 2020–21 | Villarreal – Qarabağ | Awarded 3–0 without played goals. |
| UECL 2021–22 | Tottenham – Rennes | Awarded 0–3 without played goals. |

The suspended Estoril–PSV and Slovácko–Köln games were reconciled using their explicit resumption dates. For remaining work, start with the seven keys under `pending` and the article revisions in the corresponding season files.
