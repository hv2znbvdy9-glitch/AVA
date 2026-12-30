"""Small, deterministic state machine with an auditable transition history."""

from __future__ import annotations

import hashlib
import json
from enum import Enum, auto
from typing import Any


class State(Enum):
    """States supported by the AVA evidence lifecycle."""

    INITIAL = auto()
    OBSERVED = auto()
    HYPOTHESIS = auto()
    TESTING = auto()
    VERIFIED = auto()
    REFUTED = auto()


class StateEngine:
    """Track valid transitions and export a hash-verifiable JSON snapshot.

    The history starts with two records: engine creation and the initial-state
    snapshot. Every successful transition appends exactly one further record.
    """

    _ALLOWED_TRANSITIONS = {
        State.INITIAL: {State.OBSERVED},
        State.OBSERVED: {State.HYPOTHESIS},
        State.HYPOTHESIS: {State.TESTING},
        State.TESTING: {State.VERIFIED, State.REFUTED},
        State.VERIFIED: set(),
        State.REFUTED: set(),
    }

    def __init__(self) -> None:
        self.state = State.INITIAL
        self.history: list[dict[str, str]] = [
            {"event": "created"},
            {"event": "state_initialized", "state": self.state.name},
        ]

    def transition(self, next_state: State) -> State:
        """Apply a valid transition and append it to the history."""
        if not isinstance(next_state, State):
            raise TypeError("next_state must be a State")
        if next_state not in self._ALLOWED_TRANSITIONS[self.state]:
            raise ValueError(
                f"invalid transition: {self.state.name} -> {next_state.name}"
            )

        self.state = next_state
        self.history.append({"event": "transition", "state": next_state.name})
        return self.state

    def get_hash(self) -> Any:
        """Return a SHA-256 hash object for the canonical transition history."""
        payload = json.dumps(
            self.history,
            ensure_ascii=False,
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
        return hashlib.sha256(payload)

    def export_json(self) -> str:
        """Export the current state, complete history, and history hash."""
        return json.dumps(
            {
                "state": self.state.name,
                "history": self.history,
                "hash": self.get_hash().hexdigest(),
            },
            ensure_ascii=False,
            sort_keys=True,
        )
