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
TRANSIENT = {"image_download_or_decode_failed", "commons_metadata_unavailable", "provider_error"}
VERSION = 1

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
                          env={**os.environ,"FOOTBALL_ARCHIVE_REQUEST_LIMIT":"60"}).stdout

def collect_batch(inp, cache, stage, timeout):
    """Return the collector output so provider failure reasons remain auditable."""
    return subprocess.run([sys.executable,"scripts/collect-player-portraits.py",str(inp),str(cache),str(stage)],
                          timeout=timeout,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                          env={**os.environ,"FOOTBALL_ARCHIVE_REQUEST_LIMIT":"60"})

def provider_outage(message):
    text = message.casefold()
    return any(token in text for token in ("maxlag","http error 429","http error 503",
                 "http error 502","http error 504","timed out","temporary failure in name resolution"))

def inventory():
    return json.loads(command("node","scripts/player-portrait-inventory.mjs",output=True))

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
    initial = inventory()
    missing = {p["id"]:p for p in initial["missing"]}
    held = {k:v for k,v in held.items() if k in missing}
    # Historical results are preserved as evidence. First run rechecks them only
    # within the batch budget; subsequent runs respect each persisted retry date.
    chosen = select(initial, held, started, args.limit)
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
        inp = stage/"inventory.json"
        save(inp, {**initial,"missing":rows})
        error = None
        try:
            completed = collect_batch(inp,cache,stage,min(remaining,180))
            print(completed.stdout,flush=True)
            if completed.returncode:
                error = completed.stdout[-2000:] or f"collector exit {completed.returncode}"
            outcomes = load(stage/"outcomes.json", {}) if not error else {}
            photos = load(stage/"portraits.json", {}) if not error else {}
        except (subprocess.SubprocessError, OSError, ValueError) as exc:
            outcomes, photos = {}, {}
            error = f"{type(exc).__name__}: {exc}"[:2000]
        if error:
            print("Provider batch failed:",error,flush=True)
            if provider_outage(error) or "TimeoutExpired" in error:
                stop_reason = "provider_cooldown"
        accepted = {}
        for row in rows:
            id_ = row["id"]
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
                               {"outcome":outcome,"previous":prior.get(id_,{}),**({"providerError":error} if error else {})})
        save(stage/"portraits.json",accepted)
        if accepted:
            staged.append(stage)
        save(state/"held.json",held)
        if stop_reason:
            break  # do not hammer a provider reporting overload; resume on next scheduled run
    added = 0
    if args.apply and staged:
        before = load(CATALOG)
        command(sys.executable,"scripts/apply-player-portraits.py",*(str(p) for p in staged),timeout=180)
        after = load(CATALOG)
        if any(after.get(k)!=v for k,v in before.items()):
            raise RuntimeError("Existing portrait modified")
        added = len(after)-len(before)
        command("node","scripts/build-player-directory.mjs",timeout=180)
    current = inventory()
    pending = {p["id"] for p in current["missing"]}
    held = {k:v for k,v in held.items() if k in pending}
    save(state/"held.json",held)
    finished = datetime.now(timezone.utc)
    report = {"module":"player-portraits","started":iso(started),"finished":iso(finished),
              "nextScheduled":"every three hours at minute 17 UTC (when enabled)","selected":len(chosen),"attempted":sum(results.values()),
              "notAttempted":len(chosen)-sum(results.values()),"stopReason":stop_reason,
              "results":dict(results),"added":added,"apply":args.apply,
              "coverage":current["coverage"],"missing":len(pending),
              "imageIssues":audit_images(),"testStatus":"not_run","deployment":"not_run",
              "sourceCommit":command("git","rev-parse","HEAD",output=True).strip(),
              "requestLimitPerBatch":60}
    save(ROOT/"coverage.json",report)
    save(ROOT/"held.json",held)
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
    a = p.parse_args()
    if not 1 <= a.batch <= a.limit <= 100 or not 30 <= a.seconds <= 900:
        p.error("limit 1..100, batch 1..limit, seconds 30..900")
    run(a)
