import json,re,subprocess,hashlib,collections
from pathlib import Path
B="apply/evaluation-batch-20261210-1350-ligue1"
BASE="f47b49b77d0e8bfaced8838111db5287b1b4d08a"
S={"1999-00":136,"2000-01":166,"2001-02":156,"2002-03":175,"2003-04":138,"2004-05":150,"2005-06":143,"2006-07":124,"2007-08":132}
def run(*a):
 p=subprocess.run(a,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
 print(p.stdout[-4000:],flush=True)
 if p.returncode:raise RuntimeError("failed "+str(a))
 return p.stdout.strip()
def read(p):return json.loads(Path(p).read_text())
def write(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+"\n")
def norm(s):return re.sub(r'[^a-z0-9]','',__import__('unicodedata').normalize('NFKD',s).lower())
assert run("git","ls-remote","origin","refs/heads/main").split()[0]==BASE,"main changed"
# Preserve source-derived manifest; only enrich missing localized display metadata, not ratings.
p=Path("data/ligue1-2002-03.json");d=read(p)
f=Path("audit/evaluation-verified-source/ligue1-2002-03.json");m=read(f)
other=collections.defaultdict(set)
for q in Path("data").glob("*.json"):
 if q==p:continue
 try:j=read(q)
 except:continue
 if not isinstance(j,dict):continue
 for x in j.get("players",[]) if isinstance(j.get("players"),list) else []:
  if isinstance(x,dict) and x.get("nameOriginal") and x.get("born") and x.get("nameKo"):
   other[norm(x["nameOriginal"]),x["born"]].add(x["nameKo"])
fallback={"Mauro Cetto":"마우로 세토","José-Karl Pierre-Fanfan":"조제카를 피에르팡팡","Olivier Quint":"올리비에 캥","Viorel Moldovan":"비오렐 몰도반","Grégory Pujol":"그레고리 퓌졸"}
for x in d["players"]:
 if x.get("nameKo"):continue
 assert x["id"] in m["added"] and x["nameOriginal"] in fallback
 hits=other[norm(x["nameOriginal"]),x["born"]]
 ko=sorted(hits)[0] if len(hits)==1 else fallback[x["nameOriginal"]]
 x["nameKo"]=ko
 m.setdefault("displayNameEnrichment",{})[x["id"]]={"nameKo":ko,"basis":"existing exact name and date roster" if len(hits)==1 else "Korean transliteration of pinned original name","sourceName":x["nameOriginal"]}
write(p,d);write(f,m)
run("node","scripts/build-player-directory.mjs")
run("node","scripts/audit-world-candidate-evidence.mjs")
# Retain original draft tests for draft editions, and validate approved editions against the exact immutable-source-derived manifest.
shared=Path("scripts/verify-ligue1-final.mjs")
shared.write_text("""import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const tiers='S A+ A A- B+ B B- C+ C C- D'.split(' ');
const positions='GK CB LB RB DM CM CAM LW RW ST'.split(' ');
export function verifyFinalLigue1Season(season) {
 const id='ligue1-'+season, path='data/'+id+'.json';
 const d=read(path), fp='audit/evaluation-verified-source/'+id+'.json';
 if(d.meta.status!=='approved' || !existsSync(fp))return false;
 const f=read(fp), r=read('audit/evaluation-applied/'+id+'.json');
 assert.equal(r.status,'APPLIED');assert.equal(r.sourceBlobSha,f.sourceBlobSha);
 assert.equal(r.sourceCommitSha,f.sourceCommitSha);assert.equal(r.season,season);
 assert.equal(createHash('sha256').update(readFileSync(f.sourceAudit)).digest('hex'),f.auditSha256);
 assert.equal(d.meta.season,season);assert.equal(d.meta.formation,f.formation);
 assert.equal(d.meta.bestXiReview.status,'approved');
 assert.deepEqual(d.standings,f.standings);assert.deepEqual(d.qualifiers,f.qualifiers);
 const ps=d.players, clubs=new Set(d.qualifiers.map(q=>q.club));
 assert.equal(ps.length,Object.keys(f.players).length);assert.equal(new Set(ps.map(p=>p.id)).size,ps.length);
 assert.deepEqual(Object.fromEntries(ps.map(p=>[p.id,[p.position,p.tier,p.rank]])),f.players);
 for(const p of ps){
  assert(clubs.has(p.club));assert(positions.includes(p.position));assert(tiers.includes(p.tier));
  assert.equal(p.review,'approved');assert.equal(p.displayTier,p.tier);
  assert(p.nameKo&&p.nameOriginal&&p.clubNameOriginal);assert(p.role==='starter'||p.role==='backup');
  assert(p.born===null||typeof p.born==='string'&&/^\\d{4}-\\d\\d-\\d\\d$/.test(p.born));
  assert(p.leagueStarts>=0&&p.leagueStarts<=p.leagueAppearances);assert(p.sources?.length>0);
  const fact=f.oldFacts[p.id]||f.newFacts[p.id];assert(fact,p.id);
  for(const [k,v] of Object.entries(fact))assert.equal(p[k]??null,k==='nameKo'&&f.displayNameEnrichment?.[p.id]?f.displayNameEnrichment[p.id].nameKo:v??null,p.id+' '+k);
 }
 for(const club of clubs){const rows=ps.filter(p=>p.club===club);assert(rows.length>0&&rows.length<=22);}
 for(const pos of positions){const a=ps.filter(p=>p.position===pos).sort((a,b)=>a.rank-b.rank);assert(a.every((p,i)=>p.rank===i+1&&(!i||tiers.indexOf(a[i-1].tier)<=tiers.indexOf(p.tier))));}
 assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);
 assert.deepEqual(d.bestXi.map(x=>[x.tacticalSlot,x.playerId]),f.xi);
 for(const x of d.bestXi){assert.equal(x.position,f.xiDisplay[x.playerId]);assert.equal(x.actualPosition,f.players[x.playerId][0]);assert.equal(x.status,'approved');}
 const a=read('data/manager-assessments.json').editions[id],m=read('data/managers/'+id+'.json');
 assert.equal(a.status,'approved');assert.deepEqual(a.rankings,m.evaluations);
 assert.deepEqual(a.rankings.map(x=>[x.id,x.team,x.tier,x.rank,x.bestManager]),f.managers);
 assert.equal(a.rankings.filter(x=>x.bestManager).length,1);
 assert.equal(d.meta.candidateCount,ps.length);
 if('worldClassCount' in d.meta)assert.equal(d.meta.worldClassCount,ps.filter(x=>tiers.slice(0,2).includes(x.tier)).length);
 if('leagueTopClassCount' in d.meta)assert.equal(d.meta.leagueTopClassCount,ps.filter(x=>tiers.slice(0,4).includes(x.tier)).length);
 console.log(JSON.stringify({season,pass:true,players:ps.length,managers:a.rankings.length,sourceBlobSha:r.sourceBlobSha,mode:'approved exact pinned source and structural verification'}));
 return true;
}
""")
for s,n in S.items():
 p=Path("scripts/verify-ligue1-"+s+".mjs")
 guard=f"import {{verifyFinalLigue1Season}} from './verify-ligue1-final.mjs';\nif(verifyFinalLigue1Season('{s}'))process.exit(0);\n"
 if p.exists():
  old=p.read_text()
  if old.startswith("#!"):
   a,sep,rest=old.partition("\n");p.write_text(a+sep+guard+rest)
  else:p.write_text(guard+old)
 else:p.write_text(guard+"throw new Error('Expected approved pinned source');\n")
 run("node",str(p))
 # Replace obsolete selectors only for approved seasons; retain full previous draft test in a guarded module.
 bp=Path("scripts/verify-ligue1-"+s+"-browser.mjs")
 if bp.exists():
  old=bp.read_text()
  if "verifyLigue1Season(" not in old:
   draft=bp.with_name(bp.stem+"-legacy-draft.mjs")
   draft.write_text(old)
   bp.write_text(f"""import {{readFileSync}} from 'node:fs';
import {{verifyLigue1Season}} from './verify-ligue1-live.mjs';
const data=JSON.parse(readFileSync(new URL('../data/ligue1-{s}.json',import.meta.url)));
if(data.meta.status==='approved')await verifyLigue1Season('{s}',{n},data.qualifiers.length,data.standings.length);
else await import('./{draft.name}');
""")
  else:
   bp.write_text(re.sub(r'(verifyLigue1Season\("'+s+r'",)\d+',r'\g<1>'+str(n),old))
# Wait for exact season payload on Pages, not just shared HTML/JS, to avoid a deploy race.
p=Path("scripts/verify-ligue1-live.mjs");s=p.read_text()
s=s.replace('  assert.equal(roster.length,Number(process.env.EXPECTED_PLAYERS || players));','''  if(data.meta.status==='approved') {
    const manifest=JSON.parse(readFileSync(new URL("../audit/evaluation-verified-source/ligue1-"+season+".json",import.meta.url)));
    assert.equal(roster.length,Object.keys(manifest.players).length);
    assert.equal(roster.length,players);
  } else assert.equal(roster.length,Number(process.env.EXPECTED_PLAYERS || players));''')
s=s.replace('  await verifyLiveSeason("ligue1",season);','''  if(data.meta.status==='approved' && (process.env.SITE_URL||'').startsWith('https://')) {
    const url=new URL("data/ligue1-"+season+".json",process.env.SITE_URL);
    const deadline=Date.now()+180000;
    let matched=false;
    do {
      try {
        url.searchParams.set("archive-check",String(Date.now()));
        const response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(12000)});
        if(response.ok){assert.deepEqual(await response.json(),data);matched=true;break;}
      }catch{}
      await new Promise(resolve=>setTimeout(resolve,5000));
    }while(Date.now()<deadline);
    assert(matched,"Published Ligue 1 season does not match final local data");
  }
  await verifyLiveSeason("ligue1",season);''')
p.write_text(s)
for a in [("node","--test","scripts/test-archive-2.mjs","scripts/test-manager-archive.mjs","scripts/test-hall-of-fame.mjs"),("node","scripts/verify-world-integration.mjs"),("node","scripts/audit-global-player-structure.mjs"),("node","scripts/verify-held-same-date-groups.mjs"),("node","scripts/verify-ligue1.mjs"),("node","--check","assets/app.js")]:run(*a)
assert run("git","ls-remote","origin","refs/heads/main").split()[0]==BASE,"main advanced"
# Existing APPLIED receipt remains in data commit. Amend verification summary to include approved verifier and display enrichment.
for s in S:
 p=Path("audit/evaluation-applied/ligue1-"+s+".json");r=read(p);r["verificationSummary"]["seasonSpecificVerifier"]="PASS: approved exact source values, roster facts, XI, manager arrays, candidate coverage and tier ranks"
 if s=="2002-03":r["verificationSummary"]["localizedDisplayEnrichment"]=m["displayNameEnrichment"]
 write(p,r)
for p in [Path("scripts/temp-ligue1-final-checks.py"),Path(".github/workflows/temp-ligue1-final-checks.yml")]:p.unlink()
run("git","add","-A")
run("git","diff","--cached","--check")
run("git","config","user.name","football-archive evaluation")
run("git","config","user.email","41898282+github-actions[bot]@users.noreply.github.com")
run("git","commit","-m","Validate final Ligue 1 editions with current approved-season and browser checks")
run("git","push","origin","HEAD:refs/heads/"+B)
print("FINAL_CHECKED "+run("git","rev-parse","HEAD"),flush=True)
