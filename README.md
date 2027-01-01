# AVA

A simple CLI task runner.

## Installation

```bash
npm install
```

## Usage

### As a CLI

```bash
npx ava "echo hello"
```

```bash
npx ava --safe-local-node
```

On Windows, this local read-only report queries Defender and firewall profile
status and records the collection time and source. On other platforms, or when
a query fails, those values remain `unknown`. It does not connect to another
computer; run it on the machine whose local status you want to inspect.

### Local monitoring services

`npm run local:start` starts three separate HTTP services, each bound only to
`127.0.0.1`: serial-numbered notes and links with a persistent SHA-256 chain
and SSE updates (`4174`), a read-only GitHub repository snapshot (`4175`), and
local Defender/firewall snapshots (`4176`). Set `AVA_GITHUB_REPOSITORY` to
`owner/repository` to enable GitHub polling. Polling is rate-limited, uses
unauthenticated GET requests, and never writes to GitHub. Notes and links are
stored in `~/.ava-local/notes-chain.jsonl` (or the equivalent home directory
on Windows); invalid or altered history prevents the notes service from
starting. `AVA_NOTES_PORT`, `AVA_GITHUB_PORT`, and `AVA_SECURITY_PORT` override
the default ports. These services expose no shell-command endpoint.

```bash
npx ava --repair-windows-system-files
```

```bash
npm run neuron:model
```

```bash
npm run neuron:sim
```

```bash
npm run g15
```

```bash
node bin/cli.js --avatar-01610
```

### As a library

```js
const { avatar01610Report, avatar01610Data } = require('ava');

console.log(avatar01610Report());
console.log(avatar01610Data().cycle);
```

```js
const { run } = require('ava');

const result = run('echo hello', { silent: true });
console.log(result.stdout); // "hello\n"
console.log(result.stderr); // ""
console.log(result.exitCode); // 0
```

```js
const { runSafeLocalNode } = require('ava');

const result = runSafeLocalNode();
console.log(result.paths.snapshotJson);
console.log(result.paths.portalHtml);
```

```js
const { repairWindowsSystemFilesReport } = require('ava');

console.log(repairWindowsSystemFilesReport());
```

```js
const { neuronModelReport, neuronModelData } = require('ava');

console.log(neuronModelReport());
console.log(neuronModelData().references.length); // 4
```

```js
const {simulateNeuron} = require('ava');

const trace = simulateNeuron({
  durationMs: 30,
  dt: 0.01,
  current: (timeMs) => (timeMs >= 5 && timeMs < 25 ? 10 : 0),
});

console.log(Math.max(...trace.map((sample) => sample.voltage)));
```

### Options

| Option   | Type    | Default         | Description                      |
|----------|---------|-----------------|----------------------------------|
| `silent` | boolean | `false`         | Suppress stdout output           |
| `cwd`    | string  | `process.cwd()` | Working directory for the command |

## Testing

```bash
npm test
```

The npm scripts above deliberately use the repository-local CLI. This avoids
accidentally resolving an unrelated npm package with the common name `ava`.

## Scientific prototypes

- [AVATAR–01610 DEVITO: Realität ist nicht flach](docs/avatar-01610-devito.md) -
  layered symbolic framework, evidence cycle, and quantum terms explicitly
  framed as metaphor.
- [AVA 01610 neuron-model analysis](docs/biologisch-plausible-neuronenmodelle.md) -
  German, source-grounded separation of the implemented prototype from future
  multi-compartment targets.
- [German narration script](docs/ava-01610-neuron-sprechtext.md) -
  complete spoken version prepared for MP3 production.
- [Hodgkin-Huxley teaching prototype](docs/hodgkin-huxley-prototype.md) -
  deterministic single-compartment membrane simulation with bounded inputs and
  regression tests. It is not a full pyramidal-cell model, learning system, or
  autonomous AVA/JARVIS agent.
- [AVA Voice Prototype](docs/ava-voice-prototype.md) - offline PCM effects using
  a creative radio-style profile; it does not capture or play audio.

- [AVA / AVO 01610 Scale Lab](docs/AVA-01610-scale-lab.md) - bounded, reproducible estimates for up to 690 million logical nodes; no infrastructure is created.
- [AVA G15 Matrix Core](docs/ava-g15-matrix-core.md) - dependency-free polynomial, inversion, commutator, weight-regulation, signal, and SHA-256 checks.
- [AVA / AVO 01610 Experiment Runbook](docs/AVA_01610_EXPERIMENT_RUNBOOK.md) - one-command Windows validation, the bounded scale model, and evidence boundaries.
- [AVA 01610 Safe Start Plan](docs/AVA_01610_SAFE_STARTPLAN.md) - read-only launcher inventory, SHA-256 evidence, privacy limits, and explicit AutoDefense guardrails.

## Security reference examples

- [Hardened C++ gRPC server](examples/grpc-secure/README.md) - mandatory mTLS,
  certificate-identity authorization, bounded resources, rate limiting, and
  signal-safe graceful shutdown.

## Windows recovery reference

- [Repair Windows system files from WinRE/WinPE](docs/repair-windows-system-files.md) -
  cautious reboot, BCD check, offline SFC/DISM order, and Startup Repair fallback.

## AVA Orbit · 01610–15769

3D-Globus mit öffentlichen Stations-Bahndaten, SGP4-Positionen, Zeitauswahl und CSV-Export. Start: `npm run orbit:start`, dann <http://127.0.0.1:4173> öffnen. Windows: `scripts\START_AVA_ORBIT.cmd`. Ohne Administratorrechte oder API-Schlüssel. [Anleitung, Datenquellen und Grenzen](docs/ava-orbit.md).


### Local services hardening (01610)

Health and snapshot responses expose freshness independently of SSE. Maximum age is twice the polling interval. GitHub retains the last successful timestamp on request failure. Security status `ok` means the expected measurement fields were available, not that every protection is enabled; missing fields yield `unknown`.

Notes use an exclusive per-write lock and a same-directory temporary file, synced before replacement. Stale writers must restart rather than overwrite newer history. A crash may leave a lock or temporary file; inspect and back up the store before manual recovery. Directory metadata durability and Windows filesystem behavior still require validation. Use one service instance per store.

Optional: set `AVA_NOTES_CHECKPOINT_PATH` to an independently protected JSON file containing a known-good positive `serial` and corresponding lowercase SHA-256 `hash`. Startup rejects a mismatch or shorter history. The service does not create, advance, or establish trust in this checkpoint. Rollback after that checkpoint remains possible. Retention and backups remain operator responsibilities.

SIGINT/SIGTERM stop polling and close HTTP/SSE listeners, with a five-second connection drain limit. In-flight upstream reads may finish within their own timeout. Incomplete final notes records are rejected, not silently repaired. No public bind, autostart, external AI adapter or GitHub writes are added.
