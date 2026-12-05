"""One-off manager portrait acquisition, restricted to 30 preselected IDs."""
import importlib.util, json, os, re, sys, tempfile
from pathlib import Path
from collections import Counter
from hashlib import sha256
from urllib.parse import urlsplit
from PIL import Image
spec=importlib.util.spec_from_file_location("collector","scripts/collect-player-portraits.py")
c=importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)
IDS="""m-club-5f099aa04d24b865
m-club-dfc38fc8841161f6
m-bundesliga-history-klaustoppmoller
m-club-13ebf893702cf361
m-club-78278876c43dd71c
m-club-7edca8e137c8c932
m-club-4bdb73a378d56441
m-club-a46c712334218d82
m-laliga-javier-irureta
m-club-db0d7ffbefc1d33a
m-laliga-mane
m-uel-historical-kjetilknutsen
m-bdfutbol-6632
m-bdfutbol-7367
m-bdfutbol-87565
m-club-085599edfc110992
m-club-434f7bf61f854369
m-club-45c50a48792aed6a
m-club-715ab9f3ca833b44
m-club-8257d4707ee30e16
m-club-858d97118c09cbae
m-club-9e0b0c361afcb797
m-club-a055aa6662175e74
m-club-ace308a9c9c5a616
m-club-d69bde7e1831c61a
m-dfb-hans-meyer-1942-11-03
m-laliga-fernando-vazquez
m-laliga-manuel-jimenez
m-ligue1-history-jeanfernandez
m-ligue1-history-joelmuller""".splitlines()
assert len(IDS)==len(set(IDS))==30
EXTRA={
 "Marcelino":["Marcelino García Toral","Marcelino (footballer, born 1965)"],
 "Mané":["José Manuel Esnal","Mané (football manager)"],
 "Sir Alex Ferguson":["Alex Ferguson"],
 "Frank Schmidt":["Frank Schmidt (footballer, born 1974)","Frank Schmidt (football manager)"],
 "Diego Martínez":["Diego Martínez (football manager)","Diego Martínez Penas"],
 "Hans Meyer":["Hans Meyer (footballer)","Hans Meyer (football manager)"],
 "Jean Fernandez":["Jean Fernández","Jean Fernandez (footballer)"],
 "Manolo Jiménez":["Manolo Jiménez (footballer, born 1964)","Manuel Jiménez Jiménez"],
 "Kjetil Knutsen":["Kjetil Knutsen (football manager)"],
 "Fernando Vázquez":["Fernando Vázquez (football manager)"],
 "Pepe Bordalás":["José Bordalás","José Bordalás Jiménez"],
}
master_path=Path("data/manager-master.json")
master=c.read(master_path)
original=json.loads(json.dumps(master))
assert all(k in master and not master[k].get("portrait") for k in IDS)
src=c.Sources(Path(tempfile.mkdtemp(prefix="manager-photo-")))
# Reuse the existing attribution, duplicate and image validation routines without modifying them.
os.environ.pop("FOOTBALL_ARCHIVE_AUTOMATED",None)
countries=c.read(Path("data/countries.json"))
nation_map={c.normalized(alias):code for code,n in countries.items() for alias in [code,n["nameKo"],*n["names"]]}
nation_map.update({c.normalized(k):v for k,v in {"United Kingdom":"GBR","England":"GBR","Scotland":"GBR","Wales":"GBR","Northern Ireland":"GBR","Kingdom of the Netherlands":"NED","The Netherlands":"NED"}.items()})
# Use public cached entity documents rather than the lagging Wikidata API.
entity_cache={}
def cached_entities(sources,ids,props):
    result={}
    for q in ids:
        if not re.fullmatch(r"Q\d+",q): continue
        if q not in entity_cache:
            url="https://www.wikidata.org/wiki/Special:EntityData/"+q+".json"
            payload=json.loads(sources.get(url,35_000_000))
            entity_cache[q]=payload.get("entities",{}).get(q,{})
        result[q]=entity_cache[q]
    return result
