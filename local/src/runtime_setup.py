"""First-run runtime installer for the local Harness.

Everything the Harness depends on goes into ONE folder the user picked at
install time (the system drive may be full):

    <root>/data      profile, settings, models, engine, Omni, Qdrant storage
    <root>/runtime   uv + Python, Node.js, Qdrant, Obsidian, downloads

The desktop app passes ``LLAMA_FARM_DATA_DIR=<root>/data`` and
``LLAMA_HARNESS_RUNTIME_DIR=<root>/runtime`` to the sidecar.

Each component installs through a generator of NDJSON-ready events:

    {"id": c, "event": "start"|"log"|"progress"|"done", ...}

``done`` carries ``ok`` and, when the user has to act, ``action``:
``"retry"`` (try again), ``"restart"`` (reboot, then reopen the app: setup
resumes), ``"relogin"`` (log out/in for Docker group membership) or
``"manual"`` (``url`` tells the user where to get it).
"""
from __future__ import annotations

import getpass
import json
import os
import platform
import shutil
import subprocess
import tarfile
import time
import urllib.request
import zipfile

GB = 1024 ** 3
MB = 1024 ** 2
_UA = {"User-Agent": "llama-harness-setup"}


# ------------------------------------------------------------------ paths

def data_dir() -> str:
    from runtime_paths import data_dir as d
    return d()


def runtime_dir() -> str:
    r = (os.environ.get("LLAMA_HARNESS_RUNTIME_DIR") or "").strip()
    if not r:
        d = data_dir()
        parent = os.path.dirname(d.rstrip("/\\"))
        r = (os.path.join(parent, "runtime") if os.path.basename(d.rstrip("/\\")) == "data"
             else os.path.join(d, "runtime"))
    os.makedirs(r, exist_ok=True)
    return r


def _p(*parts) -> str:
    return os.path.join(runtime_dir(), *parts)


def _state_file() -> str:
    return _p("setup.json")


