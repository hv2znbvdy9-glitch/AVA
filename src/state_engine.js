'use strict';

const crypto = require('crypto');

const State = Object.freeze({
	OBSERVED: 'OBSERVED',
	HYPOTHESIS: 'HYPOTHESIS',
	TESTING: 'TESTING',
	VERIFIED: 'VERIFIED',
	REFUTED: 'REFUTED',
});

class StateEngine {
	constructor() {
		this.state = State.OBSERVED;
		this.history = [this.state];
		this.transitions = [];
	}

	transition(state) {
		if (!Object.values(State).includes(state)) {
			throw new TypeError('state must be a State');
		}
		this.transitions.push({from: this.state, to: state, timestamp: new Date().toISOString()});
		this.state = state;
		this.history.push(state);
	}

	get_hash() {
		const history = JSON.stringify({history: this.history, transitions: this.transitions});
		return crypto.createHash('sha256').update(history, 'utf8').digest('hex');
	}

	export_json() {
		return JSON.stringify({
			state: this.state,
			history: this.history,
			transitions: this.transitions,
			hash: this.get_hash(),
		});
	}
}

module.exports = {State, StateEngine};
