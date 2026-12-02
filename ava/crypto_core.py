"""Ephemeral AES-256-GCM demonstration; no persistent key management."""
import os
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def encrypt(key, data, aad=None):
    if len(key) != 32:
        raise ValueError("AES-256 requires a 32-byte key")
    nonce = os.urandom(12)
    return nonce, AESGCM(key).encrypt(nonce, data, aad)


def decrypt(key, nonce, ciphertext_and_tag, aad=None):
    if len(key) != 32 or len(nonce) != 12:
        raise ValueError("AES-256 key and 96-bit nonce required")
    return AESGCM(key).decrypt(nonce, ciphertext_and_tag, aad)
