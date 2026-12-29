#!/usr/bin/env python3
"""Keep local/ (the companion's local mode) in step with the Llama RPC Farm it was copied from.

local/FARM_SYNC.json records the farm commit local/ was last synced from (`base`). For every
mirrored file this compares three versions: the farm at `base`, the farm now (`--to`, default
the farm checkout's HEAD) and local/:

  same           local == farm now                       nothing to do
  farm-changed   local == base, farm moved on            safe: `apply` copies the farm file
  local-change   farm == base, local differs             a deliberate local edit, kept
  both-changed   farm and local both changed since base  `apply` runs a 3-way merge; a merge
                                                          with conflicts is left untouched
  new-in-farm    added to the farm since base            listed; `apply --add-new` copies it
  gone-in-farm   deleted from the farm since base        listed, never deleted automatically
  local-only     not in the farm at all                  local/'s own file

Files and folders in `never_port` (farm-only features, such as sign-in) are skipped.
Files in `review` are shared, but farm changes to them often mix farm-only features with fixes
local needs, so they are never written automatically: when the farm changed one since `base`
it is listed as `review` for a hand port. Port (or consciously skip) every `review` item before
`mark-synced`, because moving `base` hides those changes from the next check.

  scripts/farm-sync.py check  [--farm ../Llama-RPC-Farm] [--to REF] [--strict] [--verbose]
  scripts/farm-sync.py apply  [--farm ...] [--to REF] [--add-new]
  scripts/farm-sync.py mark-synced [--farm ...] [--to REF]   after hand-merging the conflicts

`apply` moves `base` to the new farm commit only when every file merged cleanly. `check
--strict` exits 1 when anything needs porting (farm-changed, both-changed, new-in-farm), for CI.
Needs git and a farm checkout that contains both commits.
"""

from __future__ import annotations

import argparse
import fnmatch
import json
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCAL = os.path.join(ROOT, "local")
MANIFEST = os.path.join(LOCAL, "FARM_SYNC.json")
NEEDS_WORK = ("farm-changed", "both-changed", "new-in-farm", "review")


