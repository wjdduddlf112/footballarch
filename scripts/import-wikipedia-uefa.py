"""Cache English Wikipedia season/round revisions and reconcile football boxes."""

import argparse
from collections import defaultdict
from datetime import date, datetime
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
import re
import runpy
import time
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import mwparserfromhell as mw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/scorers"
clubs = runpy.run_path(str(ROOT / "scripts/import-club-managers.py"))
scorers = runpy.run_path(str(ROOT / "scripts/build-scorers.py"))
LICENSE = "https://creativecommons.org/licenses/by-sa/4.0/"


def save(path, value, compact=False):
    with NamedTemporaryFile(
        "w", encoding="utf-8", dir=path.parent, delete=False
    ) as tmp:
        json.dump(
            value,
            tmp,
            ensure_ascii=False,
            indent=None if compact else 2,
            separators=(",", ":") if compact else None,
        )
        tmp.write("\n")
    Path(tmp.name).replace(path)


def api(**params):
    url = "https://en.wikipedia.org/w/api.php?" + urlencode(
        dict(action="query", format="json", maxlag=5, **params)
    )
    time.sleep(1)
    request = Request(
        url,
        headers={
            "User-Agent": "FootballArchiveResearch/1.0 (https://github.com/wjdduddlf112/footballarch)"
        },
    )
    with urlopen(request, timeout=90) as response:
        result = json.load(response)
    if "error" in result:
        raise ValueError(result["error"])
    return result


def cache_pages(folder, edition, pinned=None):
    comp, start, end = edition.split("-")
    competition = {
        "ucl": "Champions League",
        "uel": "Cup" if int(start) < 2009 else "Europa League",
        "uecl": (
            "Europa Conference League" if int(start) < 2024 else "Conference League"
        ),
    }[comp]
    prefix = f"{start}–{'2000' if start=='1999' else end} UEFA {competition}"
    folder.mkdir(parents=True, exist_ok=True)
    manifest = folder / "pages.json"
    if pinned is not None:
        save(manifest, sorted(pinned))
    elif not manifest.exists():
        result = api(list="allpages", apprefix=prefix, aplimit=500)
        if "continue" in result:
            raise ValueError("Incomplete title listing")
        titles = [
            p["title"]
            for p in result["query"]["allpages"]
            if not re.search(
                "qualifying|squads|anthem|broadcast|statistics|selection|seeding",
                p["title"],
                re.I,
            )
        ]
        archive = scorers["season"](edition)
        existing = json.loads((OUT / (edition + ".json")).read_text())
        if any(
            m["round"] == "final" and scorers["key_for"](m) not in existing
            for m in archive["matches"]
        ):
            titles.append(f"{int(start)+1} UEFA {competition} final")
        save(manifest, sorted(set(titles)))
    titles = json.loads(manifest.read_text())
    missing = [t for t in titles if not (folder / (t + ".json")).exists()]
    if pinned:
        for t in set(titles) - set(missing):
            page = json.loads((folder / (t + ".json")).read_text())
            if page["revisions"][0]["revid"] != pinned[t]:
                missing.append(t)
    for offset in range(0, len(missing), 5):
        batch = missing[offset : offset + 5]
        query = (
            {"revids": "|".join(str(pinned[t]) for t in batch)}
            if pinned
            else {"titles": "|".join(batch)}
        )
        result = api(
            prop="revisions",
            rvprop="ids|content",
            rvslots="main",
            **query,
        )
        for p in result["query"]["pages"].values():
            if "revisions" not in p:
                raise ValueError(p["title"])
            path = folder / (p["title"] + ".json")
            save(path, p, compact=True)


def get(box, key):
    return box.get(key).value.strip() if box.has(key) else ""


