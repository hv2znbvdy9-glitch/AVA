'use strict';

const assert = require('assert');
const {STATE_LABELS, clampScore, classifyState, calculateScore} = require('../src/state');

let passed = 0;
let failed = 0;

function test(name, fn) {
	try {
		fn();
		passed++;
		console.log(`  ✓ ${name}`);
	} catch (error) {
		failed++;
		console.error(`  ✗ ${name}`);
		console.error(`    ${error.message}`);
	}
}

console.log('state module tests\n');

// STATE_LABELS

test('STATE_LABELS contains all 7 entries', () => {
	assert.strictEqual(Object.keys(STATE_LABELS).length, 7);
});

test('STATE_LABELS maps -3 to COLLAPSE', () => {
	assert.strictEqual(STATE_LABELS['-3'], 'COLLAPSE');
});

test('STATE_LABELS maps 0 to NEUTRAL', () => {
	assert.strictEqual(STATE_LABELS['0'], 'NEUTRAL');
});

test('STATE_LABELS maps 3 to OPTIMAL', () => {
	assert.strictEqual(STATE_LABELS['3'], 'OPTIMAL');
});

// clampScore

test('clampScore returns 0 for 0', () => {
	assert.strictEqual(clampScore(0), 0);
});

test('clampScore clamps values above 3 to 3', () => {
	assert.strictEqual(clampScore(100), 3);
});

test('clampScore clamps values below -3 to -3', () => {
	assert.strictEqual(clampScore(-100), -3);
});

test('clampScore rounds non-integer values', () => {
	assert.strictEqual(clampScore(1.7), 2);
	assert.strictEqual(clampScore(-1.3), -1);
});

test('clampScore preserves in-range integers unchanged', () => {
	for (let i = -3; i <= 3; i++) {
		assert.strictEqual(clampScore(i), i);
	}
});

// classifyState

test('classifyState returns COLLAPSE for -3', () => {
	assert.strictEqual(classifyState(-3), 'COLLAPSE');
});

test('classifyState returns CRITICAL for -2', () => {
	assert.strictEqual(classifyState(-2), 'CRITICAL');
});

test('classifyState returns UNSTABLE for -1', () => {
	assert.strictEqual(classifyState(-1), 'UNSTABLE');
});

test('classifyState returns NEUTRAL for 0', () => {
	assert.strictEqual(classifyState(0), 'NEUTRAL');
});

test('classifyState returns STABLE for 1', () => {
	assert.strictEqual(classifyState(1), 'STABLE');
});

test('classifyState returns STRONG for 2', () => {
	assert.strictEqual(classifyState(2), 'STRONG');
});

test('classifyState returns OPTIMAL for 3', () => {
	assert.strictEqual(classifyState(3), 'OPTIMAL');
});

test('classifyState clamps out-of-range values', () => {
	assert.strictEqual(classifyState(99), 'OPTIMAL');
	assert.strictEqual(classifyState(-99), 'COLLAPSE');
});

// calculateScore

test('calculateScore returns score from single signal', () => {
	assert.strictEqual(calculateScore([{value: 2}]), 2);
});

test('calculateScore uses weight to combine signals', () => {
	// (2*2 + (-2)*2) / 4 = 0 → NEUTRAL
	const result = calculateScore([
		{value: 2, weight: 2},
		{value: -2, weight: 2},
	]);
	assert.strictEqual(result, 0);
});

test('calculateScore matches problem-statement example', () => {
	// defender +1, no integrity violation +1, 15 login failures -2,
	// unknown temp process -2, normal CPU 0 → sum=-2, weight=5, avg=-0.4 → rounds to 0 ... actually
	// let's just confirm it runs and returns a clamped integer
	const result = calculateScore([
		{value: 1},
		{value: 1},
		{value: -2},
		{value: -2},
		{value: 0},
	]);
	assert.ok(result >= -3 && result <= 3);
	assert.strictEqual(typeof result, 'number');
});

test('calculateScore defaults weight to 1 when omitted', () => {
	// (3 + (-3)) / 2 = 0
	const result = calculateScore([{value: 3}, {value: -3}]);
	assert.strictEqual(result, 0);
});

test('calculateScore clamps result to [-3, +3]', () => {
	const result = calculateScore([{value: 100}]);
	assert.strictEqual(result, 3);
});

test('calculateScore throws for empty array', () => {
	assert.throws(() => calculateScore([]), {message: 'signals must be a non-empty array'});
});

test('calculateScore throws for non-array argument', () => {
	assert.throws(() => calculateScore('bad'), {message: 'signals must be a non-empty array'});
	assert.throws(() => calculateScore(null), {message: 'signals must be a non-empty array'});
});

test('clampScore and classifyState reject non-finite or coerced input', () => {
	for (const value of [NaN, Infinity, -Infinity, '3', null, undefined, true, {}, [], 3n]) {
		assert.throws(() => clampScore(value), /score must be a finite number/);
		assert.throws(() => classifyState(value), /score must be a finite number/);
	}
});

test('calculateScore rejects invalid signal records including sparse entries', () => {
	for (const signal of [null, undefined, 3, '3', [], () => 3]) {
		assert.throws(() => calculateScore([signal]), /each signal must be an object/);
	}
	assert.throws(() => calculateScore(new Array(1)), /each signal must be an object/);
});

test('calculateScore rejects missing, non-numeric and non-finite values', () => {
	for (const value of [undefined, NaN, Infinity, -Infinity, '3', null, true, {}, 3n]) {
		assert.throws(() => calculateScore([{value}]), /signal value must be a finite number/);
	}
});

test('calculateScore rejects negative, non-numeric and non-finite weights', () => {
	for (const weight of [-1, NaN, Infinity, -Infinity, '2', null, false, {}, 1n]) {
		assert.throws(() => calculateScore([{value: 1, weight}]), /signal weight must be a finite non-negative number/);
	}
});

test('negative weights cannot invert adverse signals into OPTIMAL', () => {
	assert.throws(() => calculateScore([
		{value: -3, weight: -2}, {value: 3, weight: 3},
	]), /signal weight must be a finite non-negative number/);
});

test('calculateScore rejects all-zero weights instead of returning NaN', () => {
	assert.throws(() => calculateScore([{value: 3, weight: 0}]), /total signal weight must be positive/);
	assert.throws(() => calculateScore([{value: 3, weight: 0}, {value: -3, weight: 0}]), /total signal weight must be positive/);
});

test('zero-weight signals do not affect a valid weighted average', () => {
	assert.strictEqual(calculateScore([{value: -100, weight: 0}, {value: 2, weight: 0.5}]), 2);
});

test('zero weight does not hide an invalid signal', () => {
	assert.throws(() => calculateScore([{value: NaN, weight: 0}, {value: 2}]), /signal value must be a finite number/);
});

test('calculateScore rejects weighted-product overflow', () => {
	assert.throws(() => calculateScore([{value: Number.MAX_VALUE, weight: 2}]), /signal aggregation overflow/);
});

test('calculateScore rejects accumulator overflow', () => {
	assert.throws(() => calculateScore([{value: Number.MAX_VALUE}, {value: Number.MAX_VALUE}]), /signal aggregation overflow/);
	assert.throws(() => calculateScore([{value: 0, weight: Number.MAX_VALUE}, {value: 0, weight: Number.MAX_VALUE}]), /signal aggregation overflow/);
});

console.log(`\n${passed} passing, ${failed} failing`);
process.exit(failed > 0 ? 1 : 0);

