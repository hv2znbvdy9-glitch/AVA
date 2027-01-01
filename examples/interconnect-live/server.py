#!/usr/bin/env python3
"""AVA Interconnect: local monitoring, persistent evidence, SSE dashboard."""
import hashlib
import json
import os
import re
import sqlite3
import subprocess
import threading
import time
import urllib.error
import urllib.request
from contextlib import closing
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

OWNER = "hv2znbvdy9-glitch"
REPOS = ("AVA", "AVA-007", "DEVITO", "ava-integration-core",
         "ava-neuro-node", "neuro-node-core", "ava-arch")
MODULES = ("AVA", "AVE", "LEA", "NEURO", "JARVIS", "SOPHIA", "QUANTUM",
           "GHZ-37D", "TANGLE", "VIV", "ORBIT", "SOC")
PORTS = (8765, 8766, 8767)
ZERO = "0" * 64
SERIAL = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}\Z")


def utc():
    return datetime.now(timezone.utc).isoformat()


def canonical(obj):
    return json.dumps(obj, sort_keys=True, ensure_ascii=False,
                      separators=(",", ":"), allow_nan=False)


def digest(previous, event):
    return hashlib.sha256((previous + canonical(event)).encode("utf-8")).hexdigest()


class Store:
    def __init__(self, path):
        self.path = path
        with closing(self.connect()) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, payload TEXT NOT NULL, previous TEXT NOT NULL, hash TEXT NOT NULL)")

    def connect(self):
        return sqlite3.connect(self.path, timeout=10)

    def verify(self, db=None):
        if db is None:
            with closing(self.connect()) as conn:
                return self.verify(conn)
        previous = ZERO
        expected_id = 1
        for n, raw, prev, h in db.execute("SELECT id,payload,previous,hash FROM events ORDER BY id"):
            try:
                valid = n == expected_id and prev == previous and h == digest(previous, json.loads(raw))
            except (ValueError, TypeError):
                valid = False
            if not valid:
                return {"valid": False, "first_invalid": n}
            previous, expected_id = h, expected_id + 1
        return {"valid": True, "count": expected_id - 1, "head": previous}

    def append(self, serial, kind, state, source, data):
        if not isinstance(serial, str) or not SERIAL.fullmatch(serial):
            raise ValueError("invalid serial")
        if not isinstance(data, dict):
            raise ValueError("data must be object")
        event = dict(serial=serial, kind=kind, state=state, source=source,
                     timestamp=utc(), data=data)
        raw = canonical(event)
        if len(raw.encode("utf-8")) > 16000:
            raise ValueError("event too large")
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            v = self.verify(db)
            if not v["valid"]:
                raise RuntimeError("integrity failure: write stopped")
            if kind == "kugel_update":
                patch = data.get("patch")
                target = data.get("target")
                if not isinstance(patch, dict) or not patch or len(patch) > 32:
                    raise ValueError("invalid patch")
                if any(not isinstance(k, str) or not SERIAL.fullmatch(k) or k in ("__proto__", "constructor", "prototype") for k in patch):
                    raise ValueError("invalid patch key")
                known = {json.loads(r[0])["serial"] for r in db.execute("SELECT payload FROM events")}
                if serial not in known or (target is not None and (not isinstance(target, str) or target == serial or target not in known)):
                    raise ValueError("unknown serial or invalid target")
            if kind == "link":
                target = data.get("target")
                known = {json.loads(r[0])["serial"] for r in db.execute("SELECT payload FROM events")}
                if target == serial or serial not in known or target not in known:
                    raise ValueError("link requires two different existing serials")
            h = digest(v["head"], event)
            db.execute("INSERT INTO events(payload,previous,hash) VALUES(?,?,?)",
                       (raw, v["head"], h))
            return h

    def snapshot(self):
        with closing(self.connect()) as db:
            db.execute("BEGIN")
            v = self.verify(db)
            if not v["valid"]:
                return {"integrity": v, "cards": [], "kugeln": [], "links": [], "recent": [], "revision": -1}
            rows = db.execute("SELECT id,payload,previous,hash FROM events ORDER BY id").fetchall()
        cards, links, recent, registry = {}, set(), [], {}
        for n, raw, prev, h in rows:
            e = json.loads(raw)
            e.update(id=n, previous=prev, hash=h)
            serial = e["serial"]
            kugel = registry.setdefault(serial, {"serial": serial, "name": serial, "data": {}, "links": [], "last_update": None})
            if e["kind"] == "module":
                kugel["name"] = e["data"].get("module", serial)
            if e["kind"] == "kugel_update":
                kugel["data"].update(e["data"]["patch"])
                kugel["last_update"] = e["timestamp"]
                if e["data"].get("target") is not None:
                    links.add((serial, e["data"]["target"]))
            elif e["kind"] == "link":
                links.add((serial, e["data"]["target"]))
            else:
                key = (e["serial"], e["kind"])
                cards[key] = e
            recent.append(e)
        for source, target in sorted(links):
            registry[source]["links"].append(target)
        return {"integrity": v, "cards": list(cards.values()), "kugeln": list(registry.values()),
                "links": sorted(links), "recent": recent[-100:], "revision": v["count"]}


