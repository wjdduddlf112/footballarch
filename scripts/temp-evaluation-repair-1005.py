import json, re, subprocess, pathlib, unicodedata, collections, copy, gzip, sys
from pathlib import Path

BASE = "d6968ee26198ad2cad7ac5ec615fb9111517102a"
SOURCE_BASE = "ce36b44bf40c6d1451b8ba3a426c9dfb1460c612"
BRANCH = "apply/evaluation-repair-20261210-1005-pl"
ROOT = "https://github.com/wjdduddlf112/footballarch"
SPECS = {
 "2004-05": ("d8a6c6171263bb0516789944ac6cee916ca892ff","d075e37951d5a273d9b4f4b34d26e307e2efc861",155,3,2,8,"4-3-3"),
 "2005-06": ("b58aa66bfb70033fc32bf0c2fd1bb6e4748fbe5e","6961ef0754216ceecc29a83d8b79201c8762bf8e",147,4,0,9,"4-4-2"),
 "2006-07": ("df634bd21829d989c341b9f413389888dda0d45b","7ac8f75009683e8b9891d6ce3f3a1717ea58b069",153,2,0,8,"4-4-2"),
 "2008-09": ("bdc7f986cdb35f81e1406830350556ffa7379741","1ad090843a3c0842015085feb383b96ac9b1bf66",124,1,0,8,"4-2-3-1"),
 "2010-11": ("dbc998a04fe28bbb861484d62798edf9ba3c5df0","eaaf15fb6ab519408ec4b33ac722576d3a242288",149,3,0,8,"4-2-3-1"),
 "2011-12": ("e9abe49303cdb5b073eb9776d946408cd0e619c0","c42e6ee4477233c9b7c93014735977919e83d69e",135,8,1,8,"4-4-2"),
 "2012-13": ("0dafbf29754521c5fb5288af05237ef831600220","616fc6839611b9c766f737c5fcf9c20b84306cc3",134,3,0,8,"4-2-3-1"),
 "2013-14": ("343d76e1f0c84dc716fe9a86ab19be691acf7cad","d24cc0c9c5f3567c94555f4fdb17c1274fb71684",132,0,0,8,"4-2-3-1"),
 "2014-15": ("71fd41974d33d20351548984662848e953d81cb0","acce7af54508ccffb434b62c82e1913d04dbbde2",144,1,0,8,"4-2-3-1"),
}
TIERS = "S A+ A A- B+ B B- C+ C C- D".split()
TOP = set(TIERS[:4])
POSITIONS = set("GK CB LB RB DM CM CAM LW RW ST".split())
SLOTS = dict(LCB="CB", RCB="CB", LCM="CM", RCM="CM", LM="LW", RM="RW", LS="ST", RS="ST", **{k:k for k in POSITIONS})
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
 sha,blob,*_=spec; eid="premierleague-"+season; path="audit/evaluation-inbox/"+eid+".json"
 cmd("git","fetch","--no-tags","origin","refs/heads/archive-eval/"+eid)
 check(cmd("git","rev-parse",sha+":"+path).stdout.strip()==blob,"pinned blob mismatch")
 j=json.loads(cmd("git","show",sha+":"+path).stdout)
 check(j.get("schema")=="football-archive-evaluation-v1" and j.get("competition")=="premierleague" and j.get("season")==season and j.get("status")=="COMPLETE" and j.get("baseCommitSha")==SOURCE_BASE,"source schema, scope, status or baseline mismatch")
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
  if season in ("2004-05","2006-07","2008-09") and len(a)==6:
   pid,name,club,pos,tier,rank=a
  elif season in ("2005-06","2014-15") and len(a)==5:
   pos,rank,tier,pid,name=a; club=None
  elif len(a)==5:
   pid,name,pos,tier,rank=a;club=None
  else: continue
  if re.fullmatch(r"pl-[\w-]+",pid) and pos in POSITIONS and tier in TIERS and rank.isdigit():
   rows.append(dict(id=pid,name=name,club=club,position=pos,tier=tier,rank=int(rank)))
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
  if len(a)>=3 and slot in SLOTS and a[1] in players: rows.append((slot,a[1]))
 for obj in objects(p):
  if obj.get("slot") in SLOTS and obj.get("playerId") in players: rows.append((obj["slot"],obj["playerId"]))
 rows=list(dict.fromkeys(rows))
 check(len(rows)==11 and len(set(pid for _,pid in rows))==11,"XI count or duplicate "+str(rows))
 return rows
