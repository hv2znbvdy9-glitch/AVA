'use strict';

const assert = require('assert');
const {spawnSync} = require('child_process');
const path = require('path');
const {runIntegrationSelfTest} = require('../src');

const result = runIntegrationSelfTest();
assert.deepStrictEqual(result.y, [[199], [435]]);
assert.deepStrictEqual(result.Q, [[53, 74], [111, 164]]);
assert.strictEqual(result.digest, '2eeb746c0e17066d7af6130e43f03e01ffc2c476657d2f486261c60940ffa660');
assert.deepStrictEqual(result.checks, {AVA: true, G15: true, AVE: true, CRYPTO: true});
assert.strictEqual(result.passed, true);
assert.match(result.nonce, /^[0-9a-f]{24}$/);
assert.match(result.tag, /^[0-9a-f]{32}$/);
assert.match(result.ciphertext, /^[0-9a-f]{90}$/);
assert.notStrictEqual(runIntegrationSelfTest().nonce, result.nonce);
assert.strictEqual(Object.prototype.hasOwnProperty.call(result, 'key'), false);

for (const command of ['--integration-self-test', 'integration-self-test']) {
	const cli = spawnSync(process.execPath, [path.join(__dirname, '../bin/cli.js'), command], {encoding: 'utf8'});
	assert.strictEqual(cli.status, 0, cli.stderr);
	assert.match(cli.stdout, /AVE SHA256 = 2eeb746c0e17066d7af6130e43f03e01ffc2c476657d2f486261c60940ffa660/);
	assert.match(cli.stdout, /CRYPTO \[ PASS \]/);
	assert.match(cli.stdout, /TESTS AVA\/G15\/AVE\/CRYPTO: \(True, True, True, True\)/);
	assert.match(cli.stdout, /SELFTEST 100 %/);
	assert.match(cli.stdout, /PASS 4\/4/);
}

const cliPath = path.join(__dirname, '../bin/cli.js');
const failingCli = spawnSync(process.execPath, ['-e', `
	const crypto = require('crypto');
	crypto.createHash = () => ({update() { return this; }, digest() { return Buffer.alloc(32); }});
	process.argv = [process.execPath, ${JSON.stringify(cliPath)}, '--integration-self-test'];
	require(${JSON.stringify(cliPath)});
`], {encoding: 'utf8'});
assert.strictEqual(failingCli.status, 1, failingCli.stderr);
assert.match(failingCli.stdout, /AVE \[ FAIL \]/);
assert.match(failingCli.stdout, /SELFTEST 75 %/);
assert.match(failingCli.stdout, /\nFAIL\n/);

console.log('integration self-test passed');