def state() -> dict:
    try:
        with open(_state_file(), encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def _save_state(patch: dict) -> dict:
    st = state()
    st.update(patch)
    tmp = _state_file() + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(st, f, indent=2)
    os.replace(tmp, _state_file())
    return st


def _os() -> str:
    s = platform.system().lower()
    return "windows" if s == "windows" else "macos" if s == "darwin" else "linux"


def _arm() -> bool:
    return platform.machine().lower() in ("arm64", "aarch64")


def bin_dirs() -> list:
    """Runtime folders to put first on PATH (uv/uvx/pipx, Node, Docker CLI)."""
    win = _os() == "windows"
    dirs = [_p("bin"), _p("node") if win else _p("node", "bin")]
    dk = state().get("docker_bin_dir") or ""
    if dk:
        dirs.append(dk)
    return [d for d in dirs if os.path.isdir(d)]


def apply_env() -> None:
    """Make the runtime visible to this process and its children: PATH, uv's
    folders, and the Python Laya should use. Called at sidecar startup and
    after each install."""
    path = os.environ.get("PATH", "")
    have = path.split(os.pathsep)
    for d in reversed(bin_dirs()):
        if d not in have:
            path = d + os.pathsep + path
    os.environ["PATH"] = path
    os.environ.setdefault("UV_PYTHON_INSTALL_DIR", _p("python"))
    # only uv's own Pythons (in the app folder), never a venv or system one
    os.environ.setdefault("UV_PYTHON_PREFERENCE", "only-managed")
    os.environ.setdefault("UV_CACHE_DIR", _p("cache", "uv"))
    os.environ.setdefault("UV_TOOL_DIR", _p("tools"))
    os.environ.setdefault("UV_TOOL_BIN_DIR", _p("bin"))
    os.environ.setdefault("npm_config_cache", _p("cache", "npm"))
    py = state().get("python") or ""
    if py and os.path.isfile(py) and not os.environ.get("FARM_LAYA_PYTHON"):
        os.environ["FARM_LAYA_PYTHON"] = py


# ------------------------------------------------------------ helpers

def _hidden():
    try:
        from subprocess_hidden import hidden_kwargs
        return hidden_kwargs()
    except Exception:  # noqa: BLE001
        return {}


def _download(cid: str, url: str, dest: str):
    """Download with progress events; resumes nothing, replaces atomically."""
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    tmp = dest + ".part"
    req = urllib.request.Request(url, headers=_UA)
    with urllib.request.urlopen(req, timeout=60) as r, open(tmp, "wb") as f:
        total = int(r.headers.get("Content-Length") or 0)
        got, last = 0, 0.0
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            f.write(chunk)
            got += len(chunk)
            now = time.time()
            if now - last > 0.5:
                last = now
                ev = {"id": cid, "event": "progress", "bytes": got, "total": total}
                if total:
                    ev["pct"] = round(100 * got / total, 1)
                yield ev
    os.replace(tmp, dest)


def _extract(archive: str, dest: str) -> None:
    os.makedirs(dest, exist_ok=True)
    if archive.endswith(".zip"):
        with zipfile.ZipFile(archive) as z:
            z.extractall(dest)
    else:
        with tarfile.open(archive) as t:
            try:
                t.extractall(dest, filter="data")
            except TypeError:  # Python < 3.12
                t.extractall(dest)


def _flatten(dest: str) -> None:
    """An archive with one top folder: move its contents up into dest."""
    items = [n for n in os.listdir(dest) if not n.startswith(".")]
    if len(items) == 1 and os.path.isdir(os.path.join(dest, items[0])):
        top = os.path.join(dest, items[0])
        for n in os.listdir(top):
            shutil.move(os.path.join(top, n), os.path.join(dest, n))
        os.rmdir(top)


def _stream(cid: str, cmd: list, env=None, cwd=None):
    """Run cmd, yielding its output as log events; final value is the code."""
    try:
        p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                             text=True, encoding="utf-8", errors="replace", bufsize=1,
                             env=env, cwd=cwd, stdin=subprocess.DEVNULL, **_hidden())
    except OSError as e:
        yield {"id": cid, "event": "log", "message": str(e)}
        return 127
    for line in p.stdout:
        line = line.rstrip()
        if line:
            yield {"id": cid, "event": "log", "message": line[-400:]}
    return p.wait()


def _run_steps(gen):
    """Drive a sub-generator that returns a value (yield from + result)."""
    result = yield from gen
    return result


def _done(cid, ok, **kw):
    return dict({"id": cid, "event": "done", "ok": bool(ok)}, **kw)


def _forward(cid: str, events):
    """Re-tag events from an existing installer and translate its done."""
    ok, err = False, ""
    for ev in events:
        ev = dict(ev)
        if ev.get("event") == "done":
            ok, err = bool(ev.get("ok")), str(ev.get("error") or "")
            continue
        ev["id"] = cid
        yield ev
    return ok, err


# --------------------------------------------------------- components

def _uv_triple() -> str:
    o, arm = _os(), _arm()
    if o == "windows":
        return ("aarch64" if arm else "x86_64") + "-pc-windows-msvc"
    if o == "macos":
        return ("aarch64" if arm else "x86_64") + "-apple-darwin"
    return ("aarch64" if arm else "x86_64") + "-unknown-linux-gnu"


def _exe(name: str) -> str:
    return name + (".exe" if _os() == "windows" else "")


def uv_installed() -> bool:
    py = state().get("python") or ""
    inside = bool(py) and os.path.normcase(os.path.abspath(py)).startswith(
        os.path.normcase(os.path.abspath(runtime_dir())) + os.sep)
    return os.path.isfile(_p("bin", _exe("uv"))) and inside and os.path.isfile(py)


