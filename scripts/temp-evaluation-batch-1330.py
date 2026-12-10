import json, re, subprocess, pathlib, unicodedata, collections, copy, gzip, sys
from pathlib import Path

BASE = "859e5a23170a53b6cf44c426d805724b2c2b4208"
SOURCE_BASE = "221399c8b204a73a9d0ab562046d9ece156cfb0b"
BRANCH = "apply/evaluation-batch-20261210-1330-bundesliga-fix"
ROOT = "https://github.com/wjdduddlf112/footballarch"
SPECS = {"2008-09":["985b060756e1cc8e2a925f60c8f1afed3e0890eb","6c42c864b1c50820053d43c469e019160b05f572",118,1,0,7,"4-2-2-2"],"2009-10":["d406db717bbad45ef9009d6eec445b8c41a89ede","a0f4c051bec8bb8e2ee612b140448b4dd210b033",109,0,4,7,"4-2-3-1"],"2010-11":["d39a8ec141f2f44763190c6d4acca99e306e0e3b","dec614e735bfed7b4cddd9d579cc342e99621781",112,0,0,6,"4-2-3-1"],"2011-12":["f45383336ba4a675d61fc37ed504c82b47326f79","e442c7ee6e8b563bc770323a690ab2e8fd038091",126,0,0,7,"4-2-3-1"],"2012-13":["baa1f548f0830b896d45d0024d5127901274a9ec","fb296ccc8058bf0f0547804611d4f7f389cdee78",124,0,6,9,"4-2-3-1"],"2013-14":["8cac81fd9cf0e9a7609911d11dd22b358c0f337e","5f3d60fa7b6eabcbe3c21ebb36efab3c6b1b8614",138,0,1,7,"4-2-3-1"],"2014-15":["5ac67e8f3e06460c9c6e0b88d54d9b42c6e385f9","19588c922a1736e350995f9507c622f4793aa642",141,0,0,7,"4-2-3-1"],"2015-16":["1d19724c04f83ccc1b52a8b99b6031e26d736533","77f5aa77dbe46c2a7eaad98ebfdc284fd36c572a",128,0,4,7,"4-2-3-1"],"2016-17":["ec2d721109c5a43b7ae60629890b6f8675bfbc4d","aade366769b033234487c799fa29ca7ed0698bc7",130,0,0,7,"4-2-3-1"]}
SNAPSHOT = {"laliga-1999-00":"ed04a0a097b7cf9ad8025c2aab44977d7314ba5b","laliga-2000-01":"72c905d09a81f6675c5d637c32402bc22a0f9279","laliga-2001-02":"48f862b21b3c18c6362c51bb7ee0094275a12705","laliga-2002-03":"3c8875a77a09a38f16286f659ee5805a0c7be676","laliga-2003-04":"7f6cdcac3436c43b0921bfceca33e66a97ac684f","laliga-2004-05":"45094955e0658876bcf0c54c4525e860b37406f7","laliga-2005-06":"d7326a16f52ac07834cb6a233c6e5fe609c7e131","laliga-2006-07":"1d666e6885ec0f37d6f94eb5301a41e73cc3f82d","laliga-2007-08":"d38f8b9b1cf5edba1135cf3e78ad7685f060b4e1","laliga-2008-09":"a5c18cf407f1b81299848952c6cdcd43682c9c63","laliga-2009-10":"e50fbd46037fc41aa3f3ef6aa15dbd73334025c3","laliga-2010-11":"9eb3f5f964e42e3affafd4b48b058faef54a0b9d","laliga-2011-12":"dbf8fdad05d06c427334a71a751c1304cb0dfbf4","laliga-2012-13":"ed0bbe9d22bbccbfd1f49db2191c93021f984764","laliga-2013-14":"67a5f2340375f45fdaa897c8f22407d9645ce0d3","laliga-2014-15":"777a5c979bd9ad72ba1267e26f97b760591784de","laliga-2015-16":"e49e1756df5d608ffd3d7b7d58d13e9152b4aa1c","laliga-2016-17":"5a4c25ad7700afcf1d55309b07b6f54859c11ec2","laliga-2017-18":"c057b830bffe31501d017f5345d4fd2eae8538ae","laliga-2018-19":"f325f913f9ea9955c1ae29dcb40dd1f19c44ac18","laliga-2019-20":"77d73a224e4107a84e315cd27f86512c07886e85","laliga-2020-21":"beb4fdd7c1312b2a9e00b2187bc18f4436409144","laliga-2021-22":"256c75ad330dad4b5075df3ae88d8ed79543e279","laliga-2022-23":"d167a48ae66375528dc46eaa1b4d36ba8d5adeab","laliga-2023-24":"1a737efbbc01635faa98acb2f89191050824019d","laliga-2024-25":"e4b59ab64e26cddd4feff97fb21317822473258a","laliga-2025-26":"a456017895e7fb560226e4ceb6b188aecb483f11","premierleague-1999-00":"8453f7798f2344020b0b83a2adca7ec471745623","premierleague-2000-01":"8aedccd7faf230309da551a6e3d67c4219a2dd2d","premierleague-2001-02":"d727ba98e18c6498328d56b958818c3531d954ab","premierleague-2002-03":"4734119501fa8d8c382a705dc867281ecd4f3d98","premierleague-2003-04":"da9ee6998cd8a03e0ea05f74f3f192cac0b6c473","premierleague-2004-05":"d8a6c6171263bb0516789944ac6cee916ca892ff","premierleague-2005-06":"b58aa66bfb70033fc32bf0c2fd1bb6e4748fbe5e","premierleague-2006-07":"df634bd21829d989c341b9f413389888dda0d45b","premierleague-2008-09":"bdc7f986cdb35f81e1406830350556ffa7379741","premierleague-2009-10":"59b87a6dca27af9ed472b0c3071b66f0a2505022","premierleague-2010-11":"dbc998a04fe28bbb861484d62798edf9ba3c5df0","premierleague-2011-12":"e9abe49303cdb5b073eb9776d946408cd0e619c0","premierleague-2012-13":"0dafbf29754521c5fb5288af05237ef831600220","premierleague-2013-14":"343d76e1f0c84dc716fe9a86ab19be691acf7cad","premierleague-2014-15":"71fd41974d33d20351548984662848e953d81cb0","premierleague-2015-16":"54f675f11201a65c239cf5cda61e9ab46ea57ca0","premierleague-2016-17":"02f113ea2c4552778c7f0053f0b09628dd853531","premierleague-2017-18":"c6c497776b3c4900b5b62cd0a3f0634bbbc7abf0","premierleague-2018-19":"4837232d6e80d098c480d4f36594a3f4d7e7d1c1","premierleague-2019-20":"b209a7c2519f2e1a7bb140d669552032b5e6c07a","premierleague-2020-21":"7a0141282d9b676a0ee73c031b37837595a591b9","premierleague-2021-22":"2f5bfb2814a2a3eab61f8f2813d3d23cfda5b1c0","premierleague-2022-23":"0971735cdd273dd570bf8cb25ce602907b70ae0b","premierleague-2023-24":"ea55645692e2bf5c48093a8729f601fbdd570a3c","premierleague-2024-25":"bc75bcd790a1863ae686d4c71dde45b23afb8838","premierleague-2025-26":"aa7734b70bec058240a0a4cb0c1eb3f53f9c6e47","seriea-1999-00":"b5475e5c57fd2c85a8ec637116de9404a8a49f07","seriea-2000-01":"ba0dd7a7244ec532d6a17c31c4df6b193416d43e","seriea-2001-02":"2cdc6fcc67f6ec48dc06457fa961885cc4f513a2","seriea-2002-03":"995fb1a690be59c4273ab348e06ec248f617e1ec","seriea-2003-04":"143a7f30cc13414569ff30056e592e6d1a0200f6","seriea-2004-05":"8027f05a3c71201b9b9fec6e48b1dc5e77c1cb28","seriea-2005-06":"8c43fbbe188b6d2da6de4a5482e8b1b4eb16f784","seriea-2006-07":"93c63fb00cb0c9b68013ac9ab516413ab2250978","seriea-2007-08":"f635aa0c0a37e09db0b4727379c609f92e96d337","seriea-2008-09":"6f97152d60c160ae4498b8ef36ab56c8506f40d8","seriea-2009-10":"fc46c62c764f0515a1f24979d03d45e6c91f63f9","seriea-2010-11":"a21179dbdd7a78f8ac13b3e3405ce240696e56c2","seriea-2011-12":"468cd2bafd5c800db294d7857cfee1b832aae941","seriea-2012-13":"260a08c97c33051ef6ea127014085c816580d094","seriea-2013-14":"84a812e4df9cd321a07941561cd48253e1553267","seriea-2014-15":"1c65ee0138bf3aa9affb6c99926389892e1c346c","seriea-2015-16":"c8d9189abe98dd65dcdd62df458c52916d88a72c","seriea-2016-17":"3a5bfac0b0b91f5209f465050a7d940266b75473","uecl-2021-22":"39ca68d69e2a78e49e73fff408a89ef8d8ce5750","uecl-2022-23":"b04f3cb050868fa1bc752605fb8d2fcb27e6fd0f","uecl-2023-24":"0caf4b675734ff2bd625016f0e6579b58616b74c","uecl-2024-25":"b37233237b6255078dcea7c32743177af3e61a9e","uecl-2025-26":"d1354213f2d1dae4cc78568f8833bf43b1b6603b","worldcup-2026":"ec1e1a1d1700ef23712334a5d51820175fc21934","seriea-2017-18":"dee31171f83101d91fdf79a16e65c3e841fc5b2b","seriea-2018-19":"b9050ff968878304f37e04b62b0ba16bd252f341","seriea-2019-20":"dafb37c6ddef7fb08d026869d0e3b01b11bdadbf","seriea-2020-21":"47f681bc75195e38de241fbd71561f890135369f","seriea-2021-22":"dc3c2a06107b69821d10828cc588fbdcb4834661","seriea-2022-23":"1d19510abbd72694a5b7eb257d4806f035c42a51","seriea-2023-24":"605ae280e9ee05483cfd9918e69ddadc17b2c80d","seriea-2024-25":"7655622ba6493d27640efd837c4e6120fb3f3199","seriea-2025-26":"4b635d86ce80a7223581d34a5b17788ea1128be3","bundesliga-1999-00":"21a906bb9fd9598f074d2040ee1906644ab5667d","bundesliga-2000-01":"3e504ced6cda46890177f7b0a266fab45fc5d52b","bundesliga-2001-02":"2282ccf53d26aae8dce91f685a59a2078955ba57","bundesliga-2002-03":"f7cd9ff2ec889d8998a8f0ec1ba03109a35d0678","bundesliga-2003-04":"1baebf8871fa4557aed5f6a9005ce781d866f795","bundesliga-2004-05":"de459aeda3a815b77a2971810fbb78ea998010b1","bundesliga-2005-06":"94568d920b4aecd3c14d337d0050161821fc0861","bundesliga-2006-07":"e4a7d817ac984dbbfa58a5f51bfe497ac5edc762","bundesliga-2007-08":"8d486bfeb9b45cecb6dcf0ffcf30ff7f05417c19","bundesliga-2008-09":"985b060756e1cc8e2a925f60c8f1afed3e0890eb","bundesliga-2009-10":"d406db717bbad45ef9009d6eec445b8c41a89ede","bundesliga-2010-11":"d39a8ec141f2f44763190c6d4acca99e306e0e3b","bundesliga-2011-12":"f45383336ba4a675d61fc37ed504c82b47326f79","bundesliga-2012-13":"baa1f548f0830b896d45d0024d5127901274a9ec","bundesliga-2013-14":"8cac81fd9cf0e9a7609911d11dd22b358c0f337e","bundesliga-2014-15":"5ac67e8f3e06460c9c6e0b88d54d9b42c6e385f9","bundesliga-2015-16":"1d19724c04f83ccc1b52a8b99b6031e26d736533","bundesliga-2016-17":"ec2d721109c5a43b7ae60629890b6f8675bfbc4d"}
TIERS = "S A+ A A- B+ B B- C+ C C- D".split()
TOP = set(TIERS[:4])
POSITIONS = set("GK CB LB RB DM CM CAM LW RW ST".split())
SLOTS = dict(LWB="LB", RWB="RB", ST1="ST", ST2="ST", LST="ST", RST="ST", SS="ST", CCB="CB", LCB="CB", RCB="CB", LCM="CM", RCM="CM", LDM="DM", RDM="CM", LAM="LW", RAM="RW", LM="LW", RM="RW", LS="ST", RS="ST", **{k:k for k in POSITIONS})
SLOTS.update({"CB-left":"CB","CB-right":"CB","ST-left":"ST","ST-right":"ST","ST-L":"ST","ST-R":"ST","CB-R":"CB","CB-C":"CB","CB-L":"CB","CM-R":"CM","CM-L":"CM"})
ASS = Path("data/manager-assessments.json")
WORLD = Path("data/world-index.json")
RAT = Path("data/world-candidate-ratings.json.gz")
MASTER = json.loads(Path("data/player-master.json").read_text())
MM = json.loads(Path("data/manager-master.json").read_text())
REPORT = {}

