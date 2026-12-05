"""Collect verified manager portraits and reuse season-qualified club crests."""

import argparse
import io
import subprocess
from urllib.request import urlopen
from collections import Counter
from datetime import datetime, timezone, timedelta
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import runpy

from PIL import Image

collector = runpy.run_path(str(Path(__file__).with_name("collect-player-portraits.py")))
state = Path(".automation-state")
audit = Path("audit/automation")


def load(path):
    return json.loads(Path(path).read_text())


def save(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")
    tmp.replace(path)


def reviewed_image(key, manager, candidate, commit):
    photo = candidate["portrait"]
    if (
        manager.get("born") != candidate["born"]
        or manager["nameOriginal"] != candidate["name"]
    ):
        raise ValueError("Reviewed manager identity changed")
    path = Path("assets/collection/manager-portraits") / (key + ".webp")
    if photo["image"] != "./" + str(path) or not re.fullmatch("[a-f0-9]{40}", commit):
        raise ValueError("Invalid reviewed image reference")
    if path.exists():
        raw = path.read_bytes()
    else:
        url = f"https://raw.githubusercontent.com/wjdduddlf112/footballarch/{commit}/{path}"
        with urlopen(url, timeout=15) as response:
            raw = response.read(1000001)
    if len(raw) > 1000000 or sha256(raw).hexdigest() != candidate["sha256"]:
        raise ValueError("Reviewed image digest mismatch")
    with Image.open(io.BytesIO(raw)) as image:
        if image.format != "WEBP" or min(image.size) < 90:
            raise ValueError("Invalid reviewed image")
        image.verify()
    if not path.exists():
        path.write_bytes(raw)
    manager["portrait"] = photo


def manager_images(limit, history, now):
    managers = load("data/manager-master.json")
    photos = load("data/emblems.json")["photos"] | load("data/portraits.json")
    sources = collector["Sources"](state / "wikimedia-cache")
    outcomes = Counter()
    errors = []
    missing = [key for key, row in managers.items() if not row.get("portrait")]
    reviewed = load(audit / "verified-manager-assets.json")
    remote = []
    reviewed_requests = 0
    for key in missing:
        row = managers[key]
        candidate = reviewed["managers"].get(key)
        if (
            candidate
            and reviewed_requests < limit
            and history.get(key, {}).get("nextAttempt", "") <= now.isoformat()
        ):
            reviewed_requests += 1
            try:
                reviewed_image(key, row, candidate, reviewed["commit"])
                outcomes["reused"] += 1
                history[key] = {
                    "type": "manager",
                    "status": "reused",
                    "lastAttempt": now.isoformat(),
                    "provider": "reviewed-repository-asset",
                    "source": candidate["portrait"]["source"],
                    "sha256": candidate["sha256"],
                }
                continue
            except (OSError, ValueError) as exc:
                errors.append(str(exc)[:300])
                history[key] = {
                    "type": "manager",
                    "status": "reviewed_asset_unavailable",
                    "lastAttempt": now.isoformat(),
                    "nextAttempt": (now + timedelta(hours=3)).isoformat(),
                }
        photo = photos.get(row.get("playerId"))
        if (
            photo
            and photo.get("credit")
            and photo.get("license")
            and photo.get("source", "").startswith("https://")
        ):
            path = Path(photo["image"])
            if path.is_file() and path.suffix.lower() == ".webp":
                with Image.open(path) as decoded:
                    decoded.verify()
                row["portrait"] = dict(photo, playerPortrait=True)
                outcomes["reused"] += 1
                continue
        qids = {
            s.split("/")[-1]
            for s in row.get("sources", [])
            if re.fullmatch(r"https://www.wikidata.org/wiki/Q[1-9]\d*", s)
        }
        if (
            len(qids) == 1
            and row.get("born")
            and history.get(key, {}).get("nextAttempt", "") <= now.isoformat()
        ):
            remote.append((key, qids.pop()))
    assessments = load("data/manager-assessments.json")
    prominent = {
        r["id"]
        for e in assessments["editions"].values()
        for r in e.get("rankings", [])
        if r.get("bestManager")
    }
    remote.sort(
        key=lambda item: (
            history.get(item[0], {}).get("lastAttempt", ""),
            item[0] not in prominent,
            item[0],
        )
    )
    for key, qid in remote[:limit]:
        row = managers[key]
        try:
            entity = collector["entities_for"](sources, [qid], "claims")[qid]
            births = {
                v["time"][1:11]
                for v in collector["values"](entity, "P569")
                if v.get("precision") == 11
            }
            status = "identity_unconfirmed"
            if births == {row["born"]} and "Q5" in collector["refs"](entity, "P31"):
                images = collector["values"](entity, "P18")
                meta = collector["metadata"](sources, images)
                depicted = collector["depicted_people"](sources, meta)
                status, result = collector["stage_photo"](
                    key,
                    dict(
                        images=images,
                        name=row["nameOriginal"],
                        proof={"wikidata": qid},
                        priority="manager",
                    ),
                    meta,
                    depicted,
                    sources,
                    set(),
                )
                if result:
                    _, raw, record = result
                    path = Path("assets/collection/manager-portraits") / (key + ".webp")
                    if path.exists():
                        status = "existing_unlinked_asset"
                    else:
                        path.write_bytes(raw)
                        row["portrait"] = dict(
                            record["portrait"], image="./" + str(path)
                        )
                        status = "added"
            outcomes[status] += 1
        except (RuntimeError, OSError, ValueError) as exc:
            status = "provider_error"
            outcomes[status] += 1
            errors.append(str(exc)[:300])
        history[key] = {
            "type": "manager",
            "provider": "Wikidata/Commons",
            "attempts": history.get(key, {}).get("attempts", 0) + 1,
            "status": status,
            "lastAttempt": now.isoformat(),
            "nextAttempt": (now + timedelta(hours=3 if errors else 168)).isoformat(),
        }
        if errors:
            break
    if outcomes["added"] or outcomes["reused"]:
        save("data/manager-master.json", managers)
    return dict(
        missingBefore=len(missing),
        added=outcomes["added"],
        reused=outcomes["reused"],
        outcomes=dict(outcomes),
        errors=errors,
    )


def external_crest(row, qid, sources):
    entity = collector["entities_for"](sources, [qid], "claims")[qid]
    year = int(row["season"][:4])
    names = set()
    for claim in entity.get("claims", {}).get("P154", []):
        if claim.get("rank") == "deprecated":
            continue
        dates = []
        for prop in ("P580", "P582"):
            qualifiers = claim.get("qualifiers", {}).get(prop, [])
            if len(qualifiers) != 1:
                break
            value = qualifiers[0].get("datavalue", {}).get("value", {})
            if value.get("precision", 0) < 9:
                break
            dates.append(int(value["time"][1:5]))
        # Boundaries are conservative when only a year is given.
        if len(dates) == 2 and dates[0] < year and dates[1] > year + 1:
            name = claim["mainsnak"].get("datavalue", {}).get("value")
            if isinstance(name, str):
                names.add(name)
    if len(names) != 1:
        return None
    info = next(iter(collector["metadata"](sources, names).values()), {})
    rights = collector["license_for"](info)
    if (
        not rights
        or rights[4]
        or not info.get("thumburl")
        or not info.get("descriptionurl")
    ):
        return None
    credit, license_name, license_url, _, _ = rights
    if not license_url and license_name.lower() != "public domain":
        return None
    img = collector["next_image"](sources, [info["thumburl"]])
    if min(img.size) < 64:
        return None
    img.thumbnail((320, 320))
    buf = io.BytesIO()
    img.convert("RGBA").save(buf, format="WEBP", lossless=True)
    raw = buf.getvalue()
    path = Path("assets/collection/clubs") / (sha256(raw).hexdigest() + ".webp")
    if path.exists() and path.read_bytes() != raw:
        raise ValueError("Image digest conflict")
    path.write_bytes(raw)
    return dict(
        image="./" + str(path),
        source=info["descriptionurl"],
        credit=credit,
        license=license_name,
        licenseUrl=license_url,
        modifications="Resized and converted to WebP.",
    )


def emblem_images(limit, history, now):
    catalog = load("data/emblems.json")
    registry = load("data/club-master.json")["clubs"]
    state.mkdir(exist_ok=True)
    inventory = state / "emblem-inventory.json"
    subprocess.run(
        ["node", "scripts/audit-club-emblems.mjs", str(inventory)], check=True
    )
    held = [
        r
        for r in load(inventory)["missingByEdition"]
        if r["used"] and 1999 <= int(r["season"][:4]) <= 2025
    ]
    sources = collector["Sources"](state / "wikimedia-cache")
    errors = []
    attempted = added = 0
    reused = 0
    pending = []
    for row in held:
        master = registry.get(row["canonicalId"], {})
        aliases = set(master.get("seasonIds", []))
        if row["id"] not in aliases or master.get("country") != row["country"]:
            pending.append(row["edition"] + "|" + row["id"])
            continue
        year = int(row["season"][:4])
        context = (
            catalog.get("contextualClubImages", {})
            .get(row["id"], {})
            .get(row["country"], {})
        )
        if row["season"] in context:
            continue
        options = {
            p["image"]: p
            for alias in aliases
            for p in catalog["teams"].get(alias, [])
            if p["from"] <= year <= p["through"]
            and p.get("source", "").startswith("https://")
            and re.match(r"^(public domain|CC0|CC BY)", p.get("license", ""), re.I)
            and Path(p["image"]).is_file()
        }
        if not options:
            ids = master.get("identifiers", {}).get("wikidata", [])
            key = row["edition"] + "|" + row["id"]
            if (
                len(ids) == 1
                and attempted < limit
                and not errors
                and history.get(key, {}).get("nextAttempt", "") <= now.isoformat()
            ):
                attempted += 1
                try:
                    photo = external_crest(row, ids[0], sources)
                except (OSError, RuntimeError, ValueError) as exc:
                    errors.append(str(exc)[:300])
                    photo = None
                history[key] = {
                    "type": "emblem",
                    "provider": "Wikidata/Commons",
                    "lastAttempt": now.isoformat(),
                    "attempts": 1 + history.get(key, {}).get("attempts", 0),
                    "status": (
                        "added"
                        if photo
                        else (
                            "provider_error"
                            if errors
                            else "historical_or_license_evidence_missing"
                        )
                    ),
                    "nextAttempt": (
                        now + timedelta(hours=3 if errors else 336)
                    ).isoformat(),
                }
                if photo:
                    added += 1
                    options[photo["image"]] = photo
        if len(options) != 1:
            pending.append(row["edition"] + "|" + row["id"])
            continue
        new = (
            catalog.setdefault("contextualClubImages", {})
            .setdefault(row["id"], {})
            .setdefault(row["country"], {})
        )
        new[row["season"]] = next(iter(options.values()))
        reused += 1
    if reused:
        save("data/emblems.json", catalog)
    return dict(
        reused=reused - added,
        added=added,
        pending=pending,
        attemptedExternal=attempted,
        errors=errors,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("module", choices=["managers", "emblems"])
    parser.add_argument("--limit", type=int, default=5)
    args = parser.parse_args()
    os.environ["FOOTBALL_ARCHIVE_AUTOMATED"] = "1"
    os.environ["FOOTBALL_ARCHIVE_REQUEST_LIMIT"] = "35"
    history_file = state / (
        "manager-history.json" if args.module == "managers" else "emblem-history.json"
    )
    history = load(history_file) if history_file.exists() else {}
    if args.module == "managers":
        result = manager_images(args.limit, history, datetime.now(timezone.utc))
        save(history_file, history)
    else:
        result = emblem_images(args.limit, history, datetime.now(timezone.utc))
        save(history_file, history)
    save(audit / (args.module + ".json"), result)
    print(json.dumps(result, ensure_ascii=False))
