"""Read-only BDFutbol roster comparison; standard library only."""
import argparse
import json
import re
import time
import unicodedata
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

class Tables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows, self.row, self.cell = [], None, None
    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self.row = []
        elif tag in ("td", "th") and self.row is not None:
            self.cell = {"text": "", "aliases": []}
        elif tag == "a" and self.cell is not None:
            title = dict(attrs).get("title")
            if title:
                self.cell["aliases"].append(title)
    def handle_data(self, data):
        if self.cell is not None:
            self.cell["text"] += data
    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.cell is not None and self.row is not None:
            self.row.append(self.cell)
            self.cell = None
        elif tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = None
            self.cell = None

def normal(s):
    return " ".join(re.findall(r"[a-z0-9]+", "".join(c for c in unicodedata.normalize("NFKD", str(s).lower()) if not unicodedata.combining(c))))

def parse_roster(html):
    parser = Tables()
    parser.feed(html)
    fields = None
    output = []
    for row in parser.rows:
        cells = [x["text"].strip() for x in row]
        headers = {v.lower(): i for i, v in enumerate(cells)}
        namecols = [i for i, v in enumerate(cells) if normal(v) in ("apodo y nombre", "nick and name", "nickname and name", "name", "nickname", "nick", "apodo")]
        played = next((k for k in ("pj","pm") if k in headers), None)
        started = next((k for k in ("pt","sm") if k in headers), None)
        if namecols and played and started and {"min","g"} <= headers.keys():
            fields = {"name": namecols[0], "appearances": headers[played], "starts": headers[started], "minutes": headers["min"], "goalsRaw": headers["g"]}
            continue
        if fields is None or len(row) <= max(fields.values()):
            continue
        try:
            stats = {k: int(cells[i].replace(".", "").replace(",", "")) for k, i in fields.items() if k != "name"}
        except ValueError:
            continue
        cell = row[fields["name"]]
        if not normal(cell["text"]) or not 0 <= stats["starts"] <= stats["appearances"] <= 50 or not 0 <= stats["minutes"] <= 5000:
            continue
        output.append({"aliases": sorted({normal(x) for x in [cell["text"], *cell["aliases"]] if normal(x)}), "display": cell["text"].strip(), **stats})
    return output

def url_ok(url, season):
    if not isinstance(url, str):
        return False
    u = urlsplit(url)
    token = season
    return u.scheme == "https" and u.netloc.lower() in ("www.bdfutbol.com", "bdfutbol.com") and re.fullmatch(r"/(?:es|en)/t/t"+token+r"\d+\.html", u.path) is not None

def fetch_roster(url, season):
    if not url_ok(url, season):
        raise ValueError("URL outside allowlist or wrong season")
    request = Request(url, headers={"User-Agent":"FootballArchiveResearch/1.0 (read-only historical roster check)", "Accept":"text/html"})
    with urlopen(request, timeout=20) as res:
        if not url_ok(res.geturl(), season):
            raise ValueError("Redirect scope mismatch")
        html = res.read(5_000_001)
        if len(html)>5_000_000:
            raise ValueError("Source exceeds size limit")
        rows = parse_roster(html.decode(res.headers.get_content_charset() or "utf-8", errors="replace"))
    if not rows:
        raise ValueError("No recognized roster table")
    return rows

def compare(player, rows, stored):
    names = {normal(player.get(k, "")) for k in ("name", "nameOriginal", "nameKo")}
    names.discard("")
    matches = [r for r in rows if names.intersection(r["aliases"])]
    if len(matches)!=1:
        return {"status":"held_name_unmatched_or_ambiguous","matchCount":len(matches)}
    row = matches[0]
    source_stats = {k: row[k] for k in ("appearances","starts","minutes")}
    # BDFutbol uses negative G for goalkeeper goals conceded. Zero is ambiguous without role context.
    if player.get("position")=="GK":
        if row["goalsRaw"]<=0: source_stats["goalsConceded"]=-row["goalsRaw"]
    elif row["goalsRaw"]>=0:
        source_stats["goals"]=row["goalsRaw"]
    diffs = {}
    for k,v in source_stats.items():
        before = stored.get(k)
        if type(before) is int and before != v:
            diffs[k]={"archive":before,"source":v}
    return {"status":"source_row_found","sourceName":row["display"],"sourceStats":source_stats,"differences":diffs,"identityVerification":"exact_normalized_name_only_not_DOB_verified"}

