"""Find and attribute Wikimedia player portraits from a canonical Archive inventory."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from collections import Counter, defaultdict
from hashlib import sha256
from html import unescape
import io
import json
import os
from pathlib import Path
import re
from threading import Lock
import time
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, unquote, urlsplit, urlunsplit
from urllib.request import Request, urlopen

from PIL import Image, ImageOps

WIKI = "https://en.wikipedia.org/w/api.php"
DATA = "https://www.wikidata.org/w/api.php"
MEDIA_HOSTS = {"thumb.wikimedia.org","upload.wikimedia.org"}
COMMONS = "https://commons.wikimedia.org/w/api.php"
AGENT = "FootballArchivePortraitAudit/1.0 (https://github.com/wjdduddlf112/footballarch)"
PUBLIC = re.compile(r"^(CC BY(?:-SA)? [1-4](?:\.\d+)?(?:\s|$)|CC0(?:\s|$)|Public domain$)",re.I)
GROUP_IMAGE = re.compile(r"\b(team photo|team group|squad photo|starting eleven|lineup|group photo|montage|collage)\b",re.I)
LEGACY = Path("data/portraits.json")


def read(path):
    return json.loads(path.read_bytes())


def write(path,value):
    path.write_text(json.dumps(value,ensure_ascii=False,indent=2) + "\n",encoding="utf-8")


def normalized(value):
    return "".join(char for char in unicodedata.normalize("NFKD",(value or "").casefold()) if char.isalnum())


def words(value):
    return " ".join(re.findall(r"\w+",unicodedata.normalize("NFKD",(value or "").casefold()).encode("ascii","ignore").decode()))


def clean(value):
    return " ".join(unescape(re.sub(r"<[^>]*>"," ",value or "")).split())


def batches(values,size):
    data = list(dict.fromkeys(values))
    for i in range(0,len(data),size):
        yield data[i:i+size]


class Sources:
    def __init__(self,cache):
        self.cache = cache
        cache.mkdir(parents=True,exist_ok=True)
        self.next_request = 0.0
        self.request_lock = Lock()
        self.request_count = 0
        self.request_limit = int(os.environ.get("FOOTBALL_ARCHIVE_REQUEST_LIMIT", "0"))

    def get(self,url,limit):
        for repetition in range(3):
            with self.request_lock:
                time.sleep(max(0,self.next_request-time.monotonic()))
                if self.request_limit and self.request_count >= self.request_limit:
                    raise RuntimeError("Wikimedia request budget exhausted")
                self.request_count += 1
                wait = 0.50 if self.request_limit else (0.20 if urlsplit(url).netloc in MEDIA_HOSTS else 0.40)
                self.next_request = time.monotonic() + wait
            try:
                with urlopen(Request(url,headers={"User-Agent":AGENT,"Accept-Encoding":"identity"}),timeout=20) as handle:
                    body = handle.read(limit+1)
                if len(body) > limit:
                    raise ValueError("Source returned more bytes than allowed")
                return body
            except HTTPError as error:
                if error.code not in (429,502,503,504) or repetition == 2:
                    raise
                retry = error.headers.get("Retry-After") or ""
                with self.request_lock:
                    delay = int(retry) if retry.isdigit() else 2**(repetition+1)
                    self.next_request = max(self.next_request,time.monotonic()+delay)
            except (TimeoutError,URLError):
                if repetition == 2:
                    raise
                time.sleep(2**(repetition+1))

    def query(self,endpoint,**params):
        url = endpoint + "?" + urlencode({"format":"json","formatversion":2,"maxlag":5,**params})
        cache_file = self.cache / (sha256(url.encode()).hexdigest() + ".json")
        if not cache_file.exists():
            try:
                for attempt in range(3):
                    response = json.loads(self.get(url,35_000_000))
                    if response.get("error",{}).get("code") != "maxlag":
                        break
                    time.sleep(5*(attempt+1))
                if "error" in response:
                    raise ValueError(response["error"])
            except (OSError, ValueError, RuntimeError) as exc:
                raise RuntimeError(f"provider={urlsplit(endpoint).netloc}: {exc}") from exc
            write(cache_file,response)
        return read(cache_file)


def pages_for(sources,labels):
    result = {}
    for group in batches(labels,38):
        response = sources.query(WIKI,action="query",titles="|".join(group),redirects="1",
                                 prop="pageimages|pageprops",pilicense="free",piprop="name")["query"]
        redirects = {row["from"]:row["to"] for row in response.get("normalized",[]) + response.get("redirects",[])}
        pages = {page["title"]:page for page in response["pages"]}
        for title in group:
            resolved = title
            seen = set()
            while resolved in redirects and resolved not in seen:
                seen.add(resolved)
                resolved = redirects[resolved]
            props = pages.get(resolved,{})
            if "wikibase_item" in props.get("pageprops",{}) and "disambiguation" not in props["pageprops"]:
                result[title] = props
    return result


def entities_for(sources,ids,props):
    result = {}
    groups = list(batches(ids,30 if props != "labels" else 48))
    for index,group in enumerate(groups,1):
        payload = sources.query(DATA,action="wbgetentities",ids="|".join(group),props=props,languages="en")
        result.update(payload["entities"])
        if index % 30 == 0:
            print(f"wikidata {props}: {index}/{len(groups)} batches",flush=True)
    return result


def values(entity,property_id):
    claims = [row for row in (entity.get("claims") or entity.get("statements",{})).get(property_id,[]) if row.get("rank") != "deprecated"]
    return [row["mainsnak"]["datavalue"]["value"] for row in claims if row["mainsnak"].get("datavalue")]


def refs(entity,prop):
    return {row["id"] for row in values(entity,prop) if isinstance(row,dict) and row.get("id")}


def club_aliases():
    clubs = read(Path("data/club-master.json"))["clubs"]
    catalog = read(Path("data/clubs.json"))
    keys = {}
    memberships = defaultdict(set)
    for id_,club in clubs.items():
        labels = [id_,club["name"],*club.get("aliases",[]),*(x["name"] for x in club.get("nameHistory",[]))]
        labels += [catalog[key]["name"] for key in club["seasonIds"] if key in catalog and catalog[key].get("name")]
        for key in [id_,*club["seasonIds"]]:
            keys[key] = id_
        for label in labels:
            memberships[club_name(label)].add(id_)
    return keys,memberships


def club_name(value):
    value = re.sub(r"(?<=\w)\.(?=\w|\s|$)","",value or "")
    return normalized(re.sub(r"\b(?:FC|CF|AFC|AC|AS|FK|SK|SC|SAD|Calcio|Football Club)\b"," ",value or "",flags=re.I))


def archive_clubs(player,cl_keys,cl_names):
    result = set()
    for id_,name in player["teams"]:
        exact = cl_keys.get(id_)
        result.update({exact} if exact else cl_names.get(club_name(name),set()))
    return result


def file_key(value):
    name = unquote(value or "").replace("_"," ")
    return normalized(name.rsplit("/File:",1)[-1].removeprefix("File:"))


def candidates(player,labels,wiki,entities,linked):
    pool = {}
    wanted = {normalized(name) for name in [player["nameOriginal"],*player["aliases"]]}
    for title in labels:
        page = wiki.get(title)
        if not page:
            continue
        page_props = page["pageprops"]
        qid = page_props["wikibase_item"]
        entity = entities[qid]
        if not refs(entity,"P31").intersection({"Q5"}):
            continue
        if not (refs(entity,"P106").intersection({"Q937857"}) or refs(entity,"P641").intersection({"Q2736"})):
            continue
        actual_names = {normalized(entry["value"]) for entry in entity.get("aliases",{}).get("en",[])}
        actual_names.add(normalized(entity.get("labels",{}).get("en",{}).get("value")))
        actual_names.add(normalized(re.sub(r" \([^)]*\)$","",page["title"])))
        if not wanted.intersection(actual_names) and title != linked:
            continue
        exists = pool.get(qid)
        if not exists or page.get("pageimage"):
            pool[qid] = page
    return pool


def club_and_nationality(player,page,entity,labels,cl_keys,cl_names,nations):
    dates = {date["time"][1:11] for date in values(entity,"P569") if date.get("precision",0) >= 11}
    if not player["born"] or dates != {player["born"]}:
        return "birth_date_mismatch",None
    represented = []
    teams = []
    expected = archive_clubs(player,cl_keys,cl_names)
    source_labels = [(qid,labels.get(qid,{}).get("labels",{}).get("en",{}).get("value"))
                     for qid in refs(entity,"P54")]
    for qid,label in source_labels:
        if not label:
            continue
        if exact := expected.intersection(cl_names[club_name(label)]):
            teams.append((qid,label,sorted(exact)))
        if "national" in label.casefold():
            represented.append((qid,label))
    if not teams:
        return "club_not_corroborated",None
    citizenship = sorted((qid,labels.get(qid,{}).get("labels",{}).get("en",{}).get("value"))
                         for qid in refs(entity,"P27"))
    known = {nations.get(normalized(entry),normalized(entry)) for entry in
             [*player["nationalities"],*player["nationalTeams"],player["country"]] if entry}
    actual = {nations.get(normalized(label),normalized(label)) for _,label in citizenship if label}
    rep = {nations.get(normalized(re.split(r"\b(?:men's|women's|national|under-)",label,flags=re.I)[0]),
                       normalized(re.split(r"\b(?:men's|women's|national|under-)",label,flags=re.I)[0]))
           for _,label in represented}
    if not actual:
        return "citizenship_source_missing",None
    if known and not known.intersection(actual | rep):
        return "nationality_conflict",None
    if not known and not represented and not page["pageprops"].get("wikibase-shortdesc"):
        return "citizenship_context_missing",None
    labels_for_person = list(dict.fromkeys([player["nameOriginal"],*player["aliases"],
        re.sub(r" \([^)]*\)$","",page["title"]),
        *(alias["value"] for alias in entity.get("aliases",{}).get("en",[]))]))
    proof = {"playerPage":"https://en.wikipedia.org/?curid=" + str(page["pageid"]),"wikidata":entity["id"],
             "birthDate":player["born"],"archiveNationality":sorted(known),"citizenships":citizenship,
             "matchedClubs":sorted(teams),"articleImage":page.get("pageimage"),
             "recognizedNames":[name for name in labels_for_person if len(words(name).split()) >= 2]}
    return "verified",proof


def metadata(sources,files):
    result = {}
    for group in batches(files,20):
        response = sources.query(COMMONS,action="query",titles="|".join("File:"+name for name in group),
            redirects="1",prop="imageinfo",iiprop="url|extmetadata|size|mime|sha1",
            iiextmetadatafilter="Artist|LicenseShortName|LicenseUrl|ImageDescription|Restrictions",
            iiurlwidth="320")["query"]
        by_title = {file_key(page["title"]):{**page["imageinfo"][0],"mediaId":"M" + str(page["pageid"])}
                    for page in response["pages"] if page.get("imageinfo")}
        for row in reversed(response.get("normalized",[]) + response.get("redirects",[])):
            if file_key(row["to"]) in by_title:
                by_title[file_key(row["from"])] = by_title[file_key(row["to"])]
        result.update(by_title)
    return result


def depicted_people(sources,metadata_by_file):
    result = {}
    for group in batches((item["mediaId"] for item in metadata_by_file.values()),30):
        result.update(sources.query(COMMONS,action="wbgetentities",ids="|".join(group),props="claims")["entities"])
    return {id_:refs(item,"P180") for id_,item in result.items()}


def license_for(info):
    meta = info.get("extmetadata",{})
    license_name = clean(meta.get("LicenseShortName",{}).get("value"))
    license_url = meta.get("LicenseUrl",{}).get("value")
    artist = clean(meta.get("Artist",{}).get("value"))
    description = clean(meta.get("ImageDescription",{}).get("value"))
    if not artist or len(artist)>300 or artist.casefold() in {"unknown","unknown author","see below","author unknown"}:
        return None
    if not PUBLIC.match(license_name):
        return None
    return artist,license_name,license_url,description,clean(meta.get("Restrictions",{}).get("value"))


def safe_file(image,description):
    if GROUP_IMAGE.search(words(image)) or GROUP_IMAGE.search(description):
        return False
    if re.search(r"\b(signature|coat of arms|placeholder|gravestone|tombstone|statue|memorial plaque|targa commemorativa|caricature|book cover|drawing|midjourney|dall e|generative ai|ai generated)\b",
                 words(image + " " + description),re.I):
        return False
    return True


def alternative_files(sources,proof,name):
    """Discover licensed-file candidates independently of the profile's P18 image.
    Search results are not proof; Commons depiction and metadata are checked later.
    """
    qid=proof["wikidata"]
    if not re.fullmatch(r"Q\d+",qid):
        return []
    phrase=re.sub(r'["\\\r\n]',' ',name).strip()
    queries=[f"haswbstatement:P180={qid}", '"'+phrase+'"']
    candidates=[]
    for query in queries:
        response=sources.query(COMMONS,action="query",list="search",srnamespace=6,
            srsearch=query,srlimit=8)
        candidates.extend(x["title"].removeprefix("File:") for x in response["query"]["search"])
    return list(dict.fromkeys(candidates))

def search(inventory,sources,seeds):
    missing = inventory["missing"]
    known_page = {}
    titles = {}
    for player in missing:
        names = [player["nameOriginal"],*player["aliases"][:2]]
        seed = seeds.get(player["id"],{})
        cache_path = Path("../researched") / (player["id"] + ".json")
        if cache_path.exists():
            cached = read(cache_path)
            if isinstance(cached,dict):
                extracted = urlsplit(cached.get("source",""))
                if extracted.netloc == "en.wikipedia.org" and extracted.path.startswith("/wiki/"):
                    known_page[player["id"]] = unquote(extracted.path.removeprefix("/wiki/")).replace("_"," ")
                    names.insert(0,known_page[player["id"]])
        if seed.get("wikiTitle"):
            known_page[player["id"]] = seed["wikiTitle"]
            names.insert(0,seed["wikiTitle"])
        titles[player["id"]] = list(dict.fromkeys(name for name in names if name and "|" not in name))
    wiki = pages_for(sources,(name for names in titles.values() for name in names))
    print("Wikipedia primary",len(wiki),flush=True)
    alternatives = {}
    for player in missing:
        id_ = player["id"]
        names = titles[id_]
        if not any(wiki.get(name,{}).get("pageimage") for name in names):
            alternatives[id_] = [player["nameOriginal"] + " (footballer)"]
            if player["born"]:
                alternatives[id_].append(player["nameOriginal"] + f' (footballer, born {player["born"][:4]})')
            names.extend(alternatives[id_])
    wiki.update(pages_for(sources,(name for names in alternatives.values() for name in names)))
    print("Wikipedia pages after disambiguation",len(wiki),flush=True)
    ids = sorted({page["pageprops"]["wikibase_item"] for page in wiki.values()})
    players = entities_for(sources,ids,"claims|labels|aliases")
    identity_pages = {p["id"]:candidates(p,titles[p["id"]],wiki,players,known_page.get(p["id"])) for p in missing}
    viable = set()
    for player in missing:
        for qid in identity_pages[player["id"]]:
            data = players[qid]
            if player["born"] in {date["time"][1:11] for date in values(data,"P569") if date.get("precision",0)>=11}:
                viable.add(qid)
    relation_ids = {entry for qid in viable for entry in refs(players[qid],"P54") | refs(players[qid],"P27")}
    labels = entities_for(sources,sorted(relation_ids),"labels")
    nations = {normalized(alias):code for code,nation in read(Path("data/countries.json")).items()
               for alias in [code,nation["nameKo"],*nation["names"]]}
    nations.update({normalized(k):v for k,v in {
        "United Kingdom":"GBR","The Netherlands":"NED","People's Republic of China":"CHN",
        "Republic of Korea":"KOR","South Korea":"KOR","United States of America":"USA","Republic of Ireland":"IRL",
        "Czechia":"CZE","Czech Republic":"CZE","Türkiye":"TUR","Turkey":"TUR",
        "Russian Federation":"RUS","Russia":"RUS"
    }.items()})
    country_uk = {"england","scotland","wales","northernireland","ENG","SCO","WAL","NIR"}
    for name in country_uk:
        nations[normalized(name)] = "GBR"
    cl_keys,cl_names = club_aliases()
    plan = {}
    for p in missing:
        verified = []
        reason = "no_matching_wikimedia_person"
        for qid,page in identity_pages[p["id"]].items():
            person = players[qid]
            status,proof = club_and_nationality(p,page,person,labels,cl_keys,cl_names,nations)
            if proof:
                names = [file for file in values(person,"P18") if isinstance(file,str)]
                if page.get("pageimage") and file_key(page["pageimage"]) in {file_key(f) for f in names}:
                    names.insert(0,page["pageimage"])
                preferred = seeds.get(p["id"],{}).get("image")
                if preferred:
                    names.insert(0,preferred)
                verified.append((proof,list(dict.fromkeys(names))))
            else:
                reason = status
        if len(verified) == 1:
            proof,images = verified[0]
            if os.environ.get("FOOTBALL_ARCHIVE_AUTOMATED") == "1":
                images=list(dict.fromkeys(alternative_files(sources,proof,p["nameOriginal"])+images))[:10]
            plan[p["id"]] = {"priority":p["priority"],"name":p["nameOriginal"],"proof":proof,
                             "images":images,"status":"identity_confirmed" if images else "no_free_profile_image"}
        else:
            plan[p["id"]] = {"priority":p["priority"],"name":p["nameOriginal"],
                             "status":"multiple_verified_candidates" if verified else reason}
    by_entity = Counter(item["proof"]["wikidata"] for item in plan.values() if "proof" in item)
    for item in plan.values():
        if "proof" in item and by_entity[item["proof"]["wikidata"]] > 1:
            item["status"] = "entity_matches_multiple_archive_ids"
    return plan


def image_identity(row,name,caption):
    proof = row["proof"]
    if proof.get("articleImage") and file_key(proof["articleImage"]) == file_key(name):
        return "profile_article_uses_file"
    description = " " + words(name + " " + caption) + " "
    names = [row["name"],*proof.get("recognizedNames",[])]
    return "commons_names_subject" if any(" " + words(person) + " " in description
        for person in names if len(words(person).split()) >= 2) else None


def stage_photo(id_,row,info_by_file,depictions,sources,reserved):
    status = "commons_metadata_unavailable"
    strict = os.environ.get("FOOTBALL_ARCHIVE_AUTOMATED") == "1"
    for name in row["images"][:10 if strict else 3]:
        info = info_by_file.get(file_key(name))
        if not info or not info.get("descriptionurl"):
            continue
        detail = license_for(info)
        if not detail:
            status = "license_or_attribution_unconfirmed"
            continue
        artist,lic,url,caption,restriction = detail
        key = file_key(urlsplit(info["descriptionurl"]).path)
        if key in reserved:
            status = "source_file_already_used"
            continue
        if not safe_file(name,caption):
            status = "image_not_individual_portrait"
            continue
        depicted = depictions.get(info["mediaId"],set())
        person = row["proof"]["wikidata"]
        if depicted and person not in depicted:
            status = "commons_depicts_a_different_subject"
            continue
        identification = image_identity(row,name,caption)
        if depicted == {person}:
            identification = "commons_structured_depiction"
        if len(depicted) > 1:
            status = "multiple_depicted_subjects"
            continue
        if not identification or (strict and identification != "commons_structured_depiction"):
            status = "image_subject_not_corroborated"
            continue
        if strict and (restriction or (not url and lic.lower() != "public domain")):
            status = "license_or_attribution_unconfirmed"
            continue
        if info.get("mime") not in {"image/jpeg","image/png","image/webp","image/tiff"}:
            status = "unsupported_image_format"
            continue
        if min(info.get("width",0),info.get("height",0)) < 100:
            status = "image_too_small"
            continue
        links = [info.get("thumburl"),info["url"]]
        if info.get("size",0) > 9_000_000:
            links.pop()
        artifact_key = sha256(info["descriptionurl"].encode()).hexdigest()
        cache_file = sources.cache / (artifact_key + ".webp")
        try:
            if cache_file.is_file():
                image = cache_file.read_bytes()
            else:
                img = next_image(sources,links)
                img.thumbnail((240,320))
                if min(img.size) < 90:
                    status = "image_too_small"
                    continue
                buffer = io.BytesIO()
                img.convert("RGB").save(buffer,format="WEBP",quality=80)
                image = buffer.getvalue()
                temp = cache_file.with_suffix("." + id_ + ".tmp")
                temp.write_bytes(image)
                temp.replace(cache_file)
        except (OSError,ValueError):
            status = "image_download_or_decode_failed"
            continue
        item = {"source":info["descriptionurl"],"credit":artist,"license":lic,
                "modifications":"Resized and converted to WebP.",
                **({"licenseUrl":url} if url else {}),**({"restrictions":restriction} if restriction else {})}
        result = {"portrait":item,"file":id_+".webp","sha256":sha256(image).hexdigest(),
                  "description":caption[:500],"identity":row["proof"],"imageIdentity":identification,
                  "priority":row["priority"],"name":row["name"],
                  "originalFile":{"url":info["url"],"sha1":info.get("sha1"),"width":info.get("width"),"height":info.get("height")}}
        return "staged",(key,image,result)
    return status,None


def source_photos(plan,sources,stage):
    existing = {**read(Path("data/emblems.json"))["photos"],**read(LEGACY)}
    for id_ in existing.keys() & plan.keys():
        plan[id_]["status"] = "already_registered"
    candidates = [(id_,row) for id_,row in plan.items() if row["status"] == "identity_confirmed"]
    limit = 10 if os.environ.get("FOOTBALL_ARCHIVE_AUTOMATED") == "1" else 3
    files = [name for _,row in candidates for name in row["images"][:limit]]
    catalog = metadata(sources,files)
    depicted = depicted_people(sources,catalog)
    reserved = {file_key(urlsplit(item["source"]).path) for item in existing.values() if "commons.wikimedia.org" in item["source"]}
    initially_reserved = frozenset(reserved)
    occupied = {sha256(Path(item["image"]).read_bytes()).hexdigest() for item in existing.values()
                if item["image"].startswith("./") and Path(item["image"]).is_file()}
    result = {}
    stage.mkdir(parents=True,exist_ok=True)

    def get_file(entry):
        id_,row = entry
        return stage_photo(id_,row,catalog,depicted,sources,initially_reserved)

    # Wikimedia permits at most two concurrent direct media transfers.
    with ThreadPoolExecutor(max_workers=2) as pool:
        for (id_,row),(status,photo) in zip(candidates,pool.map(get_file,candidates),strict=True):
            row["status"] = status
            if not photo:
                continue
            source_key,image,record = photo
            if source_key in reserved or record["sha256"] in occupied:
                row["status"] = "duplicate_image_source_or_bytes"
                continue
            reserved.add(source_key)
            occupied.add(record["sha256"])
            (stage / record["file"]).write_bytes(image)
            result[id_] = record
            if len(result)%50 == 0:
                print("staged",len(result),flush=True)
    return result


def next_image(sources,links):
    for link in filter(None,links):
        source = urlsplit(link)
        if source.scheme != "https" or source.netloc not in MEDIA_HOSTS:
            continue
        url = urlunsplit((source.scheme,source.netloc,source.path,"",""))
        try:
            img = Image.open(io.BytesIO(sources.get(url,9_000_000)))
            img.load()
            return ImageOps.exif_transpose(img)
        except (OSError,ValueError):
            continue
    raise ValueError("No decodable Wikimedia file")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inventory",type=Path)
    parser.add_argument("cache",type=Path)
    parser.add_argument("stage",type=Path)
    parser.add_argument("--search-only",action="store_true")
    parser.add_argument("--reuse-plan",action="store_true")
    parser.add_argument("--limit",type=int)
    parser.add_argument("--seeds",type=Path,help="Reviewed fallback article titles or portrait filenames keyed by player ID")
    options = parser.parse_args()
    options.stage.mkdir(parents=True,exist_ok=True)
    sources = Sources(options.cache)
    plan_path = options.stage / "plan.json"
    if options.reuse_plan:
        plan = read(plan_path)
        for item in plan.values():
            if item.get("images") and item.get("status") not in {"entity_matches_multiple_archive_ids","multiple_verified_candidates"}:
                item["status"] = "identity_confirmed"
    else:
        inventory = read(options.inventory)
        if options.limit:
            inventory["missing"] = inventory["missing"][:options.limit]
        plan = search(inventory,sources,read(options.seeds) if options.seeds else {})
        write(plan_path,plan)
    print("identity checks",dict(Counter(item["status"] for item in plan.values())),flush=True)
    if not options.search_only:
        result = source_photos(plan,sources,options.stage)
        write(options.stage/"portraits.json",result)
        write(options.stage/"outcomes.json",plan)
        print("source checks",dict(Counter(item["status"] for item in plan.values())),flush=True)