def github_check(store, token=""):
    for repo in REPOS:
        headers = {"User-Agent": "AVA-Interconnect/1.0", "Accept": "application/vnd.github+json"}
        if token:
            headers["Authorization"] = "Bearer " + token
        url = "https://api.github.com/repos/" + OWNER + "/" + repo
        req = urllib.request.Request(url, headers=headers)
        try:
            # No redirects: do not forward credentials to a different host.
            class NoRedirect(urllib.request.HTTPRedirectHandler):
                def redirect_request(self, *args, **kwargs):
                    return None
            opener = urllib.request.build_opener(NoRedirect())
            with opener.open(req, timeout=10) as response:
                obj = json.loads(response.read(262144))
                data = {"repository": repo, "branch": obj.get("default_branch"),
                        "pushed_at": obj.get("pushed_at"), "http_status": response.status}
                state = "reachable"
            # Latest workflow is a historical run, never proof that a service is live.
            run_req = urllib.request.Request(url + "/actions/runs?per_page=1", headers=headers)
            try:
                with opener.open(run_req, timeout=10) as response:
                    runs = json.loads(response.read(262144)).get("workflow_runs", [])
                run = runs[0] if runs else {}
                data["latest_workflow"] = {k: run.get(k) for k in ("id", "status", "conclusion", "head_sha", "updated_at")} if run else None
            except (OSError, ValueError):
                data["latest_workflow"] = None
        except urllib.error.HTTPError as error:
            data, state = {"repository": repo, "http_status": error.code}, "unknown"
            if error.code in (403, 429):
                store.append("GH-" + repo, "github", state, "github_api", data)
                return max(900, min(3600, int(error.headers.get("Retry-After", "900")))) if error.headers.get("Retry-After", "").isdigit() else 900
        except (OSError, ValueError):
            data, state = {"repository": repo, "reason": "request failed"}, "unknown"
        store.append("GH-" + repo, "github", state, "github_api", data)
    return 900


def normalize_windows_snapshot(raw):
    """Missing or malformed measurements are unknown, not disabled."""
    if not isinstance(raw, dict):
        return {"defender": None, "firewall": None}, "unknown"
    defender = raw.get("defender")
    if type(defender) is not bool:
        defender = None
    profiles = raw.get("firewall")
    if (not isinstance(profiles, list) or not profiles or
        any(not isinstance(p, dict) or not isinstance(p.get("Name"), str)
            or not p["Name"] or type(p.get("Enabled")) is not bool
            for p in profiles)):
        profiles = None
    return {"defender": defender, "firewall": profiles}, (
        "measured" if defender is not None and profiles is not None else "unknown")


