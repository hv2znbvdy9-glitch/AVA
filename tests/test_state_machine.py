"""Unit tests for the AVA state lifecycle and integrity export."""

import json
import unittest

from ava.state_machine import State, StateEngine


class StateEngineTests(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = StateEngine()

    def _advance_to_testing(self) -> None:
        self.engine.transition(State.OBSERVED)
        self.engine.transition(State.HYPOTHESIS)
        self.engine.transition(State.TESTING)

    def test_1_transition_to_observed(self) -> None:
        self.engine.transition(State.OBSERVED)
        self.assertEqual(self.engine.state, State.OBSERVED)

    def test_2_transition_to_hypothesis(self) -> None:
        self.engine.transition(State.OBSERVED)
        self.engine.transition(State.HYPOTHESIS)
        self.assertEqual(self.engine.state, State.HYPOTHESIS)

    def test_3_transition_to_testing(self) -> None:
        self.engine.transition(State.OBSERVED)
        self.engine.transition(State.HYPOTHESIS)
        self.engine.transition(State.TESTING)
        self.assertEqual(self.engine.state, State.TESTING)

    def test_4_transition_to_verified(self) -> None:
        self._advance_to_testing()
        self.engine.transition(State.VERIFIED)
        self.assertEqual(self.engine.state, State.VERIFIED)

    def test_5_transition_to_refuted(self) -> None:
        self._advance_to_testing()
        self.engine.transition(State.REFUTED)
        self.assertEqual(self.engine.state, State.REFUTED)

    def test_6_get_hash_returns_hexdigest_string(self) -> None:
        self.assertIsInstance(self.engine.get_hash().hexdigest(), str)

    def test_7_json_export_contains_hash(self) -> None:
        self.assertIn("hash", self.engine.export_json())
        exported = json.loads(self.engine.export_json())
        self.assertEqual(exported["hash"], self.engine.get_hash().hexdigest())

    def test_8_verified_transition_records_six_history_entries(self) -> None:
        self._advance_to_testing()
        self.engine.transition(State.VERIFIED)
        self.assertEqual(len(self.engine.history), 6)

    def test_9_verified_state_is_last_history_entry(self) -> None:
        self._advance_to_testing()
        self.engine.transition(State.VERIFIED)
        self.assertEqual(self.engine.history[-1]["state"], "VERIFIED")

    def test_10_current_state_is_verified(self) -> None:
        self._advance_to_testing()
        self.engine.transition(State.VERIFIED)
        self.assertTrue(self.engine.state == State.VERIFIED)

    def test_invalid_transition_does_not_change_state_or_history(self) -> None:
        with self.assertRaises(ValueError):
            self.engine.transition(State.VERIFIED)
        self.assertEqual(self.engine.state, State.INITIAL)
        self.assertEqual(len(self.engine.history), 2)


if __name__ == "__main__":
    unittest.main()
