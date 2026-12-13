'use strict';

const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
const {spawnSync} = require('child_process');
const {State, StateEngine, runG15MatrixCore, sha256} = require('../src');

let passed = 0;
let failed = 0;
function test(name, fn) {
	try {
		fn();
		passed++;
		console.log(`  ✓ ${name}`);
	} catch (error) {
		failed++;
		console.error(`  ✗ ${name}\n    ${error.stack}`);
	}
}

const cli = path.join(__dirname, '..', 'bin', 'cli.js');
function runCli(...args) {
	return spawnSync(process.execPath, [cli, '--state-engine', ...args], {encoding: 'utf8'});
}

test('starts observed with no transitions', () => {
	const engine = new StateEngine();
	assert.strictEqual(engine.state, State.OBSERVED);
	assert.deepStrictEqual(engine.history, ['OBSERVED']);
	assert.deepStrictEqual(engine.transitions, []);
});

for (const state of Object.values(State)) {
	test(`accepts ${state}`, () => {
		const engine = new StateEngine();
		engine.transition(state);
		assert.strictEqual(engine.state, state);
		assert.deepStrictEqual(engine.history, ['OBSERVED', state]);
	});
}

test('rejects invalid states without mutation', () => {
	const engine = new StateEngine();
	const before = engine.export_json();
	for (const state of [null, undefined, 'testing', 'toString', 1, {}]) {
		assert.throws(() => engine.transition(state), TypeError);
	}
	assert.strictEqual(engine.export_json(), before);
});

test('records ordered transitions and UTC timestamps', () => {
	const engine = new StateEngine();
	for (const state of [State.HYPOTHESIS, State.TESTING, State.VERIFIED]) engine.transition(state);
	assert.deepStrictEqual(engine.transitions.map(({from, to}) => [from, to]), [
		['OBSERVED', 'HYPOTHESIS'], ['HYPOTHESIS', 'TESTING'], ['TESTING', 'VERIFIED'],
	]);
	for (const {timestamp} of engine.transitions) {
		assert.strictEqual(new Date(timestamp).toISOString(), timestamp);
	}
});

test('exports state, history, transitions and hash', () => {
	const engine = new StateEngine();
	engine.transition(State.REFUTED);
	assert.deepStrictEqual(JSON.parse(engine.export_json()), {
		state: engine.state, history: engine.history, transitions: engine.transitions, hash: engine.get_hash(),
	});
});

test('hash is repeatable and covers the complete history', () => {
	const engine = new StateEngine();
	const initial = engine.get_hash();
	assert.match(initial, /^[a-f0-9]{64}$/);
	assert.strictEqual(initial, engine.get_hash());
	engine.transition(State.TESTING);
	assert.notStrictEqual(initial, engine.get_hash());
	const next = engine.get_hash();
	engine.transitions[0].timestamp = '2000-01-01T00:00:00.000Z';
	assert.notStrictEqual(next, engine.get_hash());
	assert.strictEqual(engine.get_hash(), '19a4d420a338a6f5bb982418b4ae22fd1fe64410fdae3f1601a6136501beae3b');
});

test('hash uses SHA-256 over compact JSON', () => {
	const engine = new StateEngine();
	const input = JSON.stringify({history: engine.history, transitions: engine.transitions});
	assert.strictEqual(engine.get_hash(), crypto.createHash('sha256').update(input).digest('hex'));
});

test('G15 matrix and compact JSON hash match the reference', () => {
	const {Q, sha256: digest} = runG15MatrixCore();
	assert.deepStrictEqual(Q, [[53, 74], [111, 164]]);
	assert.strictEqual(digest, 'e04b1d9de3578d93e71284cd0aca924777aa35c459c2dc30b2c4b08567138238');
	assert.strictEqual(digest, sha256(Q));
});

test('CLI handles zero and multiple transitions', () => {
	const empty = runCli();
	assert.strictEqual(empty.status, 0);
	assert.deepStrictEqual(JSON.parse(empty.stdout).transitions, []);
	const result = runCli('HYPOTHESIS', 'TESTING');
	assert.strictEqual(result.status, 0);
	assert.deepStrictEqual(JSON.parse(result.stdout).history, ['OBSERVED', 'HYPOTHESIS', 'TESTING']);
});

test('CLI rejects invalid states without emitting JSON', () => {
	const result = runCli('INVALID');
	assert.strictEqual(result.status, 1);
	assert.strictEqual(result.stdout, '');
	assert.match(result.stderr, /state must be a State/);
});

console.log(`\n${passed} passing, ${failed} failing`);
process.exit(failed > 0 ? 1 : 0);
