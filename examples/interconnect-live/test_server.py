import json
import sqlite3
import tempfile
import threading
import unittest
import urllib.request
from contextlib import closing
from pathlib import Path
from http.server import ThreadingHTTPServer
from server import Store, handler, normalize_windows_snapshot, JS

class InterconnectTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = Store(Path(self.tmp.name) / "events.db")
    def tearDown(self):
        self.tmp.cleanup()
    def test_persistence_and_links(self):
        self.store.append("01610-1", "note", "manual", "user", {"text":"alpha"})
        self.store.append("01610-2", "note", "manual", "user", {"text":"beta"})
        self.store.append("01610-1", "link", "manual", "user", {"target":"01610-2"})
        other = Store(self.store.path)
        self.assertEqual(other.snapshot()["links"], [("01610-1","01610-2")])
        self.assertEqual(other.verify()["count"], 3)
    def test_tampering_stops_writes(self):
        self.store.append("A", "note", "manual", "user", {"text":"original"})
        with closing(sqlite3.connect(self.store.path)) as db, db:
            db.execute("UPDATE events SET payload='{}' WHERE id=1")
        self.assertFalse(self.store.verify()["valid"])
        with self.assertRaises(RuntimeError):
            self.store.append("B","note","manual","user",{})
    def test_invalid_inputs(self):
        with self.assertRaises(ValueError):
            self.store.append("../escape","note","manual","user",{})
        with self.assertRaises(ValueError):
            self.store.append("A","link","manual","user",{"target":"B"})
    def test_concurrent_append(self):
        with __import__("concurrent.futures", fromlist=["ThreadPoolExecutor"]).ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(lambda i:self.store.append("A","note","manual","user",{"i":i}),range(12)))
        self.assertEqual(self.store.verify()["count"],12)
    def test_kugel_patch_persistence_and_atomic_link(self):
        for serial, name in (("01610-0001", "AVA"), ("01610-0002", "AVE")):
            self.store.append(serial, "module", "unknown", "registry", {"module":name})
        self.store.append("01610-0001", "kugel_update", "manual", "user_input", {"patch":{"alpha":1,"beta":2},"target":"01610-0002"})
        self.store.append("01610-0001", "kugel_update", "manual", "user_input", {"patch":{"alpha":3},"target":"01610-0002"})
        snap = Store(self.store.path).snapshot()
        kugel = next(k for k in snap["kugeln"] if k["serial"] == "01610-0001")
        self.assertEqual(kugel["name"], "AVA")
        self.assertEqual(kugel["data"], {"alpha":3,"beta":2})
        self.assertEqual(kugel["links"], ["01610-0002"])
        self.assertEqual(snap["integrity"]["count"], 4)
        with self.assertRaises(ValueError):
            self.store.append("01610-0001", "kugel_update", "manual", "user_input", {"patch":{"alpha":99},"target":"missing"})
        with self.assertRaises(ValueError):
            self.store.append("missing", "kugel_update", "manual", "user_input", {"patch":{"alpha":99}})
        with self.assertRaises(ValueError):
            self.store.append("01610-0001", "kugel_update", "manual", "user_input", {"patch":{"__proto__":{}}})
        self.assertEqual(self.store.verify()["count"], 4)

    def test_windows_missing_values_are_unknown(self):
        for raw in (None, {}, {"defender": 0, "firewall": []},
                    {"defender": "false", "firewall": [{"Name": "Public"}]}):
            data, state = normalize_windows_snapshot(raw)
            self.assertEqual(state, "unknown")
            self.assertIsNone(data["defender"])
            self.assertIsNone(data["firewall"])

    def test_windows_explicit_false_is_measured(self):
        profiles = [{"Name": "Public", "Enabled": False}]
        data, state = normalize_windows_snapshot({"defender": False, "firewall": profiles})
        self.assertEqual(state, "measured")
        self.assertIs(data["defender"], False)
        self.assertEqual(data["firewall"], profiles)
        data, state = normalize_windows_snapshot({"defender": None, "firewall": profiles})
        self.assertEqual(state, "unknown")
        self.assertEqual(data["firewall"], profiles)

    def test_dashboard_independent_refresh_registered(self):
        # Source-level check; actual browser timing requires a browser test.
        self.assertIn("setInterval(render,5000)", JS)
        self.assertIn("setInterval(refresh,15000)", JS)
        self.assertIn("Number.isFinite(age)", JS)

    def test_health_integrity_failure_http_503(self):
        self.store.append("A", "note", "manual", "user", {"text": "original"})
        with closing(sqlite3.connect(self.store.path)) as db, db:
            db.execute("UPDATE events SET payload='{}' WHERE id=1")
        http = ThreadingHTTPServer(("127.0.0.1", 0), handler(self.store, "evidence"))
        th = threading.Thread(target=http.serve_forever, daemon=True)
        th.start()
        try:
            with self.assertRaises(urllib.error.HTTPError) as error:
                urllib.request.urlopen("http://127.0.0.1:" + str(http.server_port) + "/health", timeout=3)
            self.assertEqual(error.exception.code, 503)
            with error.exception as response:
                self.assertFalse(json.load(response)["integrity"]["valid"])
        finally:
            http.shutdown()
            http.server_close()
            th.join()

    def test_http_and_sse(self):
        http = ThreadingHTTPServer(("127.0.0.1",0),handler(self.store,"dashboard"))
        http.stop_event = threading.Event()
        th = threading.Thread(target=http.serve_forever,daemon=True)
        th.start()
        base = "http://127.0.0.1:"+str(http.server_port)
        try:
            req=urllib.request.Request(base+"/api/note",data=b'{"serial":"A","text":"hello"}',headers={"Content-Type":"application/json","X-AVA-Local":"1"})
            with urllib.request.urlopen(req,timeout=3) as response:
                self.assertEqual(response.status,201)
            with urllib.request.urlopen(base+"/api/state",timeout=3) as response:
                self.assertEqual(json.load(response)["cards"][0]["data"]["text"],"hello")
            with urllib.request.urlopen(base+"/status",timeout=3) as response:
                status = json.load(response)
                self.assertTrue(status["integrity"]["valid"])
                self.assertEqual(status["status"][0]["sn"], "A")
                self.assertEqual(status["status"][0]["linkCount"], 0)
            with urllib.request.urlopen(base+"/events",timeout=3) as response:
                self.assertTrue(response.readline().startswith(b"data: "))
            forbidden=urllib.request.Request(base+"/api/note",data=b'{}',headers={"Content-Type":"application/json","Origin":"https://example.org","X-AVA-Local":"1"})
            with self.assertRaises(urllib.error.HTTPError) as error:
                urllib.request.urlopen(forbidden,timeout=3)
            self.assertEqual(error.exception.code,403)
        finally:
            http.stop_event.set()
            http.shutdown()
            http.server_close()
            th.join()
if __name__=="__main__":
    unittest.main()
