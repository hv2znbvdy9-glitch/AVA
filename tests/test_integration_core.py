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


class VerificationTests(unittest.TestCase):
    def test_aes256_gcm_known_answer(self):
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        # Public all-zero test fixture, never a production key or nonce.
        key, nonce, data = bytes(32), bytes(12), bytes(16)
        expected = bytes.fromhex('cea7403d4d606b6e074ec5d3baf39d18d0d1c8a799996bf0265b98b5d48ab919')
        self.assertEqual(AESGCM(key).encrypt(nonce, data, None), expected)
        self.assertEqual(decrypt(key, nonce, expected), data)

    def test_serialization_reference(self):
        from ava.ave_integrity import serialize
        self.assertEqual(serialize({'Q': ((53, 74), (111, 164)), 'AVA': ((199,), (435,))}),
                         b'{"AVA":[[199],[435]],"Q":[[53,74],[111,164]]}')
        with self.assertRaises(ValueError):
            serialize({'value': float('nan')})

    def test_sha256_known_answer(self):
        import hashlib
        self.assertEqual(hashlib.sha256(b'abc').hexdigest(),
                         'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')

    def test_truncated_ciphertext(self):
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        key = AESGCM.generate_key(bit_length=256)
        nonce, sealed = encrypt(key, b'data')
        with self.assertRaises(InvalidTag):
            decrypt(key, nonce, sealed[:-1])

    def test_modified_ciphertext(self):
        key = bytes(32)
        nonce, sealed = encrypt(key, b'data')
        modified = bytearray(sealed)
        modified[0] ^= 1
        with self.assertRaises(InvalidTag):
            decrypt(key, nonce, bytes(modified))

    def test_modified_authentication_tag(self):
        key = bytes(32)
        nonce, sealed = encrypt(key, b'data')
        modified = bytearray(sealed)
        modified[-1] ^= 1
        with self.assertRaises(InvalidTag):
            decrypt(key, nonce, bytes(modified))

    def test_modified_nonce(self):
        key = bytes(32)
        nonce, sealed = encrypt(key, b'data')
        modified_nonce = bytearray(nonce)
        modified_nonce[0] ^= 1
        with self.assertRaises(InvalidTag):
            decrypt(key, bytes(modified_nonce), sealed)

    def test_wrong_decryption_key(self):
        key = bytes(32)
        nonce, sealed = encrypt(key, b'data')
        with self.assertRaises(InvalidTag):
            decrypt(bytes([1]) * 32, nonce, sealed)

    def test_invalid_nonce_length(self):
        with self.assertRaises(ValueError):
            decrypt(bytes(32), bytes(11), bytes(16))

    def test_matrix_polynomial_seeded(self):
        import random
        rng = random.Random(1610)
        for n in (1, 2, 3, 4):
            for _ in range(25):
                a = tuple(tuple(rng.randint(-9, 9) for _ in range(n)) for _ in range(n))
                x = tuple((rng.randint(-9, 9),) for _ in range(n))
                y, q, p = calculate(a, x)
                self.assertEqual(q, p)
                self.assertEqual(y, tuple((v[0]-2*w[0],) for v, w in zip(mm(q, x), x)))