def match_date(raw):
    m = re.search(
        r"\{\{(?:start date|dts|date)\s*\|(?:df=[^|}]*\|)?\s*(\d{4})\s*\|\s*(\d+)\s*\|\s*(\d+)",
        raw,
        re.I,
    )
    if m:
        return date(*map(int, m.groups())).isoformat()
    for fmt in ("%d %B %Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(raw, fmt).date().isoformat()
        except ValueError:
            pass
    return None


# Wikipedia club titles whose English names differ from the archive's season IDs.
TITLE_ALIASES = {
    "C.S. Marítimo": ["maritimo-funchal"],
    "TSG Hoffenheim": ["hoffenheim"],
    "Celta Vigo": ["celta"],
    "1. FSV Mainz 05": ["fsv-mainz-05"],
    "AIK Fotboll": ["aik-stockholm"],
    "ASKÖ Pasching": ["sv-pasching"],
    "AZ": ["az-alkmaar"],
    "Aris Thessaloniki F.C.": ["aris-thessaloniki"],
    "Athlitiki Enosi Larissa F.C.": ["larissa"],
    "C.D. Nacional": ["nacional-funchal"],
    "Deportivo Alavés": ["cd-alaves"],
    "Dyskobolia Grodzisk Wielkopolski": ["dyskobolia-grodzisk", "groclin-grodzisk"],
    "Egaleo F.C.": ["egaleo-athens"],
    "Ethnikos Achna FC": ["ethnikos-achnas"],
    "FC Flora": ["flora-tallinn"],
    "FC Kairat": ["kairat-almaty"],
    "FC Locomotive Tbilisi": ["lokomotivi-tbilisi"],
    "FC Metalurh Donetsk": ["metalurg-donetsk"],
    "FC Metalurh Zaporizhzhia": ["metalurg-zaporizhia"],
    "FC Moscow": ["fk-moskva"],
    "FC Petržalka": ["petrzalka-bratislava"],
    "FC Red Bull Salzburg": ["rb-salzburg"],
    "FH (men's football)": ["fh-hafnarfjardar"],
    "FK Cementarnica 55": ["cementarnica-skopje"],
    "FK Liepājas Metalurgs": ["metalurgs-liepaja"],
    "FK Smederevo 1924": ["sartid-smederevo"],
    "FK Sūduva": ["suduva-marijampole"],
    "FK Vardar": ["vardar-skopje"],
    "Gabala SC": ["fkqabala"],
    "Grasshopper Club Zurich": ["grasshopper-zurich"],
    "Hamrun Spartans F.C.": ["hamrun"],
    "Heart of Midlothian F.C.": ["hearts-fc"],
    "Helsingin Jalkapalloklubi": ["hjk-helsinki"],
    "Herfølge Boldklub": ["herfolge"],
    "K.S.C. Lokeren Oost-Vlaanderen": ["ksc-lokeren"],
    "KF Skënderbeu Korçë": ["kfskenderbeu"],
    "KRC Genk": ["racing-genk"],
    "Kayseri Erciyesspor": ["erciyesspor"],
    "LB Châteauroux": ["berrichonne-chateauroux"],
    "Lyn Fotball": ["lyn-oslo"],
    "Mainz 05": ["mainz"],
    "Myllykosken Pallo −47": ["mypa-47"],
    "ND Gorica": ["nova-gorica"],
    "NK Celje": ["publikum-celje"],
    "NK Varaždin (1931–2015)": ["varteks-varazdin"],
    "Neuchâtel Xamax FCS": ["xamax-neuchatel"],
    "Odense Boldklub": ["ob-odense"],
    "Olympiacos F.C.": ["olympiakos-piraeus"],
    "PFC Cherno More Varna": ["cherno-more-varna"],
    "PFC Naftex Burgas": ["neftohimik"],
    "R.E. Mouscron": ["excelsior-mouscron"],
    "RC Celta de Vigo": ["celta-de-vigo"],
    "RCD Mallorca": ["real-mallorca"],
    "Rangers F.C.": ["glasgow-rangers"],
    "S.C. Braga": ["sporting-braga"],
    "Sparta Prague": ["sparta-praha"],
    "Stabæk Fotball": ["stab-k-if", "stabaek"],
    "Union Saint-Gilloise": ["union-sg"],
    "Vitória F.C.": ["vitoria-setubal"],
    "Vitória de Guimarães": ["vitoria"],
    "Xanthi F.C.": ["xanthi"],
    "Zrinjski Mostar": ["zrinjski"],
    "Újpest FC": ["ujpest-te"],
}


def team(raw, resolve):
    code = mw.parse(raw)
    links = code.filter_wikilinks(recursive=False)
    if len(links) > 1:
        return None
    if links:
        title = str(links[0].title)
        labels = [title, str(links[0].text or title)]
    else:
        title = code.strip_code().strip()
        labels = [title]
    if title in ("AC Sparta Prague", "Sparta Prague"):
        labels.append("AC Sparta Praha")
    return resolve(labels) or resolve(TITLE_ALIASES.get(title, []))


def goals(raw, side, extra):
    result = []
    for line in re.split(r"\n|<br\s*/?>", raw, flags=re.I):
        line = line.strip(" *\t")
        if not line:
            continue
        code = mw.parse(line)
        for ref in code.filter_tags(recursive=False):
            if str(ref.tag).lower() == "ref":
                code.remove(ref)
        links = code.filter_wikilinks(recursive=False)
        templates = code.filter_templates(recursive=False)
        interlanguage = [
            t
            for t in templates
            if str(t.name).lower().strip() in ("ill", "interlanguage link")
        ]
        markers = [t for t in templates if t not in interlanguage]
        names = [*links, *interlanguage]
        if (
            len(names) != 1
            or not markers
            or any(
                str(t.name).strip().lower()
                not in ("goal", "golden goal", "silver goal")
                for t in markers
            )
        ):
            raise ValueError("scorer notation")
        if any(
            str(n).strip() for n in code.nodes if n not in [*names, *markers]
        ) or code.nodes.index(names[0]) > code.nodes.index(markers[0]):
            raise ValueError("mixed scorer notation")
        name = re.sub(
            r" \([^()]*\)$",
            "",
            str(links[0].title) if links else get(interlanguage[0], "1"),
        ).strip()
        if not name or any(x in name for x in (":", "#", "[", "{")):
            raise ValueError("scorer identity")
        for t in markers:
            args = [str(p.value).strip() for p in t.params]
            if not args or any(
                str(p.name) != str(i) for i, p in enumerate(t.params, 1)
            ):
                raise ValueError("goal parameter")
            for i in range(0, len(args), 2):
                minute = args[i]
                flag = args[i + 1].lower() if i + 1 < len(args) else ""
                if not re.fullmatch(
                    r"(?:[1-9]\d?|1[01]\d|120)(?:\+[1-9]\d?)?", minute
                ) or flag not in ("", "pen.", "pen", "p", "o.g.", "og"):
                    raise ValueError("minute or goal type")
                if int(minute.split("+")[0]) > 90 and not extra:
                    raise ValueError("extra time conflict")
                result.append(
                    dict(
                        name=name,
                        minute=minute,
                        team=side,
                        penalty=flag in ("pen.", "pen", "p"),
                        ownGoal=flag in ("o.g.", "og"),
                    )
                )
    return result


ROUND_PATTERNS = [
    ("first_group_stage", r"first group stage"),
    ("second_group_stage", r"second group stage"),
    ("group_stage", r"group stage|^group [a-l]$|^groups$"),
    ("league_phase", r"league phase"),
    ("round_of_32", r"round of 32|last 32"),
    ("round_of_16", r"round of 16|last 16"),
    ("knockout_playoffs", r"knockout (?:round |phase )?play[ -]?offs?"),
    ("quarter_final", r"quarter[ -]?final"),
    ("semi_final", r"semi[ -]?final"),
    ("first_round", r"first round"),
    ("second_round", r"second round"),
    ("third_round", r"third round"),
    ("fourth_round", r"fourth round"),
    ("final", r"\bfinal$"),
]


def boxes(page):
    revision = page["revisions"][0]
    source = re.sub(r"</?onlyinclude>", "", revision["slots"]["main"]["*"], flags=re.I)
    headings = {}
    parts = re.split(r"(?m)^(={2,6}[^=\n].*?={2,6})\s*$", source)
    for part in parts:
        if part.startswith("=="):
            depth = len(part) - len(part.lstrip("="))
            headings = {k: v for k, v in headings.items() if k < depth}
            headings[depth] = part.strip("= ").lower()
            continue
        if not re.search(r"\{\{\s*(?:#invoke:\s*)?football box", part, re.I):
            continue
        contexts = [page["title"].lower(), *reversed(headings.values())]
        stage = next(
            (
                stage
                for context in contexts
                for stage, pat in ROUND_PATTERNS
                if re.search(pat, context)
            ),
            None,
        )
        for box in mw.parse(part).filter_templates(recursive=False):
            if str(box.name).strip().lower() in (
                "football box",
                "football box collapsible",
                "#invoke:football box",
            ):
                yield stage, box


def reconcile(folder, edition, catalog, registry):
    archive = scorers["season"](edition)
    fixtures = {scorers["key_for"](m): m for m in archive["matches"]}
    path = OUT / (edition + ".json")
    known = json.loads(path.read_text())
    pending = {k: "no matching attributed box" for k in fixtures if k not in known}
    resolve = clubs["team_mapping"](archive, catalog, registry, edition.split("-")[0])
    roster = defaultdict(set)
    for player in archive.get("players", []):
        original = player.get("nameOriginal") or player.get("name")
        if original and player.get("id"):
            for label in (original, player.get("name")):
                if label:
                    roster[player.get("club"), clubs["norm"](label)].add(
                        (player["id"], original)
                    )
    proposals = defaultdict(list)
    revisions = {}
    for title in json.loads((folder / "pages.json").read_text()):
        page = json.loads((folder / (title + ".json")).read_text())
        rev = page["revisions"][0]["revid"]
        revisions[title] = rev
        for stage, box in boxes(page):
            sides = [team(get(box, k), resolve) for k in ("team1", "team2")]
            day = match_date(get(box, "date"))
            if not day or not all(sides):
                continue
            key = "|".join([day, *sides])
            if key not in fixtures:
                resumed = re.search(
                    r"resumed on (\d{1,2} [A-Z][a-z]+ \d{4})", get(box, "date")
                )
                if resumed:
                    key = "|".join(
                        [
                            datetime.strptime(resumed[1], "%d %B %Y")
                            .date()
                            .isoformat(),
                            *sides,
                        ]
                    )
            if key not in fixtures and stage == "final":
                reverse = "|".join([day, *reversed(sides)])
                if reverse in pending and fixtures[reverse]["round"] == "final":
                    key = reverse
            if key not in pending:
                continue
            match = fixtures[key]
            expected = {
                "quarter_finals": "quarter_final",
                "semi_finals": "semi_final",
                "group": "group_stage",
                "knockout_play_off": "knockout_playoffs",
            }.get(match["round"], match["round"])
            if edition.startswith("uel-") and int(edition[4:8]) < 2004:
                # UEFA Cup before the group stage used numbered elimination rounds.
                if (stage, expected) in (
                    ("third_round", "round_of_32"),
                    ("fourth_round", "round_of_16"),
                ):
                    stage = expected
            if expected != stage or match.get("forfeit") or match.get("cancelled"):
                pending[key] = "round or match status"
                continue
            score = re.fullmatch(
                r"\s*(\d+)\s*[–−-]\s*(\d+)\s*(?:\{\{aet(?:\|[^{}]*)?\}\})?\s*",
                get(box, "score"),
                re.I,
            )
            if not score or list(map(int, score.groups())) != [
                match["homeGoals"] if side == match["home"] else match["awayGoals"]
                for side in sides
            ]:
                pending[key] = "score or score notation"
                continue
            try:
                events = [
                    g
                    for i, side in enumerate(sides, 1)
                    for g in goals(
                        get(box, f"goals{i}"),
                        side,
                        match.get("extraTime")
                        or (
                            match.get("extraTime") is None
                            and "{{aet" in get(box, "score").lower()
                        ),
                    )
                ]
            except ValueError as exc:
                pending[key] = str(exc)
                continue
            if not scorers["aligned"](events, match):
                pending[key] = "incomplete events"
                continue
            for event in events:
                player_side = (
                    next(s for s in sides if s != event["team"])
                    if event["ownGoal"]
                    else event["team"]
                )
                names = roster[player_side, clubs["norm"](event["name"])]
                if len(names) == 1:
                    event["name"] = next(iter(names))[1]
            events.sort(key=lambda g: tuple(map(int, g["minute"].split("+"))))
            record = {
                "source": f"https://en.wikipedia.org/wiki/Special:PermanentLink/{rev}",
                "license": LICENSE,
                "goals": events,
            }
            proposals[key].append(record)
    added = {}
    for key, candidates in proposals.items():
        if any(c["goals"] != candidates[0]["goals"] for c in candidates):
            pending[key] = "conflicting transcriptions"
        else:
            added[key] = candidates[0]
            del pending[key]
    return added, {"revisions": revisions, "added": sorted(added), "pending": pending}


def publish_batch(edition, batch, index, audit):
    path = OUT / (edition + ".json")
    known = json.loads(path.read_text())
    added, report = batch
    for key, record in added.items():
        if key in known and known[key] != record:
            raise ValueError(f"Concurrent scorer update: {edition} {key}")
    known.update(added)
    matches = {scorers["key_for"](m): m for m in scorers["season"](edition)["matches"]}
    if set(report["pending"]) != matches.keys() - known.keys():
        raise ValueError(f"Fixture set changed: {edition}")
    if any(
        not scorers["aligned"](record["goals"], matches[key])
        for key, record in known.items()
    ):
        raise ValueError(f"Score mismatch: {edition}")
    if added:
        save(path, known, compact=True)
    index[edition] = {"covered": len(known), "unconfirmed": len(report["pending"])}
    save(OUT / "index.json", index)
    save(audit, report)
    print(edition, len(added), len(report["pending"]), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("audit", type=Path)
    parser.add_argument("editions", nargs="*")
    parser.add_argument("--offline", action="store_true")
    parser.add_argument(
        "--revisions",
        type=Path,
        help="Read pinned page IDs from a previous batch audit directory",
    )
    args = parser.parse_args()
    index = json.loads((OUT / "index.json").read_text())
    catalog = json.loads((ROOT / "data/clubs.json").read_text())
    registry = json.loads((ROOT / "data/club-master.json").read_text())
    args.audit.mkdir(parents=True, exist_ok=True)
    for edition in args.editions or sorted(index):
        if (
            not re.fullmatch(r"(ucl|uel|uecl)-\d{4}-\d{2}", edition)
            or int(edition.split("-")[1]) > 2025
            or edition not in index
        ):
            continue
        log = args.audit / (edition + ".json")
        folder = args.cache / edition
        checkpoint = folder / "pending-batch.json"
        if not checkpoint.exists():
            if log.exists() or not index[edition]["unconfirmed"]:
                continue
            pinned = None
            if args.revisions:
                pinned = json.loads((args.revisions / log.name).read_text())[
                    "revisions"
                ]
            if not args.offline:
                cache_pages(folder, edition, pinned)
            batch = reconcile(folder, edition, catalog, registry)
            if pinned is not None and batch[1]["revisions"] != pinned:
                raise ValueError(f"Cached revisions differ: {edition}")
            save(checkpoint, batch, compact=True)
        publish_batch(edition, json.loads(checkpoint.read_text()), index, log)
        checkpoint.unlink()


if __name__ == "__main__":
    main()
