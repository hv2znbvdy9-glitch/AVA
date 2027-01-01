'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
	createHttpServer,
	createSseHub,
	readJsonBody,
	sendJson,
} = require('./http-utils');

const MAX_STORE_BYTES = 5 * 1024 * 1024;
const MAX_ENTRIES = 5000;

function validateEntry(kind, input) {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw Object.assign(new Error('Entry must be a JSON object'), {statusCode: 400});
	}
	if (kind === 'note') {
		if (typeof input.text !== 'string' || !input.text.trim() || input.text.length > 4096) {
			throw Object.assign(new Error('Note text must contain 1 to 4096 characters'), {statusCode: 400});
		}
		if (input.title !== undefined && (typeof input.title !== 'string' || input.title.length > 256)) {
			throw Object.assign(new Error('Note title must be at most 256 characters'), {statusCode: 400});
		}
		return {title: input.title ? input.title.trim() : '', text: input.text.trim()};
	}
	if (kind === 'link') {
		if (typeof input.url !== 'string' || input.url.length > 2048) {
			throw Object.assign(new Error('Link URL must be a string of at most 2048 characters'), {statusCode: 400});
		}
		let url;
		try {
			url = new URL(input.url);
		} catch {
			throw Object.assign(new Error('Link URL must be an absolute HTTP or HTTPS URL'), {statusCode: 400});
		}
		if (!['http:', 'https:'].includes(url.protocol) || input.url.includes('\n')) {
			throw Object.assign(new Error('Link URL must use HTTP or HTTPS'), {statusCode: 400});
		}
		if (input.label !== undefined && (typeof input.label !== 'string' || input.label.length > 256)) {
			throw Object.assign(new Error('Link label must be at most 256 characters'), {statusCode: 400});
		}
		return {label: input.label ? input.label.trim() : '', url: url.href};
	}
	throw Object.assign(new Error('Unsupported entry type'), {statusCode: 400});
}

function hashPayload(payload) {
	return crypto.createHash('sha256').update(JSON.stringify(payload), 'utf8').digest('hex');
}