def install_uv():
    cid = "uv"
    triple = _uv_triple()
    ext = ".zip" if _os() == "windows" else ".tar.gz"
    url = f"https://github.com/astral-sh/uv/releases/latest/download/uv-{triple}{ext}"
    if not os.path.isfile(_p("bin", _exe("uv"))):
        arch = _p("downloads", "uv" + ext)
        yield {"id": cid, "event": "log", "message": "Downloading uv…"}
        yield from _download(cid, url, arch)
        tmp = _p("downloads", "uv-x")
        shutil.rmtree(tmp, ignore_errors=True)
        _extract(arch, tmp)
        os.makedirs(_p("bin"), exist_ok=True)
        for root, _d, files in os.walk(tmp):
            for n in files:
                if n in (_exe("uv"), _exe("uvx")):
                    dst = _p("bin", n)
                    shutil.move(os.path.join(root, n), dst)
                    os.chmod(dst, 0o755)
        shutil.rmtree(tmp, ignore_errors=True)
        os.remove(arch)
    apply_env()
    uv = _p("bin", _exe("uv"))
    yield {"id": cid, "event": "log", "message": "Installing Python 3.12…"}
    code = yield from _stream(cid, [uv, "python", "install", "3.12"])
    if code != 0:
        return _done(cid, False, error="Python install failed", action="retry")
    r = subprocess.run([uv, "python", "find", "3.12", "--python-preference", "only-managed"], capture_output=True, text=True,
                       **_hidden())
    py = (r.stdout or "").strip().splitlines()[-1] if r.returncode == 0 and r.stdout else ""
    if not py:
        return _done(cid, False, error="installed Python not found", action="retry")
    _save_state({"python": py})
    yield {"id": cid, "event": "log", "message": "Installing pipx…"}
    code = yield from _stream(cid, [uv, "tool", "install", "pipx", "--python", py])
    if code != 0:
        yield {"id": cid, "event": "log", "message": "pipx install failed (uvx still works)"}
    apply_env()
    return _done(cid, True)


def node_installed() -> bool:
    node = _p("node", "node.exe") if _os() == "windows" else _p("node", "bin", "node")
    return os.path.isfile(node)


def install_node():
    cid = "node"
    with urllib.request.urlopen(urllib.request.Request(
            "https://nodejs.org/dist/index.json", headers=_UA), timeout=30) as r:
        rel = next(x for x in json.load(r) if x.get("lts"))
    v = rel["version"]
    a = "arm64" if _arm() else "x64"
    o = _os()
    name = (f"node-{v}-win-{a}.zip" if o == "windows"
            else f"node-{v}-{'darwin' if o == 'macos' else 'linux'}-{a}.tar.gz")
    arch = _p("downloads", name)
    yield {"id": cid, "event": "log", "message": f"Downloading Node.js {v}…"}
    yield from _download(cid, f"https://nodejs.org/dist/{v}/{name}", arch)
    dest = _p("node")
    shutil.rmtree(dest, ignore_errors=True)
    _extract(arch, dest)
    _flatten(dest)
    os.remove(arch)
    apply_env()
    return _done(cid, node_installed(), version=v)


def install_engine():
    from farm_addons import local_engine
    ok, err = yield from _forward("engine", local_engine.install_events())
    return _done("engine", ok, error=err, action="" if ok else "retry")


def engine_installed() -> bool:
    try:
        from farm_addons import local_engine
        return bool(local_engine.exe())
    except Exception:  # noqa: BLE001
        return False


def install_omni():
    from farm_addons import local_omni
    ok, err = yield from _forward("omni", local_omni.install_events())
    return _done("omni", ok, error=err, action="" if ok else "retry")


def omni_installed() -> bool:
    try:
        from farm_addons import local_omni
        return bool(local_omni.status().get("installed"))
    except Exception:  # noqa: BLE001
        return False


def _run_async(coro):
    import asyncio
    loop = asyncio.new_event_loop()
    try:
        return loop.run_until_complete(coro)
    finally:
        loop.close()


def install_embedder():
    from farm_addons import local_embed
    yield {"id": "embedder", "event": "log", "message": "Downloading the embedding model…"}
    try:
        _run_async(local_embed.download())
    except Exception as e:  # noqa: BLE001
        return _done("embedder", False, error=str(e), action="retry")
    return _done("embedder", local_embed.available())


def embedder_installed() -> bool:
    try:
        from farm_addons import local_embed
        return local_embed.available()
    except Exception:  # noqa: BLE001
        return False


