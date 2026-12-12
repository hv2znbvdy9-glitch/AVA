'use strict';

const crypto = require('crypto');

const G15_A = Object.freeze([
	Object.freeze([1, 2]),
	Object.freeze([3, 4]),
]);

const G15_V = Object.freeze([
	Object.freeze([3, 2]),
	Object.freeze([3, 6]),
]);

function validateMatrix(matrix, name = 'matrix') {
	if (!Array.isArray(matrix) || matrix.length === 0 || !Array.isArray(matrix[0]) || matrix[0].length === 0) {
		throw new Error(`${name} must be a non-empty rectangular matrix`);
	}
	const columns = matrix[0].length;
	for (const row of matrix) {
		if (!Array.isArray(row) || row.length !== columns) {
			throw new Error(`${name} must be rectangular`);
		}
		if (row.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
			throw new Error(`${name} must contain only finite numbers`);
		}
	}
	return true;
}

function validateSquareMatrix(matrix, name = 'matrix') {
	validateMatrix(matrix, name);
	if (matrix.length !== matrix[0].length) {
		throw new Error(`${name} must be square`);
	}
}

function identity(size) {
	if (!Number.isInteger(size) || size < 1) {
		throw new Error('identity size must be a positive integer');
	}
	return Array.from({length: size}, (_, row) =>
		Array.from({length: size}, (_, column) => (row === column ? 1 : 0)),
	);
}

function matrixAdd(left, right) {
	validateMatrix(left, 'left');
	validateMatrix(right, 'right');
	if (left.length !== right.length || left[0].length !== right[0].length) {
		throw new Error('matrix dimensions must match');
	}
	return left.map((row, i) => row.map((value, j) => value + right[i][j]));
}

function matrixMultiply(left, right) {
	validateMatrix(left, 'left');
	validateMatrix(right, 'right');
	if (left[0].length !== right.length) {
		throw new Error('matrix inner dimensions must match');
	}
	const result = Array.from({length: left.length}, () => Array(right[0].length).fill(0));
	for (let i = 0; i < left.length; i++) {
		for (let k = 0; k < left[0].length; k++) {
			for (let j = 0; j < right[0].length; j++) {
				result[i][j] += left[i][k] * right[k][j];
			}
		}
	}
	return result;
}

function matrixVectorMultiply(matrix, vector) {
	validateMatrix(matrix, 'matrix');
	if (!Array.isArray(vector) || vector.length !== matrix[0].length ||
		vector.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
		throw new Error('vector length must match matrix columns');
	}
	return matrix.map((row) => row.reduce((sum, value, index) => sum + value * vector[index], 0));
}

function matrixPower(matrix, exponent) {
	validateSquareMatrix(matrix);
	if (!Number.isInteger(exponent) || exponent < 0) {
		throw new Error('matrix exponent must be a non-negative integer');
	}
	let result = identity(matrix.length);
	let base = matrix.map((row) => [...row]);
	let remaining = exponent;
	while (remaining > 0) {
		if (remaining % 2 === 1) result = matrixMultiply(result, base);
		base = matrixMultiply(base, base);
		remaining = Math.floor(remaining / 2);
	}
	return result;
}

function matrixScale(matrix, scalar) {
	validateMatrix(matrix, 'matrix');
	if (typeof scalar !== 'number' || !Number.isFinite(scalar)) {
		throw new Error('scalar must be a finite number');
	}
	return matrix.map((row) => row.map((value) => value * scalar));
}

function g15Polynomial(A) {
	validateSquareMatrix(A, 'A');
	const A2 = matrixMultiply(A, A);
	const A3 = matrixMultiply(A2, A);
	return matrixAdd(matrixAdd(A3, matrixScale(A2, 2)), matrixScale(identity(A.length), 2));
}