def windows_check(store):
    data = {"defender": None, "firewall": None}
    if os.name == "nt":
        command = "$ErrorActionPreference='Stop'; $d=$null; $f=$null; try { $d=(Get-MpComputerStatus).RealTimeProtectionEnabled } catch {}; try { $f=@(Get-NetFirewallProfile | Select-Object Name,Enabled) } catch {}; [pscustomobject]@{defender=$d;firewall=$f} | ConvertTo-Json -Compress -Depth 4"
        try:
            system_root = os.environ.get("SystemRoot", r"C:\Windows")
            exe = str(Path(system_root) / "System32/WindowsPowerShell/v1.0/powershell.exe")
            result = subprocess.run([exe, "-NoProfile", "-NonInteractive", "-Command", command],
                                    capture_output=True, text=True, timeout=25, check=True)
            data, state = normalize_windows_snapshot(json.loads(result.stdout))
        except (OSError, subprocess.SubprocessError, ValueError):
            state = "unknown"
    else:
        state = "unknown"
        data["reason"] = "not running on Windows"
    store.append("01610-SOC", "snapshot", state, "local_read_only", data)


def periodic(store, stop, task, delay):
    while not stop.is_set():
        try:
            delay = task(store) or delay
        except Exception as error:
            print("monitor stopped:", type(error).__name__, flush=True)
            return
        stop.wait(delay)


HTML = """<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AVA Interconnect</title><style>
body{background:#07101b;color:#e5f5ff;font:16px system-ui;margin:0;padding:24px}main{max-width:1100px;margin:auto}h1{color:#75ebd1}small{color:#9baec3}input,textarea,button{box-sizing:border-box;font:inherit;padding:10px;border:1px solid #456;border-radius:8px;background:#102234;color:#fff;max-width:100%}form{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}textarea{width:100%}button{cursor:pointer}#cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}.card{border:1px solid #345;border-radius:14px;padding:14px;background:#0d1b2b;overflow-wrap:anywhere}.ball{display:inline-block;width:14px;height:14px;border-radius:50%;background:#a4a8b7;margin-right:8px}.reachable,.measured{background:#50d5a5}.unknown{background:#e8bc5c}pre{white-space:pre-wrap;overflow-wrap:anywhere}a{color:#75ebd1}</style>
<main><small>01610 / NACHHALL / LOCAL ONLY</small><h1>AVA · INTERCONNECT</h1><p id="connection">Verbindung wird aufgebaut …</p><p id="integrity"></p><nav><a href="/">Dashboard</a> · <a href="/documents">Dokumentation</a> · <a href="/api/export">JSON-Export (letzte 100 Ereignisse)</a></nav><h2>Informationskugeln</h2><input id="query" placeholder="Seriennummer oder Inhalt suchen"><section id="cards"></section><h2>Dokument speichern</h2><form id="note"><input name="serial" required maxlength="64" placeholder="01610-0001"><textarea name="text" required maxlength="2000" placeholder="Notiz (manuelle Eingabe, kein Messnachweis)"></textarea><button>Speichern</button></form><h2>Kugeln verknüpfen</h2><form id="link"><input name="serial" required placeholder="Quell-Seriennummer"><input name="target" required placeholder="Ziel-Seriennummer"><button>Verknüpfen</button></form><h2>Kugel-Daten aktualisieren</h2><form id="kugel"><input name="serial" required maxlength="64" placeholder="Bestehende Seriennummer"><textarea name="patch" required maxlength="6000" placeholder='{"beschreibung":"Notiz"}'></textarea><input name="target" placeholder="Optional: Ziel-Seriennummer"><button>Update speichern</button></form><pre id="registry"></pre><p id="notice"></p><pre id="links"></pre><h2>Letzte Ereignisse</h2><pre id="recent"></pre></main><script src="/app.js"></script></html>"""

