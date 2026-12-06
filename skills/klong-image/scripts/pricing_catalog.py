"""Dynamic model, group, and protocol catalog synced from Klong /api/pricing with offline fallbacks."""

from __future__ import annotations

import json
import os
import re
import secrets
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

from connection_store import CACHE_DIR, DEFAULT_BASE_URL, validate_base_url

PRICING_CACHE_PATH = CACHE_DIR / "pricing-cache.json"
PRICING_CACHE_TTL_SECONDS = 3600
PRICING_MAX_BYTES = 8 * 1024 * 1024
MODEL_ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9._-]{0,119}$")

BUILTIN_VIDEO_SPECS: dict[str, dict[str, Any]] = {
    "seedance2.5": {
        "label": "Seedance 2.5",
        "resolutions": ["480p", "720p", "1080p", "4k"],
        "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"],
        "min_seconds": 4,
        "max_seconds": 30,
        "default_seconds": 5,
        "modes": ["generate", "edit", "extend"],
        "supports_reference_images": True,
    },
    "seedance2.5-flash": {
        "label": "Seedance 2.5 Flash",
        "resolutions": ["480p", "720p"],
        "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"],
        "min_seconds": 4,
        "max_seconds": 30,
        "default_seconds": 5,
        "modes": ["generate", "edit", "extend"],
        "supports_reference_images": True,
    },
    "seedance2.5-flash-fixed": {
        "label": "Seedance 2.5 Flash Fixed",
        "resolutions": ["720p"],
        "ratios": ["16:9", "9:16", "4:3", "3:4", "1:1"],
        "min_seconds": 4,
        "max_seconds": 30,
        "default_seconds": 5,
        "modes": ["generate", "edit", "extend"],
        "supports_reference_images": True,
        "supports_last_frame": True,
    },
    "seedance2.0": {
        "label": "Seedance 2.0",
        "resolutions": ["480p", "720p", "1080p", "4k"],
        "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"],
        "min_seconds": 4,
        "max_seconds": 15,
        "default_seconds": 5,
        "modes": ["generate", "edit", "extend"],
        "supports_reference_images": True,
        "supports_last_frame": True,
    },
    "seedance2.0-fast": {
        "label": "Seedance 2.0 Fast",
        "resolutions": ["480p", "720p"],
        "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"],
        "min_seconds": 4,
        "max_seconds": 15,
        "default_seconds": 5,
        "modes": ["generate", "edit", "extend"],
        "supports_reference_images": True,
    },
    "seedance2.0-mini": {
        "label": "Seedance 2.0 Mini",
        "resolutions": ["480p", "720p"],
        "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"],
        "min_seconds": 4,
        "max_seconds": 15,
        "default_seconds": 5,
        "modes": ["generate", "edit", "extend"],
        "supports_reference_images": True,
    },
    "grok-imagine-video-1.5": {
        "label": "Grok Imagine Video 1.5",
        "resolutions": ["480p", "720p", "1080p"],
        "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3"],
        "min_seconds": 1,
        "max_seconds": 15,
        "default_seconds": 6,
        "modes": ["generate"],
        "supports_reference_images": True,
        "supports_last_frame": True,
    },
    "wan-3.0": {
        "label": "Wan 3.0",
        "resolutions": ["480p", "720p", "1080p"],
        "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"],
        "min_seconds": 2,
        "max_seconds": 30,
        "default_seconds": 5,
        "modes": ["generate"],
        "supports_reference_images": True,
    },
    "magi2": {
        "label": "MAGI-2",
        "resolutions": ["1080p"],
        "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"],
        "min_seconds": 4,
        "max_seconds": 30,
        "default_seconds": 5,
        "modes": ["generate"],
        "supports_reference_images": True,
    },
    "minimax-h3": {
        "label": "MiniMax H3",
        "resolutions": ["480p", "768p", "1088p", "1440p"],
        "ratios": ["16:9", "9:16"],
        "min_seconds": 3,
        "max_seconds": 15,
        "default_seconds": 5,
        "modes": ["generate"],
        "supports_reference_images": True,
    },
    "muse-video": {
        "label": "Muse Video",
        "resolutions": ["720p", "1080p"],
        "ratios": ["16:9", "9:16"],
        "min_seconds": 4,
        "max_seconds": 10,
        "default_seconds": 6,
        "modes": ["generate"],
        "supports_reference_images": True,
    },
}


