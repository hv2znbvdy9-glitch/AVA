"""AVA 01610-15769: synthetic self-test, no server or device access."""
import hashlib
import json
import sys
from pathlib import Path
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from .g15_core import calculate
from .ave_integrity import serialize, chain_hash
from .crypto_core import encrypt, decrypt

REFERENCE = '2eeb746c0e17066d7af6130e43f03e01ffc2c476657d2f486261c60940ffa660'


def flip(data, index=0):
    out = bytearray(data)
    out[index] ^= 1
    return bytes(out)


def rejected(key, nonce, sealed, aad=None):
    try:
        decrypt(key, nonce, sealed, aad)
    except InvalidTag:
        return True
    return False


def selftest():
    y, q, p = calculate(((1, 2), (3, 4)), ((1,), (2,)))
    data = serialize({'AVA': y, 'Q': q})
    h1 = chain_hash(bytes(32), b'AVA-01610-15769')
    h2 = chain_hash(h1, data)
    key = AESGCM.generate_key(bit_length=256)
    aad = b'AVA-01610-15769'
    nonce, sealed = encrypt(key, data, aad)
    checks = {
        'AVA': y == ((199,), (435,)),
        'G15': q == p == ((53, 74), (111, 164)),
        'AVE': h2.hex() == REFERENCE and chain_hash(h1, data+b'!') != h2,
        'CRYPTO': decrypt(key, nonce, sealed, aad) == data,
        'ciphertext_tamper': rejected(key, nonce, flip(sealed)),
        'tag_tamper': rejected(key, nonce, flip(sealed, -1)),
        'wrong_aad': rejected(key, nonce, sealed, b'wrong context'),
        'wrong_nonce': rejected(key, flip(nonce), sealed),
        'wrong_key': rejected(flip(key), nonce, sealed),
    }
    return {'project': 'AVA-01610-15769', 'version': '1.0', 'scope': 'synthetic selftest',
            'y': y, 'Q': q, 'sha256': h2.hex(), 'data_bytes': len(data),
            'checks': checks, 'passed': sum(checks.values()), 'total': len(checks)}


def main():
    report = selftest()
    print(json.dumps(report, indent=2, sort_keys=True))
    if len(sys.argv) == 2:
        directory = Path(sys.argv[1])
        directory.mkdir(parents=True, exist_ok=True)
        content = (json.dumps(report, indent=2, sort_keys=True) + '\n').encode('utf-8')
        (directory / 'results.json').write_bytes(content)
        manifest = {'algorithm': 'SHA-256', 'files': {'results.json': hashlib.sha256(content).hexdigest()}}
        (directory / 'SHA256_MANIFEST.json').write_text(json.dumps(manifest, indent=2, sort_keys=True)+'\n', encoding='utf-8')
    return 0 if all(report['checks'].values()) else 1


if __name__ == '__main__':
    sys.exit(main())
