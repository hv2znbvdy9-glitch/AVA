import json
import unittest

from ava.state_engine import State, StateEngine


class StateEngineTests(unittest.TestCase):
    def setUp(self):
        self.engine = StateEngine()

    def test_1_observed_transition(self):
        self.engine.transition(State.OBSERVED)
        self.assertEqual(self.engine.state, State.OBSERVED)

    def test_2_hypothesis_transition(self):
        self.engine.transition(State.HYPOTHESIS)
        self.assertEqual(self.engine.state, State.HYPOTHESIS)

    def test_3_testing_transition(self):
        self.engine.transition(State.TESTING)
        self.assertEqual(self.engine.state, State.TESTING)

    def test_4_verified_transition(self):
        self.engine.transition(State.VERIFIED)
        self.assertEqual(self.engine.state, State.VERIFIED)

    def test_5_refuted_transition(self):
        self.engine.transition(State.REFUTED)
        self.assertEqual(self.engine.state, State.REFUTED)

    def test_6_hash_is_a_digest(self):
        self.assertIsInstance(self.engine.get_hash().hexdigest(), str)

    def test_7_json_export_includes_hash(self):
        exported = self.engine.export_json()
        self.assertIn("hash", exported)
        self.assertIsInstance(json.loads(exported)["hash"], str)

    def test_8_history_records_six_states(self):
        for state in (State.OBSERVED, State.HYPOTHESIS, State.TESTING, State.VERIFIED):
            self.engine.transition(state)
        self.engine.transition(State.VERIFIED)
        self.assertEqual(len(self.engine.history), 6)

    def test_9_state_is_verified(self):
        for state in (State.OBSERVED, State.HYPOTHESIS, State.TESTING, State.VERIFIED):
            self.engine.transition(state)
        self.engine.transition(State.VERIFIED)
        self.assertTrue(self.engine.state == State.VERIFIED)

    def test_10_export_contains_current_state_and_history(self):
        for state in (State.OBSERVED, State.HYPOTHESIS, State.TESTING, State.VERIFIED):
            self.engine.transition(state)
        self.engine.transition(State.VERIFIED)
        exported = json.loads(self.engine.export_json())
        self.assertEqual(exported["state"], State.VERIFIED.name)
        self.assertEqual(exported["history"], self.engine.history)


if __name__ == "__main__":
    unittest.main()
