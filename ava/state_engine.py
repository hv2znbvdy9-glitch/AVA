"""State transition tracking with a SHA-256 history digest."""
import hashlib
import json
from datetime import datetime, timezone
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
        self.transitions = []

    def transition(self, state):
        if not isinstance(state, State):
            raise TypeError("state must be a State")
        self.transitions.append({
            "from": self.state.name,
            "to": state.name,
            "timestamp": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        })
        self.state = state
        self.history.append(state.name)

    def get_hash(self):
        history = json.dumps(
            {"history": self.history, "transitions": self.transitions},
            separators=(",", ":"), ensure_ascii=True,
        )
        return hashlib.sha256(history.encode("utf-8"))

    def export_json(self):
        return json.dumps({
            "state": self.state.name,
            "history": self.history,
            "transitions": self.transitions,
            "hash": self.get_hash().hexdigest(),
        })
