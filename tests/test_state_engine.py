import json
import hashlib
import unittest
from datetime import datetime

from ava.state_engine import State, StateEngine
from ava.g15_core import calculate
from ava.ave_integrity import serialize
from ava import StateEngine as ExportedStateEngine


class StateEngineTests(unittest.TestCase):
    def setUp(self):
        self.engine = StateEngine()

    def test_package_export(self):
        self.assertIs(ExportedStateEngine, StateEngine)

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

    def test_invalid_transition_does_not_change_history(self):
        before = self.engine.export_json()
        for invalid in ("TESTING", None, 1):
            with self.assertRaises(TypeError):
                self.engine.transition(invalid)
        self.assertEqual(self.engine.export_json(), before)

    def test_empty_transition_history_and_digest(self):
        exported = json.loads(self.engine.export_json())
        self.assertEqual(exported["transitions"], [])
        encoded = json.dumps(
            {"history": ["OBSERVED"], "transitions": []},
            separators=(",", ":"), ensure_ascii=True,
        )
        self.assertEqual(exported["hash"], hashlib.sha256(encoded.encode()).hexdigest())

    def test_transition_records_order_timestamps_and_state_chain(self):
        for state in (State.HYPOTHESIS, State.TESTING, State.REFUTED):
            self.engine.transition(state)
        transitions = json.loads(self.engine.export_json())["transitions"]
        self.assertEqual([(t["from"], t["to"]) for t in transitions], [
            ("OBSERVED", "HYPOTHESIS"), ("HYPOTHESIS", "TESTING"),
            ("TESTING", "REFUTED"),
        ])
        for item in transitions:
            self.assertIsNotNone(datetime.fromisoformat(item["timestamp"].replace("Z", "+00:00")).tzinfo)
        self.assertEqual(self.engine.history, ["OBSERVED", "HYPOTHESIS", "TESTING", "REFUTED"])

    def test_hash_covers_transition_timestamps_and_is_repeatable(self):
        self.engine.transition(State.TESTING)
        first = self.engine.get_hash().hexdigest()
        self.assertEqual(first, self.engine.get_hash().hexdigest())
        self.engine.transitions[0]["timestamp"] = "2000-01-01T00:00:00.000Z"
        self.assertNotEqual(first, self.engine.get_hash().hexdigest())
        self.assertEqual(self.engine.get_hash().hexdigest(),
                         "19a4d420a338a6f5bb982418b4ae22fd1fe64410fdae3f1601a6136501beae3b")

    def test_matrix_reference_and_crypto_serialization(self):
        _, q, polynomial = calculate(((1, 2), (3, 4)), ((1,), (2,)))
        self.assertEqual(q, polynomial)
        self.assertEqual(q, ((53, 74), (111, 164)))
        self.assertEqual(hashlib.sha256(serialize(q)).hexdigest(),
                         "e04b1d9de3578d93e71284cd0aca924777aa35c459c2dc30b2c4b08567138238")


if __name__ == "__main__":
    unittest.main()
