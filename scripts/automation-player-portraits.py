"""Bounded, resumable player portrait collection. Run from repository root."""
import argparse
from collections import Counter
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path("audit/automation")
PRIOR = Path("audit/player-portrait-outcomes-2026-12.json")
CATALOG = Path("data/portraits.json")
LEGACY = Path("data/emblems.json")
TRANSIENT = {"image_download_or_decode_failed", "commons_metadata_unavailable", "provider_error", "external_candidates_manual_review"}
VERSION = 2

def load(path, default=None):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default

def save(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=True)+"\n", encoding="utf-8")
    temp.replace(path)

def iso(now):
    return now.isoformat(timespec="seconds")

def fingerprint(player):
    fields = {k: v for k, v in player.items() if k != "priority"}
    return sha256(json.dumps(fields, sort_keys=True, ensure_ascii=False).encode()).hexdigest()

def select(inventory, held, now, limit):
    selected = []
    for row in inventory["missing"]:
        old = held.get(row["id"], {})
        if old.get("fingerprint") == fingerprint(row) and old.get("version") == VERSION:
            if old.get("nextAttempt", "") > iso(now):
                continue
        selected.append(row)
        if len(selected) >= limit:
            break
    return selected

def record(row, result, old, now, evidence=None):
    attempts = old.get("attempts", 0)+1 if old.get("reason") == result else 1
    if result in TRANSIENT:
        delay = timedelta(hours=min(24, 2**min(attempts, 5)))
    elif result == "staged":
        # Staging is not publication; retry promptly if main did not change.
        delay = timedelta(hours=3)
    else:
        delay = timedelta(days=min(90, 14*2**min(attempts-1, 3)))
    return {"name":row["nameOriginal"], "priority":row["priority"], "reason":result,
            "provider":"Wikimedia", "fingerprint":fingerprint(row), "version":VERSION,
            "attempts":attempts, "lastAttempt":iso(now), "nextAttempt":iso(now+delay),
            "evidence":evidence or {}}

def command(*args, timeout=180, output=False):
    return subprocess.run(args, check=True, timeout=timeout, text=True,
                          stdout=subprocess.PIPE if output else None,
                          env={**os.environ,"FOOTBALL_ARCHIVE_REQUEST_LIMIT":"60","FOOTBALL_ARCHIVE_AUTOMATED":"1"}).stdout

def collect_batch(inp, cache, stage, timeout, route="primary"):
    """Return the collector output so provider failure reasons remain auditable."""
    script = ("scripts/automation-reviewed-portrait-sources.py" if route == "reviewed" else
              "scripts/collect-player-portraits.py" if route == "primary" else "scripts/automation-portrait-fallback.py")
    extra = ["--discovery-only"] if route == "discovery" else []
    return subprocess.run([sys.executable,script,str(inp),str(cache),str(stage),*extra],
                          timeout=timeout,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                          env={**os.environ,"FOOTBALL_ARCHIVE_REQUEST_LIMIT":"60","FOOTBALL_ARCHIVE_AUTOMATED":"1"})

def provider_outage(message):
    text = message.casefold()
    return any(token in text for token in ("maxlag","http error 429","http error 503",
                 "http error 502","http error 504","timed out","temporary failure in name resolution"))

