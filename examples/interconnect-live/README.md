# AVA Interconnect Live (01610)
 
Local prototype: three loopback HTTP services in one Python process. No external
dependency, no public deployment, no remote command execution. Requires Python 3.10+.

## Start (Windows)
From the repository root:
```cmd
py -3 examples\interconnect-live\server.py
```
Open http://127.0.0.1:8765 on the same laptop. Ctrl+C stops the process. The
services do not start on boot; the laptop must stay running.

| Port | Endpoint | Purpose |
| --- | --- | --- |
| 8765 | /, /documents, /events | dashboard, notes, serial links, SSE |
| 8766 | /api/evidence | local evidence snapshot |
| 8767 | /api/github | cached GitHub metadata and latest workflow per repo |

The GitHub worker reads seven explicitly allowlisted repositories every 15
minutes, respecting HTTP rate-limit errors with a delay. A public unauthenticated
request may fail; an optional AVA_GITHUB_READ_TOKEN environment variable must
contain a least-privilege read-only token, never commit it. The token is sent only
to api.github.com; the local database is not uploaded. The latest workflow is
historical evidence, not a live-service health check and not an exhaustive
execution inventory. No GitHub writes or workflow triggers.

On Windows the worker queries Defender real-time protection and firewall profiles
every 60 seconds with a fixed, read-only PowerShell command. Unsupported platforms,
permission errors, or timeouts yield unknown. No baselines or delta analysis yet.
No data from a different machine. No connection to Snapchat, Siri or other AI
services: their registry records remain unknown until a specific authorized
adapter is implemented. No command execution from HTTP and no changes to src/run.js.

Manual notes and serial links are stored in SQLite at
%LOCALAPPDATA%\AVA-Interconnect\events.sqlite3 (home directory fallback).
Notes are marked manual, not verified evidence. The UI exports current cards and
the last 100 events, not a complete database backup. The SHA-256 chain detects
inconsistent history but cannot establish authenticity or detect a fully
rewritten chain or truncation without an external trusted checkpoint. Do not
store secrets in notes. Loopback and Host/origin checks reduce remote browser
access but do not protect against other local processes or users. Do not bind
these servers to a public interface. The demo has no retention limit, and full
chain verification costs grow with history; long-running production deployment
requires retention, trusted checkpoints, access control and load testing.

## Tests
```cmd
py -3 -m unittest discover -s examples/interconnect-live -p test_server.py -v
```
Tests use temporary databases and loopback only; no external API or Windows
security queries. CI tests the isolated prototype, not a deployed service.

## Persistent Kugel registry

Use the dashboard's Kugel-Daten form to update an existing serial. The local
POST /api/kugel accepts JSON such as
`{"serial":"01610-0001","patch":{"description":"test"},"target":"01610-0002"}`
with the same-origin JSON protections and X-AVA-Local header. The optional target
must already exist and differ from the source. Top-level fields are merged
(last write wins per field); links are deduplicated. Patch and optional link
are committed together as a single hash-chained event. The registry is rebuilt
from SQLite after restart, and connected dashboards refresh through SSE. Manual
patches are descriptive user input, not verified execution or security status.
No WebSocket or Socket.IO dependency is required.

## Evidence freshness and health

The dashboard recomputes age every five seconds and independently requests its
cached state every fifteen seconds, even without SSE events. This is not a new
Windows or GitHub measurement. Windows data is unknown if either measurement is
missing or malformed; an explicitly measured false remains false. Invalid hash
history returns HTTP 503 at /health. The watchdog does not follow redirects and
never restarts services or executes commands. These corrections do not provide
production hosting, external AI adapters, full workflow inventory or trusted
external checkpoints. A successful CI run is still required before acceptance.
