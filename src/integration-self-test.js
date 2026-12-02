'use strict';

const crypto = require('crypto');

const EXPECTED_HASH = '2eeb746c0e17066d7af6130e43f03e01ffc2c476657d2f486261c60940ffa660';

function multiply(a, b) {
	return a.map((row) => b[0].map((_, column) =>
		row.reduce((sum, value, index) => sum + value * b[index][column], 0)));
}

function add(a, b) {
	return a.map((row, i) => row.map((value, j) => value + b[i][j]));
}

function scale(a, factor) {
	return a.map((row) => row.map((value) => value * factor));
}

function equal(a, b) {
	return JSON.stringify(a) === JSON.stringify(b);
}

function runIntegrationSelfTest() {
	const A = [[1, 2], [3, 4]];
	const I = [[1, 0], [0, 1]];
	const V = add(A, scale(I, 2));
	const y = multiply(A, multiply(V, multiply(A, [[1], [2]])));
	const Q = add(multiply(multiply(A, V), A), scale(I, 2));
	const P = add(add(multiply(multiply(A, A), A), scale(multiply(A, A), 2)), scale(I, 2));
	const data = Buffer.from(JSON.stringify({AVA: y, Q}));
	const hash = (input) => crypto.createHash('sha256').update(input).digest();
	const h1 = hash(Buffer.concat([Buffer.alloc(32), Buffer.from('AVA-01610-15769')]));
	const digest = hash(Buffer.concat([h1, data]));
	const alteredDigests = ['!', 'X'].map((suffix) =>
		hash(Buffer.concat([h1, data, Buffer.from(suffix)])));
	const key = crypto.randomBytes(32);
	const nonce = crypto.randomBytes(12);
	const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
	const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
	const tag = cipher.getAuthTag();
	const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
	decipher.setAuthTag(tag);
	const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
	const checks = {
		AVA: equal(y, [[199], [435]]),
		G15: equal(Q, P) && equal(Q, [[53, 74], [111, 164]]),
		AVE: digest.toString('hex') === EXPECTED_HASH && alteredDigests.every((value) => !digest.equals(value)),
		CRYPTO: plaintext.equals(data),
	};
	return {
		y,
		Q,
		digest: digest.toString('hex'),
		nonce: nonce.toString('hex'),
		ciphertext: ciphertext.toString('hex'),
		tag: tag.toString('hex'),
		checks,
		passed: Object.values(checks).every(Boolean),
	};
}

module.exports = {runIntegrationSelfTest};