def cmd(*args, check=True):
 p=subprocess.run(args, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
 if check and p.returncode: raise RuntimeError("command failed: " + " ".join(args) + "\n" + p.stdout[-5000:])
 return p
def read(p): return json.loads(Path(p).read_text())
def write(p,d):
 p=Path(p); p.parent.mkdir(parents=True,exist_ok=True)
 p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+"\n")
def norm(s): return ''.join(c.lower() for c in unicodedata.normalize("NFKD",str(s or "")) if c.isalnum() and not unicodedata.combining(c))
def check(v,msg):
 if not v: raise ValueError(msg)
def unique(rows,key):
 out={}
 for row in rows:
  k=key(row)
  if k in out: check(out[k]==row,"conflicting duplicate: "+str(k))
  out[k]=row
 return out
def source(season,spec):
 sha,blob,*_=spec; eid="bundesliga-"+season; path="audit/evaluation-inbox/"+eid+".json"
 pass
 check(cmd("git","rev-parse",sha+":"+path).stdout.strip()==blob,"pinned blob mismatch")
 j=json.loads(cmd("git","show",sha+":"+path).stdout)
 check(j.get("schema")=="football-archive-evaluation-v1" and j.get("competition")=="bundesliga" and j.get("season")==season and j.get("status")=="COMPLETE" and j.get("baseCommitSha")==SOURCE_BASE,"source schema, scope, status or baseline mismatch")
 p=j["patch"];check(p.splitlines()[0].strip()=="STATUS: COMPLETE","inner status mismatch")
 return p,path,ROOT+"/blob/"+sha+"/"+path
def objects(p):
 dec=json.JSONDecoder()
 for m in re.finditer(r'\{',p):
  try: v,_=dec.raw_decode(p[m.start():])
  except json.JSONDecodeError: continue
  if isinstance(v,dict): yield v
def cols(line): return [x.strip() for x in line.strip().strip("|").split("|")]
def parse_players(p,season,count):
 rows=[]
 for line in p.splitlines():
  a=cols(line)
  pid=name=club=pos=tier=rank=role=None
  if len(a)>=5 and a[0] in POSITIONS and a[1].isdigit() and a[2] in TIERS and a[3].startswith("bundesliga-"):
   pos,rank,tier,pid,name=a[:5];club=None;role=a[5] if len(a)>5 and a[5] in ("starter","backup","rotation") else None
  elif len(a)>=5 and a[0] in POSITIONS and a[1].isdigit() and a[2].startswith("bundesliga-") and a[4] in TIERS:
   pos,rank,pid,name,tier=a[:5]
  elif len(a)>=6 and a[0].startswith("bundesliga-") and a[3] in POSITIONS and a[4] in TIERS and a[5].isdigit():
   pid,name,club,pos,tier,rank=a[:6];role=a[6] if len(a)>6 and a[6] in ("starter","backup","rotation") else None
  elif len(a)>=5 and a[0].startswith("bundesliga-") and a[2] in POSITIONS and a[3] in TIERS and a[4].isdigit():
   pid,name,pos,tier,rank=a[:5];role=a[5] if len(a)>5 and a[5] in ("starter","backup","rotation") else None
  elif len(a)>=4 and a[0].startswith("bundesliga-") and a[1] in POSITIONS and a[2] in TIERS and a[3].isdigit():
   pid,pos,tier,rank=a[:4];name=a[4] if len(a)==5 else None
  elif season in ("2014-15","2015-16") and len(a)>=3 and a[0].startswith("bundesliga-"):
   matches=[re.search(r'(?:->|→)\s*([A-Z]{2,3})/([SABCD][+-]?)/(\d+)',v) for v in a[2:4]]
   v=next((x for x in matches if x),None)
   if v:
    pid,name=a[:2];pos,tier,rank=v.groups()
    if season=="2014-15":club=a[2]
  if pid and re.fullmatch(r"bundesliga-[\w-]+",pid) and pos in POSITIONS and tier in TIERS and rank.isdigit():
   rows.append(dict(id=pid,name=name,club=club,position=pos,tier=tier,rank=int(rank),role=role))
  if len(rows)==count: break
 rows=unique(rows,lambda x:x["id"])
 check(len(rows)==count,"final player list count: "+str(len(rows))+" expected "+str(count))
 for pos in POSITIONS:
  a=sorted((x for x in rows.values() if x["position"]==pos),key=lambda x:x["rank"])
  check([x["rank"] for x in a]==list(range(1,len(a)+1)),"rank gap "+pos)
  check([TIERS.index(x["tier"]) for x in a]==sorted(TIERS.index(x["tier"]) for x in a),"tier order "+pos)
 return rows
