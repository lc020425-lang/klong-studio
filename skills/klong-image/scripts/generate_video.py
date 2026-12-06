#!/usr/bin/env python3
"""Generate videos through Klong's OpenAI-compatible async /v1/videos task API."""

from __future__ import annotations

import argparse
import http.client
import json
import re
import secrets
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path
from typing import Any, BinaryIO

from connection_store import DEFAULT_BASE_URL, resolve_cli_connection, resolve_output_directory, validate_base_url
from generation_manifest import now_iso, record_generation_manifest, validate_job_id
from pricing_catalog import video_model_spec

DEFAULT_VIDEO_MODEL = "seedance2.5"
MAX_VIDEO_BYTES = 512 * 1024 * 1024
USER_AGENT = "klong-studio-video/1.0"
DEFAULT_OUTPUT_DIR = Path(resolve_output_directory()["path"])
TERMINAL_SUCCESS = {"completed", "succeeded", "success", "done", "finished"}
TERMINAL_FAILURE = {"failed", "error", "cancelled", "canceled", "expired", "rejected"}
TRANSIENT_HTTP_CODES = {408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524}


class TransientVideoError(RuntimeError):
    """Temporary network or edge gateway error safe to retry."""


def _ssl_context() -> ssl.SSLContext:
    ctx = ssl.create_default_context()
    ignore_eof = getattr(ssl, "OP_IGNORE_UNEXPECTED_EOF", 0)
    if ignore_eof:
        ctx.options |= ignore_eof
    return ctx


def api_endpoint(base_url: str, path: str) -> str:
    if not path.startswith("/"):
        raise ValueError("API endpoint path must start with /")
    return f"{validate_base_url(base_url)}{path}"


def read_limited(stream: BinaryIO, limit: int = MAX_VIDEO_BYTES) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = stream.read(min(1024 * 1024, limit + 1 - total))
        if not chunk:
            break
        chunks.append(chunk)
        total += len(chunk)
        if total > limit:
            raise RuntimeError(f"Video response exceeded {limit // (1024 * 1024)} MiB safety limit")
    return b"".join(chunks)


def request_json(url: str, api_key: str, payload: dict[str, Any] | None, timeout: int, *, retries: int = 3) -> dict[str, Any]:
    data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    last_exc: Exception | None = None
    ctx = _ssl_context()

    for attempt in range(max(1, retries)):
        req = urllib.request.Request(
            url,
            data=data,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Accept": "application/json",
                "Connection": "close",
                "User-Agent": USER_AGENT,
                **({"Content-Type": "application/json"} if data is not None else {}),
            },
            method="GET" if data is None else "POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
                raw = resp.read(4 * 1024 * 1024)
                parsed = json.loads(raw.decode("utf-8", errors="replace"))
                if not isinstance(parsed, dict):
                    raise RuntimeError("Video API response was not a JSON object")
                return parsed
        except urllib.error.HTTPError as exc:
            detail = exc.read(4096).decode("utf-8", errors="replace")
            msg = f"HTTP {exc.code}: {detail[:1000]}"
            if exc.code in TRANSIENT_HTTP_CODES:
                last_exc = TransientVideoError(msg)
                if attempt + 1 < retries:
                    time.sleep(1.2 * (attempt + 1))
                    continue
                raise last_exc from exc
            raise RuntimeError(msg) from exc
        except (
            urllib.error.URLError,
            ssl.SSLError,
            http.client.HTTPException,
            ConnectionError,
            TimeoutError,
            OSError,
        ) as exc:
            reason = getattr(exc, "reason", exc)
            last_exc = TransientVideoError(f"Network error: {reason}")
            if attempt + 1 < retries:
                time.sleep(1.2 * (attempt + 1))
                continue
            raise last_exc from exc

    assert last_exc is not None
    raise last_exc


def validate_video_bytes(content: bytes) -> str:
    if len(content) >= 12 and content[4:8] == b"ftyp":
        return "video/mp4"
    if content.startswith(b"\x1a\x45\xdf\xa3"):
        return "video/webm"
    raise RuntimeError("Downloaded payload is not a valid MP4 or WebM video file")