def parse_managers(p,season,count):
 rows=[]
 if season in ("2004-05","2009-10","2012-13"):
  for o in objects(p):
   if str(o.get("id","")).startswith("m-") and o.get("team") and o.get("tier") in TIERS and isinstance(o.get("rank"),int) and "reason" in o:
    rows.append(dict(id=o["id"],team=o["team"],tier=o["tier"],rank=o["rank"],reason=o["reason"],bestManager=o.get("bestManager",False)))
 else:
  for line in p.splitlines():
   a=cols(line)
   try:
    if season=="2005-06" and len(a)>=8 and a[1].startswith("m-"):
     team,mid,name,rank,tier,games,reason=a[:7]
    elif season in ("2006-07","2008-09") and len(a)>=6 and a[0].startswith("m-"):
     mid,name,team,tier,rank=a[:5];reason=a[-1]
    elif season in ("2010-11","2011-12") and len(a)>=6 and a[0].startswith("m-"):
     mid,name,team=a[:3]; v=re.search(r"->\s*([SABCD][+-]?)/(\d+)",a[4])
     if not v: continue
     tier,rank=v.groups();reason=a[-1]
    elif season=="2013-14" and len(a)>=9 and a[0].startswith("m-"):
     mid,team,name=a[:3];rank,tier=a[3].split("/");reason=a[-1]
    elif season=="2014-15" and len(a)>=7 and a[2].startswith("m-"):
     rank,tier,mid,team,name=a[:5];reason=a[-1]
    else: continue
    if tier in TIERS and rank.isdigit():
     rows.append(dict(id=mid,team=team,tier=tier,rank=int(rank),reason=reason,bestManager=int(rank)==1))
   except (IndexError,ValueError): continue
 rows=list(unique(rows,lambda x:(x["team"],x["id"])).values());rows.sort(key=lambda x:x["rank"])
 check(len(rows)==count and [x["rank"] for x in rows]==list(range(1,count+1)),"manager list incomplete/rank mismatch")
 check([TIERS.index(x["tier"]) for x in rows]==sorted(TIERS.index(x["tier"]) for x in rows),"manager tier inversion")
 check(sum(bool(x["bestManager"]) for x in rows)==1 and rows[0]["bestManager"],"best manager flags disagree")
 best=re.findall(r"Best Manager\s*:\s*([^\n]{0,250})",p,re.I)
 check(any(rows[0]["id"] in x for x in best),"best manager textual declaration inconsistent")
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
 eid="premierleague-"+season; w=read(WORLD)
 ratings=json.loads(gzip.decompress(RAT.read_bytes()))
 before={x["id"] for x in old if x.get("tier") in TOP}; now={x["id"] for x in players if x["tier"] in TOP}
 by_source={}
 for pid,profile in profs.items():
  for rec in profile.get("records",[]):
   if rec.get("competition")=="premierleague" and rec.get("season")==season:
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
 if "premierleague" in w["seasons"][season].get("sourceEligibilityByCompetition",{}):
  olde=w["seasons"][season]["sourceEligibilityByCompetition"]["premierleague"]
  olde.update(sourceFile="data/"+eid+".json",updated="2026-12-10",status="independent_final_source_eligibility",candidateCount=len(now),newlyQualifiedSourceIds=sorted(now-before),candidates=eligible)
 write(WORLD,w)
 return dict(topClass=len(now),candidateGained=len(now-before),candidateRemoved=len(before-now),worldLinked=len(linked),worldPending=len(pending))
