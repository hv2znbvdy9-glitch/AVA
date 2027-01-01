'use strict';

const https = require('https');
const {
	snapshotFreshness,
	createHttpServer,
	createSseHub,
	sendJson,
} = require('./http-utils');

const MIN_POLL_INTERVAL_MS = 60 * 1000;
const MAX_POLL_INTERVAL_MS = 24 * 60 * 60 * 1000;
const MAX_RESPONSE_BYTES = 256 * 1024;

function parseRepository(value) {
	if (typeof value !== 'string') {
		return null;
	}
	const match = /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9_.-]{1,100})$/.exec(value);
	if (!match || match[2] === '.' || match[2] === '..') {
		return null;
	}
	return {owner: match[1], name: match[2]};
}

function fetchRepository(repository) {
	return new Promise((resolve, reject) => {
		const request = https.get({
			hostname: 'api.github.com',
			path: `/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}`,
			headers: {
				Accept: 'application/vnd.github+json',
				'User-Agent': 'AVA-local-read-only-monitor',
				'X-GitHub-Api-Version': '2022-11-28',
			},
			timeout: 5000,
		}, response => {
			const chunks = [];
			let size = 0;
			response.on('data', chunk => {
				size += chunk.length;
				if (size > MAX_RESPONSE_BYTES) {
					request.destroy(new Error('GitHub response exceeds the 256 KiB limit'));
					return;
				}
				chunks.push(chunk);
			});
			response.on('end', () => {
				if (response.statusCode < 200 || response.statusCode >= 300) {
					reject(new Error(`GitHub returned HTTP ${response.statusCode}`));
					return;
				}
				try {
					resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
				} catch {
					reject(new Error('GitHub returned invalid JSON'));
				}
			});
		});
		request.on('timeout', () => request.destroy(new Error('GitHub request timed out')));
		request.on('error', reject);
	});
}

function normalizeRepository(data, repository) {
	if (!data || typeof data !== 'object' || Array.isArray(data) ||
		typeof data.full_name !== 'string' || typeof data.html_url !== 'string') {
		throw new Error('GitHub response did not contain repository metadata');
	}
	return {
		name: data.name,
		full_name: data.full_name,
		url: `https://github.com/${repository.owner}/${repository.name}`,
		description: typeof data.description === 'string' ? data.description.slice(0, 1000) : null,
		private: Boolean(data.private),
		language: typeof data.language === 'string' ? data.language : null,
		default_branch: typeof data.default_branch === 'string' ? data.default_branch : null,
		stargazers_count: Number.isSafeInteger(data.stargazers_count) ? data.stargazers_count : null,
		open_issues_count: Number.isSafeInteger(data.open_issues_count) ? data.open_issues_count : null,
		forks_count: Number.isSafeInteger(data.forks_count) ? data.forks_count : null,
		updated_at: typeof data.updated_at === 'string' ? data.updated_at : null,
	};
}

function createGithubServer(options = {}) {
	const repository = parseRepository(options.repository || process.env.AVA_GITHUB_REPOSITORY);
	const intervalMs = Math.max(MIN_POLL_INTERVAL_MS, Math.min(MAX_POLL_INTERVAL_MS, Number(options.intervalMs) || 5 * 60 * 1000));
	const getRepository = options.fetchRepository || fetchRepository;
	const events = createSseHub();
	let snapshot = {status: repository ? 'pending' : 'not_configured', checkedAt: null, lastSuccessfulAt: null, repository: null};
	let inFlight = null;
	const now = options.now || Date.now;
	function currentSnapshot() {
		return {...snapshot, ...snapshotFreshness(snapshot.lastSuccessfulAt, intervalMs, now())};
	}

	async function pollNow() {
		if (!repository) {
			return snapshot;
		}
		if (inFlight) {
			return inFlight;
		}
		inFlight = Promise.resolve().then(() => getRepository(repository)).then(data => {
			snapshot = {status: 'ok', checkedAt: new Date(now()).toISOString(), lastSuccessfulAt: new Date(now()).toISOString(), repository: normalizeRepository(data, repository)};
			events.publish('snapshot', currentSnapshot());
			return snapshot;
		}).catch(error => {
			snapshot = {
				status: 'error',
				checkedAt: new Date(now()).toISOString(),
				lastSuccessfulAt: snapshot.lastSuccessfulAt,
				repository: snapshot.repository,
				error: String(error.message || 'GitHub polling failed').slice(0, 200),
			};
			events.publish('snapshot', currentSnapshot());
			return snapshot;
		}).finally(() => {
			inFlight = null;
		});
		return inFlight;
	}

	const server = createHttpServer((request, response) => {
		const pathname = new URL(request.url || '/', 'http://127.0.0.1').pathname;
		if (request.method === 'GET' && pathname === '/health') {
			sendJson(response, 200, {service: 'ava-github-read-only', status: snapshot.status, configured: Boolean(repository), ...snapshotFreshness(snapshot.lastSuccessfulAt, intervalMs, now())});
			return;
		}
		if (request.method === 'GET' && pathname === '/api/snapshot') {
			sendJson(response, 200, currentSnapshot());
			return;
		}
		if (request.method === 'GET' && pathname === '/api/events') {
			if (!events.connect(response)) {
				sendJson(response, 503, {error: 'Too many event-stream clients'});
			}
			return;
		}
		sendJson(response, request.method === 'GET' ? 404 : 405, {error: 'Not found'});
	});

	let timer = null;
	function startPolling() {
		if (!timer) {
			timer = setInterval(pollNow, intervalMs);
			timer.unref();
			pollNow();
		}
	}
	function stopPolling() {
		if (timer) {
			clearInterval(timer);
			timer = null;
		}
	}
	server.on('close', () => {
		stopPolling();
	});
	if (options.startPolling !== false) {
		startPolling();
	}

	return {server, pollNow, startPolling, stopPolling, events, get snapshot() { return currentSnapshot(); }, repository};
}

module.exports = {createGithubServer, fetchRepository, parseRepository};