def video_extension(mime_type: str) -> str:
    return ".webm" if "webm" in mime_type.lower() else ".mp4"


def extract_video_url(status_payload: dict[str, Any]) -> str:
    for key in ("video_url", "url", "download_url", "content_url"):
        val = status_payload.get(key)
        if isinstance(val, str) and val.lower().startswith(("https://", "http://")):
            return val.strip()
    output = status_payload.get("output")
    if isinstance(output, dict):
        for key in ("video_url", "url"):
            val = output.get(key)
            if isinstance(val, str) and val.lower().startswith(("https://", "http://")):
                return val.strip()
    data = status_payload.get("data")
    if isinstance(data, list) and data and isinstance(data[0], dict):
        val = data[0].get("url") or data[0].get("video_url")
        if isinstance(val, str) and val.lower().startswith(("https://", "http://")):
            return val.strip()
    elif isinstance(data, dict):
        val = data.get("url") or data.get("video_url")
        if isinstance(val, str) and val.lower().startswith(("https://", "http://")):
            return val.strip()
    return ""


def download_video_content(base_url: str, api_key: str, task_id: str, direct_url: str, timeout: int) -> tuple[bytes, str, str]:
    targets: list[tuple[str, dict[str, str]]] = []
    base_host = urllib.parse.urlparse(validate_base_url(base_url)).netloc.lower()
    if direct_url:
        direct_host = urllib.parse.urlparse(direct_url).netloc.lower()
        same_gateway = bool(base_host and direct_host == base_host) or "/v1/videos/" in direct_url
        direct_headers = {"User-Agent": USER_AGENT, "Connection": "close"}
        if same_gateway:
            direct_headers["Authorization"] = f"Bearer {api_key}"
        targets.append((direct_url, direct_headers))
    content_endpoint = api_endpoint(base_url, f"/v1/videos/{task_id}/content")
    if not direct_url or direct_url.rstrip("/") != content_endpoint.rstrip("/"):
        targets.append((content_endpoint, {"Authorization": f"Bearer {api_key}", "User-Agent": USER_AGENT, "Connection": "close"}))

    ctx = _ssl_context()
    last_error: Exception | None = None
    for url, headers in targets:
        for attempt in range(5):
            req = urllib.request.Request(url, headers=headers)
            try:
                with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
                    body = read_limited(resp)
                    mime = validate_video_bytes(body)
                    return body, mime, direct_url or url
            except Exception as exc:
                last_error = exc
                if attempt < 4:
                    time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"Failed to download completed video: {last_error}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", default=DEFAULT_VIDEO_MODEL, help="Video model ID (e.g. seedance2.5, wan-3.0).")
    parser.add_argument("--prompt", default="", help="Video generation prompt.")
    parser.add_argument("--seconds", type=int, default=5, help="Duration in seconds (2-30).")
    parser.add_argument("--resolution", default="720p", choices=("480p", "720p", "768p", "1080p", "1088p", "1440p", "4k"))
    parser.add_argument("--aspect-ratio", default="16:9", help="Aspect ratio, e.g. 16:9, 9:16, 1:1.")
    parser.add_argument("--task-mode", default="generate", choices=("generate", "edit", "extend"))
    parser.add_argument("--style", type=int, default=0, help="Optional MiniMax H3 drama style (1-4).")
    parser.add_argument("--reference-image", action="append", default=[], help="Reference image HTTPS URL or data URL.")
    parser.add_argument("--last-frame", default="", help="Optional ending frame HTTPS URL or data URL.")
    parser.add_argument("--resume-task-id", default="", help="Resume polling/downloading an existing remote task_id.")
    parser.add_argument("--output", help="Output video path (.mp4).")
    parser.add_argument("--name", help="Task name shown in Studio history.")
    parser.add_argument("--job-id", help="Stable task ID used by Studio history.")
    parser.add_argument("--gallery-dir", default=str(DEFAULT_OUTPUT_DIR))
    parser.add_argument("--no-history", action="store_true")
    parser.add_argument("--connection-id", default="", help=argparse.SUPPRESS)
    parser.add_argument("--connection-name", default="", help=argparse.SUPPRESS)
    parser.add_argument("--base-url", help="Override API base URL.")
    parser.add_argument("--timeout", type=int, default=900, help="Max total wait seconds (default 900).")
    parser.add_argument("--poll-interval", type=float, default=4.0, help="Poll interval seconds.")
    parser.add_argument("--no-progress", action="store_true")
    args = parser.parse_args()
    if not args.output:
        filename = datetime.now().strftime("video-%Y%m%d-%H%M%S-%f.mp4")
        args.output = str(DEFAULT_OUTPUT_DIR / filename)
    if args.job_id:
        args.job_id = validate_job_id(args.job_id)
    if not 1 <= args.seconds <= 60:
        parser.error("--seconds must be between 1 and 60")
    return args


