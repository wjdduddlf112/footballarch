import json, pathlib, subprocess, sys, io, urllib.request, concurrent.futures, collections
from PIL import Image
D=pathlib.Path("data"); A=pathlib.Path("audit")
BASE="6815ef82c87c038d1853f0817b5cc614e439be18"
def read(p): return json.loads(pathlib.Path(p).read_text())
def write(p,x): pathlib.Path(p).write_text(json.dumps(x,ensure_ascii=False,indent=2)+"\n")
def old(p): return json.loads(subprocess.check_output(["git","show",BASE+":"+str(p)]))
def profiles(base=False):
    out={}
    for path in sorted((D/"players/profiles").glob("*.json")):
        obj=old(path) if base else read(path)
        assert not set(out)&set(obj),str(path)
        out.update(obj)
    return out
def groups(p):
    r=p.get("records",[]); s=p.get("selections",[])
    return ["total"]+[k for k,b in [("hallOfFame",p.get("hallOfFame")),("worldBestXI",any(x.get("xi") for x in s)),("worldClass",any(x.get("worldClass") for x in s)),("competitionBestXI",any(x.get("xi") for x in r)),("competitionTopClass",any(x.get("top") for x in r))] if b]
def counts(p,m):
    return {"players":{"total":len(p),"registered":sum(bool(x.get("nationalities")) for x in p.values()),"missing":sum(not x.get("nationalities") for x in p.values()),"displayCountryMissing":sum(not x.get("country") for x in p.values())},"managers":{"total":len(m),"registered":sum(bool(x.get("nationalities")) for x in m.values()),"missing":sum(not x.get("nationalities") for x in m.values())}}
def priority(p):
    g=collections.defaultdict(lambda:{"total":0,"registered":0,"missing":0})
    for x in p.values():
        for k in groups(x):
            g[k]["total"]+=1;g[k]["registered" if x.get("nationalities") else "missing"]+=1
    return dict(g)