def _clean(value: object) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def fallback_model_kind(model_id: object) -> str | None:
    """Classify a model ID using family conventions when /api/pricing is unavailable."""
    model = _clean(model_id).lower()
    if not MODEL_ID_PATTERN.fullmatch(model):
        return None
    if model in BUILTIN_VIDEO_SPECS or any(
        model.startswith(prefix)
        for prefix in ("seedance", "grok-imagine-video", "wan-", "magi", "minimax-h", "muse-video", "sora", "veo", "kling", "vidu")
    ):
        return "video"
    if model.startswith("gpt-image-") and "-codex" not in model:
        return "image"
    if model.startswith(("nano-banana", "nana-banana", "seedream", "grok-imagine-image")):
        return "image"
    if model.startswith("gemini-") and ("image" in model or "banana" in model):
        return "image"
    return "chat"


def fallback_image_protocol(model_id: object) -> str | None:
    model = _clean(model_id).lower()
    if not MODEL_ID_PATTERN.fullmatch(model):
        return None
    if model.startswith("gpt-image-") and "-codex" not in model:
        return "openai"
    if model.startswith(("nano-banana", "nana-banana", "seedream", "grok-imagine-image")):
        return "openai"
    if model.startswith("gemini-") and ("image" in model or "banana" in model):
        return "gemini"
    return None


def video_model_spec(model_id: object) -> dict[str, Any]:
    model = _clean(model_id).lower()
    if model in BUILTIN_VIDEO_SPECS:
        return dict(BUILTIN_VIDEO_SPECS[model])
    if model.startswith("seedance2.5"):
        return dict(BUILTIN_VIDEO_SPECS["seedance2.5"])
    if model.startswith("seedance"):
        return dict(BUILTIN_VIDEO_SPECS["seedance2.0"])
    if model.startswith("grok-imagine-video"):
        return dict(BUILTIN_VIDEO_SPECS["grok-imagine-video-1.5"])
    if model.startswith("wan-"):
        return dict(BUILTIN_VIDEO_SPECS["wan-3.0"])
    return {
        "label": _clean(model_id) or "Video Model",
        "resolutions": ["480p", "720p", "1080p"],
        "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"],
        "min_seconds": 4,
        "max_seconds": 15,
        "default_seconds": 5,
        "modes": ["generate"],
        "supports_reference_images": True,
    }


