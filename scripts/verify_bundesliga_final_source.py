import json, hashlib
from collections import Counter
def verify_final_source(d,root):
    if d["meta"].get("independentFinalEvaluation",{}).get("status")!="complete_independent_review":return None
    f=json.loads((root/"audit/evaluation-verified-source"/("bundesliga-"+d["meta"]["season"]+".json")).read_text())
    assert f["sourceBlobSha"]==d["meta"]["independentFinalEvaluation"]["sourceBlobSha"]
    assert hashlib.sha256((root/f["sourceAudit"]).read_bytes()).hexdigest()==f["auditSha256"]
    ps=d["players"]
    expected=f["players"]
    season=d["meta"]["season"]
    folder=root/"audit/competition-tier-v3/parallel/bl-2008-09-2010-11"
    if season in {"2008-09","2009-10","2010-11"} and (folder/"application.json").exists():
        def pinned(name, sha):
            raw=(folder/name).read_bytes()
            assert hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()==sha
            return json.loads(raw)
        result=pinned("results.json","cdae4cd2a67bc06a04462e5184a594d5e5f1f6a1")
        patch=pinned("patch.json","512918976ace8dd8043eb7a6a053e6921fffadc3")
        manifest=json.loads((folder/"manifest.json").read_text())
        assert result["status"]==patch["status"]==manifest["status"]=="READY_FOR_INTEGRATION"
        assert result["totals"]["judged"]==339 and result["totals"]["held"]==0
        rows=next(x["rows"] for x in result["seasons"] if x["season"]==season)
        assert len(rows)==len(ps)==len({x["id"] for x in rows})
        assert all(x["status"]=="JUDGED" and x["reason"] for x in rows)
        assert {x["id"]:[x["position"],x["before"]["tier"],x["before"]["rank"]] for x in rows}==f["players"]
        expected={x["id"]:[x["position"],x["after"]["tier"],x["after"]["rank"]] for x in rows}
    assert len(ps)==len(expected) and {p["id"]:[p["position"],p["tier"],p["rank"]] for p in ps}==expected
    facts={**f["oldFacts"],**f["newFacts"]}
    assert all(all(p.get(k)==v for k,v in facts[p["id"]].items()) for p in ps)
    assert max(Counter(p["club"] for p in ps).values())<=22
    assert d["qualifiers"]==f["qualifiers"] and d["standings"]==f["standings"]
    assert d["meta"]["formation"]==f["formation"] and [[x["tacticalSlot"],x["playerId"]] for x in d["bestXi"]]==f["xi"]
    assert all(x["position"]==f["xiDisplay"][x["playerId"]] and x["actualPosition"]==f["players"][x["playerId"]][0] and x["seasonPrimaryPosition"]==x["actualPosition"] for x in d["bestXi"])
    mgr=json.loads((root/"data/manager-assessments.json").read_text())["editions"]["bundesliga-"+d["meta"]["season"]]["rankings"]
    assert [[x["id"],x["team"],x["tier"],x["rank"],x["bestManager"]] for x in mgr]==f["managers"]
    return {**f, "players":expected}