def install_reranker():
    from farm_addons import rerank
    yield {"id": "reranker", "event": "log", "message": "Downloading the reranker…"}
    try:
        _run_async(rerank.download())
    except Exception as e:  # noqa: BLE001
        return _done("reranker", False, error=str(e), action="retry")
    return _done("reranker", rerank.available())


def reranker_installed() -> bool:
    try:
        from farm_addons import rerank
        return rerank.available()
    except Exception:  # noqa: BLE001
        return False


def install_decision():
    apply_env()
    if not os.environ.get("FARM_LAYA_PYTHON"):
        return _done("decision", False, error="Python is not installed yet (install Python tools first)",
                     action="retry")
    from farm_addons import local_laya
    ok, err = yield from _forward("decision", local_laya.install_events())
    return _done("decision", ok, error=err, action="" if ok else "retry")


def decision_installed() -> bool:
    try:
        from farm_addons import local_laya
        return local_laya.installed()
    except Exception:  # noqa: BLE001
        return False


def install_qdrant():
    cid = "qdrant"
    from farm_addons import qdrant, qdrant_native
    if not qdrant_native.installed():
        name = qdrant_native.asset_name()
        if not name:
            return _done(cid, False, error="Qdrant has no build for this computer",
                         action="manual", url="https://qdrant.tech/documentation/guides/installation/")
        arch = _p("downloads", name)
        yield {"id": cid, "event": "log", "message": "Downloading Qdrant…"}
        yield from _download(cid, qdrant_native.RELEASE + name, arch)
        dest = qdrant_native.base_dir()
        os.makedirs(dest, exist_ok=True)
        _extract(arch, dest)
        os.remove(arch)
        b = os.path.join(dest, "qdrant.exe" if _os() == "windows" else "qdrant")
        if os.path.isfile(b):
            os.chmod(b, 0o755)
    qdrant.ensure_api_key()
    r = qdrant_native.start()
    if not r.get("ok"):
        return _done(cid, False, error=r.get("error") or "Qdrant did not start",
                     action="retry")
    return _done(cid, True)


def qdrant_installed() -> bool:
    try:
        from farm_addons import qdrant_native
        return qdrant_native.installed()
    except Exception:  # noqa: BLE001
        return False