def _classify_pricing_entry(raw: dict[str, Any]) -> dict[str, Any] | None:
    model_id = _clean(raw.get("model_name"))
    if not model_id or not MODEL_ID_PATTERN.fullmatch(model_id.lower()):
        return None
    lower = model_id.lower()
    tags_raw = _clean(raw.get("tags"))
    tags = [t.strip() for t in re.split(r"[,，/]+", tags_raw) if t.strip()]
    endpoints = [_clean(ep).lower() for ep in (raw.get("supported_endpoint_types") or []) if _clean(ep)]
    groups = [_clean(g) for g in (raw.get("enable_groups") or []) if _clean(g)]
    description = _clean(raw.get("description"))

    is_video = (
        any("视频" in tag or "video" in tag.lower() for tag in tags)
        or any(g == "视频分组" or "视频" in g for g in groups)
        or fallback_model_kind(lower) == "video"
    )
    text_only_model = (
        "仅支持文本" in description
        or (lower.startswith("gpt-") and not lower.startswith("gpt-image-") and "image-generation" not in endpoints)
    )
    is_image = not is_video and not text_only_model and (
        any("画图" in tag or "生图" in tag or "image" in tag.lower() for tag in tags)
        or "image-generation" in endpoints
        or "image-edits" in endpoints
        or fallback_model_kind(lower) == "image"
    )

    if is_video:
        kind = "video"
        protocol = "openai-video"
    elif is_image:
        kind = "image"
        # Determine native Gemini vs OpenAI Images route using description, group & model family
        force_openai = "仅支持 openai" in description.lower() or "banana" in lower
        gemini_only_groups = all(("香蕉" in g and "画图分组" not in g) for g in groups) if groups else False
        if not force_openai and (
            lower.startswith("gemini-")
            or "仅支持 gemini" in description.lower()
            or (gemini_only_groups and "gemini" in endpoints and "image-generation" not in endpoints)
        ):
            protocol = "gemini"
        else:
            protocol = fallback_image_protocol(lower) or ("gemini" if "gemini" in endpoints and "openai" not in endpoints else "openai")
    else:
        kind = "chat"
        if "anthropic" in endpoints and "openai" not in endpoints:
            protocol = "anthropic"
        elif "openai-response" in endpoints and "openai" not in endpoints:
            protocol = "responses"
        else:
            protocol = "openai"

    entry: dict[str, Any] = {
        "id": model_id,
        "kind": kind,
        "protocol": protocol,
        "groups": groups,
        "endpoints": endpoints,
        "tags": tags,
        "description": description[:240],
        "quota_type": raw.get("quota_type", 0),
        "model_price": raw.get("model_price", 0),
        "model_ratio": raw.get("model_ratio", 0),
    }
    if kind == "video":
        entry["video_spec"] = video_model_spec(model_id)
    return entry


def _normalize_pricing_response(base_url: str, payload: dict[str, Any]) -> dict[str, Any]:
    raw_groups = payload.get("usable_group") if isinstance(payload.get("usable_group"), dict) else {}
    groups: dict[str, str] = {}
    for key, desc in raw_groups.items():
        name = _clean(key)
        if name and name.lower() != "auto":
            groups[name] = _clean(desc)[:240]

    raw_data = payload.get("data") if isinstance(payload.get("data"), list) else []
    models: dict[str, dict[str, Any]] = {}
    for item in raw_data:
        if not isinstance(item, dict):
            continue
        parsed = _classify_pricing_entry(item)
        if parsed:
            models[parsed["id"]] = parsed
            for group_name in parsed["groups"]:
                groups.setdefault(group_name, "")

    return {
        "base_url": base_url,
        "fetched_at": time.time(),
        "groups": groups,
        "models": models,
    }


def load_cached_catalog(base_url: str = DEFAULT_BASE_URL) -> dict[str, Any] | None:
    canonical = validate_base_url(base_url or DEFAULT_BASE_URL)
    try:
        raw = json.loads(PRICING_CACHE_PATH.read_text(encoding="utf-8"))
        if isinstance(raw, dict) and isinstance(raw.get("sites"), dict):
            site = raw["sites"].get(canonical)
            if isinstance(site, dict) and isinstance(site.get("models"), dict):
                for mid, minfo in site["models"].items():
                    if not isinstance(minfo, dict):
                        continue
                    mlow = mid.lower()
                    desc = str(minfo.get("description") or "")
                    eps = minfo.get("endpoints") or []
                    if minfo.get("kind") == "image" and (
                        "仅支持文本" in desc
                        or (mlow.startswith("gpt-") and not mlow.startswith("gpt-image-") and "image-generation" not in eps)
                    ):
                        minfo["kind"] = "chat"
                        minfo["protocol"] = "openai"
                    elif minfo.get("kind") == "image" and ("仅支持 openai" in desc.lower() or "banana" in mlow):
                        minfo["protocol"] = "openai"
                return site
    except (OSError, ValueError):
        return None
    return None


