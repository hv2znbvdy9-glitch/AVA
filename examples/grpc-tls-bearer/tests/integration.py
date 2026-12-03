"""POSIX integration tests; requires compiled server/client and openssl CLI.

Creates disposable certificates and tokens under a private temporary directory.
Only loopback is used. No host configuration or firewall changes are performed.
"""
import os
from pathlib import Path
import re
import secrets
import signal
import subprocess
import sys
import tempfile
import time


def main():
    server, client, openssl = map(str, sys.argv[1:4])
    passed = 0
    with tempfile.TemporaryDirectory(prefix="ava-grpc-integration-") as temp:
        root = Path(temp)
        for name in ("server", "other"):
            subprocess.run([
                openssl, "req", "-x509", "-newkey", "rsa:2048", "-nodes",
                "-keyout", str(root / f"{name}.key"), "-out", str(root / f"{name}.crt"),
                "-days", "1", "-subj", "/CN=localhost", "-addext",
                "subjectAltName=DNS:localhost,IP:127.0.0.1",
            ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=20)
            (root / f"{name}.key").chmod(0o600)
        token = root / "token.txt"
        token.write_text(secrets.token_hex(32) + "\n", encoding="ascii")
        token.chmod(0o600)
        base_env = dict(os.environ, TOKEN_FILE=str(token),
                        TLS_KEY_FILE=str(root / "server.key"),
                        TLS_CERT_FILE=str(root / "server.crt"),
                        TEST_CA_FILE=str(root / "server.crt"), AVA_GRPC_PORT="0")
        bad_token = root / "bad-token.txt"
        bad_token.write_text("\n", encoding="ascii")
        for label, change in (
            ("empty-token", {"TOKEN_FILE": str(bad_token)}),
            ("missing-token", {"TOKEN_FILE": ""}),
            ("missing-certificate", {"TLS_CERT_FILE": ""}),
            ("bad-key", {"TLS_KEY_FILE": str(token)}),
            ("invalid-port", {"AVA_GRPC_PORT": "65536"}),
        ):
            result = subprocess.run([server], env=dict(base_env, **change),
                                    capture_output=True, timeout=8)
            if (result.returncode != 1 or b"listening" in result.stdout
                    or b"Startup/runtime error:" not in result.stderr):
                raise RuntimeError(
                    f"Expected a controlled startup failure for {label}; "
                    f"exit status was {result.returncode}")
            print(f"PASS startup-{label}")
            passed += 1
        for stop_signal in (signal.SIGTERM, signal.SIGINT):
            log_path = root / "server.log"
            with log_path.open("w") as log:
                process = subprocess.Popen([server], env=base_env, stdout=log, stderr=log)
            try:
                deadline = time.monotonic() + 10
                address = None
                while time.monotonic() < deadline:
                    text = log_path.read_text(errors="replace")
                    found = re.search(r"TLS server listening on (127\.0\.0\.1:\d+)", text)
                    if found:
                        address = found.group(1)
                        break
                    if process.poll() is not None:
                        raise RuntimeError("Server exited before readiness")
                    time.sleep(0.05)
                if address is None:
                    raise RuntimeError("Server readiness timed out")
                cases = [("valid", 0), ("missing", 16), ("wrong", 16),
                         ("duplicate", 16), ("long-name", 3), ("oversize", 8),
                         ("plaintext", 14), ("wrong-host", 14)]
                # The second server instance only needs a healthy RPC before SIGINT.
                for mode, code in cases if stop_signal == signal.SIGTERM else cases[:1]:
                    subprocess.run([client, address, mode, str(code)], env=base_env,
                                   check=True, timeout=6)
                    passed += 1
                if stop_signal == signal.SIGTERM:
                    subprocess.run([client, address, "untrusted-ca", "14"],
                                   env=dict(base_env, TEST_CA_FILE=str(root / "other.crt")),
                                   check=True, timeout=6)
                    passed += 1
                process.send_signal(stop_signal)
                if process.wait(timeout=8) != 0:
                    raise RuntimeError("Nonzero shutdown status")
                if "Server stopped" not in log_path.read_text():
                    raise RuntimeError("Missing graceful shutdown confirmation")
                print(f"PASS shutdown-{stop_signal.name}")
                passed += 1
            finally:
                if process.poll() is None:
                    process.kill()
                    process.wait(timeout=3)
        print(f"{passed} integration checks passed")


if __name__ == "__main__":
    main()