def _obsidian_release() -> dict:
    req = urllib.request.Request(
        "https://api.github.com/repos/obsidianmd/obsidian-releases/releases/latest",
        headers=_UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def install_obsidian():
    cid = "obsidian"
    from farm_addons import obsidian
    o = _os()
    vault = os.path.join(data_dir(), "vault")
    os.makedirs(vault, exist_ok=True)
    if obsidian._binary():
        obsidian.save_settings({"vault_dir": obsidian.settings().get("vault_dir") or vault})  # own vault first
        return _done(cid, True, already=True)
    manual = "https://obsidian.md/download"
    try:
        rel = _obsidian_release()
    except Exception as e:  # noqa: BLE001
        return _done(cid, False, error=f"release lookup failed: {e}", action="manual", url=manual)
    assets = {a.get("name", ""): a.get("browser_download_url", "") for a in rel.get("assets", [])}
    dest = _p("obsidian")
    os.makedirs(dest, exist_ok=True)
    binary = ""
    if o == "linux":
        # into the chosen folder like everything else (default is ~/obsidian)
        obsidian.save_settings({"install_dir": dest})
        r = obsidian.install()
        if not r.get("ok"):
            return _done(cid, False, error=r.get("error") or "install failed", action="manual", url=manual)
        binary = obsidian._binary()
    elif o == "windows":
        name = next((n for n in assets if n.endswith(".exe") and n.startswith("Obsidian")
                     and ("arm64" in n) == _arm()), "") or next(
            (n for n in assets if n.endswith(".exe") and n.startswith("Obsidian")), "")
        if not name:
            return _done(cid, False, error="no Windows installer in the release", action="manual", url=manual)
        exe = _p("downloads", name)
        yield from _download(cid, assets[name], exe)
        yield {"id": cid, "event": "log", "message": "Running the Obsidian installer…"}
        # NSIS: silent, into the runtime folder (/D must be last, unquoted)
        code = yield from _stream(cid, [exe, "/S", "/D=" + dest])
        os.remove(exe)
        binary = os.path.join(dest, "Obsidian.exe")
        if code != 0 or not os.path.isfile(binary):
            return _done(cid, False, error="the Obsidian installer failed", action="manual", url=manual)
    else:
        name = next((n for n in assets if n.endswith(".dmg") and "universal" in n.lower()), "") or next(
            (n for n in assets if n.endswith(".dmg")), "")
        if not name:
            return _done(cid, False, error="no macOS disk image in the release", action="manual", url=manual)
        dmg = _p("downloads", name)
        yield from _download(cid, assets[name], dmg)
        mnt = _p("downloads", "obsidian-mnt")
        os.makedirs(mnt, exist_ok=True)
        code = yield from _stream(cid, ["hdiutil", "attach", "-nobrowse", "-quiet",
                                        "-mountpoint", mnt, dmg])
        if code != 0:
            return _done(cid, False, error="could not open the disk image", action="manual", url=manual)
        try:
            app_dst = os.path.join(dest, "Obsidian.app")
            shutil.rmtree(app_dst, ignore_errors=True)
            subprocess.run(["ditto", os.path.join(mnt, "Obsidian.app"), app_dst], check=True)
        finally:
            subprocess.run(["hdiutil", "detach", "-quiet", mnt])
            os.remove(dmg)
        binary = os.path.join(dest, "Obsidian.app", "Contents", "MacOS", "Obsidian")
    patch = {"vault_dir": obsidian.settings().get("vault_dir") or vault}
    if binary:
        patch["binary"] = binary
    obsidian.save_settings(patch)
    return _done(cid, bool(binary or obsidian._binary()))


def obsidian_installed() -> bool:
    try:
        from farm_addons import obsidian
        return bool(obsidian._binary())
    except Exception:  # noqa: BLE001
        return False


# -------------------------------------------------------------- Docker

def docker_cli() -> str:
    found = shutil.which("docker")
    if found:
        return found
    cands = []
    if _os() == "windows":
        own = state().get("docker_dir") or ""
        if own:
            cands.append(os.path.join(own, "resources", "bin", "docker.exe"))
        pf = os.environ.get("ProgramFiles", r"C:\Program Files")
        cands.append(os.path.join(pf, "Docker", "Docker", "resources", "bin", "docker.exe"))
    elif _os() == "macos":
        cands += ["/usr/local/bin/docker",
                  "/Applications/Docker.app/Contents/Resources/bin/docker"]
    for c in cands:
        if c and os.path.isfile(c):
            return c
    return ""


def docker_state() -> dict:
    cli = docker_cli()
    if not cli:
        return {"installed": False, "ready": False, "error": ""}
    try:
        r = subprocess.run([cli, "info", "--format", "{{.ServerVersion}}"], capture_output=True,
                           text=True, timeout=25, **_hidden())
    except Exception as e:  # noqa: BLE001
        return {"installed": True, "ready": False, "cli": cli, "error": str(e)}
    err = (r.stderr or "").strip()
    return {"installed": True, "ready": r.returncode == 0, "cli": cli,
            "version": (r.stdout or "").strip(), "error": err[-300:],
            "permission": "permission denied" in err.lower()}


def _remember_docker_cli() -> None:
    cli = docker_cli()
    if cli:
        _save_state({"docker_bin_dir": os.path.dirname(cli)})
        apply_env()


def _linux_docker_script() -> str:
    import host_deps
    fam = host_deps._linux_family()
    cmd = host_deps._REGISTRY["docker"]["install"].get(fam) or ""
    if not cmd or cmd.startswith("See "):
        return ""
    user = getpass.getuser()
    return cmd.replace("sudo ", "") + f" && (usermod -aG docker {user} || true)"


def _start_docker_desktop() -> None:
    o = _os()
    try:
        if o == "macos":
            subprocess.Popen(["open", "-a", "Docker"])
        elif o == "windows":
            base = state().get("docker_dir") or os.path.join(
                os.environ.get("ProgramFiles", r"C:\Program Files"), "Docker", "Docker")
            exe = os.path.join(base, "Docker Desktop.exe")
            if os.path.isfile(exe):
                subprocess.Popen([exe], **_hidden())
        else:
            subprocess.run(["systemctl", "--user", "start", "docker-desktop"],
                           capture_output=True, timeout=20)
    except Exception:  # noqa: BLE001
        pass


def wait_for_docker(cid: str = "docker", timeout: float = 300):
    """Wait for the Docker engine to answer. Returns the final docker_state."""
    _start_docker_desktop()
    t0 = time.time()
    st = docker_state()
    while not st.get("ready") and time.time() - t0 < timeout:
        if st.get("permission"):
            break
        yield {"id": cid, "event": "progress", "message": "Waiting for Docker to start…",
               "pct": round(100 * (time.time() - t0) / timeout, 1)}
        time.sleep(5)
        st = docker_state()
    return st


def install_docker():
    cid = "docker"
    o = _os()
    st = docker_state()
    if not st["installed"]:
        if o == "linux":
            script = _linux_docker_script()
            if not script:
                return _done(cid, False, error="no Docker recipe for this Linux",
                             action="manual", url="https://docs.docker.com/engine/install/")
            if not shutil.which("pkexec"):
                return _done(cid, False, error="pkexec is not available to ask for admin rights",
                             action="manual", url="https://docs.docker.com/engine/install/")
            yield {"id": cid, "event": "log", "message": "Installing Docker (an admin password prompt will appear)…"}
            code = yield from _stream(cid, ["pkexec", "sh", "-c", script])
            if code != 0:
                return _done(cid, False, error="Docker install was cancelled or failed", action="retry")
        elif o == "macos":
            arch = "arm64" if _arm() else "amd64"
            dmg = _p("downloads", "Docker.dmg")
            yield {"id": cid, "event": "log", "message": "Downloading Docker Desktop…"}
            yield from _download(cid, f"https://desktop.docker.com/mac/main/{arch}/Docker.dmg", dmg)
            mnt = _p("downloads", "docker-mnt")
            os.makedirs(mnt, exist_ok=True)
            code = yield from _stream(cid, ["hdiutil", "attach", "-nobrowse", "-quiet",
                                            "-mountpoint", mnt, dmg])
            if code != 0:
                return _done(cid, False, error="could not open the Docker disk image", action="retry")
            try:
                user = getpass.getuser()
                inst = os.path.join(mnt, "Docker.app", "Contents", "MacOS", "install")
                script = f'do shell script "\\"{inst}\\" --accept-license --user={user}" with administrator privileges'
                yield {"id": cid, "event": "log", "message": "Installing Docker Desktop (macOS will ask for your password)…"}
                code = yield from _stream(cid, ["osascript", "-e", script])
            finally:
                subprocess.run(["hdiutil", "detach", "-quiet", mnt])
                try:
                    os.remove(dmg)
                except OSError:
                    pass
            if code != 0:
                return _done(cid, False, error="Docker install was cancelled or failed", action="retry")
        else:
            exe = _p("downloads", "DockerDesktopInstaller.exe")
            yield {"id": cid, "event": "log", "message": "Downloading Docker Desktop…"}
            yield from _download(
                cid, "https://desktop.docker.com/win/main/amd64/Docker%20Desktop%20Installer.exe", exe)
            ddir = _p("Docker")
            ddata = _p("docker-data")
            _save_state({"docker_dir": ddir})
            args = ["install", "--quiet", "--accept-license", "--backend=wsl-2",
                    f"--installation-dir={ddir}", f"--wsl-default-data-root={ddata}"]
            ps_args = ",".join("'" + a.replace("'", "''") + "'" for a in args)
            ps = (f"$p = Start-Process -FilePath '{exe}' -ArgumentList {ps_args} "
                  "-Verb RunAs -Wait -PassThru; exit $p.ExitCode")
            yield {"id": cid, "event": "log", "message": "Installing Docker Desktop (Windows will ask for permission)…"}
            code = yield from _stream(cid, ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass",
                                            "-Command", ps])
            try:
                os.remove(exe)
            except OSError:
                pass
            if code == 3010:
                _remember_docker_cli()
                return _done(cid, False, action="restart",
                             error="Restart your computer to finish installing Docker, then open "
                                   "Llama Harness again: setup continues where it left off.")
            if code != 0:
                return _done(cid, False, error=f"Docker install was cancelled or failed (code {code})",
                             action="retry")
        _remember_docker_cli()
    st = yield from wait_for_docker(cid)
    if st.get("ready"):
        _remember_docker_cli()
        return _done(cid, True, version=st.get("version", ""))
    if st.get("permission"):
        return _done(cid, False, action="relogin",
                     error="Docker is installed. Log out and back in (or restart) so you can use it, "
                           "then press Retry.")
    if o == "windows":
        return _done(cid, False, action="restart",
                     error="Docker is installed but not running yet. Start Docker Desktop, or restart "
                           "your computer, then open Llama Harness again: setup continues.")
    return _done(cid, False, action="retry",
                 error="Docker is installed but did not start. Start Docker, then press Retry.")