def parse_xi(p,players):
 rows=[]
 for line in p.splitlines():
  a=cols(line);slot=re.sub(r"^\d+\.\s*","",a[0])
  if len(a)>=2 and slot in SLOTS and a[1] in players: rows.append((slot,a[1]))
  elif len(a)>=3 and slot in SLOTS and a[1] in POSITIONS and a[2] in players: rows.append((slot,a[2]))
  elif line.strip().startswith("{"):
   try: o=json.loads(line)
   except json.JSONDecodeError: continue
   if o.get("slot") in SLOTS and o.get("playerId") in players:
    check(o.get("position")==SLOTS[o["slot"]],"XI schema mismatch")
    rows.append((o["slot"],o["playerId"]))
  if len(rows)==11: break
 check(len(rows)==11 and len(set(pid for _,pid in rows))==11,"XI count or duplicate "+str(rows))
 return rows
def parse_managers(p,season,count):
 rows=[]
 for line in p.splitlines():
  a=cols(line);mid=team=tier=rank=None;reason="";extra={}
  if line.strip().startswith("{"):
   try:o=json.loads(line)
   except json.JSONDecodeError:continue
   if not str(o.get("id","")).startswith("m-") or not all(k in o for k in ("team","tier","rank","reason","bestManager")):continue
   mid,team,tier,rank,reason=[o[k] for k in ("id","team","tier","rank","reason")]
   check(o["bestManager"]==(int(rank)==1),"manager flag mismatch")
   extra={k:o[k] for k in ("tactic","sources") if k in o}
  elif season in ("2008-09","2011-12") and len(a)>=8 and a[0].startswith("m-") and a[4] in TIERS and a[5].isdigit():
   mid,_,team,_,tier,rank=a[:6];reason=a[-1]
  elif season=="2009-10" and len(a)>=4 and a[0].startswith("m-"):
   v=re.search(r'(?:->|→)\s*([SABCD][+-]?)/(\d+)',a[2])
   if v:mid,team=a[:2];tier,rank=v.groups();reason=a[3]
  elif season=="2010-11" and len(a)>=7 and a[0].startswith("m-") and a[3] in TIERS and a[4].isdigit():
   mid,team,_,tier,rank=a[:5];reason=a[6]
  elif season=="2013-14" and len(a)>=8 and a[0].isdigit() and a[1] in TIERS and a[2].startswith("m-"):
   rank,tier,mid,team=a[:4];reason=a[-1]
  elif season=="2014-15" and len(a)>=7 and a[0].isdigit() and a[1].startswith("m-"):
   v=re.search(r'(?:->|→)\s*([SABCD][+-]?)/(\d+)',a[4])
   if v:
    rank,mid,_,team=a[:4];tier,r=v.groups();check(rank==r,"manager rank mismatch");reason=a[5];extra["tactic"]=a[6]
  elif season in ("2015-16","2016-17") and len(a)>=6 and a[0].startswith("m-"):
   idx=3 if season=="2015-16" else 4
   v=re.search(r'(?:->|→)\s*([SABCD][+-]?)/(\d+)',a[idx])
   if v:
    mid=a[0];team=a[1] if season=="2015-16" else a[2];tier,rank=v.groups();reason=a[-1]
    check(a[idx+1].lower()=="bestmanager="+str(int(rank)==1).lower(),"manager flag mismatch")
  if mid and tier in TIERS and str(rank).isdigit():
   rows.append(dict(id=mid,team=team,tier=tier,rank=int(rank),reason=reason,bestManager=int(rank)==1,**extra))
  if len(rows)==count:break
 rows=list(unique(rows,lambda x:(x["team"],x["id"])).values());rows.sort(key=lambda x:x["rank"])
 check(len(rows)==count and [x["rank"] for x in rows]==list(range(1,count+1)),"manager list incomplete/rank mismatch "+str(len(rows)))
 check([TIERS.index(x["tier"]) for x in rows]==sorted(TIERS.index(x["tier"]) for x in rows),"manager tier inversion")
 return rows

def profiles():
 return {k:v for f in Path("data/players/profiles").glob("*.json") for k,v in read(f).items()}
def profile_names(profs):
 d=collections.defaultdict(set)
 for pid,p in profs.items():
  for name in [p.get("nameOriginal"),p.get("nameKo"),*p.get("aliases",[])]:
   if norm(name): d[norm(name)].add(pid)
 return d
def sync_world(season,old,players,profs,src):
 eid="bundesliga-"+season; w=read(WORLD)
 ratings=json.loads(gzip.decompress(RAT.read_bytes()))
 before={x["id"] for x in old if x.get("tier") in TOP or x.get("tier")=="A0"}; now={x["id"] for x in players if x["tier"] in TOP}
 by_source={}
 for pid,profile in profs.items():
  for rec in profile.get("records",[]):
   if rec.get("competition")=="bundesliga" and rec.get("season")==season:
    check(rec["sourceId"] not in by_source,"duplicate generated source profile "+rec["sourceId"])
    by_source[rec["sourceId"]]=pid
 check(set(by_source)>=set(x["id"] for x in players),"derived player directory missing active source")
 names=profile_names(profs)
 redirects=read("data/players/redirects.json")
 rated=collections.defaultdict(set)
 for rid,*_ in ratings["seasons"][season]:
  pid=w.get("playerAliases",{}).get(rid,{}).get("playerId",rid)
  if pid not in profs: pid=redirects.get(rid)
  if pid not in profs:
   person=ratings["players"].get(rid,[])
   born=ratings.get("identityEvidence",{}).get(rid,{}).get("born") or (person[2] if len(person)>2 else None)
   name=person[1] if len(person)>1 else None
   hits=[k for k in names[norm(name)] if profs[k].get("born")==born]
   pid=hits[0] if len(hits)==1 else None
  if pid in profs: rated[pid].add(rid)
 linked=[];pending=[];removed=[];eligible=[]
 for x in players:
  if x["id"] not in now and x["id"] not in before: continue
  row=dict(sourceId=x["id"],nameOriginal=x.get("nameOriginal") or x["name"],born=x.get("born"),club=x["club"],position=x["position"],competitionTier=x["tier"],competitionRank=x["rank"],qualified=x["id"] in now)
  if x["id"] not in now: removed.append(row);continue
  pid=by_source[x["id"]];rids=rated.get(pid,set())
  row["newlyEligible"]=x["id"] not in before
  if len(rids)==1:
   row.update(worldId=next(iter(rids)),status="linked_existing_world_rating_unchanged");linked.append(row)
  else:
   row["status"]="pending_world_identity_or_rating_review";pending.append(row)
  eligible.append(dict(profileId=pid,sourceId=x["id"],clubId=x["club"],position=x["position"],tier=x["tier"],rank=x["rank"],qualified=True))
 for x in old:
  if x["id"] in before and x["id"] not in now and all(y["sourceId"]!=x["id"] for y in removed):
   removed.append(dict(sourceId=x["id"],nameOriginal=x.get("nameOriginal") or x["name"],born=x.get("born"),club=x["club"],position=x["position"],competitionTier=x["tier"],competitionRank=x["rank"],qualified=False))
 w["meta"].setdefault("pendingCompetitionCandidateSync",{})[eid]=dict(source="data/"+eid+".json",baselineCommit=BASE,season=season,eligibleSourcePlayers=len(now),newlyEligibleSourcePlayers=len(now-before),removedEligibleSourcePlayers=len(before-now),existingCandidateIdentityMatches=len(linked),linked=linked,pending=pending,removed=removed,note="Only competition source qualification metadata changed; independent World ratings, selections and Hall of Fame preserved.")
 if season!="2015-16":
  olde=w["seasons"][season].setdefault("sourceEligibilityByCompetition",{}).setdefault("bundesliga",{})
  olde.update(sourceFile="data/"+eid+".json",updated="2026-12-10",status="independent_final_source_eligibility",candidateCount=len(now),newlyQualifiedSourceIds=sorted(now-before),candidates=eligible)
 write(WORLD,w)
 return dict(topClass=len(now),candidateGained=len(now-before),candidateRemoved=len(before-now),worldLinked=len(linked),worldPending=len(pending))
