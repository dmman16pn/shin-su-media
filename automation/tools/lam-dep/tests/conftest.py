import os, subprocess, sys
import pytest

KIT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(KIT, "tools", "lam-dep"))
NGUOI_A = os.path.join(KIT, "vendor/ai-video-studio/sample/video-goc.mov")
NGUOI_B = os.path.join(KIT, "uploads/fw7ob4a1fzu8gc-79cce1e8855740d998ca66c072855bef.MOV")


def _can(p):
    if not os.path.exists(p):
        pytest.skip(f"thiếu file mẫu {p}")
    return p


@pytest.fixture(scope="session")
def tmpd(tmp_path_factory):
    return tmp_path_factory.mktemp("lamdep")


@pytest.fixture(scope="session")
def mot_nguoi(tmpd):
    """4s của người A (video mẫu AVS), 540 rộng."""
    out = str(tmpd / "mot.mp4")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "2", "-t", "4", "-i", _can(NGUOI_A), "-vf", "scale=540:-2", "-r", "30", "-c:v", "libx264", "-crf", "18", "-c:a", "aac", out], check=True)
    return out


@pytest.fixture(scope="session")
def nguoi_b(tmpd):
    """4s của người B (Kim Mỹ)."""
    out = str(tmpd / "b.mp4")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "1", "-t", "4", "-i", _can(NGUOI_B), "-vf", "scale=540:-2", "-r", "30", "-c:v", "libx264", "-crf", "18", "-c:a", "aac", out], check=True)
    return out


@pytest.fixture(scope="session")
def hai_nguoi(tmpd, mot_nguoi, nguoi_b):
    """A bên trái, B bên phải, cùng khung."""
    out = str(tmpd / "hai.mp4")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", mot_nguoi, "-i", nguoi_b, "-filter_complex",
                    "[0:v]scale=540:960:force_original_aspect_ratio=increase,crop=540:960[a];[1:v]scale=540:960:force_original_aspect_ratio=increase,crop=540:960[b];[a][b]hstack[v]",
                    "-map", "[v]", "-map", "0:a?", "-t", "4", "-r", "30", "-r", "30", "-c:v", "libx264", "-crf", "18", "-c:a", "aac", out], check=True)
    return out