def sync_pricing_catalog(base_url: str = DEFAULT_BASE_URL, *, force: bool = False, timeout: int = 12) -> dict[str, Any]:
    canonical = validate_base_url(base_url or DEFAULT_BASE_URL)
    cached = load_cached_catalog(canonical)
    if cached and not force and (time.time() - float(cached.get("fetched_at") or 0)) < PRICING_CACHE_TTL_SECONDS:
        return cached

    url = f"{canonical}/api/pricing"
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": "klong-studio/1.0",
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            body = response.read(PRICING_MAX_BYTES + 1)
        if len(body) > PRICING_MAX_BYTES:
            raise ValueError("pricing payload exceeded safety limit")
        payload = json.loads(body.decode("utf-8", errors="replace"))
        if not isinstance(payload, dict) or not isinstance(payload.get("data"), list):
            raise ValueError("pricing endpoint did not return model list")
        normalized = _normalize_pricing_entry_bundle(canonical, payload)
        _save_cached_catalog(canonical, normalized)
        return normalized
    except (OSError, ValueError, urllib.error.URLError):
        if cached:
            return cached
        return _builtin_fallback_catalog(canonical)


def _normalize_pricing_entry_bundle(canonical: str, payload: dict[str, Any]) -> dict[str, Any]:
    return _normalize_pricing_response(canonical, payload)


def _save_cached_catalog(canonical: str, site_data: dict[str, Any]) -> None:
    try:
        existing = json.loads(PRICING_CACHE_PATH.read_text(encoding="utf-8"))
        sites = existing.get("sites") if isinstance(existing, dict) and isinstance(existing.get("sites"), dict) else {}
    except (OSError, ValueError):
        sites = {}
    sites[canonical] = site_data
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    temp = PRICING_CACHE_PATH.with_name(f".{PRICING_CACHE_PATH.name}.{secrets.token_hex(4)}.tmp")
    temp.write_text(json.dumps({"sites": sites}, ensure_ascii=False), encoding="utf-8")
    try:
        os.chmod(temp, 0o600)
        temp.replace(PRICING_CACHE_PATH)
    finally:
        temp.unlink(missing_ok=True)


def _builtin_fallback_catalog(base_url: str) -> dict[str, Any]:
    models: dict[str, dict[str, Any]] = {}
    default_images = [
        ("gpt-image-2", "openai", ["gpt-image"]),
        ("gpt-image-2.5", "openai", ["gpt-image"]),
        ("gpt-image-2.5-flare", "openai", ["gpt-image", "gpt-image ad"]),
        ("gpt-image-2.5-sunburst", "openai", ["gpt-image", "gpt-image ad"]),
        ("gpt-image-2-exact", "openai", ["gpt-image"]),
        ("gpt-image-2.5-exact", "openai", ["gpt-image"]),
        ("nano-banana2", "openai", ["画图分组"]),
        ("nano-banana-pro", "openai", ["画图分组"]),
        ("gemini-3.1-flash-image-preview", "gemini", ["香蕉2大甩卖", "香蕉分组"]),
        ("gemini-3-pro-image-preview", "gemini", ["香蕉分组"]),
    ]
    for model_id, protocol, groups in default_images:
        models[model_id] = {
            "id": model_id,
            "kind": "image",
            "protocol": protocol,
            "groups": groups,
            "endpoints": ["gemini"] if protocol == "gemini" else ["image-generation", "openai"],
            "tags": ["画图"],
            "description": "",
        }
    for video_id, spec in BUILTIN_VIDEO_SPECS.items():
        models[video_id] = {
            "id": video_id,
            "kind": "video",
            "protocol": "openai-video",
            "groups": ["视频分组"],
            "endpoints": ["openai"],
            "tags": ["文生视频", "图生视频"],
            "description": spec["label"],
            "video_spec": dict(spec),
        }
    return {
        "base_url": base_url,
        "fetched_at": 0,
        "groups": {
            "gpt-image": "GPT Image 生图分组（OpenAI Images 协议）",
            "画图分组": "Nano Banana 生图分组（OpenAI Images 协议）",
            "香蕉2大甩卖": "Gemini 原生图像高稳分组（Gemini 协议）",
            "香蕉分组": "Gemini 原生图像分组（Gemini 协议）",
            "视频分组": "视频生成分组（Seedance / Wan 3.0 / MAGI-2 / MiniMax H3 / Muse）",
            "codex-pro-max": "Codex / OpenAI 高稳对话分组",
            "cc max": "Claude 对话分组",
        },
        "models": models,
    }


