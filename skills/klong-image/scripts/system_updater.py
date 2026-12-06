"""Safe local one-click updater for Klong Studio."""

from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.error
import urllib.request
import zipfile
from pathlib import Path
from typing import Any

SKILL_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = SKILL_DIR.parents[1] if len(SKILL_DIR.parents) >= 2 else SKILL_DIR
GITHUB_REPO = "yukkcat/klong-studio"
TAGS_API_URL = f"https://api.github.com/repos/{GITHUB_REPO}/tags?per_page=20"
RAW_PACKAGE_URL = f"https://raw.githubusercontent.com/{GITHUB_REPO}/main/skills/klong-image/web/package.json"
PACKAGE_JSON_PATH = SKILL_DIR / "web" / "package.json"
VERSION_PATTERN = re.compile(r"^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$", re.IGNORECASE)


def current_version() -> str:
    try:
        data = json.loads(PACKAGE_JSON_PATH.read_text(encoding="utf-8"))
        return str(data.get("version") or "1.0.0").strip()
    except (OSError, ValueError):
        return "1.0.0"


def _parse_semver(value: str) -> tuple[int, int, int] | None:
    match = VERSION_PATTERN.fullmatch(str(value or "").strip())
    if not match:
        return None
    return int(match.group(1)), int(match.group(2)), int(match.group(3))


def compare_versions(left: str, right: str) -> int:
    lp, rp = _parse_semver(left), _parse_semver(right)
    if not lp or not rp:
        return 0
    return (lp > rp) - (lp < rp)


