import unittest
from ava.integration_core import selftest, REFERENCE
from ava.g15_core import calculate, mm
from ava.ave_integrity import chain_hash
from ava.crypto_core import encrypt, decrypt
from cryptography.exceptions import InvalidTag


class IntegrationTests(unittest.TestCase):
    def test_reference(self):
        report = selftest()
        for name, result in report['checks'].items():
            with self.subTest(name=name):
                self.assertTrue(result)
        self.assertEqual(report['sha256'], REFERENCE)
        self.assertEqual(report['data_bytes'], 45)

    def test_second_matrix(self):
        y, q, p = calculate(((1, 2), (0, 3)), ((1,), (2,)))
        self.assertEqual(q, p)
        self.assertEqual(q, ((5, 42), (0, 47)))
        self.assertEqual(y, ((87,), (90,)))

    def test_singular_matrix(self):
        _, q, p = calculate(((0, 0), (0, 0)), ((1,), (2,)))
        self.assertEqual(q, p)
        self.assertEqual(q, ((2, 0), (0, 2)))

    def test_invalid_shapes(self):
        with self.assertRaises(ValueError):
            mm(((1, 2),), ((1, 2),))
        with self.assertRaises(ValueError):
            calculate(((1, 2),), ((1,), (2,)))

    def test_invalid_hash(self):
        with self.assertRaises(ValueError):
            chain_hash(b'bad', b'data')

    def test_aad(self):
        key = bytes(32)  # Test fixture only; never use as a real key.
        nonce, sealed = encrypt(key, b'data', b'context')
        self.assertEqual(decrypt(key, nonce, sealed, b'context'), b'data')
        with self.assertRaises(InvalidTag):
            decrypt(key, nonce, sealed, b'other')

    def test_invalid_key(self):
        with self.assertRaises(ValueError):
            encrypt(bytes(16), b'data')