def resolve_model_info(model_id: object, base_url: str = DEFAULT_BASE_URL) -> dict[str, Any] | None:
    model = _clean(model_id)
    if not model:
        return None
    catalog = load_cached_catalog(base_url) or _builtin_fallback_catalog(validate_base_url(base_url or DEFAULT_BASE_URL))
    models = catalog.get("models") or {}
    if model in models:
        return dict(models[model])
    lower = model.lower()
    for key, info in models.items():
        if key.lower() == lower:
            return dict(info)
    kind = fallback_model_kind(lower)
    if not kind:
        return None
    protocol = (
        fallback_image_protocol(lower) or "openai"
        if kind == "image"
        else "openai-video"
        if kind == "video"
        else "anthropic"
        if lower.startswith("claude-")
        else "openai"
    )
    result: dict[str, Any] = {
        "id": model,
        "kind": kind,
        "protocol": protocol,
        "groups": [],
        "endpoints": [],
        "tags": [],
        "description": "",
    }
    if kind == "video":
        result["video_spec"] = video_model_spec(model)
    return result


def classify_models_for_connection(raw_model_ids: list[str], base_url: str = DEFAULT_BASE_URL) -> dict[str, Any]:
    """Partition /v1/models output into image, video, chat models and infer Klong token groups."""
    catalog = sync_pricing_catalog(base_url, force=False)
    catalog_models: dict[str, dict[str, Any]] = catalog.get("models") or {}
    lower_lookup = {k.lower(): v for k, v in catalog_models.items()}

    image_models: list[str] = []
    video_models: list[str] = []
    chat_models: list[str] = []
    all_models: list[str] = []
    group_votes: dict[str, int] = {}
    group_totals: dict[str, int] = {}

    for info in catalog_models.values():
        for g in info.get("groups") or []:
            group_totals[g] = group_totals.get(g, 0) + 1

    seen: set[str] = set()
    for raw in raw_model_ids:
        model = _clean(raw)
        if not model or model in seen:
            continue
        seen.add(model)
        all_models.append(model)
        info = catalog_models.get(model) or lower_lookup.get(model.lower())
        if info:
            kind = info.get("kind")
            for g in info.get("groups") or []:
                group_votes[g] = group_votes.get(g, 0) + 1
        else:
            kind = fallback_model_kind(model)

        if kind == "image":
            image_models.append(model)
        elif kind == "video":
            video_models.append(model)
        elif kind == "chat":
            chat_models.append(model)

    # Infer the most likely group(s) for this API key by coverage & vote count
    scored_groups: list[tuple[float, int, str]] = []
    for group_name, hits in group_votes.items():
        total_in_group = max(1, group_totals.get(group_name, 1))
        coverage = hits / total_in_group
        if coverage >= 0.45 or (hits >= 2 and hits >= len(all_models) * 0.5):
            scored_groups.append((coverage, hits, group_name))
    scored_groups.sort(reverse=True)
    detected_groups = [name for _, _, name in scored_groups[:4]]
    if not detected_groups and group_votes:
        best = max(group_votes.items(), key=lambda kv: kv[1])[0]
        detected_groups = [best]

    return {
        "all_models": all_models[:500],
        "image_models": image_models[:300],
        "video_models": video_models[:200],
        "chat_models": chat_models[:300],
        "detected_groups": detected_groups,
    }