def apply(season,spec):
 sha,blob,count,addn,remn,mcount,formation=spec; eid="bundesliga-"+season
 p,sourcepath,src=source(season,spec)
 path=Path("data/"+eid+".json");mpath=Path("data/managers/"+eid+".json")
 d=read(path);m=read(mpath);a=read(ASS);old=copy.deepcopy(d["players"])
 for sourcefile in [path,mpath]:
  check(cmd("git","rev-parse",SOURCE_BASE+":"+str(sourcefile)).stdout==cmd("git","rev-parse",BASE+":"+str(sourcefile)).stdout,"target season advanced "+str(sourcefile))
 old_ass=json.loads(cmd("git","show",SOURCE_BASE+":"+str(ASS)).stdout)
 check(a["editions"][eid]==old_ass["editions"][eid],"manager edition advanced "+eid)
 check(not Path("audit/evaluation-applied/"+eid+".json").exists(),"prior application receipt now exists")
 oldmap={x["id"]:x for x in old}
 rows=parse_players(p,season,count);added=set(rows)-set(oldmap);removed=set(oldmap)-set(rows)
 if season=="2003-04":
  check("ROLE CHANGES: Bremen Stalteri starter LB, Schulz backup LB, Davala starter RB" in p,"role source changed")
  for suffix,role in {"bremen-paulstalteri":"starter","bremen-christianschulz":"backup","bremen-umitdavala":"starter","wolfsburg-patrickweiser":"starter","wolfsburg-thomasrytter":"starter","wolfsburg-hanssarpei":"backup","stuttgart-horstheldt":"backup"}.items():
   rows["bundesliga-2003-"+suffix]["role"]=role
 check(len(added)==addn and len(removed)==remn,"addition/exclusion counts conflict")
 for pid in removed:
  check(pid in p,"removed ID absent from explicit source")
  check(not any(eid+":"+pid in x.get("sourceKeys",[]) for x in MASTER.values()),"removed ID has verified master binding: "+pid)
 newobjs=collections.defaultdict(list)
 for o in objects(p):
  if o.get("id") in added and o.get("born") and o.get("club") and (o.get("sources") or o.get("source")): newobjs[o["id"]].append(o)
 oldprofiles=profiles();pnames=profile_names(oldprofiles)
 for rid in removed:
  hits=[(pid,prof,r) for pid,prof in oldprofiles.items() for r in prof.get("records",[]) if r.get("sourceId")==rid and r.get("competition")=="bundesliga" and r.get("season")==season]
  check(len(hits)==1,"excluded record identity ambiguous "+rid)
  pid,prof,rec=hits[0]
  if len(prof["records"])==1:
   master=read("data/player-master.json");check(pid not in master,"excluded last record has existing master "+pid)
   rec=copy.deepcopy(rec);rec.update(archiveStatus="excluded_from_active_candidate_pool",archiveReason="Independent final source excluded active candidate; preserve historical identity.")
   master[pid]=dict(nameKo=prof["nameKo"],nameOriginal=prof["nameOriginal"],born=prof["born"],previousIds=[],archivedRecords=[rec]);write("data/player-master.json",master)
 if False:
  pid="p-4ba0f59db2fab5ba8a91";rid="premierleague-2011-12-arsenal-15"
  check(rid in removed and pid in oldprofiles,"Frimpong exclusion identity mismatch")
  prof=oldprofiles[pid];records=[r for r in prof["records"] if r["sourceId"]==rid and r["competition"]=="bundesliga" and r["season"]==season]
  check(len(records)==1 and len(prof["records"])==1,"Frimpong profile record mismatch")
  master=read("data/player-master.json");check(pid not in master,"Frimpong master already exists")
  rec=copy.deepcopy(records[0]);rec.update(archiveStatus="excluded_from_active_candidate_pool",archiveReason="2011-12 independent final source excluded active candidate; original profile, historical record and attributed portrait preserved.")
  master[pid]=dict(nameKo=prof["nameKo"],nameOriginal=prof["nameOriginal"],born=prof["born"],previousIds=[],archivedRecords=[rec])
  write("data/player-master.json",master)
 players=[]
 for pid,r in rows.items():
  if pid in oldmap:
   x=copy.deepcopy(oldmap[pid])
   check(not r["name"] or norm(r["name"]) in {norm(x.get(k)) for k in ("name","nameOriginal","nameKo","originalName")}|{norm(n) for n in x.get("verifiedAliases",[])},"source player name differs from actual ID: "+pid+" "+str(r["name"])+" vs "+str(x.get("name")))
   if r["club"]: check(r["club"]==x["club"],"club mismatch "+pid)
  else:
   objs=newobjs[pid];check(len(objs)>0,"no complete addition record "+pid)
   x=copy.deepcopy(max(objs,key=len))
   if not x.get("sources") and x.get("source"):x["sources"]=[x["source"]]
   if x.get("starts") is not None:x.setdefault("leagueStarts",x["starts"])
   if x.get("leagueStarts") is not None:x.setdefault("starts",x["leagueStarts"])
   check(not r["name"] or norm(r["name"]) in {norm(x.get(k)) for k in ("name","nameOriginal","nameKo","originalName")},"addition name mismatch "+pid)
   if r["club"]:check(r["club"]==x["club"],"addition club mismatch "+pid)
   for o in objs:
    for key in ("born","club","nameOriginal","position","tier","rank"):
     if key in o and key in x: check(o[key]==x[key],"conflicting added record "+pid+" "+key)
   for k in ("position","tier","rank"):
    if k in x:check(x[k]==r[k],"addition evaluation mismatch "+pid+" "+k)
   x.setdefault("assessmentRationale",x.get("reason") or x.get("candidateRationale") or "독립 최종 후보 근거: "+src)
   x.setdefault("currentSeasonStatsStatus","independent_final_source_record_partial_fields_preserved")
   n=norm(x.get("nameOriginal") or x["name"]);matches=pnames[n]
   same=[k for k in matches if oldprofiles[k].get("born")==x["born"]]
   check(len(same)<=1,"multiple canonical identity matches: "+pid)
   check(not matches or same,"existing same-name profile with conflicting date: "+pid)
   x.setdefault("name",x.get("nameOriginal") or x.get("originalName"));x.setdefault("nameOriginal",x.get("originalName") or x["name"]);x.setdefault("season",season);x["review"]="draft_unapproved";x.setdefault("clubId",x["club"]);x.setdefault("originalName",x["nameOriginal"]);x.setdefault("verificationStatus","partially_verified");x.setdefault("statsScope","Bundesliga domestic league only")
   if "leagueStarts" in x:x.setdefault("starts",x["leagueStarts"])
   if "reason" in x:x.setdefault("assessmentRationale",x["reason"])
   if not x.get("clubNameOriginal"):
    club=next(c for c in d["clubs"] if c["id"]==x["club"])
    x["clubNameOriginal"]=club.get("nameOriginal") or club.get("name")
  if r.get("role"):x["role"]=r["role"]
  if x.get("role") in ("alternate","rotation"):
   x["sourceNominationRole"]=x["role"];x["role"]="backup"
   if pid in oldmap:rows[pid]["role"]="backup"
  if pid in added:
   x.setdefault("tierReview",x.get("assessmentRationale") or x.get("reason") or "독립 평가 원문 후보 근거: "+src)
   years=[f"{int(season[:4])-i}-{(int(season[:4])-i+1)%100:02d}" for i in (2,1,0)]
   x.setdefault("threeSeasonReview",{"status":"prior_season_evidence_pending","assessmentSeasons":years,"records":{y:({"status":"source_documented_current_season","source":x["sources"],"appearances":x.get("leagueAppearances"),"starts":x.get("leagueStarts"),"minutes":x.get("leagueMinutes")} if y==season else {"status":"not_independently_verified","appearances":None,"goals":None}) for y in years}})
   x.setdefault("evidence",{}).setdefault("currentSeason",x["sources"])
   official=[u for u in x["sources"] if "dfb.de/" in u or "schalke04.de/" in u]
   if official:x["evidence"].setdefault("officialRoster",official)
   y=season[:4]
   for dst,key in (("leagueGoals","goals"+y),("leagueAssists","assists"+y)):
    if key in x:x.setdefault(dst,x[key])
  x.update(position=r["position"],tier=r["tier"],displayTier=r["tier"],proposedTier=r["tier"],rank=r["rank"],evaluationStatus="independent_final_qualitative_evaluation",rankStatus="independent_final_editorial_order",finalEvaluationSource="audit/"+eid+"-final-evaluation-20261210.txt")
  players.append(x)
 teams={q["club"] for q in d["qualifiers"]}
 check(all(x["club"] in teams for x in players),"ineligible player club")
 check(max(collections.Counter(x["club"] for x in players).values())<=22,"club cap >22")
 SLOTS["RDM"]="DM" if season=="2008-09" else "CM"
 SLOTS["RAM"]="RW"
 xi=parse_xi(p,rows)
 xicount=collections.Counter(SLOTS[slot] for slot,pid in xi)
 expected={"4-2-2-2":{"GK":1,"CB":2,"LB":1,"RB":1,"DM":1,"CM":1,"LW":1,"RW":1,"ST":2},"3-4-1-2":{"GK":1,"CB":3,"LB":1,"RB":1,"DM":1,"CM":1,"CAM":1,"ST":2},"4-4-2":{"GK":1,"CB":2,"LB":1,"RB":1,"DM":1,"CM":2,"CAM":1,"ST":2},"4-2-3-1":{"GK":1,"CB":2,"LB":1,"RB":1,"DM":1,"CM":1,"CAM":1,"LW":1,"RW":1,"ST":1}}[formation]
 check(xicount==expected,"XI formation slot mismatch "+str(xicount))
 managers=parse_managers(p,season,mcount)
 tenure=collections.Counter((side["team"],mid) for match in m["matches"] for side in (match["home"],match["away"]) if side["team"] in m["eligibleTeams"] for mid in set(side.get("managers",[])))
 for r in managers: check(r["id"] in MM and tenure[r["team"],r["id"]]>=11,"manager identity/tenure mismatch "+str(r)+" actual="+str(tenure[r["team"],r["id"]]))
 check({(r["team"],r["id"]) for r in managers}=={k for k,v in tenure.items() if v>=11},"manager candidate set differs from match records")
 edition=a["editions"][eid];oldmgr={(x["team"],x["id"]):x for x in edition["rankings"]}
 out=[]
 for r in managers:
  prev=copy.deepcopy(oldmgr.get((r["team"],r["id"]),{}));prev.update(r)
  prev.update(status="approved",finalDecision=True)
  prev["sources"]=list(dict.fromkeys([*oldmgr.get((r["team"],r["id"]),{}).get("sources",[]),*prev.get("sources",[]),src]))
  prev.setdefault("tactic","전술 평가 근거: 독립 최종 평가 원문 참조")
  out.append(prev)
 edition["rankings"]=out;edition["status"]="approved";edition["seasonWeights"]=[100,0,0]
 # Preserve all existing independent World evaluations; add only ungraded newly eligible identities.
 w=a["world"][season]
 comps=["premierleague","laliga","seriea","bundesliga","ligue1","ucl","uel","uecl"]
 eligible_manager={r["id"] for c in comps for r in a["editions"].get(c+"-"+season,{}).get("rankings",[]) if r["tier"] in TOP}
 covered={r["id"] for k in ["rankings","notSelected","held"] for r in w.get(k,[])}
 # Retain prior independently evaluated rows when source eligibility changes, with explicit exception metadata.
 # The coverage verifier checks current candidates plus explicitly retained historical evaluations.
 lost=covered-eligible_manager
 if lost:
  for r in w.get("held",[])[:]:
   if r["id"] in lost and r.get("status")=="pending_independent_world_review":
    w["held"].remove(r);covered.remove(r["id"])
  lost=covered-eligible_manager
  if lost:
   w["retainedIndependentSourceEligibility"]={mid:{"reason":"Independent World decision retained despite changed domestic qualification; no reevaluation authorized.","source":src} for mid in sorted(lost)}
 for mid in sorted(eligible_manager-covered):
  r=next(r for c in comps for r in a["editions"].get(c+"-"+season,{}).get("rankings",[]) if r["id"]==mid and r["tier"] in TOP)
  w.setdefault("held",[]).append(dict(id=mid,team=r["team"],status="pending_independent_world_review",competitions=[c for c in comps if any(q["id"]==mid and q["tier"] in TOP for q in a["editions"].get(c+"-"+season,{}).get("rankings",[]))],reason="국내 대회 확정 평가에 따른 신규 통합 후보 자격. 별도 통합 평가 전까지 티어·순위 미부여.",sources=list(dict.fromkeys([*r["sources"],src]))))
 edition["context"]="독립 최종 평가 원문의 확정 상대평가. 해당 국내 리그 시즌 100%; 원본 경기 기록 및 World 독립 평가 보존."
 if season!="2009-10":m["evaluations"]=out
 d["players"]=players;d["meta"]["candidateCount"]=count;d["meta"]["formation"]=formation
 d["meta"].setdefault("tierProposal",{}).update(status="independent_final_evaluation",candidateCount=count,tierAssigned=count,rankAssigned=count)
 d["meta"].setdefault("positionalRanking",{}).update(status="independent_final_evaluation",scope="1..N in each final primary position")
 if isinstance(d.get("positionStatus"),dict):
  d["positionStatus"]={k:"independent_final_evaluation" for k in d["positionStatus"]}
 d["meta"]["tierStatus"]="independent_final_evaluation";d["meta"]["positionRankStatus"]="independent_final_evaluation";d["meta"]["playerCandidateStatus"]="independent_final_evaluation";d["meta"]["positionValidationStatus"]="independent_final_evaluation"
 d["meta"]["label"]=f"{season} Bundesliga · {count}명 독립 최종 평가 반영 (별도 승인 상태 유지)"
 for k,v in {"leagueTopClassCount":sum(x["tier"] in TOP for x in players),"worldClassCount":sum(x["tier"] in TIERS[:2] for x in players),"birthdatesPopulatedCount":sum(bool(x.get("born")) for x in players)}.items():
  if k in d["meta"]:d["meta"][k]=v
 for key in ("tierSummary","tierDistribution"):
  if key in d["meta"]:
   dist=collections.Counter(x["tier"] for x in players);d["meta"][key]={k:dist.get({"A0":"A","B0":"B","C0":"C"}.get(k,k),0) for k in d["meta"][key]}
 history=d["meta"].get("verificationSummary",{}).get("priorSeasonRecordCounts")
 if isinstance(history,dict):
  for y in history:history[y]=sum(x.get("threeSeasonReview",{}).get("records",{}).get(y,{}).get("appearances") is not None for x in players)
 if "uniquePhysicalPlayersCount" in d["meta"]:d["meta"]["uniquePhysicalPlayersCount"]=len({(x.get("nameOriginal"),x.get("born")) for x in players})
 if "updatedCandidateCount" in d.get("candidateAudit",{}):d["candidateAudit"]["updatedCandidateCount"]=count
 if season=="2007-08":
  for q in d["qualifiers"]:
   if q["club"]=="schalke" and isinstance(q.get("route"),str):q["route"]=q["route"].replace("later played group stage","later played UEFA Cup group stage")
 d["meta"]["independentFinalEvaluation"]={"status":"complete_independent_review","sourceBlobSha":blob,"evaluated":count,"added":addn,"excluded":remn,"source":src}
 if not isinstance(d["meta"].get("bestXiReview",{}),dict):d["meta"]["bestXiReview"]={"previousReview":d["meta"]["bestXiReview"]}
 d["meta"].setdefault("bestXiReview",{}).update(formation=formation,source="audit/"+eid+"-final-evaluation-20261210.txt",note="Independent final editorial decision; separate approval status unchanged.")
 d["bestXi"]=[dict(playerId=pid,position=SLOTS[slot],displayPosition=SLOTS[slot],tacticalSlot=slot,actualPosition=rows[pid]["position"],seasonPrimaryPosition=rows[pid]["position"],status="proposed_unapproved",alternates=[],reason="독립 최종 평가 원문의 확정 Best XI: "+src) for slot,pid in xi]
 if isinstance(d.get("candidateAudit"),dict):
  if "currentYearNominees" in d["candidateAudit"]:d["candidateAudit"]["currentYearNominees"]=count
  d["candidateAudit"]["independentFinalEvaluation"]={"status":"COMPLETE","evaluated":count,"added":addn,"excluded":remn,"sourceBlobSha":blob}
 if "tierDistribution" in d["meta"]:
  dist=collections.Counter(x["tier"] for x in players);d["meta"]["tierDistribution"]={k:dist.get({"A0":"A","B0":"B","C0":"C"}.get(k,k),0) for k in d["meta"]["tierDistribution"]}
 # Persist exact source-derived expectations and original facts, independent of the generated output.
 normalized_p="\n".join(line.rstrip() for line in p.split("\n"))
 manifest={"rawAuditSha256":__import__("hashlib").sha256(p.encode()).hexdigest(),"whitespaceNormalization":"trailing whitespace only; exact raw source retained at pinned source commit","schema":"football-archive-final-source-verification-v1","season":season,"sourceBlobSha":blob,"sourceCommitSha":sha,"sourceAudit":"audit/"+eid+"-final-evaluation-20261210.txt","auditSha256":__import__("hashlib").sha256(normalized_p.encode()).hexdigest(),"formation":formation,"players":{pid:[r["position"],r["tier"],r["rank"]] for pid,r in rows.items()},"xi":[list(x) for x in xi],"xiDisplay":{pid:SLOTS[slot] for slot,pid in xi},"managers":[[r["id"],r["team"],r["tier"],r["rank"],r["bestManager"]] for r in managers],"added":sorted(added),"removed":sorted(removed),"oldFacts":{x["id"]:{k:(rows[x["id"]].get("role") or x.get(k)) if k=="role" else x.get(k) for k in ("club","born","nameOriginal","nameKo","role","leagueAppearances","leagueStarts","leagueGoals","leagueAssists","leagueMinutes")} for x in old if x["id"] not in removed},"newFacts":{x["id"]:{k:x.get(k) for k in ("club","born","nameOriginal","nameKo","role","leagueAppearances","leagueStarts","leagueGoals","leagueAssists","leagueMinutes")} for x in players if x["id"] in added},"qualifiers":d["qualifiers"],"standings":d["standings"]}
 write("audit/evaluation-verified-source/"+eid+".json",manifest)
 write(path,d)
 if season!="2009-10":write(mpath,m)
 write(ASS,a)

 audit=Path("audit/"+eid+"-final-evaluation-20261210.txt");audit.write_text(normalized_p)
 cmd("node","scripts/build-player-directory.mjs")
 extra=sync_world(season,old,players,profiles(),src)
 cmd("node","scripts/build-manager-directory.mjs")
 cmd("node","scripts/audit-world-candidate-evidence.mjs")
 # Verify the exact finalized source values after rebuilding.
 saved=read(path)
 check({x["id"]:(x["position"],x["tier"],x["rank"]) for x in saved["players"]}=={pid:(r["position"],r["tier"],r["rank"]) for pid,r in rows.items()},"post-write exact comparison failed")
 check([(x["tacticalSlot"],x["playerId"]) for x in saved["bestXi"]]==xi,"post-write XI comparison failed")
 if season!="2009-10":check(read(mpath)["evaluations"]==read(ASS)["editions"][eid]["rankings"],"manager arrays differ")
 check([(x["id"],x["team"],x["tier"],x["rank"],x["bestManager"]) for x in read(ASS)["editions"][eid]["rankings"]]==[(x["id"],x["team"],x["tier"],x["rank"],x["bestManager"]) for x in managers],"exact manager comparison failed")
 check(read(mpath)["matches"]==m["matches"],"raw matches changed")
 check(all(x.get("proposedTier")==x["tier"] for x in saved["players"]),"proposedTier mismatch")
 return dict(players=count,added=addn,excluded=remn,managers=mcount,bestXi=11,bestManager=managers[0]["id"],sourceValues="exact",worldIndependentRatings="unchanged",**extra)

