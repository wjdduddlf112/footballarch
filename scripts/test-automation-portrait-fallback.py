import importlib.util
from pathlib import Path
from collections import Counter
from types import SimpleNamespace
from unittest.mock import patch
import tempfile
import time
import unittest

def module(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m

auto=module("auto","automation-player-portraits.py")
fallback=module("fallback","automation-portrait-fallback.py")

class FallbackTests(unittest.TestCase):
    def setUp(self):
        self.player={"id":"example","nameOriginal":"Example Player","aliases":[],"born":"1970-01-02",
            "country":"ENG","nationalities":[],"nationalTeams":["England"],"teams":[["example-club","Example FC"]],
            "priority":"all"}
        self.page={"title":"Example Player","pageprops":{"wikibase_item":"Q123"},"pageid":10,
            "pageimage":"Example.jpg","revisions":[{"revid":42,"slots":{"main":{"content":
              "{{Infobox football biography\n| name=Example Player\n| birth_date={{birth date and age|1970|1|2}}\n| clubs1=[[Example FC]]\n| nationalteam1=[[England national football team|England]]\n}}"}}}]}
        self.keys={"example-club":"example-club"}
        self.aliases={"example":{"example-club"}}
        self.nations={"england":"ENG","eng":"ENG"}

    def verify(self,p):
        return fallback.verify(p,self.page,self.keys,self.aliases,self.nations)

    def test_identity_without_wikidata_endpoint(self):
        proof=self.verify(self.player)
        self.assertIsNotNone(proof)
        self.assertEqual(proof["wikidata"],"Q123")
        self.assertEqual(proof["revisionId"],42)
        self.assertEqual(proof["identityProvider"],"wikipedia_revision")
        self.assertEqual(proof["citizenships"],[])
        self.assertIsNone(self.verify(dict(self.player,born="1970-01-03")))
        self.assertIsNone(self.verify(dict(self.player,teams=[["other","Other FC"]])))
        self.assertIsNone(self.verify(dict(self.player,country="FRA",nationalTeams=[])))
        self.assertIsNone(self.verify(dict(self.player,nameOriginal="Different Player")))

    def test_provider_circuit_and_fallback(self):
        calls=[]
        def fake(inp,cache,stage,timeout,route):
            calls.append(route)
            if route=="primary":
                return SimpleNamespace(returncode=1,stdout="provider=www.wikidata.org: maxlag")
            rows=auto.load(inp)["missing"]
            auto.save(stage/"outcomes.json",{r["id"]:{"status":"no_free_profile_image"} for r in rows})
            auto.save(stage/"portraits.json",{})
            return SimpleNamespace(returncode=0,stdout="fallback ok")
        with tempfile.TemporaryDirectory() as d,patch.object(auto,"collect_batch",fake):
            root=Path(d)
            blocked=set()
            args=([self.player],{"missing":[self.player]},root)
            for i in range(2):
                outcomes,photos,stage,errors=auto.route_batch(*args,root/str(i),time.monotonic()+300,blocked,Counter(),[5])
                self.assertEqual(outcomes["example"]["status"],"no_free_profile_image")
            self.assertEqual(calls,["primary","fallback","discovery","fallback","discovery"])
            self.assertIn("www.wikidata.org",blocked)

    def test_discovery_after_both_routes_fail(self):
        calls=[]
        def fake(inp,cache,stage,timeout,route):
            calls.append(route)
            if route=="primary":
                return SimpleNamespace(returncode=1,stdout="provider=www.wikidata.org: maxlag")
            if route=="fallback":
                return SimpleNamespace(returncode=1,stdout="provider=commons.wikimedia.org: HTTP Error 429")
            auto.save(stage/"outcomes.json",{"example":{"status":"external_candidates_manual_review","provider":"openverse"}})
            auto.save(stage/"portraits.json",{})
            return SimpleNamespace(returncode=0,stdout="discovery only")
        with tempfile.TemporaryDirectory() as d,patch.object(auto,"collect_batch",fake):
            root=Path(d)
            out,photos,stage,errors=auto.route_batch([self.player],{},root,root/"stage",time.monotonic()+300,set(),Counter(),[5])
            self.assertEqual(calls,["primary","fallback","discovery"])
            self.assertEqual(out["example"]["status"],"external_candidates_manual_review")
            self.assertEqual(photos,{})

    def test_non_provider_error_isolates_rows(self):
        def fake(inp,cache,stage,timeout,route):
            rows=auto.load(inp)["missing"]
            if len(rows)>1 or rows[0]["id"]=="bad":
                return SimpleNamespace(returncode=1,stdout="malformed identity")
            auto.save(stage/"outcomes.json",{rows[0]["id"]:{"status":"no_free_profile_image"}})
            auto.save(stage/"portraits.json",{})
            return SimpleNamespace(returncode=0,stdout="ok")
        with tempfile.TemporaryDirectory() as d,patch.object(auto,"collect_batch",fake):
            root=Path(d)
            out,photos,stage,errors=auto.route_batch([dict(self.player,id="bad"),self.player],{},root,root/"stage",time.monotonic()+300,set(),Counter(),[5])
            self.assertIn("example",out)
            self.assertNotIn("bad",out)

    def test_fallback_no_identity_continues_to_primary(self):
        calls=[]
        def fake(inp,cache,stage,timeout,route):
            calls.append(route)
            status = "fallback_identity_unconfirmed" if route == "fallback" else "commons_depicts_a_different_subject"
            auto.save(stage/"outcomes.json",{"example":{"status":status}})
            auto.save(stage/"portraits.json",{})
            return SimpleNamespace(returncode=0,stdout="ok")
        with tempfile.TemporaryDirectory() as d,patch.object(auto,"collect_batch",fake):
            root=Path(d)
            auto.route_batch([self.player],{},root,root/"stage",time.monotonic()+300,set(),Counter(),[5],routes=("fallback","primary","discovery"))
        self.assertEqual(calls,["fallback","primary"])

    def test_capacity_bounds(self):
        self.assertEqual(auto.next_capacity(25,25,0,False),50)
        self.assertEqual(auto.next_capacity(50,50,0,False),100)
        self.assertEqual(auto.next_capacity(100,100,0,False),100)
        self.assertEqual(auto.next_capacity(25,5,5,True),12)
        self.assertEqual(auto.next_capacity(5,1,1,True),5)

if __name__=="__main__":
    unittest.main()