def main() -> int:
    args = parse_args()
    messages: list[str] = []

    def emit(line: str) -> None:
        messages.append(line)
        del messages[:-80]
        if not args.no_progress:
            print(line, file=sys.stderr, flush=True)

    try:
        connection = resolve_cli_connection(
            process_connection_id=args.connection_id,
            process_connection_name=args.connection_name,
            target_model=args.model,
        )
        base_url = validate_base_url(args.base_url or connection.get("base_url")).rstrip("/")
        api_key = connection["api_key"]
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    output = Path(args.output).expanduser().resolve()
    gallery_dir = Path(args.gallery_dir).expanduser().resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    spec = video_model_spec(args.model)
    seconds = max(int(spec.get("min_seconds", 2)), min(int(spec.get("max_seconds", 30)), int(args.seconds)))

    refs = [str(u).strip() for u in args.reference_image if str(u).strip()]
    mode = "image-to-video" if refs else args.task_mode if args.task_mode != "generate" else "text-to-video"
    job_id = args.job_id or f"video-{datetime.now().strftime('%Y%m%d%H%M%S')}-{secrets.token_hex(3)}"
    job_name = str(args.name or output.stem).strip()[:120] or output.stem
    created_at = now_iso()
    started_mono = time.monotonic()

    history_enabled = not args.no_history
    if history_enabled:
        try:
            output.relative_to(gallery_dir)
        except ValueError:
            history_enabled = False

    manifest_payload = {
        "media_type": "video",
        "prompt": args.prompt,
        "protocol": "openai-video",
        "mode": mode,
        "aspect_ratio": args.aspect_ratio,
        "resolution": args.resolution,
        "seconds": seconds,
    }
    job_context = {
        "id": job_id,
        "media_type": "video",
        "name": job_name,
        "created_at": created_at,
        "started_at": created_at,
        "prompt": args.prompt,
        "model": args.model,
        "connection_id": connection["id"],
        "connection_name": connection["name"],
        "protocol": "openai-video",
        "aspect_ratio": args.aspect_ratio,
        "resolution": args.resolution,
        "seconds": seconds,
        "count": 1,
        "concurrency": 1,
    }

    history_manifest = None

    def persist(status: str, result: dict[str, Any], error: str = "", completed_at: str = "") -> None:
        nonlocal history_manifest
        if not history_enabled:
            return
        job_doc = {
            **job_context,
            "status": status,
            "completed_at": completed_at,
            "progress": list(messages),
            "error": error,
        }
        try:
            _, target = record_generation_manifest(gallery_dir, job_doc, manifest_payload, result)
            history_manifest = str(target)
        except (OSError, TypeError, ValueError):
            pass

    emit(f"[start] model={args.model} mode={mode} seconds={seconds}s resolution={args.resolution} ratio={args.aspect_ratio}")
    persist("running", {"media_type": "video", "model": args.model, "mode": mode})

    try:
        resume_id = str(args.resume_task_id or "").strip()
        if resume_id:
            remote_task_id = resume_id
            job_context["remote_task_id"] = remote_task_id
            emit(f"[resumed] task_id={remote_task_id}")
            status_payload = request_json(
                api_endpoint(base_url, f"/v1/videos/{remote_task_id}"),
                api_key,
                None,
                timeout=35,
                retries=4,
            )
            elapsed = time.monotonic() - started_mono
            cur = str(status_payload.get("status") or status_payload.get("state") or "processing").lower()
            pct = status_payload.get("progress")
            pct_str = f" progress={pct}%" if isinstance(pct, (int, float)) else ""
            emit(f"[polling] task_id={remote_task_id} status={cur}{pct_str} elapsed={elapsed:.1f}s")
        else:
            lower_model = args.model.lower()
            last_frame_val = str(args.last_frame or "").strip() if spec.get("supports_last_frame") else ""
            eff_resolution = args.resolution
            if lower_model == "grok-imagine-video-1.5" and eff_resolution == "1080p" and (last_frame_val or len(refs) > 1):
                eff_resolution = "720p"
            submit_body: dict[str, Any] = {
                "model": args.model,
                "seconds": seconds,
                "resolution": eff_resolution,
                "aspect_ratio": args.aspect_ratio,
            }
            if str(args.prompt or "").strip():
                submit_body["prompt"] = args.prompt
            elif not (lower_model == "grok-imagine-video-1.5" and len(refs) == 1 and not last_frame_val):
                raise ValueError("--prompt is required unless grok-imagine-video-1.5 is called with a single first-frame image")
            if lower_model == "grok-imagine-video-1.5" and len(refs) == 1 and not last_frame_val:
                submit_body["input_reference"] = refs[0]
            elif lower_model.startswith("seedance") and args.task_mode and args.task_mode != "generate":
                submit_body["task_mode"] = args.task_mode
            if lower_model == "minimax-h3" and 1 <= int(getattr(args, "style", 0) or 0) <= 4:
                submit_body["style"] = int(args.style)
            if last_frame_val:
                submit_body["last_frame"] = last_frame_val
                if len(refs) == 1:
                    submit_body["input_reference"] = refs[0]
                elif refs:
                    submit_body["reference_images"] = refs
            elif refs and not (lower_model == "grok-imagine-video-1.5" and len(refs) == 1):
                submit_body["reference_images"] = refs

            created = request_json(api_endpoint(base_url, "/v1/videos"), api_key, submit_body, timeout=60, retries=3)
            remote_task_id = str(created.get("id") or created.get("task_id") or (created.get("data") or {}).get("id") or "").strip()
            if not remote_task_id:
                raise RuntimeError(f"Video submit response did not include a task id: {json.dumps(created, ensure_ascii=False)[:300]}")
            job_context["remote_task_id"] = remote_task_id
            emit(f"[submitted] task_id={remote_task_id}")
            persist("running", {"media_type": "video", "model": args.model, "mode": mode, "remote_task_id": remote_task_id})
            status_payload = created

        deadline = started_mono + max(60, args.timeout)
        consecutive_poll_errors = 0
        while True:
            raw_status = str(status_payload.get("status") or status_payload.get("state") or "").strip().lower()
            if raw_status in TERMINAL_SUCCESS:
                break
            if raw_status in TERMINAL_FAILURE:
                err_detail = (
                    status_payload.get("error")
                    or status_payload.get("fail_reason")
                    or status_payload.get("message")
                    or f"Upstream video task ended with status={raw_status}"
                )
                if isinstance(err_detail, dict):
                    err_detail = err_detail.get("message") or json.dumps(err_detail, ensure_ascii=False)
                raise RuntimeError(str(err_detail))

            if time.monotonic() >= deadline:
                raise RuntimeError(f"Video task {remote_task_id} timed out after {args.timeout}s (last status={raw_status or 'running'})")

            time.sleep(max(1.5, args.poll_interval))
            try:
                status_payload = request_json(
                    api_endpoint(base_url, f"/v1/videos/{remote_task_id}"),
                    api_key,
                    None,
                    timeout=35,
                    retries=3,
                )
                consecutive_poll_errors = 0
            except TransientVideoError as poll_exc:
                consecutive_poll_errors += 1
                elapsed = time.monotonic() - started_mono
                emit(f"[polling-retry] task_id={remote_task_id} retry={consecutive_poll_errors}/12 elapsed={elapsed:.1f}s")
                if consecutive_poll_errors >= 12:
                    raise poll_exc
                continue

            elapsed = time.monotonic() - started_mono
            cur = str(status_payload.get("status") or status_payload.get("state") or "processing").lower()
            pct = status_payload.get("progress")
            pct_str = f" progress={pct}%" if isinstance(pct, (int, float)) else ""
            emit(f"[polling] task_id={remote_task_id} status={cur}{pct_str} elapsed={elapsed:.1f}s")

        direct_url = extract_video_url(status_payload)
        emit(f"[downloading] task_id={remote_task_id}")
        video_bytes, mime_type, remote_url = download_video_content(
            base_url, api_key, remote_task_id, direct_url, timeout=180
        )
        final_output = output.with_suffix(video_extension(mime_type))
        final_output.write_bytes(video_bytes)
        total_duration = round(time.monotonic() - started_mono, 3)
        emit(f"[complete] duration={total_duration:.1f}s size={len(video_bytes) / (1024 * 1024):.2f}MiB output={final_output.name}")

        video_entry: dict[str, Any] = {
            "index": 1,
            "bytes": len(video_bytes),
            "mime_type": mime_type,
            "seconds": seconds,
            "resolution": args.resolution,
            "aspect_ratio": args.aspect_ratio,
            "duration_seconds": total_duration,
            "remote_task_id": remote_task_id,
            "output": str(final_output),
        }
        if remote_url:
            video_entry["remote_url"] = remote_url

        completed_at = now_iso()
        result = {
            "media_type": "video",
            "model": args.model,
            "protocol": "openai-video",
            "mode": mode,
            "remote_task_id": remote_task_id,
            "requested": 1,
            "concurrency": 1,
            "succeeded": 1,
            "failed": 0,
            "duration_seconds": total_duration,
            "videos": [video_entry],
            "images": [],
            "failures": [],
        }
        persist("completed", result, "", completed_at)
        print(json.dumps({
            **job_context,
            "status": "completed",
            "completed_at": completed_at,
            "progress": list(messages),
            "error": "",
            "history_manifest": history_manifest,
            "result": result,
        }, ensure_ascii=False))
        return 0
    except (RuntimeError, ValueError, OSError) as exc:
        completed_at = now_iso()
        total_duration = round(max(0.0, time.monotonic() - started_mono), 3)
        err_text = str(exc)
        recoverable = (
            isinstance(exc, TransientVideoError)
            or "timed out" in err_text.lower()
            or "failed to download completed video" in err_text.lower()
        )
        saved_task_id = job_context.get("remote_task_id", "") if recoverable else ""
        if not recoverable:
            job_context.pop("remote_task_id", None)
        emit(f"[failed] duration={total_duration:.1f}s reason={exc}")
        result = {
            "media_type": "video",
            "model": args.model,
            "protocol": "openai-video",
            "mode": mode,
            "remote_task_id": saved_task_id,
            "requested": 1,
            "concurrency": 1,
            "succeeded": 0,
            "failed": 1,
            "duration_seconds": total_duration,
            "videos": [],
            "images": [],
            "failures": [{"index": 1, "error": err_text, "duration_seconds": total_duration}],
        }
        persist("failed", result, err_text, completed_at)
        print(json.dumps({
            **job_context,
            "status": "failed",
            "completed_at": completed_at,
            "progress": list(messages),
            "error": str(exc),
            "history_manifest": history_manifest,
            "result": result,
        }, ensure_ascii=False))
        print(str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
