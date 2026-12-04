from pathlib import Path
import json, re, subprocess
from collections import Counter
root=Path("data")
def load(p): return json.loads(Path(p).read_text())
def save(p,v): Path(p).write_text(json.dumps(v,ensure_ascii=False,separators=(",",":"))+"\n")
prov=load(root/"player-nationalities.json")
batches=[load("audit/nationality-bulk"+(str(i) if i>1 else "")+"-20261205.json") for i in range(1,6)]
new_ids={p["id"] for b in batches for p in b["registered"]}
profiles={}
for p in (root/"players/profiles").glob("*.json"): profiles.update(load(p))
before={i:p for i,p in profiles.items() if not p.get("nationalities")}
# Directly inspected player profiles: explicit citizenship and matching birth date.
manual=[
("p-6bd13d61187ba907a9f6","1990-02-19",["Nigeria"],"https://www.transfermarkt.com/kehinde-fatai/profil/spieler/73951"),
("p-6966dbacd2fe8f448670","1995-09-22",["South Africa"],"https://www.transfermarkt.com/nkosinathi-sibisi/profil/spieler/399068"),
("p-be1ac8544735640d0c77","1994-04-09",["Australia"],"https://www.transfermarkt.com/brad-smith/profil/spieler/175745"),
("p-e234f5322222fc0f4b26","1990-01-28",["Czech Republic"],"https://www.transfermarkt.com/marek-stech/profil/spieler/61589"),
("p-7cbd311991881309d559","1999-03-03",["South Africa"],"https://www.transfermarkt.com/yaya-sithole/profil/spieler/401736"),
("p-23149295d0366c479afa","1992-07-05",["Czech Republic"],"https://www.transfermarkt.co.uk/ladislav-krejci/profil/spieler/140206"),
("p-4f5f8daa359d06aa17fa","1997-03-14",["United States"],"https://www.transfermarkt.com/miles-robinson/profil/spieler/468022"),
("p-68922ca60a3109cd7b49","2003-02-27",["Lithuania"],"https://www.transfermarkt.com/armandas-kucys/profil/spieler/668433"),
("p-7659ccf9f70ae2f4baae","2001-08-01",["Ukraine"],"https://www.transfermarkt.com/anatoliy-trubin/profil/spieler/537844"),
("p-3774e6900d1e7ca56838","1981-09-18",["Czech Republic"],"https://www.transfermarkt.com/david-lafata/profil/spieler/5077"),
("p-39327b5dd47e6194dd53","2003-01-19",["Guinea","Spain"],"https://www.transfermarkt.com/ilaix-moriba/profil/spieler/617074"),
("p-3a9f815ba8873738a5a9","1997-11-14",["DR Congo","England"],"https://www.transfermarkt.com/axel-tuanzebe/profil/spieler/342046")
]
claimed={str(v.get("externalId")):i for i,v in prov.items() if v.get("externalId")}
direct=[]
for i,born,ns,source in manual:
    if i not in before or before[i].get("born")!=born or i in prov: continue
    ext=source.rsplit("/",1)[-1]
    if ext in claimed and claimed[ext]!=i: continue
    prov[i]={"nationalities":ns,"source":source,"born":born,"externalId":ext,"identityEvidence":["direct player profile, explicit citizenship, exact date of birth"],"evidenceSources":[source]}
    claimed[ext]=i; new_ids.add(i); direct.append({"id":i,"name":before[i]["nameOriginal"],**prov[i]})
