import importlib.util
from datetime import datetime, timedelta, timezone
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("automation",Path(__file__).with_name("automation-player-portraits.py"))
auto = importlib.util.module_from_spec(spec)
spec.loader.exec_module(auto)

class AutomationTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026,12,4,tzinfo=timezone.utc)
        self.a = {"id":"a","nameOriginal":"A Player","priority":"hallOfFame","born":"1970-01-01"}
        self.b = {"id":"b","nameOriginal":"B Player","priority":"all","born":"1970-01-02"}
        self.inventory = {"missing":[self.a,self.b]}

    def test_order_and_limit(self):
        self.assertEqual(auto.select(self.inventory,{},self.now,1),[self.a])

    def test_retries_and_identity_change(self):
        held = {"a":auto.record(self.a,"no_free_profile_image",{},self.now)}
        self.assertEqual(auto.select(self.inventory,held,self.now,2),[self.b])
        self.assertEqual(auto.select(self.inventory,held,self.now+timedelta(days=15),2),[self.a,self.b])
        changed = dict(self.a,born="1970-01-03")
        self.assertEqual(auto.select({"missing":[changed]},held,self.now,1),[changed])

    def test_transient_distinct_from_absence(self):
        fail = auto.record(self.a,"provider_error",{},self.now)
        miss = auto.record(self.a,"no_free_profile_image",{},self.now)
        self.assertLess(fail["nextAttempt"],miss["nextAttempt"])
        self.assertEqual(fail["attempts"],1)
        self.assertEqual(auto.record(self.a,"provider_error",fail,self.now)["attempts"],2)

    def test_provider_retry_is_due_on_next_cycle(self):
        first = auto.record(self.a,"provider_error",{},self.now)
        self.assertEqual(first["nextAttempt"],auto.iso(self.now+timedelta(hours=2)))
        self.assertEqual(auto.select(self.inventory,{"a":first},self.now+timedelta(hours=4),1),[self.a])
        repeated = auto.record(self.a,"provider_error",first,self.now+timedelta(hours=4))
        self.assertEqual(repeated["nextAttempt"],auto.iso(self.now+timedelta(hours=8)))
        self.assertTrue(auto.provider_outage("ValueError: maxlag"))
        self.assertTrue(auto.provider_outage("HTTP Error 429"))
        self.assertFalse(auto.provider_outage("birth_date_mismatch"))
        self.assertEqual(auto.record(self.a,"staged",first,self.now)["nextAttempt"],auto.iso(self.now+timedelta(hours=4)))

    def test_atomic_checkpoint(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp)/"nested"/"held.json"
            auto.save(p,{"a":{"reason":"not_found"}})
            self.assertEqual(auto.load(p),{"a":{"reason":"not_found"}})
            self.assertFalse(p.with_suffix(".tmp").exists())

    def test_empty_queue(self):
        self.assertEqual(auto.select({"missing":[]},{},self.now,10),[])

if __name__=="__main__":
    unittest.main()