def docker_installed() -> bool:
    return bool(docker_state().get("ready"))


def install_terminal():
    cid = "terminal"
    if not docker_state().get("ready"):
        return _done(cid, False, error="Open Terminal needs Docker running", action="retry")
    from farm_addons import terminal
    yield {"id": cid, "event": "log", "message": (
        "Creating the Open Terminal container from the downloaded image…" if terminal.image_present()
        else "Pulling the Open Terminal image (this can take a while)…")}
    r = terminal.install()
    if not r.get("ok"):
        return _done(cid, False, error=r.get("error") or "install failed", action="retry")
    return _done(cid, True)


def terminal_installed() -> bool:
    try:
        from farm_addons import terminal
        # the container, or just its downloaded image: the container is
        # recreated from it in seconds (the image is ~7 GB to download again)
        return bool(terminal.container_state().get("exists") or terminal.image_present())
    except Exception:  # noqa: BLE001
        return False


# ------------------------------------------------------------- catalog

COMPONENTS = [
    # id, label, detail, MB in the folder, installer, check, needs
    ("uv", "Python tools", "uv, Python 3.12 and pipx, for tools and MCP servers", 250,
     install_uv, uv_installed, ()),
    ("node", "Node.js", "for MCP servers, plugins and the cloud harness adapters", 120,
     install_node, node_installed, ()),
    ("engine", "llama.cpp engine", "the build matched to your GPU/CPU", 600,
     install_engine, engine_installed, ()),
    ("omni", "Default model (LFM3 Omni 2B)", "chat, vision and audio on this computer", 1700,
     install_omni, omni_installed, ("engine",)),
    ("embedder", "Embedding model", "MiniLM, for memory search", 30,
     install_embedder, embedder_installed, ()),
    ("reranker", "Reranker", "sharper memory recall", 100,
     install_reranker, reranker_installed, ()),
    ("decision", "Decision model (Laya)", "routes tools and memory; large (PyTorch)", 4000,
     install_decision, decision_installed, ("uv",)),
    ("qdrant", "Qdrant", "the vector store for document memory", 100,
     install_qdrant, qdrant_installed, ()),
    ("obsidian", "Obsidian", "your memory notes as a vault you can open", 450,
     install_obsidian, obsidian_installed, ()),
    ("docker", "Docker", "needed for the Open Terminal sandbox", 3000,
     install_docker, docker_installed, ()),
    ("terminal", "Open Terminal sandbox", "an isolated Linux shell for the Harness", 0,
     install_terminal, terminal_installed, ("docker",)),
]
_BY_ID = {c[0]: c for c in COMPONENTS}
OPTIONAL = {"decision", "docker", "terminal"}