INDIVIDUAL=json.loads("[{\"id\":\"p-638bc310dee612f30100\",\"name\":\"Diego Mateo\",\"born\":\"1978-08-07\",\"nationalities\":[\"Argentina\",\"Spain\"],\"source\":\"https://www.bdfutbol.com/en/j/j579.html\",\"identityEvidence\":[{\"name\":\"Diego Mateo\",\"born\":\"1978-08-07\",\"teams\":[\"Real Racing Club de Santander\",\"라싱 산탄데르\"],\"individualReview\":true}]},{\"id\":\"p-835a8641f1bdff8d2c13\",\"name\":\"Mehdi Nafti\",\"born\":\"1978-11-28\",\"nationalities\":[\"Tunisia\",\"France\"],\"source\":\"https://www.bdfutbol.com/en/j/j1963.html\",\"identityEvidence\":[{\"name\":\"Mehdi Nafti\",\"born\":\"1978-11-28\",\"teams\":[\"Real Racing Club de Santander\",\"라싱 산탄데르\"],\"individualReview\":true}]},{\"id\":\"p-4759005846e2bc1536c0\",\"name\":\"Rodolfo Bodipo Díaz\",\"born\":\"1977-10-25\",\"nationalities\":[\"Equatorial Guinea\",\"Spain\"],\"source\":\"https://www.bdfutbol.com/en/j/j2381.html\",\"identityEvidence\":[{\"name\":\"Rodolfo Bodipo Díaz\",\"born\":\"1977-10-25\",\"teams\":[\"Real Racing Club de Santander\",\"라싱 산탄데르\",\"Albacete B\",\"Albacete Balompié B\",\"Hellín\",\"Bakú Hellín Deportivo\",\"Isla Cristina\",\"CD Isla Cristina\",\"Recreativo\",\"Recreativo de Huelva\"],\"individualReview\":true}]},{\"id\":\"p-39cc76d77999a9d8f911\",\"name\":\"Neru\",\"born\":\"1974-01-20\",\"nationalities\":[\"Spain\"],\"source\":\"https://www.bdfutbol.com/en/e/e1a34.html\",\"identityEvidence\":[{\"name\":\"Neru\",\"born\":\"1974-01-20\",\"teams\":[\"Real Racing Club de Santander\",\"라싱 산탄데르\"],\"individualReview\":true}]},{\"id\":\"p-e234f5322222fc0f4b26\",\"name\":\"Marek Štěch\",\"born\":\"1990-01-28\",\"nationalities\":[\"Czech Republic\"],\"source\":\"https://www.transfermarkt.com/marek-stech/profil/spieler/61589\",\"identityEvidence\":[{\"name\":\"Marek Štěch\",\"born\":\"1990-01-28\",\"teams\":[\"AC Sparta Praha\",\"스파르타 프라하\",\"Sparta Praha\"],\"individualReview\":true}]},{\"id\":\"p-7774ded20078b0d1c7b2\",\"name\":\"Jason Wilcox\",\"born\":\"1971-07-15\",\"nationalities\":[\"England\"],\"source\":\"https://www.transfermarkt.com/jason-wilcox/profil/spieler/3320\",\"identityEvidence\":[{\"name\":\"Jason Wilcox\",\"born\":\"1971-07-15\",\"teams\":[\"Leeds United AFC\",\"리즈 유나이티드\",\"Leeds United\"],\"individualReview\":true}]},{\"id\":\"p-80ae85c1ff348cedb617\",\"name\":\"Erwin Lemmens\",\"born\":\"1976-05-12\",\"nationalities\":[\"Belgium\"],\"source\":\"https://www.transfermarkt.com/erwin-lemmens/profil/spieler/7849\",\"identityEvidence\":[{\"name\":\"Erwin Lemmens\",\"born\":\"1976-05-12\",\"teams\":[\"Real Racing Club de Santander\",\"라싱 산탄데르\"],\"individualReview\":true}]},{\"id\":\"p-6ead3c1983c4a5f04431\",\"name\":\"Ahn Jung-hwan\",\"born\":\"1976-01-27\",\"nationalities\":[\"Korea Republic\"],\"source\":\"https://www.transfermarkt.co.uk/jung-hwan-ahn/profil/spieler/3489\",\"identityEvidence\":[{\"name\":\"Ahn Jung-hwan\",\"born\":\"1976-01-27\",\"teams\":[\"Korea Republic\",\"대한민국\",\"Perugia\",\"AC Perugia\",\"AC 페루자 칼초\",\"Busan Daewoo Royals\",\"Busan IPark\"],\"individualReview\":true}]},{\"id\":\"p-955d78e8072d70dd40db\",\"name\":\"Samuel Inkoom\",\"born\":\"1989-06-01\",\"nationalities\":[\"Ghana\"],\"source\":\"https://www.transfermarkt.com/samuel-inkoom/profil/spieler/106306\",\"identityEvidence\":[{\"name\":\"Samuel Inkoom\",\"born\":\"1989-06-01\",\"teams\":[\"Ghana\",\"가나\",\"Basel\"],\"individualReview\":true}]},{\"id\":\"p-743aac7cf2d35609e9b9\",\"name\":\"Emanuel Emegha\",\"born\":\"2003-02-03\",\"nationalities\":[\"Netherlands\"],\"source\":\"https://www.transfermarkt.com/emmanuel-emegha/profil/spieler/559328\",\"identityEvidence\":[{\"name\":\"Emanuel Emegha\",\"born\":\"2003-02-03\",\"teams\":[\"RC Strasbourg Alsace\",\"스트라스부르\",\"RC Strasbourg\"],\"individualReview\":true}]},{\"id\":\"p-1846c65363ef0b39095e\",\"name\":\"Antonis Nikopolidis\",\"born\":\"1971-01-14\",\"nationalities\":[\"Greece\"],\"source\":\"https://www.transfermarkt.us/antonis-nikopolidis/profil/spieler/9843\",\"identityEvidence\":[{\"name\":\"Antonis Nikopolidis\",\"born\":\"1971-01-14\",\"teams\":[\"Olympiacos FC\",\"올림피아코스\",\"Olympiacos\",\"Olympiacos Piraeus\",\"Olympiakos\",\"Olympiakos FC\",\"Panathinaikos FC\",\"파나티나이코스\",\"Panathinaikos\",\"Panathinaikos Athens\",\"Anagennisi Arta\",\"Anagennisi Arta F.C.\",\"Panathinaikos F.C.\"],\"individualReview\":true}]},{\"id\":\"p-7659ccf9f70ae2f4baae\",\"name\":\"Anatolii Trubin\",\"born\":\"2001-08-01\",\"nationalities\":[\"Ukraine\"],\"source\":\"https://www.transfermarkt.com/anatoliy-trubin/profil/spieler/537844\",\"identityEvidence\":[{\"name\":\"Anatolii Trubin\",\"born\":\"2001-08-01\",\"teams\":[\"Sport Lisboa e Benfica\",\"벤피카\",\"SL Benfica\",\"Benfica\"],\"individualReview\":true}]},{\"id\":\"p-fff61514ae7729776a2c\",\"name\":\"Alfonso Pérez\",\"born\":\"1972-09-26\",\"nationalities\":[\"Spain\"],\"source\":\"https://www.transfermarkt.com/alfonso/profil/trainer/106032\",\"identityEvidence\":[{\"name\":\"Alfonso Pérez\",\"born\":\"1972-09-26\",\"teams\":[\"FC Barcelona\",\"바르셀로나\",\"Real Madrid B\",\"Real Madrid Castilla\",\"Real Madrid\",\"Real Madrid CF\",\"Betis\",\"Real Betis\"],\"individualReview\":true}]},{\"id\":\"p-529e61c37312c52fd1aa\",\"name\":\"Sá Pinto\",\"born\":\"1972-10-10\",\"nationalities\":[\"Portugal\"],\"source\":\"https://www.transfermarkt.co.kr/ricardo-sa-pinto/profil/spieler/13817\",\"identityEvidence\":[{\"name\":\"Sá Pinto\",\"born\":\"1972-10-10\",\"teams\":[\"Sporting Clube de Portugal\",\"스포르팅 CP\",\"Sporting CP\",\"Sporting CP Lisbon\"],\"individualReview\":true}]}]")
# FIFA association codes where applicable, ISO-3166 alpha-3 for non-FIFA territories.
NATIONS=json.loads("[[\"MKD\",\"North Macedonia\",\"북마케도니아\",\"mk\"],[\"NIR\",\"Northern Ireland\",\"북아일랜드\",\"gb-nir\"],[\"LTU\",\"Lithuania\",\"리투아니아\",\"lt\"],[\"SUR\",\"Suriname\",\"수리남\",\"sr\"],[\"JAM\",\"Jamaica\",\"자메이카\",\"jm\"],[\"MNE\",\"Montenegro\",\"몬테네그로\",\"me\"],[\"SLE\",\"Sierra Leone\",\"시에라리온\",\"sl\"],[\"GLP\",\"Guadeloupe\",\"과들루프\",\"gp\"],[\"OMA\",\"Oman\",\"오만\",\"om\"],[\"BOL\",\"Bolivia\",\"볼리비아\",\"bo\"],[\"MAD\",\"Madagascar\",\"마다가스카르\",\"mg\"],[\"GAB\",\"Gabon\",\"가봉\",\"ga\"],[\"GNB\",\"Guinea-Bissau\",\"기니비사우\",\"gw\"],[\"GAM\",\"The Gambia\",\"감비아\",\"gm\"],[\"SYR\",\"Syria\",\"시리아\",\"sy\"],[\"MTQ\",\"Martinique\",\"마르티니크\",\"mq\"],[\"BRB\",\"Barbados\",\"바베이도스\",\"bb\"],[\"ALB\",\"Albania\",\"알바니아\",\"al\"],[\"LBR\",\"Liberia\",\"라이베리아\",\"lr\"],[\"ARM\",\"Armenia\",\"아르메니아\",\"am\"],[\"COM\",\"Comoros\",\"코모로\",\"km\"],[\"VEN\",\"Venezuela\",\"베네수엘라\",\"ve\"],[\"NCL\",\"New Caledonia\",\"뉴칼레도니아\",\"nc\"],[\"MOZ\",\"Mozambique\",\"모잠비크\",\"mz\"],[\"EST\",\"Estonia\",\"에스토니아\",\"ee\"],[\"MTN\",\"Mauritania\",\"모리타니\",\"mr\"],[\"IDN\",\"Indonesia\",\"인도네시아\",\"id\"],[\"CTA\",\"Central African Republic\",\"중앙아프리카공화국\",\"cf\"],[\"LVA\",\"Latvia\",\"라트비아\",\"lv\"],[\"BLR\",\"Belarus\",\"벨라루스\",\"by\"],[\"BDI\",\"Burundi\",\"부룬디\",\"bi\"],[\"MRI\",\"Mauritius\",\"모리셔스\",\"mu\"],[\"KEN\",\"Kenya\",\"케냐\",\"ke\"],[\"DOM\",\"Dominican Republic\",\"도미니카공화국\",\"do\"],[\"GUF\",\"French Guiana\",\"프랑스령 기아나\",\"gf\"],[\"NAM\",\"Namibia\",\"나미비아\",\"na\"],[\"BAN\",\"Bangladesh\",\"방글라데시\",\"bd\"],[\"ZAM\",\"Zambia\",\"잠비아\",\"zm\"],[\"TKM\",\"Turkmenistan\",\"투르크메니스탄\",\"tm\"]]")
if sys.argv[1]=="apply":
    p=profiles(); prov=read(D/"player-nationalities.json"); m=read(D/"manager-master.json"); c=read(D/"countries.json")
    for x in INDIVIDUAL:
        v=p[x["id"]]; assert v["born"]==x["born"] and not v.get("nationalities") and x["id"] not in prov
        prov[x["id"]]={k:x[k] for k in ["born","nationalities","source","identityEvidence"]}
    write(D/"player-nationalities.json",dict(sorted(prov.items())))
    bad="https://www.lequipe.fr/fiche/sebastien-tambouret/122423"
    replacement="https://www.allfootballapp.com/fr/coach/457658"
    mid="m-club-6aa863110a89c3a9"
    m[mid]["sources"]=[replacement if x==bad else x for x in m[mid]["sources"]]
    write(D/"manager-master.json",m)
    first=A/"nationality-20261204-continuation.json"; au=read(first)
    for row in au["managerAccepted"]:
        if row["id"]==mid: row["sources"]=[replacement if x==bad else x for x in row["sources"]]
    write(first,au)
    def flag(row):
        code,name,ko,alpha=row
        try:
            source=f"https://flagcdn.com/w80/{alpha}.png"
            with urllib.request.urlopen(urllib.request.Request(source,headers={"User-Agent":"FootballArchive/1.0"}),timeout=15) as r: data=r.read()
            im=Image.open(io.BytesIO(data)); im.load(); assert im.width>0 and im.height>0
            path=pathlib.Path(f"assets/collection/flags/{alpha}.webp")
            if not path.exists(): im.convert("RGB").save(path,"WEBP",quality=90)
            return code,{"names":[name],"nameKo":ko,"flag":alpha,"image":"./"+str(path),"source":source},None
        except Exception as e: return code,None,str(e)
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool: results=list(pool.map(flag,NATIONS))
    added=[]; errors=[]
    for code,val,err in results:
        assert code not in c
        if val: c[code]=val; added.append(code)
        else: errors.append({"code":code,"error":err})
    if "Cabo Verde" not in c["CPV"]["names"]: c["CPV"]["names"].append("Cabo Verde")
    write(D/"countries.json",c)
    write(A/"nationality-20261204-continuation-pass6.json",{"status":"individual_review","accepted":INDIVIDUAL,"countryCodesAdded":added,"flagErrors":errors,"countryAliasesAdded":{"CPV":["Cabo Verde"]}})