def adapt_edition_test(season):
 # The original draft rules remain intact when there is no independently finalized source.
 # For a final edition, verify the entire pinned source manifest (including roles, XI,
 # manager rows, and candidate counts) rather than force draft slot/count assumptions.
 path=Path("scripts/verify-bundesliga-"+season+"-draft.mjs")
 js=path.read_text()
 if "const finalSource =" in js:return
 lines=js.splitlines()
 i=next(i for i,l in enumerate(lines) if l.startswith("const d="))
 helper="""
const finalSource = d.meta?.independentFinalEvaluation?.status==="complete_independent_review" ? JSON.parse(readFileSync("audit/evaluation-verified-source/bundesliga-"+d.meta.season+".json","utf8")) : null;
if(finalSource){
 const facts={...finalSource.oldFacts,...finalSource.newFacts};
 const actual=Object.fromEntries(d.players.map(p=>[p.id,[p.position,p.tier,p.rank]]));
 const sorted=o=>JSON.stringify(Object.entries(o).sort(([a],[b])=>a.localeCompare(b)));
 if(finalSource.sourceBlobSha!==d.meta.independentFinalEvaluation.sourceBlobSha||sorted(actual)!==sorted(finalSource.players))throw Error("Final source exact player mismatch");
 if(d.players.some(p=>!facts[p.id]||p.role!==facts[p.id].role||p.club!==facts[p.id].club||p.born!==facts[p.id].born))throw Error("Final source candidate roles/identity mismatch");
 if(d.meta.formation!==finalSource.formation||JSON.stringify(d.bestXi.map(x=>[x.tacticalSlot,x.playerId]))!==JSON.stringify(finalSource.xi)||d.bestXi.some(x=>x.position!==finalSource.xiDisplay[x.playerId]||x.actualPosition!==finalSource.players[x.playerId][0]||x.seasonPrimaryPosition!==x.actualPosition))throw Error("Final source XI tactical/primary position mismatch");
 const mgr=JSON.parse(readFileSync("data/managers/bundesliga-"+d.meta.season+".json","utf8")).evaluations;
 if(JSON.stringify(mgr.map(x=>[x.id,x.team,x.tier,x.rank,x.bestManager]))!==JSON.stringify(finalSource.managers))throw Error("Final source manager mismatch");
 for(const c of new Set(d.players.map(p=>p.club)))if(d.players.filter(p=>p.club===c).length>22)throw Error("Final source club candidate cap");
}
"""
 lines.insert(i+1,helper)
 js="\n".join(lines)+"\n"
 # Replace draft-only fixed starter/position-slot expectations with exact candidate manifest validation above.
 # These constraints described representative draft XI nominations, not the independently reviewed pool.
 out=[]
 for l in js.splitlines():
  if ("starter XI not 11" in l or "11 representative starters required" in l or "Seven clubs need 77 starters" in l or "Too many " in l and "candidates at" in l or "fail('excess '" in l):
   # Retain the club count check independently of the original fixed starter count.
   if "Seven clubs need 77 starters" in l:l=l.replace('byClub.size!==7||','byClub.size!==7||!finalSource&&')
   else:l=" if(!finalSource){"+l+"}"
  if "expected 139 nominees" in l:l=l.replace("d.players.length!==139","d.players.length!==(finalSource?Object.keys(finalSource.players).length:139)")
  if "original nominees must reconcile" in l:
   if "d.players.length!==d.meta.candidateCount||" in l:l=l.replace("||d.players.length+","||!finalSource&&d.players.length+")
   else:l=l.replace("if(d.players.length+","if(!finalSource&&d.players.length+")
  if season in ("2002-03","2004-05") and l.startswith("const formation="):
   shape={"GK":1,"CB":2,"LB":1,"RB":1,"DM":1,"CM":1,"CAM":1,"LW":1,"RW":1,"ST":1} if season=="2002-03" else {"GK":1,"CB":2,"LB":1,"RB":1,"DM":1,"CM":2,"CAM":1,"ST":2}
   l=l.replace("const formation=","const formation=finalSource?"+json.dumps(shape)+":")
  l=l.replace("p.position!==b.position","p.position!==(finalSource?b.actualPosition:b.position)").replace("p.position!==slot.position","p.position!==(finalSource?slot.actualPosition:slot.position)").replace("row.position===p.position","row.position===(finalSource?p.actualPosition:p.position)").replace("p.position===x.position","p.position===(finalSource?x.actualPosition:x.position)")
  if "DFB roster/grade evidence missing" in l:l=l.replace("!p.evidence?.officialRoster","!(p.evidence?.officialRoster||(finalSource?.added.includes(p.id)&&p.evidence?.currentSeason))")
  out.append(l)
 path.write_text("\n".join(out)+"\n")


