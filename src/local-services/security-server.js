'use strict';

const {getSecurityStatusAsync} = require('../safe-local-node');
const {
	createHttpServer,
	createSseHub,
	sendJson,
} = require('./http-utils');

const MIN_POLL_INTERVAL_MS = 30 * 1000;
const MAX_POLL_INTERVAL_MS = 60 * 60 * 1000;

function createSecurityServer(options = {}) {
	const collect = options.collectSecurityStatus || (() => getSecurityStatusAsync(undefined, options.platform || process.platform));
	const intervalMs = Math.max(MIN_POLL_INTERVAL_MS, Math.min(MAX_POLL_INTERVAL_MS, Number(options.intervalMs) || 60 * 1000));
	const events = createSseHub();
	let snapshot = {status: 'pending', collectedAt: null, source: 'not collected', defender: {status: 'unknown'}, firewall: {status: 'unknown'}};
	let inFlight = null;

	function pollNow() {
		if (inFlight) {
			return inFlight;
		}
		inFlight = Promise.resolve().then(collect).catch(() => ({
				source: 'not collected',
				defender: {status: 'unknown', reason: 'Security status query unavailable.'},
				firewall: {status: 'unknown', reason: 'Security status query unavailable.'},
			})).then(status => {
			snapshot = {
				status: 'ok',
				collectedAt: new Date().toISOString(),
				source: typeof status.source === 'string' ? status.source : 'unknown source',
				defender: status.defender || {status: 'unknown'},
				firewall: status.firewall || {status: 'unknown'},
			};
			events.publish('snapshot', snapshot);
			return snapshot;
		}).finally(() => {
			inFlight = null;
		});
		return inFlight;
	}

	const server = createHttpServer((request, response) => {
		const pathname = new URL(request.url || '/', 'http://127.0.0.1').pathname;
		if (request.method === 'GET' && pathname === '/health') {
			sendJson(response, 200, {service: 'ava-security-read-only', status: snapshot.status});
			return;
		}
		if (request.method === 'GET' && pathname === '/api/snapshot') {
			sendJson(response, 200, snapshot);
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

	return {server, pollNow, startPolling, stopPolling, get snapshot() { return snapshot; }};
}

module.exports = {createSecurityServer};
