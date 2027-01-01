'use strict';

const http = require('http');

const MAX_SSE_CLIENTS = 16;

function setSecurityHeaders(response) {
	response.setHeader('X-Content-Type-Options', 'nosniff');
	response.setHeader('Cache-Control', 'no-store');
	response.setHeader('Referrer-Policy', 'no-referrer');
}

function sendJson(response, status, value) {
	setSecurityHeaders(response);
	response.writeHead(status, {'Content-Type': 'application/json; charset=utf-8'});
	response.end(JSON.stringify(value));
}

function readJsonBody(request, maximumBytes = 16 * 1024) {
	return new Promise((resolve, reject) => {
		if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] || '')) {
			reject(Object.assign(new Error('Content-Type must be application/json'), {statusCode: 415}));
			request.resume();
			return;
		}

		let size = 0;
		const chunks = [];
		request.on('data', chunk => {
			size += chunk.length;
			if (size > maximumBytes) {
				reject(Object.assign(new Error('Request body is too large'), {statusCode: 413}));
				request.destroy();
				return;
			}
			chunks.push(chunk);
		});
		request.on('end', () => {
			try {
				resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
			} catch {
				reject(Object.assign(new Error('Request body must be valid JSON'), {statusCode: 400}));
			}
		});
		request.on('error', reject);
	});
}

function createSseHub() {
	const clients = new Set();

	function publish(event, value) {
		const message = `event: ${event}\ndata: ${JSON.stringify(value)}\n\n`;
		for (const client of clients) {
			if (!client.destroyed && client.writable) {
				if (!client.write(message)) {
					client.destroy();
				}
			}
		}
	}

	function connect(response) {
		if (clients.size >= MAX_SSE_CLIENTS) {
			return false;
		}
		setSecurityHeaders(response);
		response.writeHead(200, {
			'Content-Type': 'text/event-stream; charset=utf-8',
			Connection: 'keep-alive',
			'X-Accel-Buffering': 'no',
		});
		response.write('event: ready\ndata: {}\n\n');
		const heartbeat = setInterval(() => {
			if (!response.destroyed && response.writable) {
				response.write(': keep-alive\n\n');
			}
		}, 25000);
		heartbeat.unref();
		clients.add(response);
		response.on('close', () => {
			clearInterval(heartbeat);
			clients.delete(response);
		});
		return true;
	}

	function close() {
		for (const client of clients) client.end();
	}

	return {connect, publish, close, get clientCount() { return clients.size; }};
}

function createHttpServer(handler) {
	const server = http.createServer((request, response) => {
		setSecurityHeaders(response);
		Promise.resolve().then(() => handler(request, response)).catch(error => {
			if (!response.headersSent) {
				sendJson(response, error.statusCode || 500, {error: error.statusCode ? error.message : 'Internal server error'});
			} else if (!response.destroyed) {
				response.end();
			}
		});
	});
	server.requestTimeout = 10000;
	server.headersTimeout = 5000;
	server.maxRequestsPerSocket = 100;
	return server;
}

function listenLoopback(server, port) {
	return new Promise((resolve, reject) => {
		server.once('error', reject);
		server.listen(port, '127.0.0.1', () => {
			server.removeListener('error', reject);
			resolve(server.address());
		});
	});
}

function portFromEnvironment(name, fallback) {
	const value = process.env[name];
	if (value === undefined || value === '') {
		return fallback;
	}
	const port = Number(value);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error(`${name} must be a port from 1 to 65535`);
	}
	return port;
}

function snapshotFreshness(timestamp, intervalMs, now = Date.now()) {
	const age = timestamp ? now - Date.parse(timestamp) : NaN;
	const valid = Number.isFinite(age) && age >= 0;
	return {freshness: !valid ? 'unknown' : age > 2 * intervalMs ? 'stale' : 'fresh',
		ageMs: valid ? age : null, maxAgeMs: 2 * intervalMs};
}

module.exports = {
	snapshotFreshness,
	createHttpServer,
	createSseHub,
	listenLoopback,
	portFromEnvironment,
	readJsonBody,
	sendJson,
	setSecurityHeaders,
};
