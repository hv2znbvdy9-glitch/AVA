"""State transition tracking with a SHA-256 history digest."""
import hashlib
import json
from enum import Enum


class State(Enum):
    OBSERVED = "observed"
    HYPOTHESIS = "hypothesis"
    TESTING = "testing"
    VERIFIED = "verified"
    REFUTED = "refuted"


class StateEngine:
    def __init__(self):
        self.state = State.OBSERVED
        self.history = [self.state.name]

    def transition(self, state):
        if not isinstance(state, State):
            raise TypeError("state must be a State")
        self.state = state
        self.history.append(state.name)

    def get_hash(self):
        history = json.dumps(self.history, separators=(",", ":"), ensure_ascii=True)
        return hashlib.sha256(history.encode("utf-8"))

    def export_json(self):
        return json.dumps({
            "state": self.state.name,
            "history": self.history,
            "hash": self.get_hash().hexdigest(),
        })
