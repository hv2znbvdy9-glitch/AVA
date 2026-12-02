"""Reference JSON encoding and SHA-256 chain; not immutable storage."""
import hashlib
import json


def serialize(data):
    return json.dumps(data, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')


def chain_hash(previous, data):
    if len(previous) != 32:
        raise ValueError("previous hash must be 32 bytes")
    return hashlib.sha256(previous + data).digest()
