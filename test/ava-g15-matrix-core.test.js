'use strict';

const assert = require('assert');
const path = require('path');
const {execFileSync} = require('child_process');
const {
	G15_A,
	G15_V,
	matrixMultiply,
	matrixVectorMultiply,
	g15Polynomial,
	inverseMatrix,
	matricesEqual,
	commutator,
	adaptiveWeightDerivative,
	simulateWeightRegulation,
	compareSyntheticSignals,
	sha256,
	runG15MatrixCore,
} = require('../src/ava-g15-matrix-core');
const library = require('../src');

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

console.log('AVA G15 matrix core tests\n');

test('matrix polynomial equals the G15 reference value', () => {
	assert.deepStrictEqual(g15Polynomial(G15_A), [[53, 74], [111, 164]]);
});

test('A V A plus 2I factorization equals the polynomial', () => {
	const factorized = matrixMultiply(matrixMultiply(G15_A, G15_V), G15_A);
	factorized[0][0] += 2;
	factorized[0][1] += 0;
	factorized[1][0] += 0;
	factorized[1][1] += 2;
	assert.ok(matricesEqual(factorized, g15Polynomial(G15_A)));
});

test('invertible A recovers V from Q', () => {
	const inverse = inverseMatrix(G15_A);
	assert.ok(matricesEqual(matrixMultiply(matrixMultiply(G15_A, inverse), G15_A.map((row) => [...row])), G15_A));
	const Q = g15Polynomial(G15_A);
	const I = [[1, 0], [0, 1]];
	const difference = Q.map((row, i) => row.map((value, j) => value - 2 * I[i][j]));
	const recovered = matrixMultiply(matrixMultiply(inverse, difference), inverse);
	assert.ok(matricesEqual(recovered, G15_V));
});

test('commutator and singular matrix handling are explicit', () => {
	assert.ok(matricesEqual(commutator([[1, 0], [0, 1]], [[2, 3], [4, 5]]), [[0, 0], [0, 0]]));
	assert.throws(() => inverseMatrix([[1, 2], [2, 4]]), /singular/);
});

test('matrix vector multiplication and weight simulation work', () => {
	assert.deepStrictEqual(matrixVectorMultiply([[1, 2], [3, 4]], [5, 6]), [17, 39]);
	const derivative = adaptiveWeightDerivative([0.1], {activity: [1], targetRate: 1, learningRate: 2, beta: 0.5, lambda: 0});
	assert.strictEqual(derivative[0], 2);
	const simulated = simulateWeightRegulation([1], {steps: 2, dt: 0.1, activity: [0], beta: 0, lambda: 1, preferredWeights: [0]});
	assert.strictEqual(simulated.trace.length, 3);
});

test('synthetic signal comparison and SHA-256 are deterministic', () => {
	assert.strictEqual(compareSyntheticSignals([1, 2], [1, 2]).match, true);
	assert.strictEqual(compareSyntheticSignals([1, 2], [1, 2.1]).match, false);
	assert.strictEqual(sha256('ava'), sha256('ava'));
	assert.match(sha256('ava'), /^[a-f0-9]{64}$/);
});

test('full core run reports all implemented checks', () => {
	const result = runG15MatrixCore();
	assert.strictEqual(result.polynomialMatchesFactorization, true);
	assert.strictEqual(result.VMatchesAPlus2I, true);
	assert.strictEqual(result.invertible, true);
	assert.strictEqual(result.recoveredVMatchesV, true);
	assert.strictEqual(result.syntheticSignalComparison.match, true);
	assert.deepStrictEqual(result.Q, [[53, 74], [111, 164]]);
	assert.strictEqual(library.g15Polynomial(G15_A)[1][1], 164);
});

test('CLI JSON flag prints reproducible core output', () => {
	const cliPath = path.join(__dirname, '..', 'bin', 'cli.js');
	const stdout = execFileSync(process.execPath, [cliPath, '--g15-matrix-core-json'], {encoding: 'utf8'});
	const output = JSON.parse(stdout);
	assert.strictEqual(output.status, 'PASS');
	assert.strictEqual(output.sha256, sha256(output.Q));
});

console.log(`\n${passed} passing, ${failed} failing`);
process.exit(failed > 0 ? 1 : 0);