elif sys.argv[1]=="verify":
    before=profiles(True); after=profiles(); mb=old(D/"manager-master.json"); ma=read(D/"manager-master.json")
    pb=old(D/"player-nationalities.json"); pa=read(D/"player-nationalities.json"); cb=old(D/"countries.json"); ca=read(D/"countries.json")
    assert set(before)==set(after) and set(mb)==set(ma) and len(after)==7764 and len(ma)==694
    assert all(pa[k]==v for k,v in pb.items()),"existing nationality evidence changed"
    allowed={"country","nationalities","nationalitySource"}
    def canonical(v): return ["Cape Verde" if x=="Cabo Verde" else x for x in v]
    for id_,x in before.items():
        y=after[id_]
        for k in set(x)|set(y):
            if k in allowed: continue
            if k in {"nationalTeams"}: assert canonical(x.get(k,[]))==canonical(y.get(k,[])),(id_,k)
            elif k=="birthCountry": assert canonical([x.get(k)])==canonical([y.get(k)]),(id_,k)
            else: assert x.get(k)==y.get(k),(id_,k)
        if x.get("nationalities"): assert canonical(x["nationalities"])==canonical(y["nationalities"]),(id_,x["nationalities"],y["nationalities"])
        elif y.get("nationalities"): assert id_ in pa and pa[id_].get("source") and pa[id_]["born"]==y["born"],id_
    for id_,x in mb.items():
        y=ma[id_]
        assert {k:v for k,v in x.items() if k not in {"nationalities","sources"}}=={k:v for k,v in y.items() if k not in {"nationalities","sources"}},id_
        if x.get("nationalities"): assert x["nationalities"]==y["nationalities"],id_
        assert set(x.get("sources",[]))<=set(y.get("sources",[])),id_
    for code,x in ca.items():
        assert len(code)==3 and pathlib.Path(x["image"].removeprefix("./")).is_file(),code
    labels={n for x in ca.values() for n in x["names"]}
    unknown=collections.Counter(n for x in list(after.values())+list(ma.values()) for n in x.get("nationalities",[]) if n not in labels)
    pass_files=[A/"nationality-20261204-continuation.json"]+[A/f"nationality-20261204-continuation-pass{i}.json" for i in range(2,7)]
    accepted={}; latest={}
    for file in pass_files:
        au=read(file)
        for x in au.get("accepted",[]): accepted[x["id"]]=x
        for x in au.get("held",[]): latest[x["id"]]=x
    gained={id_ for id_,x in after.items() if x.get("nationalities") and not before[id_].get("nationalities")}
    assert gained==set(accepted),(len(gained),len(accepted),list(gained-set(accepted))[:5],list(set(accepted)-gained)[:5])
    unresolved=[]
    for id_,x in after.items():
        if x.get("nationalities"): continue
        v=latest.get(id_,{"id":id_,"name":x.get("nameOriginal"),"born":x.get("born"),"teams":[],"status":"PENDING","reason":"No qualifying explicit nationality evidence"})
        unresolved.append(v)
    changes=subprocess.check_output(["git","diff","--name-only",BASE],text=True).splitlines()
    assert all(not k.startswith(".github/workflows/") or k==".github/workflows/nationality-continuation-once.yml" for k in changes)
    forbidden=["data/portraits","data/portrait","assets/portraits","assets/collection/players","assets/collection/managers","data/world-","data/seasons/"]
    assert not any(any(k.startswith(f) for f in forbidden) for k in changes),changes
    r={"status":"partial_nationality_completion" if unresolved else "complete","baselineCommit":BASE,"before":counts(before,mb),"after":counts(after,ma),"playerPriorityBefore":priority(before),"playerPriorityAfter":priority(after),"newPlayerNationalities":len(gained),"newManagerNationalities":sum(not x.get("nationalities") and bool(ma[k].get("nationalities")) for k,x in mb.items()),"existingPlayerNationalityEvidencePreserved":True,"existingManagerNationalityValuesPreserved":True,"sourcePasses":[{"file":str(f),"playerAccepted":len(read(f).get("accepted",[])),"errors":read(f).get("sourceErrors",[])} for f in pass_files],"countryRegistry":{"before":len(cb),"after":len(ca),"unmappedLabels":dict(unknown),"newCodes":sorted(set(ca)-set(cb)),"historicalAndSpecialLabelsPreserved":True},"verification":{"canonicalIdsUnchanged":True,"playerNonNationalityFieldsUnchangedExceptCountryLabelAliasNormalization":True,"managerNonNationalityFieldsUnchanged":True,"existingPortraitWorkflowsUnchanged":True,"allCountryRegistryImagesExist":True},"unresolvedPlayers":sorted(unresolved,key=lambda x:x.get("name","")),"unresolvedManagers":[{"id":k,"name":x.get("nameOriginal")} for k,x in ma.items() if not x.get("nationalities")],"limitations":["Remaining rows need further individual source verification; a failed bulk match does not establish that nationality is unknown.","Previously registered nationality values were structurally preserved, not individually reverified for accuracy or exhaustive dual citizenship.","Historical legal nationality labels remain as supplied by sources; they are not forcibly mapped to modern countries.","Football profiles may report football nationality, not complete legal citizenship."] }
    write(A/"nationality-20261204-continuation-final.json",r)
    print(json.dumps({k:v for k,v in r.items() if k not in {"unresolvedPlayers","sourcePasses"}},ensure_ascii=False))
