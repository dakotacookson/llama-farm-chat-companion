#!/usr/bin/env python3
"""Compute the next immutable companion release version.

VERSION is the floor for the line (MAJOR.MINOR.PATCH). The next patch is
computed from published release-* tags so numbers are never reused. Bump
VERSION to start a new minor/major line.
"""
import sys


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: next_version.py <version-floor> <latest-release>", file=sys.stderr)
        return 2
    parts = sys.argv[1].strip().split(".")
    if len(parts) != 3 or not all(x.isdigit() for x in parts):
        print("VERSION must be MAJOR.MINOR.PATCH", file=sys.stderr)
        return 2
    base = tuple(int(p) for p in parts)
    latest = sys.argv[2].strip()
    if not latest:
        nxt = base
    else:
        cur = tuple(int(p) for p in latest.split("."))
        if cur[:2] != base[:2]:
            # New line: VERSION itself is the first release on it.
            nxt = base
        else:
            nxt = (cur[0], cur[1], max(cur[2], base[2]) + 1)
    version = "{}.{}.{}".format(*nxt)
    code = nxt[0] * 10000 + nxt[1] * 100 + nxt[2]
    print(f"{version} {code}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
