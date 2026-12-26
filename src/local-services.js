'use strict';

const {
	listenLoopback,
	portFromEnvironment,
} = require('./local-services/http-utils');
const {createNotesServer} = require('./local-services/notes-server');
const {createGithubServer} = require('./local-services/github-server');
const {createSecurityServer} = require('./local-services/security-server');

async function startLocalServices(options = {}) {
	const githubOptions = options.github || {};
	const securityOptions = options.security || {};
	const services = [
		{service: createNotesServer(options.notes), port: options.notesPort === undefined ? portFromEnvironment('AVA_NOTES_PORT', 4174) : options.notesPort},
		{service: createGithubServer({...githubOptions, startPolling: false}), port: options.githubPort === undefined ? portFromEnvironment('AVA_GITHUB_PORT', 4175) : options.githubPort},
		{service: createSecurityServer({...securityOptions, startPolling: false}), port: options.securityPort === undefined ? portFromEnvironment('AVA_SECURITY_PORT', 4176) : options.securityPort},
	];
	try {
		for (const item of services) {
			await listenLoopback(item.service.server, item.port);
		}
		if (githubOptions.startPolling !== false) {
			services[1].service.startPolling();
		}
		if (securityOptions.startPolling !== false) {
			services[2].service.startPolling();
		}
	} catch (error) {
		for (const item of services) {
			item.service.stopPolling?.();
			if (item.service.server.listening) {
				item.service.server.close();
			}
		}
		throw error;
	}
	return services;
}

if (require.main === module) {
	startLocalServices().then(services => {
		for (const {service, port} of services) {
			console.log(`AVA local service: http://127.0.0.1:${port}`);
		}
	}).catch(error => {
		console.error(`AVA local services: ${error.message}`);
		process.exitCode = 1;
	});
}

module.exports = {startLocalServices};
