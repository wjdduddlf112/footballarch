"""Check profile references and photo bytes, with optional external URL checks."""

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from io import BytesIO
import json
from pathlib import Path
from urllib.request import Request, urlopen

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"


def load(path):
    return json.loads(path.read_bytes())


def check_local(path):
    assert path.startswith("./assets/"), path
    file = (ROOT / path).resolve()
    assert file.is_relative_to(ROOT / "assets"), path
    with Image.open(file) as image:
        assert image.format == "WEBP", path
        image.load()


def external_image(item):
    id_, row = item
    address = row["image"]
    try:
        if not address.startswith("https://"):
            raise ValueError("External image URL requires HTTPS")
        request = Request(address, headers={"User-Agent": "Mozilla/5.0 (Football Archive image verification)"})
        with urlopen(request, timeout=12) as reply:
            data = reply.read(10_000_001)
        if len(data) > 10_000_000:
            raise ValueError("Image exceeded verification size limit")
        with Image.open(BytesIO(data)) as image:
            image.load()
        return id_, {"status": "decoded"}
    except (ValueError, OSError) as error:
        return id_, {"status": "unverified", "reason": str(error)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--external-report", type=Path, help="Check external media and write a per-player JSON report")
    args = parser.parse_args()
    for file in DATA.rglob("*.json"):
        try:
            load(file)
        except ValueError as error:
            raise ValueError(f"Invalid JSON in {file}") from error

    profiles = {}
    for shard in (DATA / "players/profiles").glob("*.json"):
        for id_, row in load(shard).items():
            assert id_ not in profiles and row["id"] == id_, id_
            profiles[id_] = row
    redirects = load(DATA / "players/redirects.json")
    search_rows = load(DATA / "players/search.json")[0]
    search = {row[0]: row for row in search_rows}
    assert len(search_rows) == len(search) and search.keys() == profiles.keys()
    for id_, row in profiles.items():
        if row["born"]:
            assert date.fromisoformat(row["born"]).isoformat() == row["born"], id_
        assert search[id_][3:5] == [row["born"], row["country"]], id_

    local = load(DATA / "emblems.json")["photos"] | load(DATA / "portraits.json")
    managers = load(DATA / "manager-master.json")
    careers = load(DATA / "club-careers.json")
    external = load(DATA / "portraits-external.json")
    manager_careers = load(DATA / "managers/index.json")["records"]
    assert manager_careers.keys() == managers.keys()
    assert set(careers) <= profiles.keys()
    paths = {row["image"] for row in local.values()}
    for id_, row in managers.items():
        if row.get("born"):
            assert date.fromisoformat(row["born"]).isoformat() == row["born"], id_
        if row.get("playerId"):
            player = row["playerId"]
            assert player in profiles or redirects.get(player) in profiles, id_
        if row.get("portrait"):
            paths.add(row["portrait"]["image"])
    assert all(id_ in profiles or redirects.get(id_) in profiles for id_ in set(local) | set(external))
    for path in sorted(paths):
        check_local(path)
    print(f"{len(profiles)} player profiles, {len(managers)} manager profiles and {len(paths)} local WebP files validated")
    if args.external_report:
        with ThreadPoolExecutor(max_workers=5) as pool:
            results = dict(pool.map(external_image, external.items()))
        args.external_report.write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n")
        print(dict(Counter(row["status"] for row in results.values())))


if __name__ == "__main__":
    main()