# Source exports contain doubled spaces between explicitly listed citizenships.
# Split only the inspected sequences, not arbitrary multiword country labels.
splits={
"France  Cote d'Ivoire":["France","Côte d'Ivoire"],
"Switzerland  Spain":["Switzerland","Spain"],"Spain  Argentina":["Spain","Argentina"],
"France  Haiti":["France","Haiti"],"Kosovo  Albania":["Kosovo","Albania"],
"Germany  Poland":["Germany","Poland"],"Netherlands  Nigeria":["Netherlands","Nigeria"],
"Switzerland  Italy":["Switzerland","Italy"],"Madagascar  France":["Madagascar","France"],
"Switzerland  Angola":["Switzerland","Angola"],"Cote d'Ivoire  Ghana":["Côte d'Ivoire","Ghana"],
"Brazil  Italy":["Brazil","Italy"],"Burkina Faso  Cote d'Ivoire":["Burkina Faso","Côte d'Ivoire"],
"Argentina  Italy":["Argentina","Italy"]
}
aliases={"Kingdom of Denmark":"Denmark","Kingdom of the Netherlands":"Netherlands","People's Republic of China":"China PR","The Gambia":"Gambia","Cote d'Ivoire":"Côte d'Ivoire"}
country_registry=load(root/"countries.json")
country_alias={n:v["names"][0] for v in country_registry.values() for n in v["names"]}
normalized=[]
for i in sorted(new_ids):
    old=prov[i]["nationalities"]
    ns=list(dict.fromkeys(country_alias.get(aliases.get(n,n),aliases.get(n,n)) for v in old for n in splits.get(v,[v])))
    if old!=ns:
        prov[i]["nationalities"]=ns
        normalized.append({"id":i,"before":old,"after":ns})
save(root/"player-nationalities.json",dict(sorted(prov.items())))
subprocess.run(["node","scripts/build-player-directory.mjs"],check=True)
after={}
for p in (root/"players/profiles").glob("*.json"): after.update(load(p))
assert set(profiles)==set(after)
ignore={"country","nationalities","nationalitySource"}
for i,p in profiles.items():
    assert {k:v for k,v in p.items() if k not in ignore}=={k:v for k,v in after[i].items() if k not in ignore},i
    if i not in new_ids:
        assert p==after[i],i
remaining=[{"id":i,"name":p["nameOriginal"],"born":p.get("born"),"teams":sorted({r.get("team") for r in p.get("records",[]) if r.get("team")}),"reason":"no sufficiently verified match yet"} for i,p in after.items() if not p.get("nationalities")]
assert len(remaining)==len(before)-len(direct)
# Source-backed citizenship counts are distinct from the national-team fallback.
managers=load(root/"manager-master.json")
# Manager master schema may be direct map or contain managers.
if isinstance(managers,dict) and isinstance(managers.get("managers"),dict): managers=managers["managers"]
if isinstance(managers,list): mgr=managers
else: mgr=list(managers.values())
mgr_count=sum(bool(x.get("nationalities") or x.get("nationality")) for x in mgr if isinstance(x,dict))
# Confirm against the already merged manager audit.
followup=load("audit/nationality-20261205-followup.json")
summary={"status":"partial_verified","counts":{"players":{"total":len(after),"before":followup["counts"]["players"]["before"],"registered":len(after)-len(remaining),"remaining":len(remaining)},"managers":followup["counts"]["managers"]},"bulkBatches":[{"accepted":b["accepted"],"remaining":len(b["unresolved"]),"sourceErrors":len(b["sourceErrors"])} for b in batches],"direct":direct,"normalized":normalized,"remaining":remaining,"unmappedCountryLabels":sorted({n for p in after.values() for n in p.get("nationalities",[]) if n not in country_alias}),"verification":{"profileIdsPreserved":True,"allNonNationalityProfileFieldsPreserved":True,"existingNationalityOutsideBatchPreserved":True},"notes":["No nationality inferred from birthplace, club country or national-team membership alone.","Existing nationalities outside the new batch were not modified.","Historical citizenship and valid country names absent from the existing flag registry are retained as source text.","Unresolved players require further evidence; a missing match is not proof of unknown nationality."]}
Path("audit/nationality-final-20261205.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n")
print(json.dumps({"counts":summary["counts"],"direct":len(direct),"normalized":len(normalized),"managerMasterCount":len(mgr),"managerMasterRegistered":mgr_count,"unmappedCountryLabels":summary["unmappedCountryLabels"]},ensure_ascii=False),flush=True)