c.entities_for=cached_entities
SEEDS={"Massimiliano Allegri":["FC Zenit Saint Petersburg vs. Juventus, 20 October 2021 58 (cropped).jpg","Allegri Milan cropped.jpg"],"Gian Piero Gasperini":["Gasperini Gian Piero.jpg","Gian Piero Gasperini, 2024.jpg"],"Christophe Galtier":["ChristopheGaltierLille2019 (cropped).png"],"Marcelino":["Marcelino García Toral (cropped).jpg"],"Stefano Pioli":["Stefano Pioli.jpg"],"Francesco Guidolin":["Guidolin francesco (1).JPG"],"Erik ten Hag":["Erik ten Hag 2017 (cropped3).jpg"],"Sir Alex Ferguson":["Alex Ferguson.jpg"],"Imanol Alguacil":["Imanol Alguacil 2021.jpg"],"Kjetil Knutsen":["Kjetil Knutsen - August 2025 (cropped).jpg","Kjetil Knutsen.jpg"],"Frank Schmidt":["Fußballtrainer Frank Schmidt.JPG"],"Paulo Fonseca":["Paulo Fonseca.jpg"],"Markus Weinzierl":["Markus Weinzierl (cropped).png"],"Hans Meyer":["Hansmeyer2007.jpg"],"Christian Ilzer":["Christian Ilzer - TSV Hartberg (1).jpg"]}
def nation(n): return nation_map.get(c.normalized(n),c.normalized(n))
def label(entity): return entity.get("labels",{}).get("en",{}).get("value","")
def recognized(entity): return [label(entity),*[a.get("value","") for a in entity.get("aliases",{}).get("en",[])]]
def identify(person):
    name=person["nameOriginal"]
    names=list(dict.fromkeys([name,*person.get("aliases",[]),*EXTRA.get(name,[])]))
    titles=list(dict.fromkeys([*names,name+" (footballer)",name+" (football manager)",name+f" (footballer, born {person['born'][:4]})"]))
    pages=c.pages_for(src,titles)
    ids={p["pageprops"]["wikibase_item"] for p in pages.values()}
    # The article may not be in English or may have an ambiguous title.
    if not ids:
        for query in names[:3]:
            hits=src.query(c.WIKI,action="query",list="search",srsearch=query+" football",srlimit=5).get("query",{}).get("search",[])
            extra=c.pages_for(src,[h["title"] for h in hits])
            pages.update(extra)
            ids.update(p["pageprops"]["wikibase_item"] for p in extra.values())
    ids.update(s.rsplit("/",1)[-1] for s in person.get("sources",[]) if re.fullmatch(r"https://www.wikidata.org/wiki/Q\d+",s))
    entities=c.entities_for(src,sorted(ids),"claims|labels|aliases")
    expected={c.normalized(n) for n in names}
    viable={}
    for q,e in entities.items():
        dates={d["time"][1:11] for d in c.values(e,"P569") if d.get("precision",0)>=11}
        if person["born"] not in dates or "Q5" not in c.refs(e,"P31"): continue
        if not expected.intersection(c.normalized(n) for n in recognized(e)): continue
        viable[q]=e
    if not viable:
        return None,"no_matching_person_name_and_birthdate"
    rel={q for e in viable.values() for q in c.refs(e,"P27")|c.refs(e,"P106")}
    labels=c.entities_for(src,sorted(rel),"labels")
    matches=[]
    for q,e in viable.items():
        nats=[label(labels.get(v,{})) for v in c.refs(e,"P27")]
        roles=[label(labels.get(v,{})) for v in c.refs(e,"P106")]
        if not set(map(nation,nats)).intersection(map(nation,person["nationalities"])): continue
        if not any(re.search(r"football|soccer",r,re.I) for r in roles): continue
        wiki=next((p for p in pages.values() if p["pageprops"]["wikibase_item"]==q and p.get("pageimage")), {})
        matches.append((q,e,nats,roles,wiki))
    if len(matches)!=1: return None,"nationality_occupation_or_unique_identity_unconfirmed"
    q,e,nats,roles,wiki=matches[0]
    images=[x for x in c.values(e,"P18") if isinstance(x,str)]
    p18=list(images)
    article=wiki.get("pageimage")
    if article: images.insert(0,article)
    images=SEEDS.get(name,[])+images
    proof={"wikidata":q,"born":person["born"],"nationalities":nats,"occupations":roles,"recognizedNames":recognized(e),"articleImage":article,"articleTitle":wiki.get("title"),"p18":p18,"identitySource":"https://www.wikidata.org/wiki/Special:EntityData/"+q+".json","researchedFiles":SEEDS.get(name,[])}
    # P18 and the article's free image are not the only possible sources.
    try: images+=c.alternative_files(src,proof,name)
    except Exception as exc: proof["alternativeSearchError"]=str(exc)
    return (proof,list(dict.fromkeys(images))[:12]),None
