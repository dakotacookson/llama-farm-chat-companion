"""llama.cpp release asset selection for this computer.

Picks the newest upstream llama.cpp release that has every binary this
hardware needs (CUDA/ROCm/Vulkan/Metal/CPU, glibc and driver aware). Used by
the local engine installer (farm_addons.local_engine).
"""
import json
import os
import platform
import urllib.request

GITHUB_API = "https://api.github.com/repos/ggml-org/llama.cpp/releases"


# Release tags that are known-bad on all platforms. Add only with a
# concrete regression and remove once upstream fixes it.
KNOWN_BAD_LLAMA_TAGS = set()


LINUX_VER = "10.0"   # ubuntu-rocm-<ver>


WIN_CUDA_VER = "12.4"


WIN_ROCM_VER = "10.0"


# CUDA 12.4 GA needs >= 551.61 on Windows. Older drivers keep working with
# the Vulkan prebuilt (same llama.cpp/RPC feature set, no CUDA).
WIN_CUDA_MIN_DRIVER = (551, 61)


LINUX_CUDA_VER = "13.4"   # ubuntu-cuda-<ver>; upstream also ships 12.8


LINUX_CUDA_VER_OLD = "12.8"   # fallback when the newest CUDA asset is absent


DEST_POSIX = "~/llama.cpp/bin"


DEST_WIN = "%USERPROFILE%\\llama.cpp\\bin"


# CUDA linux prebuilts are built against a newer glibc (2.38 via the
# release toolchain) while their Vulkan siblings only need 2.34 —
# measured on b11056: vulkan binaries max GLIBC_2.34 (runs on Ubuntu
# 22.04's 2.35), cuda binaries' libggml-base/libllama-* need 2.38.
GLIBC_CUDA_MIN = (2, 38)


def _fetch_release_asset_sets(limit=30):
    """[(tag, [asset names], base)] newest-first, but ONLY releases that
    contain a real llama.cpp binary asset (a `llama-*-bin-*` file).

    Upstream uploads a release's assets over several minutes (cudart
    companions first, main bins later). Treating a cudart-only release as
    "the latest" made installs ask for `llama-bNNN-bin-...` before it
    existed. Those partial releases are skipped here."""
    _hdrs = {"Accept": "application/vnd.github+json",
             "User-Agent": "llama-rpc-farm"}
    _tok = (os.environ.get("GITHUB_TOKEN")
            or os.environ.get("GH_TOKEN") or "").strip()
    if _tok:
        _hdrs["Authorization"] = f"Bearer {_tok}"
    req = urllib.request.Request(
        f"{GITHUB_API}?per_page={limit}", headers=_hdrs)
    with urllib.request.urlopen(req, timeout=30) as r:
        releases = json.loads(r.read().decode())
    out = []
    for rel in releases:
        if str(rel.get("tag_name") or "") in KNOWN_BAD_LLAMA_TAGS:
            continue
        names = [a["name"] for a in rel.get("assets", [])
                 if (("llama-" in a["name"] and "bin-" in a["name"])
                     or a["name"].startswith("cudart-"))]
        mains = [n for n in names if n.startswith("llama-") and "-bin-" in n]
        if not mains:
            continue  # still uploading / cudart-only
        base = (f"https://github.com/ggml-org/llama.cpp/releases/download/"
                f"{rel['tag_name']}")
        out.append((rel["tag_name"], names, base))
    return out


def _choose_release_for(machine, releases, glibc=None, driver_version=None):
    """Newest release that actually has EVERY asset this machine needs.
    Falls back to the newest release's missing list for a clear error."""
    arch = resolve_arch(machine)
    if arch:
        machine.setdefault("detected", {})["arch"] = arch
    fallback = None
    for tag, names, base in releases:
        try:
            picked = _pick_assets(machine, tag, names, glibc, driver_version)
        except ValueError:
            continue
        assets, dest, note, is_zip = picked
        missing = [n for n in assets if n not in names]
        sel = {"tag": tag, "assets": assets, "dest": dest,
               "backend": note, "zip": is_zip, "base": base,
               "missing": missing}
        if not missing:
            return sel
        if fallback is None:
            fallback = sel
    if fallback is not None:
        return fallback
    raise ValueError("no llama.cpp release assets found")