def next_capacity(capacity, attempted, errors, exhausted, ceiling=100):
    if exhausted or errors:
        return min(ceiling,max(5,capacity//2))
    if attempted >= capacity:
        return min(ceiling,max(5,capacity*2))
    return min(ceiling,capacity)

def route_batch(rows, initial, cache, stage, deadline, blocked, metrics, discovery_budget, allow_discovery=True, routes=("primary","fallback","discovery")):
    """Keep provider failures scoped; never retry a known overloaded host this run."""
    errors = []
    for route in routes:
        if route == "reviewed" and blocked.intersection({"commons.wikimedia.org","reviewed"}):
            continue
        if route == "primary" and blocked.intersection({"www.wikidata.org","en.wikipedia.org","commons.wikimedia.org","primary"}):
            continue
        if route == "fallback" and blocked.intersection({"en.wikipedia.org","commons.wikimedia.org","fallback"}):
            continue
        if route == "discovery" and (not allow_discovery or discovery_budget[0] <= 0 or "discovery" in blocked):
            continue
        remaining = int(deadline-time.monotonic())
        if remaining < 30:
            break
        selected = rows if route != "discovery" else rows[:discovery_budget[0]]
        if route == "discovery":
            discovery_budget[0] -= len(selected)
        target = stage/route
        target.mkdir(parents=True,exist_ok=True)
        inp = target/"inventory.json"
        save(inp,{**initial,"missing":selected})
        metrics[route] += len(selected)
        error = None
        try:
            done = collect_batch(inp,cache,target,min(remaining,180),route)
            print(done.stdout,flush=True)
            if done.returncode:
                error = done.stdout[-3000:] or f"collector exit {done.returncode}"
            else:
                outcomes = load(target/"outcomes.json",{})
                photos = load(target/"portraits.json",{})
                # Missing rows are not marked as attempted when discovery stopped early.
                metrics[route + "_staged"] += len(photos)
                if route == "discovery" and any(v.get("error") for v in outcomes.values()):
                    blocked.add("discovery")
                if route in ("primary","fallback","reviewed"):
                    # Search alternatives for genuine missing results, never override an explicit identity conflict.
                    retryable={"no_free_profile_image","no_matching_wikimedia_person","commons_metadata_unavailable",
                               "image_subject_not_corroborated","source_file_already_used",
                               "fallback_identity_unconfirmed","club_not_corroborated","nationality_not_corroborated"}
                    unresolved=[row for row in selected if row["id"] not in photos and
                                (route == "reviewed" or outcomes.get(row["id"],{}).get("status") in retryable)]
                    remaining_routes = tuple(r for r in routes[routes.index(route)+1:] if r != route)
                    if unresolved and remaining_routes and deadline-time.monotonic()>=30:
                        more,extra,extra_stage,extra_errors=route_batch(unresolved,initial,cache,stage/"alternate",
                            deadline,blocked,metrics,discovery_budget,allow_discovery,remaining_routes)
                        errors.extend(extra_errors)
                        for id_,outcome in more.items():
                            if id_ in extra or id_ not in outcomes or outcome.get("status") in TRANSIENT:
                                if id_ in outcomes and outcomes[id_].get("references"):
                                    outcome["reviewedReferences"] = outcomes[id_]["references"]
                                outcomes[id_]=outcome
                        for id_,photo in extra.items():
                            import shutil
                            shutil.copyfile(extra_stage/photo["file"],target/photo["file"])
                            photos[id_]=photo
                return outcomes,photos,target,errors
        except (subprocess.SubprocessError,OSError,ValueError) as exc:
            error = f"{type(exc).__name__}: {exc}"[:3000]
        errors.append({"route":route,"error":error})
        print("Provider route failed:",route,error,flush=True)
        if provider_outage(error) or "TimeoutExpired" in error or "request budget exhausted" in error:
            import re
            hosts = re.findall(r"provider=([a-z.]+):",error)
            blocked.add(hosts[-1] if hosts else route)
        elif len(rows)>1 and route != "discovery":
            # Non-provider exceptions may be specific to one identity.
            # Retry independently within the existing deadline, using no extra discovery budget.
            outcomes,photos={},{}
            for i,row in enumerate(rows):
                if deadline-time.monotonic()<30:
                    break
                single_out,single_photos,single_stage,single_errors=route_batch(
                    [row],initial,cache,stage/f"single-{route}-{i}",deadline,blocked,metrics,discovery_budget,False,routes)
                outcomes.update(single_out)
                errors.extend(single_errors)
                for id_,photo in single_photos.items():
                    import shutil
                    shutil.copyfile(single_stage/photo["file"],stage/photo["file"])
                    photos[id_]=photo
            return outcomes,photos,stage,errors
    return {},{},stage,errors

def inventory(top_class=False):
    extra = ["--competition-top-class"] if top_class else []
    return json.loads(command("node","scripts/player-portrait-inventory.mjs",*extra,output=True))

def audit_images():
    from PIL import Image
    issues = []
    catalog = load(LEGACY)["photos"] | load(CATALOG)
    for id_, item in catalog.items():
        if not all(item.get(k) for k in ("image","source","license","credit")):
            issues.append({"id":id_,"reason":"missing_attribution_or_image"})
            continue
        image = item["image"]
        if not image.startswith("./"):
            issues.append({"id":id_,"reason":"remote_image_not_checked"})
            continue
        try:
            with Image.open(image) as photo:
                photo.load()
        except (OSError, ValueError):
            issues.append({"id":id_,"reason":"local_image_decode_failure"})
    return issues

def run(args):
    started = datetime.now(timezone.utc)
    deadline = time.monotonic()+args.seconds
    state = args.state
    held = load(state/"held.json", {})
    prior = load(PRIOR, {}).get("players", {})
    initial = inventory(args.top_class)
    outside_held = {k:v for k,v in held.items()} if args.top_class else {}
    missing = {p["id"]:p for p in initial["missing"]}
    held = {k:v for k,v in held.items() if k in missing}
    outside_held = {k:v for k,v in outside_held.items() if k not in missing}
    # Historical results are preserved as evidence. First run rechecks them only
    # within the batch budget; subsequent runs respect each persisted retry date.
    previous_capacity = load(state/"capacity.json",{}).get("nextCapacity",25)
    capacity = min(args.limit,max(5,previous_capacity)) if args.adaptive else args.limit
    reviews = load(Path("audit/top-class-portrait-source-reviews.json"),{}) if args.top_class else {}
    if args.probe:
        # A separate real acquisition smoke test on known missing identities; never invent an asset.
        probe_ids = set(load(args.probe,[]))
        chosen = [p for p in initial["missing"] if p["id"] in probe_ids][:capacity]
    else:
        # Untried identities first, then due retries. Preserve existing retry dates.
        if args.top_class:
            # One fresh reviewed route per manifest revision, not repeated forever.
            for row in initial["missing"]:
                id_ = row["id"]
                if id_ in reviews and reviews[id_].get("files") and held.get(id_,{}).get("sourceReviewRevision") != 1:
                    held.get(id_,{}).pop("nextAttempt",None)
            initial["missing"].sort(key=lambda row: (not bool(reviews.get(row["id"],{}).get("files")),row["id"] in held, held.get(row["id"],{}).get("lastAttempt","")))
        chosen = select(initial, held, started, capacity)
    work = state/"work"
    work.mkdir(parents=True, exist_ok=True)
    cache = state/"wikimedia-cache"
    cache.mkdir(exist_ok=True)
    for path in cache.iterdir():
        if path.is_file() and time.time()-path.stat().st_mtime > 14*86400:
            path.unlink()
    results = Counter()
    staged = []
    stop_reason = None
    blocked = set()
    metrics = Counter()
    discovery_budget = [min(30,capacity) if args.top_class else 5]
    route_errors = []
    # Prefer independent Wikipedia + Commons after a recent Wikidata outage.
    history = load(state/"run-history.json",[])
    recent_wikidata_outage = any("www.wikidata.org" in str(e.get("error","")) and provider_outage(str(e.get("error","")))
        for report in history[-3:] for e in report.get("providerErrors",[]))
    routes = ("fallback","primary","discovery") if args.top_class and recent_wikidata_outage else ("primary","fallback","discovery")
    if args.top_class:
        routes = ("reviewed",)+routes
    for index in range(0,len(chosen),args.batch):
        remaining = int(deadline-time.monotonic())
        if remaining < 30:
            break
        rows = chosen[index:index+args.batch]
        stage = work/f"batch-{index}"
        # A fresh directory prevents stale results being applied.
        import shutil
        if stage.exists():
            shutil.rmtree(stage)
        stage.mkdir()
        outcomes,photos,stage,errors = route_batch(rows,initial,cache,stage,deadline,blocked,metrics,discovery_budget,routes=routes)
        route_errors.extend(errors)
        if not outcomes and not errors:
            stop_reason = "all_routes_unavailable_or_budget_exhausted"
            break
        accepted = {}
        for row in rows:
            id_ = row["id"]
            if id_ not in outcomes:
                # Failed routes record affected identities only if a request was actually attempted.
                if not errors:
                    continue
                if "discovery" in blocked and not photos and outcomes:
                    continue
            outcome = outcomes.get(id_, {})
            result = outcome.get("status","provider_error")
            photo = photos.get(id_)
            # Existing collector validates identity, attribution and source.
            # Require explicit individual structured depiction for automatic staging.
            if (photo and photo.get("imageIdentity") == "commons_structured_depiction"
                    and not photo["portrait"].get("restrictions")
                    and (photo["portrait"].get("licenseUrl") or photo["portrait"]["license"].lower()=="public domain")):
                accepted[id_] = photo
                result = "staged"
            elif photo:
                result = "manual_image_identity_review"
            results[result] += 1
            held[id_] = record(row,result,held.get(id_,{}),datetime.now(timezone.utc),
                               {"outcome":outcome,"previous":prior.get(id_,{}),"routeErrors":errors})
            if args.top_class and id_ in reviews and reviews[id_].get("files"):
                held[id_]["sourceReviewRevision"]=1
        save(stage/"portraits.json",accepted)
        if accepted:
            staged.append(stage)
        save(state/"held.json",{**outside_held,**held})
        if not outcomes and blocked:
            stop_reason = "all_routes_unavailable_or_budget_exhausted"
            break
    added = 0
    if args.apply and staged:
        before = load(CATALOG)
        command(sys.executable,"scripts/apply-player-portraits.py",*(str(p) for p in staged),timeout=180)
        after = load(CATALOG)
        if args.top_class and not (set(after)-set(before)).issubset(set(missing)):
            raise RuntimeError("New portrait outside Competition Top Class scope")
        if any(after.get(k)!=v for k,v in before.items()):
            raise RuntimeError("Existing portrait modified")
        added = len(after)-len(before)
        command("node","scripts/build-player-directory.mjs",timeout=180)
    current = inventory(args.top_class)
    pending = {p["id"] for p in current["missing"]}
    held = {k:v for k,v in held.items() if k in pending}
    save(state/"held.json",{**outside_held,**held})
    finished = datetime.now(timezone.utc)
    next_limit = next_capacity(capacity,sum(results.values()),results["provider_error"]+len(route_errors)+len(blocked),bool(stop_reason),args.limit)
    if args.adaptive:
        save(state/"capacity.json",{"nextCapacity":next_limit,"lastCapacity":capacity,"updated":iso(finished)})
    routes_used = [r for r in ("reviewed","primary","fallback","discovery") if metrics[r]]
    report = {"module":"player-portraits","started":iso(started),"finished":iso(finished),
              "nextScheduled":"every three hours at minute 17 UTC (when enabled)","selected":len(chosen),"attempted":sum(results.values()),
              "notAttempted":len(chosen)-sum(results.values()),"stopReason":stop_reason,
              "results":dict(results),"added":added,"apply":args.apply,
              "coverage":current["coverage"],"missing":len(pending),
              "scope":"competitionTopClass_excluding_competitionBestXi" if args.top_class else "all",
              "scopeBefore":initial.get("topClassScope"),"scopeAfter":current.get("topClassScope"),
              "imageIssues":audit_images(),"testStatus":"not_run","deployment":"not_run",
              "sourceCommit":command("git","rev-parse","HEAD",output=True).strip(),
              "requestLimitPerBatch":60,"capacity":capacity,"nextCapacity":next_limit if args.adaptive else None,
              "providerAttempts":{r:metrics[r] for r in routes_used},
              "providerYield":{r:{"identitiesAttempted":metrics[r],"photosStaged":metrics[r+"_staged"],
                                  "fraction":metrics[r+"_staged"]/metrics[r]} for r in routes_used},"blockedProviders":sorted(blocked),"providerErrors":route_errors}
    save(ROOT/"coverage.json",report)
    save(ROOT/"held.json",{**outside_held,**held})
    history = load(state/"run-history.json",[])
    history = (history+[dict(report,imageIssues=len(report["imageIssues"]))])[-90:]
    save(state/"run-history.json",history)
    save(ROOT/"run-history.json",history)
    print(json.dumps({k:v for k,v in report.items() if k!="imageIssues"},ensure_ascii=False))

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--limit",type=int,default=25)
    p.add_argument("--batch",type=int,default=5)
    p.add_argument("--seconds",type=int,default=600)
    p.add_argument("--state",type=Path,default=Path(".automation-state"))
    p.add_argument("--apply",action="store_true")
    p.add_argument("--top-class",action="store_true",help="Only Competition Top Class, excluding every Competition Best XI identity")
    p.add_argument("--adaptive",action="store_true",help="Adjust capacity between five and the supplied ceiling across runs")
    p.add_argument("--probe",type=Path,help="Explicit candidate identity list for live smoke test")
    a = p.parse_args()
    if not 1 <= a.batch <= a.limit <= 100 or not 30 <= a.seconds <= 900:
        p.error("limit 1..100, batch 1..limit, seconds 30..900")
    run(a)