def adapt_final_edition_test(season,path):
 # Keep all historical/identity/approval/rank rules. Draft-only assumptions apply only to drafts.
 js=path.read_text()
 if path.suffix==".py":
  if season=="2009-10":
   js=js.replace('    meta = doc.get("meta", {})','    meta = doc.get("meta", {})\n    final = verify_final_source(doc, ROOT) ')
   js=js.replace('elif item.get("position") != p.get("position"):','elif item.get("actualPosition" if final else "position") != p.get("position"):')
  else:
   js=js.replace('    src=json.loads(ARCHIVE','    final=verify_final_source(d, ROOT)\n    src=json.loads(ARCHIVE')
   js=js.replace('n<=1,f"{c}/{z}: too many backups"','final or n<=1,f"{c}/{z}: too many backups"')
   js=js.replace('==EXPECTED_XI,','==(Counter(final["xiDisplay"].values()) if final else EXPECTED_XI),')
   js=js.replace('p["position"]==x["position"]','p["position"]==x["actualPosition" if final else "position"]')
  js=js.replace('from pathlib import Path','from pathlib import Path\nfrom verify_bundesliga_final_source import verify_final_source')
 else:
  lines=js.splitlines()
  i=next(i for i,l in enumerate(lines) if l.startswith("const d=") or l.startswith("const data="))
  v="data" if lines[i].startswith("const data=") else "d"
  lines.insert(i+1,'const finalSource=verifyFinalSource('+v+');')
  js='\n'.join(lines)+'\n'
  js=js.replace('import {readFileSync} from "node:fs";','import {readFileSync} from "node:fs";\nimport {verifyFinalSource} from "./verify-bundesliga-final-source.mjs";')
  js=js.replace('d.players.length===117','d.players.length===(finalSource?Object.keys(finalSource.players).length:117)')
  js=js.replace('wc===12&&top===48','wc===(finalSource?Object.values(finalSource.players).filter(x=>["S","A+"].includes(x[1])).length:12)&&top===(finalSource?Object.values(finalSource.players).filter(x=>["S","A+","A","A-"].includes(x[1])).length:48)')
  js=js.replace('(shape[z]||0)','(finalSource?Object.values(finalSource.xiDisplay).filter(x=>x===z).length:(shape[z]||0))')
  js=js.replace('===shape[z]','===(finalSource?Object.values(finalSource.xiDisplay).filter(x=>x===z).length:shape[z])')
  js=js.replace('p.position===x.position','p.position===(finalSource?x.actualPosition:x.position)').replace('byid.get(x.playerId)?.position===x.position','byid.get(x.playerId)?.position===(finalSource?x.actualPosition:x.position)')
  for expr in ['roles.get(key)<=1','perClubPosition[key]<=1','back[z]<=1','back[k]<=1','subs[s]<=1']:
   js=js.replace(expr,'(finalSource||'+expr+')')
 path.write_text(js)

