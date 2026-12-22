# AVA Interconnect Live

A dependency-free, local status dashboard using SQLite for persistence and
Server-Sent Events (SSE) for live updates. The server binds only to
`127.0.0.1`; it does not expose a network listener to other machines or execute
shell commands.

Run from the repository root:

```powershell
py -3 examples\interconnect-live\server.py
```

Open <http://127.0.0.1:8765>. Module data is stored in
`~/.ava/interconnect-live.sqlite3` (the user's home directory). To select a
different database or port, use `--database PATH` and `--port PORT`.

The read-only dashboard receives an initial snapshot at `/events` and live
`kugel-changed` events after JSON updates. Update a known module with a
`POST /api/modules/<serial-number>/update` body containing `newData` and an
optional `linkTo`. The request accepts JSON data only; it has no command
execution endpoint.

Run the standard-library tests from the repository root:

```powershell
py -3 -m unittest discover -s examples/interconnect-live -p test_server.py -v
```

SQLite persistence and update delivery are covered by the tests. Long-duration
database load and deployment behavior have not been evaluated.
