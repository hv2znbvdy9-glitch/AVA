'use strict';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const {createNotesServer} = require('../src/local-services/notes-server');
const {createGithubServer, parseRepository} = require('../src/local-services/github-server');
const {createSecurityServer} = require('../src/local-services/security-server');

function request(port, route, options = {}) {
	return new Promise((resolve, reject) => {
		const request = http.request({
			host: '127.0.0.1',
			port,
			path: route,
			method: options.method || 'GET',
			headers: options.body ? {'Content-Type': 'application/json'} : {},
		}, response => {
			const chunks = [];
			response.on('data', chunk => chunks.push(chunk));
			response.on('end', () => resolve({
				status: response.statusCode,
				headers: response.headers,
				body: Buffer.concat(chunks).toString('utf8'),
			}));
		});
		request.on('error', reject);
		request.end(options.body ? JSON.stringify(options.body) : undefined);
	});
}

async function start(service) {
	await new Promise((resolve, reject) => {
		service.server.once('error', reject);
		service.server.listen(0, '127.0.0.1', resolve);
	});
	return service.server.address().port;
}

async function close(service) {
	if (service.server.listening) {
		await new Promise(resolve => service.server.close(resolve));
	}
}

async function test(name, fn) {
	try {
		await fn();
		console.log(`  ✓ ${name}`);
	} catch (error) {
		console.error(`  ✗ ${name}\n    ${error.stack || error.message}`);
		process.exitCode = 1;
	}
}

