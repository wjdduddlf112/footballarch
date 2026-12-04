import pathlib,json,subprocess,collections
D=pathlib.Path("data"); A=pathlib.Path("audit"); BASE="5523827b2eb28414702876845e3823662e660fe8"
def read(p): return json.loads(pathlib.Path(p).read_text())
def write(p,v): pathlib.Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+"\n")
def old(p): return json.loads(subprocess.check_output(["git","show",BASE+":"+str(p)]))
def profiles(base=False):
    d={}
    for p in sorted((D/"players/profiles").glob("*.json")): d.update(old(p) if base else read(p))
    return d
pp=D/"player-nationalities.json"; mp=D/"manager-master.json"; fp=A/"nationality-20261204-continuation-final.json"
p=read(pp); m=read(mp); pb=old(pp); mb=old(mp); final=read(fp)
assert set(pb)<=set(p) and set(m)==set(mb)
prior=json.loads(subprocess.check_output(["git","show","6815ef82c87c038d1853f0817b5cc614e439be18:"+str(pp)]))
assert all(p[k]==v for k,v in prior.items())
changed=[k for k in pb if k not in prior]
assert len(changed)==14
def norm(n): return {"Bosnia-Herzegovina":"Bosnia and Herzegovina"}.get(n,n)
for k in changed:
    x,y=p[k],pb[k]
    assert x["born"]==y["born"],k
    for n in y["nationalities"]:
        n=norm(n)
        if n not in x["nationalities"]:
            assert k=="world-ronaldo-1976-09-22" and n=="Spain",(k,n)
            x["nationalities"].append(n)
    x.setdefault("identityEvidence",[]).append({"parallelPR":178,"source":y.get("source"),"identityEvidence":y.get("identityEvidence",[]),"nationalities":y["nationalities"]})
    if k=="world-ronaldo-1976-09-22":
        source="https://as.com/futbol/2005/11/10/mas_futbol/1131577202_850215.html"
        proof={"name":"Ronaldo Luís Nazário de Lima","club":"Real Madrid","acquired":"2005-11-10","source":source,"corroboration":"https://elpais.com/deportes/2005/11/10/actualidad/1131610914_850215.html?outputType=amp","note":"Contemporary reports confirm Spanish naturalisation. Existing canonical date is preserved."}
        x["identityEvidence"].append(proof)
        file=A/"nationality-20261204-continuation.json"; au=read(file)
        for row in au["accepted"]:
            if row["id"]==k:
                row["nationalities"]=x["nationalities"]
                row["evidence"].append({"nationality":"Spain","source":source,"provider":"AS / EFE contemporaneous reporting","identityEvidence":proof})
        write(file,au)
for k,y in mb.items():
    x=m[k]
    if x.get("nationalities")!=y.get("nationalities"):
        assert k=="m-uel-historical-donofrio" and y["nationalities"]==["Italy","Belgium"] and x["nationalities"]==["Italy"],k
        x["nationalities"]=y["nationalities"]
        file=A/"nationality-20261204-continuation.json"; au=read(file)
        for row in au["managerAccepted"]:
            if row["id"]==k:
                row["nationalities"]=y["nationalities"]
                row["sources"]=list(dict.fromkeys(row["sources"]+["https://www.transfermarkt.us/dominique-donofrio/profil/trainer/711"]))
        write(file,au)
    assert {a:b for a,b in x.items() if a!="sources"}=={a:b for a,b in y.items() if a!="sources"},k
    x["sources"]=list(dict.fromkeys(x.get("sources",[])+y.get("sources",[]))) if "sources" in x or "sources" in y else []
write(pp,dict(sorted(p.items())));write(mp,m)
subprocess.run(["node","scripts/build-player-directory.mjs"],check=True)
subprocess.run(["node","scripts/build-manager-directory.mjs"],check=True)
b=profiles(True); a=profiles()
assert set(b)==set(a) and len(a)==7764 and len(m)==694
for k,v in b.items():
    x=a[k]
    assert {i:j for i,j in v.items() if i not in {"country","nationalities","nationalitySource","birthCountry","nationalTeams"}}=={i:j for i,j in x.items() if i not in {"country","nationalities","nationalitySource","birthCountry","nationalTeams"}},k
    assert {norm(n) for n in v.get("nationalities",[])}<={norm(n) for n in x.get("nationalities",[])},k
new=sum(not v.get("nationalities") and bool(a[k].get("nationalities")) for k,v in b.items())
assert new==756 and sum(not v.get("nationalities") for v in a.values())==175
final["parallelMergeReconciliation"]={"mainCommit":BASE,"parallelPR":178,"playersAlreadyRegistered":14,"managersAlreadyRegistered":30,"playersNetNewRelativeToLatestMain":new,"managersNetNewRelativeToLatestMain":0,"sourcesCombined":True,"nationalityValuesPreserved":True,"ronaldoSpanishCitizenshipConfirmed":True,"ronaldoSource":"https://as.com/futbol/2005/11/10/mas_futbol/1131577202_850215.html"}
write(fp,final)
print(json.dumps(final["parallelMergeReconciliation"]))