player_portraits=c.read(Path("data/portraits.json"))
existing=[x for x in player_portraits.values() if isinstance(x,dict)]+[x["portrait"] for x in master.values() if x.get("portrait")]
reserved={c.file_key(urlsplit(x["source"]).path) for x in existing if x.get("source") and "commons.wikimedia.org" in x["source"]}
occupied={sha256(Path(x["image"]).read_bytes()).hexdigest() for x in existing if x.get("image","").startswith("./") and Path(x["image"]).is_file()}
results=[]
dest=Path("assets/collection/manager-portraits")
dest.mkdir(parents=True,exist_ok=True)
for id in IDS:
    person=master[id]
    result={"id":id,"name":person["nameOriginal"],"born":person["born"],"nationalities":person["nationalities"],"status":"held"}
    try:
        identified,reason=identify(person)
        if not identified: result["reason"]=reason
        else:
            proof,images=identified
            result["identity"]=proof
            result["candidates"]=images
            if not images: result["reason"]="no_free_image_candidates"
            else:
                catalog=c.metadata(src,images)
                depictions=c.depicted_people(src,catalog) if catalog else {}
                # Accept only a unique Commons structured depiction, or a free
                # article image with corroborating name in Commons metadata.
                # The existing helper validates license, credit, format, and decoding.
                eligible=[]
                for name in images:
                    info=catalog.get(c.file_key(name))
                    if not info: continue
                    detail=c.license_for(info)
                    if not detail or not c.safe_file(name,detail[3]): continue
                    artist,license,license_url,caption,restrictions=detail
                    if not license_url and license.lower()!="public domain": continue
                    if restrictions and restrictions.lower()!="personality": continue
                    depicted=depictions.get(info["mediaId"],set())
                    q=proof["wikidata"]
                    description=" "+c.words(name+" "+caption)+" "
                    named=any(" "+c.words(n)+" " in description for n in [person["nameOriginal"],*proof["recognizedNames"]] if len(c.words(n).split())>=2)
                    corroborated={c.file_key(x) for x in [*proof["p18"],*proof["researchedFiles"],proof.get("articleImage") or ""]}
                    if depicted=={q} or (not depicted and c.file_key(name) in corroborated and named):
                        eligible.append(name)
                result["eligibleCandidates"]=eligible
                result["reason"]="no_individual_image_with_confirmed_identity_and_license"
                for name in eligible:
                    status,photo=c.stage_photo(id,{"name":person["nameOriginal"],"proof":proof,"priority":0,"images":[name]},catalog,depictions,src,reserved)
                    result["reason"]=status
                    if not photo: continue
                    key,blob,record=photo
                    if record["sha256"] in occupied: result["reason"]="duplicate_image_bytes"; continue
                    path=dest/record["file"]
                    assert not path.exists()
                    path.write_bytes(blob)
                    with Image.open(path) as im:
                        im.load()
                        assert im.format=="WEBP" and min(im.size)>=90
                    assert sha256(path.read_bytes()).hexdigest()==record["sha256"]
                    person["portrait"]={**record["portrait"],"image":"./"+str(path)}
                    reserved.add(key);occupied.add(record["sha256"])
                    result.update(status="registered",record=record,portrait=person["portrait"])
                    result.pop("reason",None)
                    break
    except Exception as exc:
        result["reason"]="provider_or_processing_error"
        result["error"]=str(exc)
        # Avoid dangling or partially written files.
        if not person.get("portrait"):
            (dest/(id+".webp")).unlink(missing_ok=True)
    results.append(result)
    print(id,person["nameOriginal"],result["status"],result.get("reason",""),flush=True)
assert len(results)==30
for id,p in master.items():
    assert {k:v for k,v in p.items() if k!="portrait"}=={k:v for k,v in original[id].items() if k!="portrait"}
    if id not in IDS or original[id].get("portrait"): assert p==original[id]
registered=[r for r in results if r["status"]=="registered"]
assert all(master[r["id"]].get("portrait")==r["portrait"] for r in registered)
c.write(master_path,master)
c.write(Path("audit/manager-portrait-batch30-retry-20261205.json"),{"baseline":"5433be6257f020c9443af9b5ac87ecf781f850d3","previousAttempt":"222df0f88814548795fc213d98e63c3f07c6c64b","method":"cached entity documents plus Commons licensed metadata and pre-researched candidate files","attempted":30,"registered":len(registered),"held":30-len(registered),"outcomes":results})
print("RESULT",len(registered),"/",len(results),flush=True)