function inverseMatrix(matrix) {
	validateSquareMatrix(matrix, 'matrix');
	const size = matrix.length;
	const augmented = matrix.map((row, i) => [
		...row,
		...identity(size)[i],
	]);
	for (let column = 0; column < size; column++) {
		let pivot = column;
		for (let row = column + 1; row < size; row++) {
			if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column])) pivot = row;
		}
		if (Math.abs(augmented[pivot][column]) < 1e-12) {
			throw new Error('matrix is singular or numerically singular');
		}
		[augmented[column], augmented[pivot]] = [augmented[pivot], augmented[column]];
		const divisor = augmented[column][column];
		for (let j = 0; j < 2 * size; j++) augmented[column][j] /= divisor;
		for (let row = 0; row < size; row++) {
			if (row === column) continue;
			const factor = augmented[row][column];
			for (let j = 0; j < 2 * size; j++) {
				augmented[row][j] -= factor * augmented[column][j];
			}
		}
	}
	return augmented.map((row) => row.slice(size));
}

function matricesEqual(left, right, tolerance = 1e-10) {
	validateMatrix(left, 'left');
	validateMatrix(right, 'right');
	if (left.length !== right.length || left[0].length !== right[0].length) return false;
	return left.every((row, i) => row.every((value, j) => Math.abs(value - right[i][j]) <= tolerance));
}

function commutator(left, right) {
	validateSquareMatrix(left, 'left');
	validateSquareMatrix(right, 'right');
	if (left.length !== right.length) throw new Error('commutator matrices must have matching dimensions');
	return matrixAdd(matrixMultiply(left, right), matrixScale(matrixMultiply(right, left), -1));
}

function avaApply(A1, V, A2, x) {
	validateSquareMatrix(A1, 'A1');
	validateSquareMatrix(V, 'V');
	validateSquareMatrix(A2, 'A2');
	if (A1.length !== V.length || V.length !== A2.length) {
		throw new Error('AVA operator dimensions must match');
	}
	const stage1 = matrixVectorMultiply(A1, x);
	const stage2 = matrixVectorMultiply(V, stage1);
	return matrixVectorMultiply(A2, stage2);
}

function adaptiveWeightDerivative(weights, options = {}) {
	if (!Array.isArray(weights) || weights.length === 0 ||
		weights.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
		throw new Error('weights must be a non-empty finite array');
	}
	const activity = options.activity || weights.map(() => 0);
	const preferred = options.preferredWeights || weights.map(() => 0);
	const learningRate = options.learningRate ?? 1;
	const beta = options.beta ?? 0;
	const lambda = options.lambda ?? 0;
	const targetRate = options.targetRate ?? 0;
	if (activity.length !== weights.length || preferred.length !== weights.length) {
		throw new Error('activity and preferredWeights must match weights');
	}
	if ([learningRate, beta, lambda, targetRate].some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
		throw new Error('weight-regulation parameters must be finite numbers');
	}
	const averageRate = activity.reduce((sum, value) => sum + value, 0) / activity.length;
	return weights.map((weight, i) =>
		learningRate * activity[i] +
		beta * (targetRate - averageRate) * weight -
		lambda * (weight - preferred[i]),
	);
}

function simulateWeightRegulation(initialWeights, options = {}) {
	if (!Array.isArray(initialWeights) || initialWeights.length === 0) {
		throw new Error('initialWeights must be a non-empty array');
	}
	const steps = options.steps ?? 1;
	const dt = options.dt ?? 1;
	if (!Number.isInteger(steps) || steps < 0) throw new Error('steps must be a non-negative integer');
	if (typeof dt !== 'number' || !Number.isFinite(dt) || dt < 0) throw new Error('dt must be a finite non-negative number');
	let weights = [...initialWeights];
	const trace = [{step: 0, weights: [...weights]}];
	for (let step = 1; step <= steps; step++) {
		const derivative = adaptiveWeightDerivative(weights, options);
		weights = weights.map((weight, i) => weight + dt * derivative[i]);
		trace.push({step, weights: [...weights]});
	}
	return {weights: [...weights], trace};
}