def free_bytes(path: str = "") -> int:
    path = path or runtime_dir()
    while path and not os.path.exists(path):
        path = os.path.dirname(path)
    try:
        return shutil.disk_usage(path or ".").free
    except OSError:
        return 0


def overview() -> dict:
    st = state()
    rows = []
    for cid, label, detail, mb, _inst, check, needs in COMPONENTS:
        try:
            ok = bool(check())
        except Exception:  # noqa: BLE001
            ok = False
        rows.append({"id": cid, "label": label, "detail": detail, "mb": mb,
                     "installed": ok, "optional": cid in OPTIONAL, "needs": list(needs),
                     "last_error": (st.get("errors") or {}).get(cid, "")})
    return {"root": os.path.dirname(runtime_dir()), "data": data_dir(), "runtime": runtime_dir(),
            "free_bytes": free_bytes(), "components": rows, "os": _os(),
            "complete": bool(st.get("complete")), "defaults_applied": bool(st.get("defaults"))}


def install_events(ids: list):
    """Install the components in ids (catalog order), skipping ones already
    there. A component whose dependency failed is skipped with an error."""
    apply_env()
    want = [c for c in COMPONENTS if c[0] in set(ids)]
    failed = set()
    errors = dict(state().get("errors") or {})
    for cid, label, _detail, _mb, inst, check, needs in want:
        yield {"id": cid, "event": "start", "label": label}
        bad = [n for n in needs if n in failed or (n not in ids and not _BY_ID[n][5]())]
        if bad:
            ev = _done(cid, False, error=f"needs {', '.join(_BY_ID[b][1] for b in bad)} first",
                       action="retry")
        else:
            try:
                if check():
                    ev = _done(cid, True, already=True)
                else:
                    ev = yield from _run_steps(inst())
            except Exception as e:  # noqa: BLE001
                ev = _done(cid, False, error=str(e)[:500], action="retry")
        if ev.get("ok"):
            errors.pop(cid, None)
        else:
            failed.add(cid)
            errors[cid] = ev.get("error") or "failed"
        _save_state({"errors": errors})
        yield ev
    _save_state({"complete": all(_BY_ID[c][5]() or c in OPTIONAL for c in _BY_ID)})


