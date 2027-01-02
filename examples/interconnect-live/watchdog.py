"""Read-only watchdog for the three AVA loopback services."""
import argparse
import json
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

ENDPOINTS = ("http://127.0.0.1:8765/status",
             "http://127.0.0.1:8766/health",
             "http://127.0.0.1:8767/health")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def check():
    results = []
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    for url in ENDPOINTS:
        try:
            with opener.open(url, timeout=3) as response:
                data = json.loads(response.read(1048576))
                valid = data.get("integrity", {}).get("valid") is True
                state = "reachable_integrity_ok" if valid else "integrity_unknown_or_invalid"
        except urllib.error.HTTPError as error:
            with error:
                state = "integrity_unknown_or_invalid" if error.code == 503 else "unreachable_or_invalid"
        except (OSError, ValueError, TypeError, AttributeError):
            state = "unreachable_or_invalid"
        results.append({"url": url, "state": state})
    return {"timestamp": datetime.now(timezone.utc).isoformat(), "checks": results}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--loop", action="store_true")
    args = parser.parse_args()
    while True:
        report = check()
        print(json.dumps(report), flush=True)
        if not args.loop:
            return 0 if all(x["state"] == "reachable_integrity_ok" for x in report["checks"]) else 1
        time.sleep(60)


if __name__ == "__main__":
    raise SystemExit(main())