def fetch_latest_tag(timeout: int = 12) -> dict[str, Any]:
    local_ver = current_version()
    latest = ""
    try:
        req = urllib.request.Request(
            TAGS_API_URL,
            headers={
                "User-Agent": f"klong-studio/{local_ver}",
                "Accept": "application/vnd.github+json",
            },
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            tags = json.loads(resp.read(512 * 1024).decode("utf-8", errors="replace"))
        if isinstance(tags, list):
            valid = [str(item.get("name") or "").strip() for item in tags if isinstance(item, dict) and _parse_semver(str(item.get("name") or ""))]
            valid.sort(key=lambda t: _parse_semver(t) or (0, 0, 0), reverse=True)
            if valid:
                latest = valid[0]
    except (urllib.error.URLError, ValueError, TimeoutError):
        latest = ""

    if not latest:
        req_raw = urllib.request.Request(
            RAW_PACKAGE_URL,
            headers={"User-Agent": f"klong-studio/{local_ver}"},
        )
        with urllib.request.urlopen(req_raw, timeout=timeout) as resp:
            pkg = json.loads(resp.read(256 * 1024).decode("utf-8", errors="replace"))
        pkg_ver = str(pkg.get("version") or "").strip()
        latest = (pkg_ver if pkg_ver.startswith("v") else f"v{pkg_ver}") if _parse_semver(pkg_ver) else f"v{local_ver}"

    return {
        "current_version": local_ver,
        "latest_version": latest,
        "update_available": compare_versions(latest, local_ver) > 0,
        "install_mode": "git" if (REPO_ROOT / ".git").is_dir() else "standalone",
    }


def _sync_agent_skill_copies(source_skill_dir: Path) -> list[str]:
    """Sync updated skill files to local Codex / Claude Code skill directories when already installed."""
    synced: list[str] = []
    home = Path.home()
    candidates = [
        home / ".codex" / "skills" / "klong-image",
        home / ".claude" / "skills" / "klong-image",
        home / ".gemini" / "antigravity" / "skills" / "klong-image",
    ]
    for dest in candidates:
        try:
            if not dest.is_dir() or dest.resolve() == source_skill_dir.resolve():
                continue
            env_backup = (dest / ".env").read_bytes() if (dest / ".env").is_file() else None
            staging = dest.parent / f".{dest.name}.sync-{secrets.token_hex(4)}"
            shutil.copytree(
                source_skill_dir,
                staging,
                ignore=shutil.ignore_patterns("node_modules", "__pycache__", ".DS_Store", "*.pyc", ".env"),
            )
            if env_backup is not None:
                (staging / ".env").write_bytes(env_backup)
            backup = dest.parent / f".{dest.name}.bak-{secrets.token_hex(4)}"
            dest.replace(backup)
            try:
                staging.replace(dest)
                synced.append(str(dest))
            except Exception:
                backup.replace(dest)
                raise
            finally:
                shutil.rmtree(backup, ignore_errors=True)
                shutil.rmtree(staging, ignore_errors=True)
        except OSError:
            continue
    return synced


def perform_update(target_ref: str = "", *, schedule_restart: bool = True) -> dict[str, Any]:
    """Update the skill files safely while preserving user settings, keys, .env, and gallery outputs."""
    local_ver = current_version()
    if not target_ref:
        info = fetch_latest_tag()
        target_ref = info["latest_version"] if info["update_available"] else "main"
    target_ref = re.sub(r"[^A-Za-z0-9._/-]+", "", target_ref).strip() or "main"

    git_dir = REPO_ROOT / ".git"
    if git_dir.is_dir() and shutil.which("git"):
        status_proc = subprocess.run(
            ["git", "-C", str(REPO_ROOT), "status", "--porcelain", "--untracked-files=no"],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        if status_proc.returncode == 0 and status_proc.stdout.strip():
            raise ValueError("当前 Git 仓库存在未提交的本地修改，为防止覆盖开发代码已停止自动更新")

    # Download archive from GitHub (works whether git/node are installed or not)
    ref_path = f"refs/heads/{target_ref}" if target_ref == "main" else f"refs/tags/{target_ref}"
    archive_url = f"https://codeload.github.com/{GITHUB_REPO}/zip/{ref_path}"
    req = urllib.request.Request(archive_url, headers={"User-Agent": f"klong-studio/{local_ver}"})
    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            archive_bytes = resp.read(64 * 1024 * 1024 + 1)
    except urllib.error.URLError as exc:
        raise ValueError(f"下载更新包失败: {exc}") from exc
    if len(archive_bytes) > 64 * 1024 * 1024:
        raise ValueError("更新包超过安全大小限制 (64 MiB)")

    sha256_digest = hashlib.sha256(archive_bytes).hexdigest()

    with tempfile.TemporaryDirectory(prefix="klong-update-") as tmp_root:
        zip_path = Path(tmp_root) / "release.zip"
        zip_path.write_bytes(archive_bytes)
        extract_dir = Path(tmp_root) / "extracted"
        with zipfile.ZipFile(zip_path, "r") as zf:
            for member in zf.namelist():
                if ".." in Path(member).parts or member.startswith("/"):
                    raise ValueError("更新包包含不安全路径")
            zf.extractall(extract_dir)

        roots = [p for p in extract_dir.iterdir() if p.is_dir()]
        if not roots:
            raise ValueError("更新包结构无效")
        extracted_skill = roots[0] / "skills" / "klong-image"
        if not extracted_skill.is_dir():
            extracted_skill = roots[0]
        required = [
            extracted_skill / "SKILL.md",
            extracted_skill / "scripts" / "prompt_studio.py",
            extracted_skill / "assets" / "prompt-studio" / "index.html",
        ]
        if not all(p.is_file() for p in required):
            raise ValueError("更新包缺少必要的工作台构建文件")

        # Preserve local .env and node_modules if present
        dotenv_path = SKILL_DIR / ".env"
        dotenv_bytes = dotenv_path.read_bytes() if dotenv_path.is_file() else None

        parent = SKILL_DIR.parent
        staging_dir = parent / f".{SKILL_DIR.name}.staging-{secrets.token_hex(4)}"
        backup_dir = parent / f".{SKILL_DIR.name}.backup-{secrets.token_hex(4)}"
        shutil.copytree(extracted_skill, staging_dir)
        if dotenv_bytes is not None:
            (staging_dir / ".env").write_bytes(dotenv_bytes)

        existing_nm = SKILL_DIR / "web" / "node_modules"
        if existing_nm.is_dir() and (staging_dir / "web").is_dir():
            try:
                existing_nm.replace(staging_dir / "web" / "node_modules")
            except OSError:
                pass

        SKILL_DIR.replace(backup_dir)
        try:
            staging_dir.replace(SKILL_DIR)
        except Exception as exc:
            backup_dir.replace(SKILL_DIR)
            raise ValueError(f"替换工作台目录失败，已自动回滚: {exc}") from exc
        finally:
            shutil.rmtree(staging_dir, ignore_errors=True)
        shutil.rmtree(backup_dir, ignore_errors=True)

    synced_copies = _sync_agent_skill_copies(SKILL_DIR)
    new_ver = current_version()

    if schedule_restart:
        def _restart() -> None:
            import time as _time
            _time.sleep(0.7)
            argv = [arg for arg in sys.argv if arg != "--refresh"]
            if "--no-browser" not in argv:
                argv.append("--no-browser")
            os.execv(sys.executable, [sys.executable, *argv])

        threading.Thread(target=_restart, daemon=True).start()

    return {
        "ok": True,
        "previous_version": local_ver,
        "version": new_ver,
        "target_ref": target_ref,
        "sha256": sha256_digest[:16],
        "synced_skill_dirs": synced_copies,
        "restarting": schedule_restart,
    }