def _driver_tuple(text):
    """'551.61' / '551.61.0' -> (551, 61); None when unknown."""
    import re
    m = re.search(r"(\d+)\.(\d+)", str(text or ""))
    try:
        return (int(m.group(1)), int(m.group(2))) if m else None
    except (TypeError, ValueError):
        return None


def gpu_unsupported(machine):
    """Reason this host's GPU must be ignored (CPU-only), or ''.

    Legacy Jetson Nano/TX boards ship CUDA 10.2, which cannot build the
    current llama.cpp CUDA backend (C++17 + cuda_bf16.h need CUDA 11+).
    The peer agent reports `gpu_unsupported` from the live CUDA version;
    fall back to the board name for records detected before that flag
    existed. Orin/Xavier on JetPack 5 report CUDA >= 11 and are left
    alone — don't blanket-block "tegra"."""
    det = (machine or {}).get("detected") or {}
    reason = str(det.get("gpu_unsupported") or "").strip()
    if reason:
        return reason
    if det.get("cpu_only"):
        return "CPU-only host (GPU unsupported)"
    board = str(det.get("board") or "").lower()
    if any(k in board for k in ("jetson nano", "jetson tx1", "jetson tx2")):
        return ("Jetson (JetPack 4 / CUDA 10.2) GPU unsupported — CPU-only")
    return ""


def _vendor_of(machine):
    """Effective GPU vendor: recorded field first, then detected device
    names. A blank/mis-detected vendor must never send an NVIDIA box to
    the CPU asset."""
    import gpu_vendor
    if gpu_unsupported(machine):
        return "cpu"
    v = gpu_vendor.normalize_vendor((machine or {}).get("gpu_vendor"))
    det = (machine or {}).get("detected") or {}
    # A GPU-less arm64 host (Raspberry Pi) added with the form's default
    # `nvidia` must not get a CUDA build just because detection hasn't
    # corrected the vendor yet. x86 keeps the recorded vendor for boxes
    # that legitimately have not been hardware-probed.
    arch = str(det.get("arch") or "").lower()
    gpu_names = det.get("gpu_names") or []
    gpu_tokens = [t for t in (machine.get("gpu") or "").split(",")
                  if t.strip()]
    if (arch in ("arm64", "aarch64") and not gpu_names
            and not gpu_tokens):
        return "cpu"
    if v:
        return v
    names = " ".join(str(n) for n in gpu_names).lower()
    if "nvidia" in names:
        return "nvidia"
    if "amd" in names or "radeon" in names or "instinct" in names:
        return "amd"
    if "intel" in names:
        return "intel"
    if "apple" in names:
        return "apple"
    return "cpu"


def backend_pref(machine):
    """Explicit backend pin: auto|cpu|cuda|rocm|sycl|vulkan|metal."""
    p = (machine or {}).get("engine_backend") or "auto"
    p = str(p).strip().lower()
    return p if p in ("auto", "cpu", "cuda", "rocm", "sycl",
                      "vulkan", "metal") else "auto"


def resolve_arch(machine):
    """CPU arch for asset/glibc decisions: the recorded one, else this
    computer's (the local Harness only installs here)."""
    arch = str(((machine or {}).get("detected") or {})
               .get("arch") or "").strip().lower()
    return arch or platform.machine().strip().lower()


def _first_present(assets, groups):
    """First (names, note) whose assets ALL exist upstream. Falls back to
    the first group so the caller reports the missing asset (upstream
    rotates asset versions) instead of crashing."""
    for names, note in groups:
        if names and all(n in assets for n in names):
            return names, note
    return groups[0][0], groups[0][1]