def self_test():
    html='<table><tr><th>Apodo y Nombre</th><th>PJ</th><th>PT</th><th>Min</th><th>G</th></tr><tr><td><a title="Víctor Valdés">Víctor Valdés</a></td><td>31</td><td>31</td><td>2790</td><td>-33</td></tr></table>'
    rows = parse_roster(html)
    assert len(rows)==1
    english=html.replace("Apodo y Nombre","Nick and name").replace(">PJ<",">PM<").replace(">PT<",">SM<")
    assert parse_roster(english)==rows
    got = compare({"name":"Victor Valdes","position":"GK"},rows,{"starts":30})
    assert got["sourceStats"]["goalsConceded"]==33 and got["differences"]["starts"]["source"]==31
    assert compare({"name":"Pinto"},rows,{})["matchCount"]==0
    assert url_ok("https://www.bdfutbol.com/es/t/t2012-131.html","2012-13")
    assert not url_ok("https://www.bdfutbol.com/es/t/t2012-131.html","2011-12")
    print("BDFutbol parser synthetic fixture passed")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("competition", nargs="?")
    ap.add_argument("season", nargs="?")
    ap.add_argument("--self-test", action="store_true")
    ap.add_argument("--max-pages", type=int, default=24)
    args = ap.parse_args()
    if args.self_test: return self_test()
    if args.competition!="laliga" or not re.fullmatch(r"\d{4}-\d{2}",args.season or "") or not 1<=args.max_pages<=50:
        ap.error("MVP supports laliga YYYY-YY; max 1–50 pages per run")
    data=json.loads(Path(f"data/{args.competition}-{args.season}.json").read_text(encoding="utf-8"))
    if data["meta"]["leagueId"]!=args.competition or data["meta"]["season"]!=args.season:
        raise ValueError("Scope mismatch")
    cache={}
    results=[]
    for p in data["players"]:
        ev=p.get("evidence") or {}
        current={"starts":p.get("leagueStarts"),"appearances":p.get("leagueAppearances"),"minutes":p.get("leagueMinutes"),"goals":p.get("leagueGoals"),"goalsConceded":p.get("leagueGoalsConceded")}
        prior=[x for x in (ev.get("priorSeasons") or []) if isinstance(x,dict)]
        records=[(args.season,ev.get("seasonPrimarySource") or ev.get("currentSeason") or (data["meta"].get("playerCandidateSources") or {}).get(p.get("clubId") or p.get("club")),current)]+[(x.get("season"),x.get("source"),x) for x in prior]
        for season,url,stored in records:
            if season not in {args.season, *[f"{int(args.season[:4])-i}-{(int(args.season[:4])-i+1)%100:02d}" for i in (1,2)]}:
                continue
            result={"id":p["id"],"season":season,"url":url}
            if not isinstance(season,str) or not url_ok(url,season):
                result["status"]="held_no_supported_source"
            else:
                if url not in cache:
                    if len(cache)>=args.max_pages:
                        result["status"]="held_page_limit"
                        results.append(result); continue
                    if cache: time.sleep(2)
                    try: cache[url]=fetch_roster(url,season)
                    except Exception as exc: cache[url]=str(exc)
                rows=cache[url]
                if isinstance(rows,str):
                    result.update(status="held_source_error",error=rows)
                else:
                    result.update(compare(p,rows,stored))
            results.append(result)
    from collections import Counter
    current_rows=[r for r in results if r["season"]==args.season]
    summary={"currentCandidates":len(data["players"]),"currentStatuses":dict(Counter(r["status"] for r in current_rows)),"currentWithDifferences":sum(bool(r.get("differences")) for r in current_rows),"successfulPages":sum(isinstance(v,list) for v in cache.values()),"failedPages":sum(isinstance(v,str) for v in cache.values())}
    print(json.dumps({"competition":args.competition,"season":args.season,"mode":"read_only_source_comparison","pagesAttempted":len(cache),"summary":summary,"results":results},ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