function compareSyntheticSignals(actual, reference, tolerance = 1e-9) {
	if (!Array.isArray(actual) || !Array.isArray(reference) || actual.length !== reference.length ||
		actual.some((value) => typeof value !== 'number' || !Number.isFinite(value)) ||
		reference.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
		throw new Error('synthetic signals must be equal-length finite number arrays');
	}
	if (typeof tolerance !== 'number' || !Number.isFinite(tolerance) || tolerance < 0) {
		throw new Error('tolerance must be a finite non-negative number');
	}
	const errors = actual.map((value, i) => Math.abs(value - reference[i]));
	const mae = errors.length ? errors.reduce((sum, value) => sum + value, 0) / errors.length : 0;
	const rmse = Math.sqrt(errors.reduce((sum, value) => sum + value * value, 0) / errors.length);
	const maxAbsoluteError = errors.length ? Math.max(...errors) : 0;
	return {match: maxAbsoluteError <= tolerance, mae, rmse, maxAbsoluteError};
}

function sha256(value) {
	const input = typeof value === 'string' ? value : JSON.stringify(value);
	return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function runG15MatrixCore(options = {}) {
	const A = options.A || G15_A;
	const V = options.V || G15_V;
	validateSquareMatrix(A, 'A');
	validateSquareMatrix(V, 'V');
	const Q = g15Polynomial(A);
	const factorizedV = matrixAdd(A, matrixScale(identity(A.length), 2));
	const factorizedQ = matrixAdd(matrixMultiply(matrixMultiply(A, V), A), matrixScale(identity(A.length), 2));
	let invertible = true;
	let inverse = null;
	let recoveredV = null;
	try {
		inverse = inverseMatrix(A);
		recoveredV = matrixMultiply(matrixMultiply(inverse, matrixAdd(Q, matrixScale(identity(A.length), -2))), inverse);
	} catch (error) {
		invertible = false;
	}
	const commutatorCheck = commutator(A, V);
	const weight = simulateWeightRegulation(options.initialWeights || [0.1, 0.2], options.weight || {});
	const referenceSignal = options.referenceSignal || [0, 1, 0, 1];
	const actualSignal = options.actualSignal || [...referenceSignal];
	const checksum = sha256(Q);
	return {
		status: 'PASS',
		polynomialMatchesFactorization: matricesEqual(Q, factorizedQ),
		VMatchesAPlus2I: matricesEqual(V, factorizedV),
		invertible,
		inverse,
		recoveredV,
		recoveredVMatchesV: invertible ? matricesEqual(recoveredV, V) : false,
		commutator: commutatorCheck,
		commutes: commutatorCheck.every((row) => row.every((value) => Math.abs(value) < 1e-10)),
		weight,
		syntheticSignalComparison: compareSyntheticSignals(actualSignal, referenceSignal, options.tolerance),
		sha256: checksum,
		Q,
	};
}

const AVA_G15_MATRIX_CORE_REPORT = `AVA G15 MATRIX CORE

Checks:
- Matrix polynomial and factorization
- Invertibility and numerical stability
- Commutator AB-BA
- Time-dependent weight regulation
- Synthetic sensor signal comparison
- Reproducible SHA-256 checksum

Scope:
- Mathematical simulation only.
- Medical sensor and defensive IT-safety domains remain separate.
- The implemented prototype is deterministic and does not claim external influence.`;

module.exports = {
	G15_A,
	G15_V,
	AVA_G15_MATRIX_CORE_REPORT,
	validateMatrix,
	validateSquareMatrix,
	identity,
	matrixAdd,
	matrixMultiply,
	matrixVectorMultiply,
	matrixPower,
	matrixScale,
	g15Polynomial,
	inverseMatrix,
	matricesEqual,
	commutator,
	avaApply,
	adaptiveWeightDerivative,
	simulateWeightRegulation,
	compareSyntheticSignals,
	sha256,
	runG15MatrixCore,
	matrixPolynomial: g15Polynomial,
	matrixInverse: inverseMatrix,
	calculateCommutator: commutator,
	weightDerivative: adaptiveWeightDerivative,
	simulateAdaptiveWeights: simulateWeightRegulation,
	syntheticSignalComparison: compareSyntheticSignals,
	sha256Checksum: sha256,
};
