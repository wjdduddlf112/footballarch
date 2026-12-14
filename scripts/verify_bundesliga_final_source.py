import json, hashlib
from collections import Counter
def verify_final_source(d,root):
    if d["meta"].get("independentFinalEvaluation",{}).get("status")!="complete_independent_review":return None
    f=json.loads((root/"audit/evaluation-verified-source"/("bundesliga-"+d["meta"]["season"]+".json")).read_text())
    assert f["sourceBlobSha"]==d["meta"]["independentFinalEvaluation"]["sourceBlobSha"]
    assert hashlib.sha256((root/f["sourceAudit"]).read_bytes()).hexdigest()==f["auditSha256"]
    ps=d["players"]; assert len(ps)==len(f["players"])
    report=root/"audit/competition-tier-v3/bl-2011-12-2013-14-application.json"
    if report.exists() and d["meta"]["season"] in ("2011-12","2012-13","2013-14"):
        ledger=json.loads((root/"audit/competition-tier-v3/parallel/bl-2011-12-2013-14/results.json").read_text())
        rows={q["id"]:q for q in ledger["decisions"] if q["season"]==d["meta"]["season"]}
        assert len(rows)==len(ps) and all(q["status"]=="DECIDED" for q in rows.values())
        assert {q["id"]:[q["position"],q["oldTier"],q["oldRank"]] for q in rows.values()}==f["players"]
        assert {p["id"]:[p["position"],p["tier"],p["rank"]] for p in ps}=={q["id"]:[q["position"],q["newTier"],q["newRank"]] for q in rows.values()}
    else:
        assert {p["id"]:[p["position"],p["tier"],p["rank"]] for p in ps}==f["players"]
    facts={**f["oldFacts"],**f["newFacts"]}
    assert all(all(p.get(k)==v for k,v in facts[p["id"]].items()) for p in ps)
    assert max(Counter(p["club"] for p in ps).values())<=22
    assert d["qualifiers"]==f["qualifiers"] and d["standings"]==f["standings"]
    assert d["meta"]["formation"]==f["formation"] and [[x["tacticalSlot"],x["playerId"]] for x in d["bestXi"]]==f["xi"]
    assert all(x["position"]==f["xiDisplay"][x["playerId"]] and x["actualPosition"]==f["players"][x["playerId"]][0] and x["seasonPrimaryPosition"]==x["actualPosition"] for x in d["bestXi"])
    mgr=json.loads((root/"data/manager-assessments.json").read_text())["editions"]["bundesliga-"+d["meta"]["season"]]["rankings"]
    assert [[x["id"],x["team"],x["tier"],x["rank"],x["bestManager"]] for x in mgr]==f["managers"]
    return f