def git(farm: str, *args: str, check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(["git", "-C", farm, *args], capture_output=True, check=check)


def farm_files(farm: str, ref: str, paths: list[str]) -> set[str]:
    out = git(farm, "ls-tree", "-r", "--name-only", ref, "--", *paths).stdout.decode()
    return {p for p in out.splitlines() if p}


def farm_blob(farm: str, ref: str, path: str) -> bytes | None:
    r = git(farm, "show", f"{ref}:{path}", check=False)
    return r.stdout if r.returncode == 0 else None


def local_files(paths: list[str]) -> set[str]:
    r = subprocess.run(["git", "-C", LOCAL, "ls-files", "--", *paths], capture_output=True, check=True)
    return {p for p in r.stdout.decode().splitlines() if p and os.path.isfile(os.path.join(LOCAL, p))}


def read_local(path: str) -> bytes | None:
    try:
        with open(os.path.join(LOCAL, path), "rb") as f:
            return f.read()
    except FileNotFoundError:
        return None


def skipped(path: str, never: list[str]) -> bool:
    return any(path == n or path.startswith(n.rstrip("/") + "/") or fnmatch.fnmatch(path, n) for n in never)


def classify(farm: str, base: str, to: str, man: dict) -> dict[str, list[str]]:
    paths, never, review = man["paths"], man.get("never_port", []), man.get("review", [])
    at_base, at_to, here = farm_files(farm, base, paths), farm_files(farm, to, paths), local_files(paths)
    res: dict[str, list[str]] = {k: [] for k in
                                 ("same", "review", "farm-changed", "local-change", "both-changed",
                                  "new-in-farm", "gone-in-farm", "local-only", "skipped")}
    for p in sorted(at_base | at_to | here):
        if "__pycache__" in p:
            continue
        if skipped(p, never):
            res["skipped"].append(p)
            continue
        b = farm_blob(farm, base, p) if p in at_base else None
        t = farm_blob(farm, to, p) if p in at_to else None
        loc = read_local(p) if p in here else None
        if loc is None:
            if t is not None and b is None:
                res["new-in-farm"].append(p)
            # in the farm but never mirrored (or deleted locally on purpose): ignore
            continue
        if t is None:
            res["gone-in-farm" if b is not None else "local-only"].append(p)
            continue
        if loc == t:
            res["same"].append(p)
        elif skipped(p, review):
            res["review" if (b is None or t != b) else "local-change"].append(p)
        elif b is not None and loc == b:
            res["farm-changed"].append(p)
        elif b is not None and t == b:
            res["local-change"].append(p)
        else:
            res["both-changed"].append(p)
    return res


def merge3(local: bytes, base: bytes, theirs: bytes) -> tuple[bytes, bool]:
    with tempfile.TemporaryDirectory() as d:
        files = []
        for name, data in (("local", local), ("base", base), ("farm", theirs)):
            fn = os.path.join(d, name)
            with open(fn, "wb") as f:
                f.write(data)
            files.append(fn)
        r = subprocess.run(["git", "merge-file", "-p", "-L", "local", "-L", "base", "-L", "farm", *files],
                           capture_output=True)
        return r.stdout, r.returncode == 0


def write_local(path: str, data: bytes) -> None:
    full = os.path.join(LOCAL, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "wb") as f:
        f.write(data)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["check", "apply", "mark-synced"])
    ap.add_argument("--farm", default=os.path.join(os.path.dirname(ROOT), "Llama-RPC-Farm"),
                    help="path to a Llama-RPC-Farm git checkout (default: ../Llama-RPC-Farm)")
    ap.add_argument("--to", default="HEAD", help="farm commit or branch to sync to (default: HEAD)")
    ap.add_argument("--strict", action="store_true", help="check: exit 1 if anything needs porting")
    ap.add_argument("--add-new", action="store_true", help="apply: also copy files new in the farm")
    ap.add_argument("--verbose", action="store_true", help="list local-change and same files too")
    a = ap.parse_args()

    with open(MANIFEST) as f:
        man = json.load(f)
    base = man["base"]
    try:
        to = git(a.farm, "rev-parse", a.to).stdout.decode().strip()
        git(a.farm, "cat-file", "-e", f"{base}^{{commit}}")
    except subprocess.CalledProcessError as e:
        print(f"farm checkout {a.farm!r} lacks {a.to!r} or base {base[:10]}: {e.stderr.decode().strip()}",
              file=sys.stderr)
        return 2
    if a.cmd == "mark-synced":
        man["base"] = to
        with open(MANIFEST, "w") as f:
            json.dump(man, f, indent=2)
            f.write("\n")
        print(f"base moved {base[:10]} -> {to[:10]} (conflicts were merged by hand)")
        return 0
    res = classify(a.farm, base, to, man)

    print(f"local/ vs farm: base {base[:10]} -> {to[:10]}")
    for k, v in res.items():
        print(f"  {k:13} {len(v)}")
    show = [k for k in res if k not in ("same", "skipped") and (a.verbose or k != "local-change")]
    for k in show:
        if res[k] and k != "local-only":
            print(f"\n{k}:")
            for p in res[k]:
                print(f"  {p}")

    if a.cmd == "check":
        return 1 if a.strict and any(res[k] for k in NEEDS_WORK) else 0

    conflicts = []
    for p in res["farm-changed"]:
        write_local(p, farm_blob(a.farm, to, p) or b"")
    for p in res["both-changed"]:
        b, t, loc = farm_blob(a.farm, base, p), farm_blob(a.farm, to, p), read_local(p)
        if b is None or t is None or loc is None:
            conflicts.append(p)
            continue
        merged, clean = merge3(loc, b, t)
        if clean:
            write_local(p, merged)
        else:
            conflicts.append(p)
    if a.add_new:
        for p in res["new-in-farm"]:
            write_local(p, farm_blob(a.farm, to, p) or b"")
    print(f"\napplied: {len(res['farm-changed'])} copied, "
          f"{len(res['both-changed']) - len(conflicts)} merged, "
          f"{len(res['new-in-farm']) if a.add_new else 0} new")
    if conflicts:
        print("left for a hand merge (3-way merge conflicts), base NOT moved:")
        for p in conflicts:
            print(f"  {p}")
        return 1
    if res["new-in-farm"] and not a.add_new:
        print("new farm files not copied (use --add-new); base moved anyway")
    man["base"] = to
    with open(MANIFEST, "w") as f:
        json.dump(man, f, indent=2)
        f.write("\n")
    print(f"base moved to {to[:10]}; review with git diff, run local/ tests, then commit")
    return 0


if __name__ == "__main__":
    sys.exit(main())