async function main() {
	console.log('local services tests\n');

	await test('all three services bind to loopback and reject unsupported routes or writes', async () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ava-local-services-'));
		const services = [
			createNotesServer({filePath: path.join(root, 'notes.jsonl')}),
			createGithubServer({repository: 'octocat/hello-world', startPolling: false}),
			createSecurityServer({startPolling: false}),
		];
		try {
			const ports = await Promise.all(services.map(start));
			assert.deepStrictEqual(services.map(item => item.server.address().address), ['127.0.0.1', '127.0.0.1', '127.0.0.1']);
			assert.strictEqual((await request(ports[0], '/unknown')).status, 404);
			assert.strictEqual((await request(ports[1], '/api/snapshot', {method: 'POST'})).status, 405);
			assert.strictEqual((await request(ports[2], '/api/snapshot', {method: 'POST'})).status, 405);
			assert.strictEqual((await request(ports[0], '/api/commands', {method: 'POST', body: {command: 'echo unsafe'}})).status, 404);
		} finally {
			await Promise.all(services.map(close));
			fs.rmSync(root, {recursive: true, force: true});
		}
	});

	await test('notes and links persist with consecutive serials and verifiable SHA-256 links', async () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ava-notes-'));
		const filePath = path.join(root, 'notes.jsonl');
		const service = createNotesServer({filePath});
		const port = await start(service);
		try {
			const note = await request(port, '/api/notes', {method: 'POST', body: {title: 'Plan', text: 'Keep it local'}});
			const link = await request(port, '/api/links', {method: 'POST', body: {label: 'Docs', url: 'https://example.com/docs'}});
			assert.strictEqual(note.status, 201);
			assert.strictEqual(JSON.parse(note.body).entry.serial, 1);
			assert.strictEqual(JSON.parse(link.body).entry.serial, 2);
			const entries = JSON.parse((await request(port, '/api/entries')).body).entries;
			let previousHash = null;
			for (const entry of entries) {
				const {hash, ...payload} = entry;
				assert.strictEqual(entry.previousHash, previousHash);
				assert.strictEqual(hash, crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex'));
				previousHash = hash;
			}
			const restarted = createNotesServer({filePath});
			assert.strictEqual(restarted.store.list().length, 2);
			fs.writeFileSync(filePath, fs.readFileSync(filePath, 'utf8').replace('Keep it local', 'Altered'));
			assert.throws(() => createNotesServer({filePath}), /hash chain verification failed/);
		} finally {
			await close(service);
			fs.rmSync(root, {recursive: true, force: true});
		}
	});

	await test('notes SSE announces connections and broadcasts persisted entries', async () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ava-sse-'));
		const service = createNotesServer({filePath: path.join(root, 'notes.jsonl')});
		const port = await start(service);
		let stream;
		try {
			const received = new Promise((resolve, reject) => {
				stream = http.get({host: '127.0.0.1', port, path: '/api/events'}, response => {
					let content = '';
					response.setEncoding('utf8');
					response.on('data', chunk => {
						content += chunk;
						if (content.includes('event: entry')) {
							resolve(content);
						}
					});
				});
				stream.on('error', reject);
			});
			await new Promise(resolve => setTimeout(resolve, 20));
			await request(port, '/api/notes', {method: 'POST', body: {text: 'SSE update'}});
			const content = await received;
			assert.ok(content.includes('event: ready'));
			assert.ok(content.includes('"serial":1'));
			assert.strictEqual(service.events.clientCount, 1);
		} finally {
			if (stream) {
				stream.destroy();
			}
			await close(service);
			fs.rmSync(root, {recursive: true, force: true});
		}
	});

	await test('GitHub polling is repository-scoped, bounded to one injected read, and sanitizes metadata', async () => {
		assert.deepStrictEqual(parseRepository('octocat/hello-world'), {owner: 'octocat', name: 'hello-world'});
		assert.strictEqual(parseRepository('../etc/passwd'), null);
		let reads = 0;
		const service = createGithubServer({
			repository: 'octocat/hello-world',
			startPolling: false,
			fetchRepository: async repository => {
				reads++;
				assert.deepStrictEqual(repository, {owner: 'octocat', name: 'hello-world'});
				return {full_name: 'octocat/hello-world', html_url: 'https://github.com/octocat/hello-world', description: 'repo', private: false, extra: 'discard'};
			},
		});
		const port = await start(service);
		try {
			const snapshot = await service.pollNow();
			assert.strictEqual(reads, 1);
			assert.strictEqual(snapshot.status, 'ok');
			assert.strictEqual(snapshot.repository.extra, undefined);
			assert.strictEqual((await request(port, '/api/snapshot')).status, 200);
		} finally {
			await close(service);
		}
	});

	await test('security polling returns read-only Defender/firewall snapshots and tolerates unavailable collectors', async () => {
		const service = createSecurityServer({
			startPolling: false,
			collectSecurityStatus: () => ({
				source: 'test provider',
				defender: {status: 'enabled', real_time_protection_enabled: true, antivirus_enabled: true},
				firewall: {status: 'available', profiles: ['Domain', 'Private', 'Public'].map(Name => ({Name, Enabled: true}))},
			}),
		});
		const port = await start(service);
		try {
			const snapshot = await service.pollNow();
			assert.strictEqual(snapshot.source, 'test provider');
			assert.strictEqual(snapshot.status, 'ok');
			assert.strictEqual(snapshot.firewall.profiles[0].Enabled, true);
			assert.strictEqual(JSON.parse((await request(port, '/api/snapshot')).body).defender.status, 'enabled');
		} finally {
			await close(service);
		}
		const unavailable = await createSecurityServer({
			startPolling: false,
			collectSecurityStatus: () => { throw new Error('unavailable'); },
		}).pollNow();
		assert.strictEqual(unavailable.status, 'unknown');
		assert.strictEqual(unavailable.defender.status, 'unknown');
	});

	await test('freshness expires without SSE and failed GitHub polls preserve successful timestamp', async () => {
		let clock = 1700000000000;
		let fail = false;
		const service = createGithubServer({repository: 'octocat/hello-world', startPolling: false,
			intervalMs: 60000, now: () => clock, fetchRepository: async () => {
				if (fail) throw new Error('offline');
				return {full_name: 'octocat/hello-world', html_url: 'https://github.com/octocat/hello-world'};
			}});
		const port = await start(service);
		try {
			await service.pollNow();
			assert.strictEqual(service.snapshot.freshness, 'fresh');
			const last = service.snapshot.lastSuccessfulAt;
			clock += 120001;
			assert.strictEqual(JSON.parse((await request(port, '/api/snapshot')).body).freshness, 'stale');
			fail = true;
			await service.pollNow();
			assert.strictEqual(service.snapshot.status, 'error');
			assert.strictEqual(service.snapshot.lastSuccessfulAt, last);
			assert.strictEqual(service.snapshot.freshness, 'stale');
		} finally { await close(service); }
	});

	await test('notes reject stale writers and rollback relative to a supplied checkpoint', async () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ava-checkpoint-'));
		const filePath = path.join(root, 'notes.jsonl');
		const checkpointPath = path.join(root, 'checkpoint.json');
		try {
			const a = createNotesServer({filePath});
			const b = createNotesServer({filePath});
			const entry = a.store.append('note', {text: 'first'});
			assert.throws(() => b.store.append('note', {text: 'stale'}), /changed externally/);
			fs.writeFileSync(checkpointPath, JSON.stringify({serial: entry.serial, hash: entry.hash}));
			assert.strictEqual(createNotesServer({filePath, checkpointPath}).store.list().length, 1);
			fs.writeFileSync(filePath, '');
			assert.throws(() => createNotesServer({filePath, checkpointPath}), /checkpoint mismatch/);
		} finally { fs.rmSync(root, {recursive: true, force: true}); }
	});

	await test('shutdown stops all listeners and closes SSE', async () => {
		const {startLocalServices, stopLocalServices} = require('../src/local-services');
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ava-shutdown-'));
		const services = await startLocalServices({notesPort: 0, githubPort: 0, securityPort: 0,
			notes: {filePath: path.join(root, 'notes.jsonl')},
			github: {startPolling: false}, security: {startPolling: false}});
		let stream;
		try {
			await new Promise((resolve, reject) => {
				stream = http.get({host: '127.0.0.1', port: services[0].service.server.address().port,
					path: '/api/events'}, response => { response.once('data', resolve); response.resume(); });
				stream.on('error', reject);
			});
			await stopLocalServices(services);
			assert.ok(services.every(({service}) => !service.server.listening));
		} finally {
			stream?.destroy();
			await stopLocalServices(services);
			fs.rmSync(root, {recursive: true, force: true});
		}
	});

	console.log('\n8 focused tests completed');
}

main().catch(error => {
	console.error(error);
	process.exitCode = 1;
});
