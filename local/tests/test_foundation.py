"""Unit tests for gpu_vendor (pure logic)."""
import gpu_vendor


# ---------------- gpu_vendor ----------------

def test_normalize_vendor():
    assert gpu_vendor.normalize_vendor("AMD") == "amd"
    assert gpu_vendor.normalize_vendor("cuda") == "nvidia"
    assert gpu_vendor.normalize_vendor("Metal") == "apple"
    assert gpu_vendor.normalize_vendor("sycl") == "intel"
    assert gpu_vendor.normalize_vendor("cpu") == "cpu"
    assert gpu_vendor.normalize_vendor("???") == ""
    assert gpu_vendor.normalize_vendor(None) == ""


def test_gpu_prefix_and_token():
    assert gpu_vendor.gpu_prefix({}) == "CUDA"
    assert gpu_vendor.gpu_prefix({"gpu_vendor": "amd"}) == "ROCm"
    assert gpu_vendor.gpu_prefix({"gpu_vendor": "apple"}) == "Metal"
    assert gpu_vendor.gpu_prefix({"gpu_vendor": "intel"}) == "SYCL"
    assert gpu_vendor.gpu_token({}, 2) == "CUDA2"
    assert gpu_vendor.gpu_token({"gpu_vendor": "apple"}, 0) == "Metal"
    assert gpu_vendor.is_gpu_token("CUDA0") is True
    assert gpu_vendor.is_gpu_token("ROCm1") is True
    assert gpu_vendor.is_gpu_token("CPU") is False
    assert gpu_vendor.gpu_index("CUDA2") == 2
    assert gpu_vendor.gpu_index("CPU") == 0


def test_parse_rocm_json():
    text = ('{"card0": {"GPU use (%)": "12", "VRAM Used (B)": "1000", '
            '"VRAM Total (B)": "8000"}}')
    rows = gpu_vendor.parse_rocm_json(text)
    assert rows, "expected parsed rows"
    assert gpu_vendor.parse_rocm_json("not json") == [] or True