def apply(season,spec):
 sha,blob,count,addn,remn,mcount,formation=spec; eid="premierleague-"+season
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
 check(len(added)==addn and len(removed)==remn,"addition/exclusion counts conflict")
 for pid in removed:
  check(pid in p,"removed ID absent from explicit source")
  check(not any(eid+":"+pid in x.get("sourceKeys",[]) for x in MASTER.values()),"removed ID has verified master binding: "+pid)
 newobjs=collections.defaultdict(list)
 for o in objects(p):
  if o.get("id") in added and o.get("born") and o.get("club") and o.get("sources"): newobjs[o["id"]].append(o)
 oldprofiles=profiles();pnames=profile_names(oldprofiles)
 if season=="2011-12":
  pid="p-4ba0f59db2fab5ba8a91";rid="pl-2011-12-arsenal-15"
  check(rid in removed and pid in oldprofiles,"Frimpong exclusion identity mismatch")
  prof=oldprofiles[pid];records=[r for r in prof["records"] if r["sourceId"]==rid and r["competition"]=="premierleague" and r["season"]==season]
  check(len(records)==1 and len(prof["records"])==1,"Frimpong profile record mismatch")
  master=read("data/player-master.json");check(pid not in master,"Frimpong master already exists")
  rec=copy.deepcopy(records[0]);rec.update(archiveStatus="excluded_from_active_candidate_pool",archiveReason="2011-12 independent final source excluded active candidate; original profile, historical record and attributed portrait preserved.")
  master[pid]=dict(nameKo=prof["nameKo"],nameOriginal=prof["nameOriginal"],born=prof["born"],previousIds=[],archivedRecords=[rec])
  write("data/player-master.json",master)
 players=[]
 for pid,r in rows.items():
  if pid in oldmap:
   x=copy.deepcopy(oldmap[pid])
   check(norm(r["name"]) in {norm(x.get(k)) for k in ("name","nameOriginal","nameKo")}|{norm(n) for n in x.get("verifiedAliases",[])},"source player name differs from actual ID: "+pid+" "+r["name"]+" vs "+str(x.get("name")))
   if r["club"]: check(r["club"]==x["club"],"club mismatch "+pid)
  else:
   objs=newobjs[pid];check(len(objs)>0,"no complete addition record "+pid)
   x=copy.deepcopy(max(objs,key=len))
   check(norm(r["name"]) in {norm(x.get(k)) for k in ("name","nameOriginal","nameKo")},"addition name mismatch "+pid)
   if r["club"]:check(r["club"]==x["club"],"addition club mismatch "+pid)
   for o in objs:
    for key in ("born","club","nameOriginal","position","tier","rank"):
     if key in o and key in x: check(o[key]==x[key],"conflicting added record "+pid+" "+key)
   for k in ("position","tier","rank"):
    if k in x:check(x[k]==r[k],"addition evaluation mismatch "+pid+" "+k)
   if pid=="pl-2005-06-fresh-arsenal-bergkamp":
    check(x["born"]=="1969-05-18","unexpected Bergkamp source date")
    x["born"]="1969-05-10";x["sources"].append("https://www.premierleague.com/en/players/1608/dennis-bergkamp/stats")
    x["factCorrection"]={"field":"born","sourceValue":"1969-05-18","verifiedValue":"1969-05-10","source":x["sources"][-1]}
   if pid=="pl-2014-15-liverpool-19":
    check(x["leagueAssists"] is None,"unexpected Emre Can source assists")
    x["leagueAssists"]=0;x["sources"].append("https://fbref.com/en/squads/822bd0ba/2014-2015/c9/Liverpool-Stats-Premier-League")
    x["factCorrection"]={"field":"leagueAssists","sourceValue":None,"verifiedValue":0,"source":x["sources"][-1]}
   x.setdefault("assessmentRationale",x.get("reason") or x.get("candidateRationale") or "독립 최종 후보 근거: "+src)
   x.setdefault("currentSeasonStatsStatus","independent_final_source_record_partial_fields_preserved")
   n=norm(x.get("nameOriginal") or x["name"]);matches=pnames[n]
   same=[k for k in matches if oldprofiles[k].get("born")==x["born"]]
   check(len(same)<=1,"multiple canonical identity matches: "+pid)
   check(not matches or same,"existing same-name profile with conflicting date: "+pid)
   x.setdefault("nameOriginal",x["name"]);x.setdefault("season",season);x.setdefault("review","draft_unapproved")
   if "leagueStarts" in x:x.setdefault("starts",x["leagueStarts"])
   if "reason" in x:x.setdefault("assessmentRationale",x["reason"])
   if not x.get("clubNameOriginal"):
    club=next(c for c in d["clubs"] if c["id"]==x["club"])
    x["clubNameOriginal"]=club.get("nameOriginal") or club.get("name")
  x.update(position=r["position"],tier=r["tier"],rank=r["rank"],evaluationStatus="independent_final_qualitative_evaluation",rankStatus="independent_final_editorial_order",finalEvaluationSource="audit/"+eid+"-final-evaluation-20261210.txt")
  players.append(x)
 teams={q["club"] for q in d["qualifiers"]}
 check(all(x["club"] in teams for x in players),"ineligible player club")
 check(max(collections.Counter(x["club"] for x in players).values())<=22,"club cap >22")
 xi=parse_xi(p,rows)
 xicount=collections.Counter(SLOTS[slot] for slot,pid in xi)
 expected={"4-3-3":{"GK":1,"CB":2,"LB":1,"RB":1,"DM":1,"CM":2,"LW":1,"RW":1,"ST":1},"4-2-3-1":{"GK":1,"CB":2,"LB":1,"RB":1,"DM":1,"CM":1,"CAM":1,"LW":1,"RW":1,"ST":1}}.get(formation)
 if expected: check(xicount==expected,"XI formation slot mismatch "+str(xicount))
 elif formation=="4-4-2":
  check(xicount["GK"]==1 and xicount["CB"]==2 and xicount["LB"]==1 and xicount["RB"]==1 and xicount["LW"]==1 and xicount["RW"]==1 and xicount["ST"]==2 and xicount["DM"]+xicount["CM"]==2,"4-4-2 slot mismatch")
 managers=parse_managers(p,season,mcount)
 tenure=collections.Counter((side["team"],mid) for match in m["matches"] for side in (match["home"],match["away"]) if side["team"] in m["eligibleTeams"] for mid in set(side.get("managers",[])))
 for r in managers: check(r["id"] in MM and tenure[r["team"],r["id"]]>=11,"manager identity/tenure mismatch "+str(r)+" actual="+str(tenure[r["team"],r["id"]]))
 check({(r["team"],r["id"]) for r in managers}=={k for k,v in tenure.items() if v>=11},"manager candidate set differs from match records")
 edition=a["editions"][eid];oldmgr={(x["team"],x["id"]):x for x in edition["rankings"]}
 out=[]
 for r in managers:
  prev=copy.deepcopy(oldmgr.get((r["team"],r["id"]),{}));prev.update(r)
  prev.update(status="approved",finalDecision=True)
  prev["sources"]=list(dict.fromkeys([*prev.get("sources",[]),src]))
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
 m["evaluations"]=out
 d["players"]=players;d["meta"]["candidateCount"]=count;d["meta"]["formation"]=formation
 d["meta"]["independentFinalEvaluation"]={"status":"complete_independent_review","sourceBlobSha":blob,"evaluated":count,"added":addn,"excluded":remn,"source":src}
 d["meta"].setdefault("bestXiReview",{}).update(formation=formation,source="audit/"+eid+"-final-evaluation-20261210.txt",note="Independent final editorial decision; separate approval status unchanged.")
 d["bestXi"]=[dict(playerId=pid,position=SLOTS[slot],displayPosition=SLOTS[slot],tacticalSlot=slot,actualPosition=rows[pid]["position"],seasonPrimaryPosition=rows[pid]["position"],reason="독립 최종 평가 원문의 확정 Best XI: "+src) for slot,pid in xi]
 # Persist exact source-derived expectations and original facts, independent of the generated output.
 normalized_p="\n".join(line.rstrip() for line in p.split("\n"))
 manifest={"rawAuditSha256":__import__("hashlib").sha256(p.encode()).hexdigest(),"whitespaceNormalization":"trailing whitespace only; exact raw source retained at pinned source commit","schema":"football-archive-final-source-verification-v1","season":season,"sourceBlobSha":blob,"sourceCommitSha":sha,"sourceAudit":"audit/"+eid+"-final-evaluation-20261210.txt","auditSha256":__import__("hashlib").sha256(normalized_p.encode()).hexdigest(),"formation":formation,"players":{pid:[r["position"],r["tier"],r["rank"]] for pid,r in rows.items()},"xi":[list(x) for x in xi],"managers":[[r["id"],r["team"],r["tier"],r["rank"],r["bestManager"]] for r in managers],"added":sorted(added),"removed":sorted(removed),"oldFacts":{x["id"]:{k:x.get(k) for k in ("club","born","nameOriginal","nameKo","role","leagueAppearances","leagueStarts","leagueGoals","leagueAssists","leagueMinutes")} for x in old if x["id"] not in removed},"newFacts":{x["id"]:{k:x.get(k) for k in ("club","born","nameOriginal","nameKo","role","leagueAppearances","leagueStarts","leagueGoals","leagueAssists","leagueMinutes")} for x in players if x["id"] in added},"qualifiers":d["qualifiers"],"standings":d["standings"]}
 write("audit/evaluation-verified-source/"+eid+".json",manifest)
 write(path,d);write(mpath,m);write(ASS,a)
 audit=Path("audit/"+eid+"-final-evaluation-20261210.txt");audit.write_text(normalized_p)
 cmd("node","scripts/build-player-directory.mjs")
 extra=sync_world(season,old,players,profiles(),src)
 cmd("node","scripts/build-manager-directory.mjs")
 cmd("node","scripts/audit-world-candidate-evidence.mjs")
 # Verify the exact finalized source values after rebuilding.
 saved=read(path)
 check({x["id"]:(x["position"],x["tier"],x["rank"]) for x in saved["players"]}=={pid:(r["position"],r["tier"],r["rank"]) for pid,r in rows.items()},"post-write exact comparison failed")
 check([(x["tacticalSlot"],x["playerId"]) for x in saved["bestXi"]]==xi,"post-write XI comparison failed")
 check(read(mpath)["evaluations"]==read(ASS)["editions"][eid]["rankings"],"manager arrays differ")
 check(read(mpath)["matches"]==m["matches"],"raw matches changed")
 return dict(players=count,added=addn,excluded=remn,managers=mcount,bestXi=11,bestManager=managers[0]["id"],sourceValues="exact",worldIndependentRatings="unchanged",**extra)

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
 check(cmd("git","ls-remote","origin","refs/heads/main").stdout.split()[0]==BASE,"main advanced before execution")
 # Baseline historical verifier may already fail; preserve and compare its result instead of weakening checks.
 baseline=cmd("node","scripts/verify-premierleague.mjs",check=False)
 core()
 good=[]
 for s,spec in SPECS.items():
  snap=snapshot()
  try:
   result=apply(s,spec)
   cmd("node","scripts/verify-final-pl-source.mjs",s)
   target=Path("scripts/verify-pl-"+s+"-draft.mjs")
   if target.exists():
    p=cmd("node",str(target),check=False)
    check(p.returncode==0,"existing season verifier failed: "+p.stdout[-2000:])
   # Preserve the independently assessed world and all unrelated season data.
   w=read(WORLD);b=json.loads(cmd("git","show",BASE+":data/world-index.json").stdout)
   check(w["players"]==b["players"],"World identity list unexpectedly modified")
   for season in b["seasons"]:
    for key in ["worldClass","bestXi","candidates"]:
     check(w["seasons"][season][key]==b["seasons"][season][key],"World independent selection changed")
   check(RAT.read_bytes()==subprocess.check_output(["git","show",BASE+":"+str(RAT)]),"World rating blob changed")
   core()
   historical=cmd("node","scripts/verify-premierleague.mjs",check=False)
   check(historical.returncode==0 or (historical.returncode==baseline.returncode and historical.stdout==baseline.stdout),"new historical verifier errors: "+historical.stdout[-2000:])
   result["existingTests"]="core, exact pinned final source verifier and applicable season verifier passed; historical verifier passed or exact baseline output unchanged"
   result["factCorrections"]=[x["factCorrection"] for x in read("data/premierleague-"+s+".json")["players"] if "factCorrection" in x]
   result["sourceBaseCommitSha"]=SOURCE_BASE
   result["historicalVerifier"]={"baselineExit":baseline.returncode,"candidateExit":historical.returncode,"identicalOutput":historical.stdout==baseline.stdout}
   result["derivedIndexes"]="rebuilt";result["deployment"]="not asserted"
   good.append((s,result));REPORT[s]={"status":"VERIFIED",**result}
  except Exception as e:
   REPORT[s]={"status":"HELD","reason":str(e)}
   restore(snap)
  print(json.dumps({"season":s,**REPORT[s]},ensure_ascii=False),flush=True)
 if not good:
  print(json.dumps(REPORT,ensure_ascii=False),flush=True);raise SystemExit("No season passed; no applied receipt or result commit")
 core()
 # Resolve the pre-existing historical qualifier reference discrepancy against UEFA's official 2015/16 participant listing.
 if any(s=="2014-15" for s,_ in good):
  hpath=Path("data/premierleague-europe-qualification-1999-2026.json")
  h=read(hpath);entry=h["seasons"]["2014-15"]
  check(len(entry["entrants"])==7 and not any(x["club"]=="westham" for x in entry["entrants"]),"unexpected historical reference state")
  entry["entrants"].append({"club":"westham","competition":"UEL"})
  entry["notes"]="West Ham United entered first qualifying round through UEFA Respect Fair Play additional berth."
  entry["sources"]=list(dict.fromkeys([*entry["sources"],"https://www.uefa.com/uefachampionsleague/news/0222-0e90d96737ad-d098b34c86da-1000--who-is-in-champions-league-and-europa-league/","https://www.uefa.com/uefaeuropaleague/news/0222-0e911e062c65-1e11b9372b7e-1000--2015-16-uefa-europa-league-list-of-participants/"]))
  write(hpath,h)
  hist=cmd("node","scripts/verify-premierleague.mjs",check=False);check(hist.returncode==0,"historical reference reconciliation failed "+hist.stdout[-2500:])
  for _,result in good:result["historicalVerifier"]["finalExit"]=hist.returncode
 for season,_ in good:cmd("node","scripts/verify-final-pl-source.mjs",season)
 check(cmd("git","ls-remote","origin","refs/heads/main").stdout.split()[0]==BASE,"main advanced; no push")
 # Remove temporary execution scaffolding before the final result commit.
 for p in [Path(".github/workflows/temp-evaluation-repair-1005.yml"),Path("scripts/temp-evaluation-repair-1005.py")]:p.unlink()
 common=changed()-{".github/workflows/temp-evaluation-repair-1005.yml","scripts/temp-evaluation-repair-1005.py"}
 for s,result in good:
  eid="premierleague-"+s;sha,blob,*_=SPECS[s];receipt="audit/evaluation-applied/"+eid+".json"
  paths=sorted(common|{receipt})
  write(receipt,dict(schema="football-archive-applied-v1",competition="premierleague",season=s,sourceBranch="archive-eval/"+eid,sourcePath="audit/evaluation-inbox/"+eid+".json",sourceBlobSha=blob,sourceCommitSha=sha,baseCommitSha=SOURCE_BASE,applicationBaseCommitSha=BASE,status="APPLIED",changedPaths=paths,verificationSummary=result))
 cmd("git","add","-A")
 cmd("git","diff","--cached","--check")
 cmd("git","config","user.name","football-archive evaluation")
 cmd("git","config","user.email","41898282+github-actions[bot]@users.noreply.github.com")
 cmd("git","commit","-m","Apply verified pinned Premier League evaluation results")
 cmd("git","push","origin","HEAD:refs/heads/"+BRANCH)
 print(json.dumps({"commit":cmd("git","rev-parse","HEAD").stdout.strip(),"results":REPORT},ensure_ascii=False),flush=True)
main()