def _pick_assets(machine, tag, assets, glibc=None, driver_version=None):
    """Choose release asset name(s) for a machine. Returns
    (asset_names, dest, backend_note, is_win_zip) or raises ValueError.

    Backend is chosen from the machine's real specs (vendor + arch + OS +
    glibc/driver), with an ordered fallback chain when upstream lacks an
    asset: CUDA -> Vulkan -> CPU (NVIDIA), ROCm -> Vulkan -> CPU (AMD),
    SYCL -> CPU (Intel), Metal (macOS), CPU (no accelerator)."""
    os_type = machine.get("os", "linux")
    vendor = _vendor_of(machine)
    pref = backend_pref(machine)
    arch = (machine.get("detected") or {}).get("arch") or "x86_64"
    is_arm = arch in ("arm64", "aarch64")
    if os_type == "macos":
        # Apple Silicon -> arm64; an Intel Mac (x86_64) -> x64.
        kind = "x64" if arch in ("x86_64", "x64") and not is_arm else "arm64"
        return [f"llama-{tag}-bin-macos-{kind}.tar.gz"], DEST_POSIX, \
            "Metal backend included", False
    if os_type == "windows":
        arch_kind = "arm64" if is_arm else "x64"
        if pref == "cpu":
            names, note = _first_present(assets, [
                ([f"llama-{tag}-bin-win-cpu-{arch_kind}.zip"],
                 "CPU backend (pinned)")])
            return names, DEST_WIN, note, True
        if pref == "vulkan":
            names, note = _first_present(assets, [
                ([f"llama-{tag}-bin-win-vulkan-{arch_kind}.zip"],
                 "Vulkan backend (pinned)"),
                ([f"llama-{tag}-bin-win-cpu-{arch_kind}.zip"],
                 "CPU backend (no Vulkan asset)")])
            return names, DEST_WIN, note, True
        if pref == "cuda":
            vendor = "nvidia"
        elif pref == "rocm":
            vendor = "amd"
        elif pref == "sycl":
            vendor = "intel"
        if vendor == "amd":
            groups = [
                ([f"llama-{tag}-bin-win-rocm-{WIN_ROCM_VER}-{arch_kind}.zip"],
                 "HIP/ROCm backend"),
                ([f"llama-{tag}-bin-win-vulkan-{arch_kind}.zip"],
                 "Vulkan backend (no ROCm asset upstream)"),
                ([f"llama-{tag}-bin-win-cpu-{arch_kind}.zip"],
                 "CPU backend (no ROCm/Vulkan asset upstream)"),
            ]
        elif vendor == "intel":
            groups = [
                ([f"llama-{tag}-bin-win-sycl-{arch_kind}.zip"],
                 "SYCL backend (oneAPI runtime bundled)"),
                ([f"llama-{tag}-bin-win-cpu-{arch_kind}.zip"],
                 "CPU backend (no SYCL asset upstream)"),
            ]
        elif vendor == "nvidia" and is_arm:
            groups = [
                ([f"llama-{tag}-bin-win-cuda-13.4-arm64.zip",
                  "cudart-llama-bin-win-cuda-13.4-arm64.zip"],
                 "CUDA 13.4 backend (+cudart)"),
                ([f"llama-{tag}-bin-win-cpu-{arch_kind}.zip"],
                 "CPU backend (no CUDA arm64 asset upstream)"),
            ]
        elif vendor == "nvidia":
            if (driver_version is not None
                    and driver_version < WIN_CUDA_MIN_DRIVER):
                # Old driver can't run the CUDA prebuilt at all — do not
                # fall through to CUDA: Vulkan, else CPU.
                groups = [
                    ([f"llama-{tag}-bin-win-vulkan-{arch_kind}.zip"],
                     f"Vulkan backend (NVIDIA driver "
                     f"{driver_version[0]}.{driver_version[1]} is older "
                     f"than CUDA {WIN_CUDA_VER}'s minimum)"),
                    ([f"llama-{tag}-bin-win-cpu-{arch_kind}.zip"],
                     "CPU backend (old NVIDIA driver, no Vulkan asset "
                     "upstream)"),
                ]
            else:
                groups = [
                    ([f"llama-{tag}-bin-win-cuda-{WIN_CUDA_VER}-{arch_kind}.zip",
                      f"cudart-llama-bin-win-cuda-{WIN_CUDA_VER}-{arch_kind}.zip"],
                     f"CUDA {WIN_CUDA_VER} backend (+cudart)"),
                    ([f"llama-{tag}-bin-win-vulkan-{arch_kind}.zip"],
                     "Vulkan backend (no CUDA asset upstream)"),
                    ([f"llama-{tag}-bin-win-cpu-{arch_kind}.zip"],
                     "CPU backend (no CUDA/Vulkan asset upstream)"),
                ]
        else:
            groups = [([f"llama-{tag}-bin-win-cpu-{arch_kind}.zip"],
                       "CPU backend")]
        names, note = _first_present(assets, groups)
        return names, DEST_WIN, note, True
    # linux / other POSIX
    arch_kind = "arm64" if is_arm else "x64"
    if pref == "cpu":
        names, note = _first_present(assets, [
            ([f"llama-{tag}-bin-ubuntu-{arch_kind}.tar.gz"],
             "CPU backend (pinned)")])
        return names, DEST_POSIX, note, False
    if pref == "vulkan":
        names, note = _first_present(assets, [
            ([f"llama-{tag}-bin-ubuntu-vulkan-{arch_kind}.tar.gz"],
             "Vulkan backend (pinned)"),
            ([f"llama-{tag}-bin-ubuntu-{arch_kind}.tar.gz"],
             "CPU backend (no Vulkan asset)")])
        return names, DEST_POSIX, note, False
    if pref == "cuda":
        vendor = "nvidia"
    elif pref == "rocm":
        vendor = "amd"
    elif pref == "sycl":
        vendor = "intel"
    if vendor == "amd":
        groups = [
            ([f"llama-{tag}-bin-ubuntu-rocm-{LINUX_VER}-{arch_kind}.tar.gz"],
             "HIP/ROCm backend"),
            ([f"llama-{tag}-bin-ubuntu-vulkan-{arch_kind}.tar.gz"],
             "Vulkan backend (no ROCm asset upstream)"),
            ([f"llama-{tag}-bin-ubuntu-{arch_kind}.tar.gz"],
             "CPU backend (no ROCm/Vulkan asset upstream)"),
        ]
    elif vendor == "intel":
        groups = [
            ([f"llama-{tag}-bin-ubuntu-sycl-fp16-{arch_kind}.tar.gz"],
             "SYCL backend (oneAPI runtime bundled)"),
            ([f"llama-{tag}-bin-ubuntu-{arch_kind}.tar.gz"],
             "CPU backend (no SYCL asset upstream)"),
        ]
    elif vendor == "nvidia":
        groups = []
        # CUDA linux prebuilts need glibc >= 2.38; the Vulkan sibling only
        # needs 2.34. Try newest CUDA then the known-good older one.
        if glibc is not None and glibc >= GLIBC_CUDA_MIN:
            for _cv in (LINUX_CUDA_VER, LINUX_CUDA_VER_OLD):
                groups.append(
                    ([f"llama-{tag}-bin-ubuntu-cuda-{_cv}-{arch_kind}.tar.gz",
                      f"cudart-llama-{tag}-bin-ubuntu-cuda-{_cv}-{arch_kind}.tar.gz"],
                     f"CUDA {_cv} backend (+cudart)"))
        groups += [
            ([f"llama-{tag}-bin-ubuntu-vulkan-{arch_kind}.tar.gz"],
             "Vulkan backend (no CUDA asset usable on this glibc)"),
            ([f"llama-{tag}-bin-ubuntu-{arch_kind}.tar.gz"],
             "CPU backend (no CUDA/Vulkan asset upstream)"),
        ]
    else:
        groups = [([f"llama-{tag}-bin-ubuntu-{arch_kind}.tar.gz"],
                   "CPU backend")]
    names, note = _first_present(assets, groups)
    return names, DEST_POSIX, note, False