JS = """'use strict';
const $=id=>document.getElementById(id); let snapshot=null;
function render(){if(!snapshot)return;const q=$('query').value.toLowerCase();$('cards').replaceChildren();for(const e of snapshot.cards){if(!JSON.stringify(e).toLowerCase().includes(q))continue;const card=document.createElement('article');card.className='card';const h=document.createElement('h3');const b=document.createElement('span');b.className='ball '+e.state;h.append(b,document.createTextNode(e.serial));const p=document.createElement('p');const age=(Date.now()-Date.parse(e.timestamp))/1000;const measuredKind=e.kind==='github'||e.kind==='snapshot';const stale=measuredKind&&(!Number.isFinite(age)||age<0||(e.kind==='github'&&age>1800)||(e.kind==='snapshot'&&age>180));if(stale)b.className='ball unknown';p.textContent=e.kind+' · '+(stale?'stale / unknown':e.state)+' · '+e.source;const t=document.createElement('small');t.textContent=e.timestamp;const d=document.createElement('pre');d.textContent=JSON.stringify(e.data,null,2);card.append(h,p,t,d);$('cards').append(card)}$('integrity').textContent=snapshot.integrity.valid?'AVE: Hashkette gültig · '+snapshot.integrity.count+' Ereignisse':'AVE: Integritätsfehler – Schreibstopp';$('registry').textContent=JSON.stringify((snapshot.kugeln||[]).filter(k=>JSON.stringify(k).toLowerCase().includes(q)),null,2);$('links').textContent=JSON.stringify(snapshot.links,null,2);$('recent').textContent=snapshot.recent.slice(-10).reverse().map(e=>e.timestamp+' '+e.serial+' '+e.kind+' '+e.state).join('\\n')}
let refreshing=false;async function refresh(){if(refreshing)return;refreshing=true;try{const r=await fetch('/api/state',{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);snapshot=await r.json();render()}catch(e){$('connection').textContent='Datenabruf fehlgeschlagen: '+e.message}finally{refreshing=false}}
$('query').oninput=render;const stream=new EventSource('/events');stream.onopen=()=>{$('connection').textContent='Lokaler Ereignisstrom verbunden';refresh()};stream.onmessage=refresh;stream.onerror=()=>{$('connection').textContent='Ereignisstrom unterbrochen – Wiederverbindung läuft'};
for(const kind of ['note','link','kugel']){$(kind).onsubmit=async e=>{e.preventDefault();try{const data=Object.fromEntries(new FormData(e.target));if(kind==='kugel'){data.patch=JSON.parse(data.patch);if(!data.target)delete data.target}const r=await fetch('/api/'+kind,{method:'POST',headers:{'Content-Type':'application/json','X-AVA-Local':'1'},body:JSON.stringify(data)});const result=await r.json();if(!r.ok)throw Error(result.error);$('notice').textContent='Gespeichert: '+result.hash;e.target.reset();refresh()}catch(err){$('notice').textContent=err.message}}}
setInterval(render,5000);setInterval(refresh,15000);refresh();"""


