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
npm run state-engine -- HYPOTHESIS TESTING VERIFIED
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

### State engine

```js
const {State, StateEngine} = require('ava');
const engine = new StateEngine(); // OBSERVED
engine.transition(State.HYPOTHESIS);
engine.transition(State.TESTING);
console.log(engine.get_hash());    // SHA-256 hex
console.log(engine.export_json()); // JSON string
```

The Python API is also available as `from ava import State, StateEngine`;
its `get_hash()` returns a Python hashlib object (use `.hexdigest()`).
Both implementations accept any of the five states, including repeated or
backward transitions, and reject invalid values without changing the engine.
The CLI accepts uppercase state names after `--state-engine` and prints the
export, or exits nonzero for an invalid state.

The export contains `state`, `history` (including the initial `OBSERVED`),
`transitions` (ordered `{from, to, timestamp}` records, UTC ISO 8601), and
`hash`. The digest is SHA-256 of UTF-8 compact JSON containing `history` then
`transitions`, with transition keys in the order shown. Timestamps are part
of the digest, so independently timed runs need not match. This digest replaces
the earlier Python history-only digest; it is a checksum, not authentication
or immutable storage. Preserve the exported records and their ordering to
reproduce it.

For the G15 reference, `runG15MatrixCore()` computes
`A³ + 2A² + 2I = A V A + 2I` for `V = A + 2I`, yielding
`[[53,74],[111,164]]`. `sha256(Q)` hashes compact JSON and yields
`e04b1d9de3578d93e71284cd0aca924777aa35c459c2dc30b2c4b08567138238`.
Python's `ava.g15_core.calculate` and `ava.ave_integrity.serialize` provide
the corresponding exact-integer calculation and encoding. The PowerShell
example's `ConvertTo-Json` formatting and pipeline enumeration may produce
different bytes; use `ConvertTo-Json -InputObject $Q -Depth 3 -Compress`
and hash its UTF-8 output to compare the compact representation. The
separate `ava.crypto_core` AES-GCM example is not key management; the state
engine does not encrypt or authenticate its history.

### Options

| Option   | Type    | Default         | Description                      |
|----------|---------|-----------------|----------------------------------|
| `silent` | boolean | `false`         | Suppress stdout output           |
| `cwd`    | string  | `process.cwd()` | Working directory for the command |

## Testing

```bash
npm test
PYTHONDONTWRITEBYTECODE=1 python -m unittest discover -s tests -p test_state_engine.py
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