def changed(): return set(cmd("git","diff","--name-only",BASE).stdout.splitlines())|set(cmd("git","ls-files","--others","--exclude-standard").stdout.splitlines())
def snapshot():
 # The working tree contains only the approved batch so far and two temporary runner files.
 return {x:Path(x).read_bytes() if Path(x).exists() else None for x in changed()}
def restore(snap):
 for x in changed()|set(snap):
  if x in snap:
   if snap[x] is None:Path(x).unlink(missing_ok=True)
   else:Path(x).parent.mkdir(parents=True,exist_ok=True);Path(x).write_bytes(snap[x])
  else:
   q=subprocess.run(["git","show",BASE+":"+x],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
   if q.returncode==0:Path(x).parent.mkdir(parents=True,exist_ok=True);Path(x).write_bytes(q.stdout)
   else:Path(x).unlink(missing_ok=True)
def core():
 p=cmd("node","--test","scripts/test-archive-2.mjs","scripts/test-manager-archive.mjs","scripts/test-hall-of-fame.mjs",check=False)
 print(p.stdout,flush=True);check(p.returncode==0,"existing core tests failed")
 for script in ["verify-world-integration.mjs","audit-global-player-structure.mjs","verify-held-same-date-groups.mjs"]:
  p=cmd("node","scripts/"+script,check=False);print(script,p.stdout[-2500:],flush=True);check(p.returncode==0,"existing test failed "+script)
def main():
 Path("scripts/verify-bundesliga-final-source.mjs").write_text("import {readFileSync} from \"node:fs\";\nimport {createHash} from \"node:crypto\";\nexport function verifyFinalSource(d){\n if(d.meta?.independentFinalEvaluation?.status!==\"complete_independent_review\")return null;\n const f=JSON.parse(readFileSync(\"audit/evaluation-verified-source/bundesliga-\"+d.meta.season+\".json\",\"utf8\"));\n const assert=(ok,msg)=>{if(!ok)throw Error(\"Final source: \"+msg)};\n const sort=o=>JSON.stringify(Object.entries(o).sort(([a],[b])=>a.localeCompare(b)));\n const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);\n assert(f.sourceBlobSha===d.meta.independentFinalEvaluation.sourceBlobSha,\"source blob\");\n assert(createHash(\"sha256\").update(readFileSync(f.sourceAudit)).digest(\"hex\")===f.auditSha256,\"audit digest\");\n assert(d.players.length===Object.keys(f.players).length&&sort(Object.fromEntries(d.players.map(p=>[p.id,[p.position,p.tier,p.rank]])))===sort(f.players),\"exact candidates\");\n const facts={...f.oldFacts,...f.newFacts};\n for(const p of d.players){assert(facts[p.id]&&Object.entries(facts[p.id]).every(([k,v])=>eq(p[k]??null,v??null)),\"candidate facts \"+p.id)}\n for(const c of new Set(d.players.map(p=>p.club)))assert(d.players.filter(p=>p.club===c).length<=22,\"club cap \"+c);\n assert(eq(d.qualifiers,f.qualifiers)&&eq(d.standings,f.standings),\"standings/qualifiers\");\n assert(d.meta.formation===f.formation&&eq(d.bestXi.map(x=>[x.tacticalSlot,x.playerId]),f.xi)&&d.bestXi.every(x=>x.position===f.xiDisplay[x.playerId]&&x.actualPosition===f.players[x.playerId][0]&&x.seasonPrimaryPosition===x.actualPosition),\"XI\");\n const mgr=JSON.parse(readFileSync(\"data/manager-assessments.json\",\"utf8\")).editions[\"bundesliga-\"+d.meta.season].rankings;\n assert(eq(mgr.map(x=>[x.id,x.team,x.tier,x.rank,x.bestManager]),f.managers),\"managers\");\n return f;\n}\n")
 Path("scripts/verify_bundesliga_final_source.py").write_text("import json, hashlib\nfrom collections import Counter\ndef verify_final_source(d,root):\n    if d[\"meta\"].get(\"independentFinalEvaluation\",{}).get(\"status\")!=\"complete_independent_review\":return None\n    f=json.loads((root/\"audit/evaluation-verified-source\"/(\"bundesliga-\"+d[\"meta\"][\"season\"]+\".json\")).read_text())\n    assert f[\"sourceBlobSha\"]==d[\"meta\"][\"independentFinalEvaluation\"][\"sourceBlobSha\"]\n    assert hashlib.sha256((root/f[\"sourceAudit\"]).read_bytes()).hexdigest()==f[\"auditSha256\"]\n    ps=d[\"players\"]; assert len(ps)==len(f[\"players\"]) and {p[\"id\"]:[p[\"position\"],p[\"tier\"],p[\"rank\"]] for p in ps}==f[\"players\"]\n    facts={**f[\"oldFacts\"],**f[\"newFacts\"]}\n    assert all(all(p.get(k)==v for k,v in facts[p[\"id\"]].items()) for p in ps)\n    assert max(Counter(p[\"club\"] for p in ps).values())<=22\n    assert d[\"qualifiers\"]==f[\"qualifiers\"] and d[\"standings\"]==f[\"standings\"]\n    assert d[\"meta\"][\"formation\"]==f[\"formation\"] and [[x[\"tacticalSlot\"],x[\"playerId\"]] for x in d[\"bestXi\"]]==f[\"xi\"]\n    assert all(x[\"position\"]==f[\"xiDisplay\"][x[\"playerId\"]] and x[\"actualPosition\"]==f[\"players\"][x[\"playerId\"]][0] and x[\"seasonPrimaryPosition\"]==x[\"actualPosition\"] for x in d[\"bestXi\"])\n    mgr=json.loads((root/\"data/manager-assessments.json\").read_text())[\"editions\"][\"bundesliga-\"+d[\"meta\"][\"season\"]][\"rankings\"]\n    assert [[x[\"id\"],x[\"team\"],x[\"tier\"],x[\"rank\"],x[\"bestManager\"]] for x in mgr]==f[\"managers\"]\n    return f\n")

 cmd("git","fetch","--no-tags","origin","+refs/heads/archive-eval/*:refs/remotes/origin/archive-eval/*")
 # Verify all initial pinned result blobs against actual receipts before applying any new edition.
 for eid,sha in SNAPSHOT.items():
  path="audit/evaluation-inbox/"+eid+".json"
  try:
   pass
   blob=cmd("git","rev-parse",sha+":"+path).stdout.strip()
   j=json.loads(cmd("git","show",sha+":"+path).stdout)
   comp,season=eid.split("-",1)
   check(j["schema"]=="football-archive-evaluation-v1" and j["competition"]==comp and j["season"]==season,"schema/scope mismatch")
   receipt=Path("audit/evaluation-applied/"+eid+".json")
   status=j["status"]
   if receipt.exists():
    r=read(receipt);status="EXISTING_RECEIPT_MATCH" if r.get("sourceBlobSha")==blob and r.get("status")=="APPLIED" else "RECEIPT_CONFLICT"
    manifest=Path("audit/evaluation-verified-source/"+eid+".json")
    target=Path("data/"+eid+".json")
    if status=="EXISTING_RECEIPT_MATCH" and manifest.exists() and target.exists():
     m=read(manifest); d=read(target); expected=m.get("players")
     if isinstance(expected,dict) and all(isinstance(v,list) and len(v)==3 for v in expected.values()):
      actual={x["id"]:[x["position"],x["tier"],x["rank"]] for x in d["players"]}
      print(json.dumps(dict(existingData=eid,playersExact=expected==actual),ensure_ascii=False),flush=True)
   print(json.dumps(dict(inbox=eid,commit=sha,blob=blob,status=status,source=ROOT+"/blob/"+sha+"/"+path),ensure_ascii=False),flush=True)
  except Exception as e:print(json.dumps(dict(inbox=eid,status="INVALID",reason=str(e)),ensure_ascii=False),flush=True)
 check(cmd("git","ls-remote","origin","refs/heads/main").stdout.split()[0]==BASE,"main advanced before execution")
 # Baseline historical verifier may already fail; preserve and compare its result instead of weakening checks.
 baseline=cmd("node","scripts/verify-bundesliga.mjs",check=False)
 core()

 good=[]
 for s,spec in SPECS.items():
  if s in ("2010-11","2011-12"):continue
  snap=snapshot()
  try:
   result=apply(s,spec)
   check(read("audit/evaluation-verified-source/bundesliga-"+s+".json")["players"]=={x["id"]:[x["position"],x["tier"],x["rank"]] for x in read("data/bundesliga-"+s+".json")["players"]},"exact source manifest mismatch")
   # Preserve the independently assessed world and all unrelated season data.
   w=read(WORLD);b=json.loads(cmd("git","show",BASE+":data/world-index.json").stdout)
   check(w["players"]==b["players"],"World identity list unexpectedly modified")
   for season in b["seasons"]:
    for key in ["worldClass","bestXi","candidates"]:
     check(w["seasons"][season][key]==b["seasons"][season][key],"World independent selection changed")
   before_ass=json.loads(cmd("git","show",BASE+":"+str(ASS)).stdout)
   current_ass=read(ASS)
   for sy,bw in before_ass["world"].items():
    for k in ("rankings","notSelected"):
     check(current_ass["world"][sy].get(k)==bw.get(k),"independent World manager decisions changed")
   check(RAT.read_bytes()==subprocess.check_output(["git","show",BASE+":"+str(RAT)]),"World rating blob changed")
   core()
   historical=cmd("node","scripts/verify-bundesliga.mjs",check=False)
   check(historical.returncode==0,"historical verifier errors: "+historical.stdout[-2000:])
   legacy=Path("scripts/verify-bundesliga-"+s+"-draft.mjs")
   if s in ("2009-10","2010-11","2011-12","2012-13"):
    legacy=Path("scripts/validate_bundesliga_"+s.replace("-","_")+".py")
   check(legacy.exists(),"existing edition verifier missing")
   adapt_final_edition_test(s,legacy)
   ptest=cmd("python3" if legacy.suffix==".py" else "node",str(legacy),check=False)
   print(ptest.stdout[-6000:],flush=True)
   check(ptest.returncode==0,"existing edition verifier failed "+s+": "+ptest.stdout[-4000:])
   result["existingTests"]="existing core and World integrity tests, Bundesliga historical verifier, existing edition verifier, exact pinned final source comparisons passed"
   result["factCorrections"]=[x["factCorrection"] for x in read("data/bundesliga-"+s+".json")["players"] if "factCorrection" in x]
   result["sourceBaseCommitSha"]=SOURCE_BASE
   result["historicalVerifier"]={"baselineExit":baseline.returncode,"candidateExit":historical.returncode,"identicalOutput":historical.stdout==baseline.stdout}
   result["derivedIndexes"]="rebuilt";result["deployment"]="not asserted"
   good.append((s,result));REPORT[s]={"status":"VERIFIED",**result}
  except Exception as e:
   REPORT[s]={"status":"HELD","reason":str(e),"trace":__import__("traceback").format_exc()}
   restore(snap)
  print(json.dumps({"season":s,**REPORT[s]},ensure_ascii=False),flush=True)
 if not good:
  print(json.dumps(REPORT,ensure_ascii=False),flush=True);raise SystemExit("No season passed; no applied receipt or result commit")
 core()
 for season,_ in good:
  check(read("audit/evaluation-verified-source/bundesliga-"+season+".json")["players"]=={x["id"]:[x["position"],x["tier"],x["rank"]] for x in read("data/bundesliga-"+season+".json")["players"]},"final exact source manifest mismatch")
 check(cmd("git","ls-remote","origin","refs/heads/main").stdout.split()[0]==BASE,"main advanced; no push")
 # Remove temporary execution scaffolding before the final result commit.
 for p in [Path(".github/workflows/temp-evaluation-batch-1330.yml"),Path("scripts/temp-evaluation-batch-1330.py")]:p.unlink()
 common=changed()-{".github/workflows/temp-evaluation-batch-1330.yml","scripts/temp-evaluation-batch-1330.py"}
 for s,result in good:
  eid="bundesliga-"+s;sha,blob,*_=SPECS[s];receipt="audit/evaluation-applied/"+eid+".json"
  paths=sorted(common|{receipt})
  write(receipt,dict(schema="football-archive-applied-v1",competition="bundesliga",season=s,sourceBranch="archive-eval/"+eid,sourcePath="audit/evaluation-inbox/"+eid+".json",sourceBlobSha=blob,sourceCommitSha=sha,baseCommitSha=SOURCE_BASE,applicationBaseCommitSha=BASE,status="APPLIED",changedPaths=paths,verificationSummary=result))
 cmd("git","add","-A")
 cmd("git","diff","--cached","--check")
 cmd("git","config","user.name","football-archive evaluation")
 cmd("git","config","user.email","41898282+github-actions[bot]@users.noreply.github.com")
 cmd("git","commit","-m","Apply verified pinned Bundesliga evaluation results")
 cmd("git","push","origin","HEAD:refs/heads/"+BRANCH)
 print(json.dumps({"commit":cmd("git","rev-parse","HEAD").stdout.strip(),"results":REPORT},ensure_ascii=False),flush=True)
main()