function createStore(filePath, checkpointPath) {
	let entries = [];
	let previousHash = null;
	let storeBytes = 0;
	let persisted = null;

	if (fs.existsSync(filePath)) {
		const contents = fs.readFileSync(filePath);
		persisted = contents;
		if (contents.length && contents[contents.length - 1] !== 10) {
			throw new Error('Notes store has an incomplete final line');
		}
		if (contents.length > MAX_STORE_BYTES) {
			throw new Error('Notes store exceeds the 5 MiB limit');
		}
		storeBytes = contents.length;
		const lines = contents.toString('utf8').split('\n').filter(Boolean);
		if (lines.length > MAX_ENTRIES) {
			throw new Error('Notes store exceeds the entry limit');
		}
		for (const [index, line] of lines.entries()) {
			let entry;
			try {
				entry = JSON.parse(line);
			} catch {
				throw new Error(`Notes store is invalid at serial ${index + 1}`);
			}
			const payload = {
				serial: entry.serial,
				kind: entry.kind,
				value: entry.value,
				createdAt: entry.createdAt,
				previousHash: entry.previousHash,
			};
			const expectedKeys = ['createdAt', 'hash', 'kind', 'previousHash', 'serial', 'value'];
			if (Object.keys(entry).sort().join(',') !== expectedKeys.join(',') ||
				entry.serial !== index + 1 || entry.previousHash !== previousHash ||
				!['note', 'link'].includes(entry.kind) || hashPayload(payload) !== entry.hash) {
				throw new Error(`Notes hash chain verification failed at serial ${index + 1}`);
			}
			try {
				if (JSON.stringify(validateEntry(entry.kind, entry.value)) !== JSON.stringify(entry.value)) {
					throw new Error();
				}
			} catch {
				throw new Error(`Notes store contains an invalid entry at serial ${index + 1}`);
			}
			entries.push(entry);
			previousHash = entry.hash;
		}
	}

	if (checkpointPath) {
		const checkpoint = JSON.parse(fs.readFileSync(checkpointPath, 'utf8'));
		if (!Number.isSafeInteger(checkpoint.serial) || checkpoint.serial < 1 ||
			typeof checkpoint.hash !== 'string' || !/^[a-f0-9]{64}$/.test(checkpoint.hash) ||
			entries[checkpoint.serial - 1]?.hash !== checkpoint.hash) {
			throw new Error('Trusted checkpoint mismatch');
		}
	}

	function persistAtomically(line) {
		fs.mkdirSync(path.dirname(filePath), {recursive: true});
		const lockPath = filePath + '.lock';
		const lock = fs.openSync(lockPath, 'wx', 0o600);
		const tempPath = filePath + '.' + crypto.randomBytes(16).toString('hex') + '.tmp';
		let temp;
		try {
			const current = fs.existsSync(filePath) ? fs.readFileSync(filePath) : null;
			if ((current === null) !== (persisted === null) ||
				(current !== null && !current.equals(persisted))) {
				throw Object.assign(new Error('Notes store changed externally; restart required'), {statusCode: 409});
			}
			const next = Buffer.concat([persisted || Buffer.alloc(0), Buffer.from(line, 'utf8')]);
			temp = fs.openSync(tempPath, 'wx', 0o600);
			fs.writeFileSync(temp, next);
			fs.fsyncSync(temp);
			fs.closeSync(temp);
			temp = undefined;
			fs.renameSync(tempPath, filePath);
			persisted = next;
		} finally {
			try {
				if (temp !== undefined) fs.closeSync(temp);
				if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
			} finally {
				fs.closeSync(lock);
				fs.unlinkSync(lockPath);
			}
		}
	}

	return {
		list() {
			return entries.slice();
		},
		append(kind, input) {
			if (entries.length >= MAX_ENTRIES) {
				throw Object.assign(new Error('Notes store has reached its entry limit'), {statusCode: 507});
			}
			const value = validateEntry(kind, input);
			const payload = {
				serial: entries.length + 1,
				kind,
				value,
				createdAt: new Date().toISOString(),
				previousHash,
			};
			const entry = {...payload, hash: hashPayload(payload)};
			const line = `${JSON.stringify(entry)}\n`;
			if (storeBytes + Buffer.byteLength(line) > MAX_STORE_BYTES) {
				throw Object.assign(new Error('Notes store has reached its 5 MiB limit'), {statusCode: 507});
			}
			persistAtomically(line);
			storeBytes += Buffer.byteLength(line);
			entries.push(entry);
			previousHash = entry.hash;
			return entry;
		},
	};
}

function createNotesServer(options = {}) {
	const filePath = options.filePath || path.join(os.homedir(), '.ava-local', 'notes-chain.jsonl');
	const store = createStore(filePath, options.checkpointPath || process.env.AVA_NOTES_CHECKPOINT_PATH);
	const events = createSseHub();
	const server = createHttpServer(async (request, response) => {
		const pathname = new URL(request.url || '/', 'http://127.0.0.1').pathname;
		if (request.method === 'GET' && pathname === '/health') {
			sendJson(response, 200, {service: 'ava-notes', status: 'ok', entries: store.list().length});
			return;
		}
		if (request.method === 'GET' && pathname === '/api/entries') {
			sendJson(response, 200, {entries: store.list()});
			return;
		}
		if (request.method === 'GET' && pathname === '/api/events') {
			if (!events.connect(response)) {
				sendJson(response, 503, {error: 'Too many event-stream clients'});
			}
			return;
		}
		const match = request.method === 'POST' && /^\/api\/(notes|links)$/.exec(pathname);
		if (match) {
			const kind = match[1] === 'notes' ? 'note' : 'link';
			const entry = store.append(kind, await readJsonBody(request));
			events.publish('entry', entry);
			sendJson(response, 201, {entry});
			return;
		}
		if (pathname.startsWith('/api/')) {
			sendJson(response, request.method === 'GET' || request.method === 'POST' ? 404 : 405, {error: 'Not found'});
			return;
		}
		sendJson(response, request.method === 'GET' ? 404 : 405, {error: 'Not found'});
	});
	return {server, store, events};
}

module.exports = {createNotesServer, validateEntry};