# ------------------------------------------------------------- defaults

def default_settings() -> dict:
    """Harness model defaults for what is installed (empty where absent)."""
    out = {}
    try:
        from farm_addons import local_omni
        if local_omni.status().get("installed"):
            pm = f"prov:{local_omni.PROVIDER_ID}:{local_omni.MODEL_ID}"
            out.update(chat_model=pm, vision_model=pm, audio_model=local_omni.MODEL_ID)
    except Exception:  # noqa: BLE001
        pass
    if embedder_installed():
        from farm_addons import local_embed
        out["embedding_model"] = local_embed.MODEL_ID
    if decision_installed():
        from farm_addons import local_laya
        out["decision_model"] = local_laya.MODEL_ID
    if reranker_installed():
        out["memory_rerank"] = True
    # temporal/entity graph recall: extracted facts need no extra install
    out["memory_graph"] = True
    # the Docker sandbox when it is there, else this computer's own shell
    # (the desktop harness runs it; "farm" is the server's id for "here")
    out["terminal_target"] = "sandbox" if terminal_installed() else "farm"
    return out


def mark_defaults_applied() -> None:
    _save_state({"defaults": True})


# ------------------------------------------------------------ shutdown

OWNED_CONTAINERS = ("llama-harness-terminal", "llama-harness-qdrant")


def stop_owned_services() -> list:
    """Stop what this app started: Local Omni, native Qdrant and its own
    Docker containers (by name; never another app's containers)."""
    done = []
    for mod, label in (("local_omni", "omni"), ("qdrant_native", "qdrant")):
        try:
            m = __import__("farm_addons." + mod, fromlist=["stop"])
            m.stop()
            done.append(label)
        except Exception:  # noqa: BLE001
            pass
    docker = docker_cli()
    if docker:
        try:
            r = subprocess.run([docker, "ps", "--format", "{{.Names}}"], capture_output=True,
                               text=True, timeout=15, **_hidden())
            running = set((r.stdout or "").split()) if r.returncode == 0 else set()
            mine = [c for c in OWNED_CONTAINERS if c in running]
            if mine:
                subprocess.run([docker, "stop", "-t", "10", *mine], capture_output=True,
                               timeout=60, **_hidden())
                done += mine
        except Exception:  # noqa: BLE001
            pass
    return done