def handler(store, role):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt, *args):
            pass

        def allowed_host(self):
            return self.headers.get("Host") in ("127.0.0.1:" + str(self.server.server_port),
                                                "localhost:" + str(self.server.server_port))

        def send_data(self, status, body, content_type="application/json; charset=utf-8"):
            if not isinstance(body, str):
                body = canonical(body)
            raw = body.encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self):
            if not self.allowed_host():
                return self.send_data(403, {"error": "host rejected"})
            path = urlsplit(self.path).path
            if path == "/health":
                integrity = store.verify()
                return self.send_data(200 if integrity["valid"] else 503, {"service": role, "timestamp": utc(), "integrity": integrity})
            if role == "dashboard" and path == "/status":
                snap = store.snapshot()
                return self.send_data(200 if snap["integrity"]["valid"] else 503, {
                    "timestamp": utc(), "integrity": snap["integrity"],
                    "revision": snap["revision"],
                    "status": [{"sn": k["serial"], "name": k["name"],
                                "dataKeys": sorted(k["data"]), "linkCount": len(k["links"])}
                               for k in snap["kugeln"]]})
            if role == "dashboard" and path in ("/", "/documents"):
                return self.send_data(200, HTML, "text/html; charset=utf-8")
            if role == "dashboard" and path == "/app.js":
                return self.send_data(200, JS, "application/javascript; charset=utf-8")
            if role == "dashboard" and path == "/events":
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                last = None
                try:
                    while not self.server.stop_event.is_set():
                        v = store.verify()
                        revision = v.get("head", "invalid")
                        if revision != last:
                            self.wfile.write(("data: " + canonical(v) + "\n\n").encode())
                            last = revision
                        else:
                            self.wfile.write(b": heartbeat\n\n")
                        self.wfile.flush()
                        self.server.stop_event.wait(5)
                except (OSError, ConnectionError):
                    pass
                return
            if role == "dashboard" and path in ("/api/state", "/api/export"):
                return self.send_data(200, store.snapshot())
            if role == "evidence" and path == "/api/evidence":
                return self.send_data(200, store.snapshot())
            if role == "github" and path == "/api/github":
                s = store.snapshot()
                return self.send_data(200, {"integrity": s["integrity"], "repositories": [e for e in s["cards"] if e["kind"] == "github"]})
            return self.send_data(404, {"error": "not found"})

        def do_POST(self):
            origin = self.headers.get("Origin")
            if (role != "dashboard" or not self.allowed_host() or
                origin not in ("http://" + self.headers.get("Host", ""), None) or
                self.headers.get("X-AVA-Local") != "1" or
                self.headers.get("Content-Type") != "application/json"):
                return self.send_data(403, {"error": "local same-origin JSON only"})
            path = urlsplit(self.path).path
            if path not in ("/api/note", "/api/link", "/api/kugel"):
                return self.send_data(404, {"error": "not found"})
            try:
                n = int(self.headers.get("Content-Length", "0"))
                if not 0 < n <= 8192:
                    raise ValueError("invalid body size")
                obj = json.loads(self.rfile.read(n))
                if not isinstance(obj, dict):
                    raise ValueError("object required")
                serial = obj.get("serial")
                if path == "/api/note":
                    value = obj.get("text")
                    if not isinstance(value, str) or not value.strip() or len(value) > 2000:
                        raise ValueError("invalid note")
                    h = store.append(serial, "note", "manual", "user_input", {"text": value})
                elif path == "/api/kugel":
                    if set(obj) - {"serial", "patch", "target"}:
                        raise ValueError("unexpected field")
                    h = store.append(serial, "kugel_update", "manual", "user_input", {"patch": obj.get("patch"), "target": obj.get("target")})
                else:
                    target = obj.get("target")
                    if not isinstance(target, str) or not SERIAL.fullmatch(target):
                        raise ValueError("invalid target")
                    h = store.append(serial, "link", "manual", "user_input", {"target": target})
                return self.send_data(201, {"hash": h})
            except (ValueError, TypeError):
                return self.send_data(400, {"error": "invalid input or missing link target"})
            except RuntimeError:
                return self.send_data(409, {"error": "integrity failure"})
    return Handler


def main():
    root = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "AVA-Interconnect"
    root.mkdir(parents=True, exist_ok=True)
    store = Store(root / "events.sqlite3")
    if not store.verify()["valid"]:
        raise SystemExit("Integrity failure; refusing startup.")
    if store.verify()["count"] == 0:
        for i, module in enumerate(MODULES, 1):
            store.append("01610-%04d" % i, "module", "unknown", "registry", {"module": module, "execution": "not_verified"})
    stop = threading.Event()
    servers = []
    try:
        for port, role in zip(PORTS, ("dashboard", "evidence", "github")):
            server = ThreadingHTTPServer(("127.0.0.1", port), handler(store, role))
            server.stop_event = stop
            servers.append(server)
        for server in servers:
            threading.Thread(target=server.serve_forever, daemon=True).start()
        token = os.environ.get("AVA_GITHUB_READ_TOKEN", "")
        threading.Thread(target=periodic, args=(store, stop, lambda s: github_check(s, token), 900), daemon=True).start()
        threading.Thread(target=periodic, args=(store, stop, windows_check, 60), daemon=True).start()
        print("AVA dashboard: http://127.0.0.1:8765", flush=True)
        while not stop.wait(1):
            pass
    except KeyboardInterrupt:
        pass
    finally:
        stop.set()
        for server in servers:
            server.server_close()


if __name__ == "__main__":
    main()
