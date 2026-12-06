# 小恐龙多模态模型参考手册（图像 + 视频）

信息基准：小恐龙官方文档 <https://docs.klong.lat>（同步日期：2026-12-06）。实际可用模型以当前 API Key 的 `GET /v1/models` 返回列表及控制台分组授权为准。

---

## 一、图像生成与编辑模型 (`scripts/generate.py`)

| 模型 ID | 协议通道 | 核心能力与参数说明 |
| --- | --- | --- |
| `gpt-image-2.6` | OpenAI Images | 旗舰图像模型；支持文生图、多图参考编辑、`--mask` 局部蒙版重绘、`--output-format gif`（支持 `--frame-count`、`--frame-duration-ms`、`--gif-only` 多帧动图）与 `--output-format svg` 矢量输出 |
| `gpt-image-2` | OpenAI Images | GPT-Image 标准模型，兼顾构图与光影稳定性 |
| `gpt-image-2.5` | OpenAI Images | 与 `gpt-image-2` 同协议能力，适合日常插画与产品图 |
| `gpt-image-2.5-flare` | OpenAI Images | 官方渠道速度优先；支持 `quality=low/medium/high/xhigh/max` |
| `gpt-image-2.5-sunburst` | OpenAI Images | 官方渠道精度优先；支持 `quality=low/medium/high/xhigh/max` |
| `gpt-image-2-exact` / `gpt-image-2.5-exact` / `gpt-image-2.6-exact` | OpenAI Images | 精确像素尺寸后缀；边长 `64-4096`，总像素不超过 `4096×4096`，严格校正最终宽高 |
| `gpt-image-2-high` | OpenAI Images | 原生最高 4K；`quality=medium/high` |
| `gpt-image-2-vip` | OpenAI Images | 原生最高 4K；质量固定为 `medium` |
| `seedream-5.5` / `seedream-5.5-b` | OpenAI Images | 即梦 5.5 旗舰中文美学与中英文字体海报模型，支持 `1K / 2K / 4K` 与 12 种画幅比例 |
| `seedream-5.0-pro` | OpenAI Images | 即梦 5.0 Pro 高清商业视觉与电商排版模型 |
| `grok-imagine-image-2.0` | OpenAI Images | xAI 创意视觉模型，支持最多 **14 张**参考图融合（`--input-image` 可重复传入） |
| `nano-banana-pro` / `nano-banana2` | OpenAI Images | 香蕉图像通道（NewAPI Images API），`size` 支持像素宽高、画幅比例或 `1K / 2K / 4K` |
| `gemini-3.1-flash-image-preview` | Gemini 原生 | 香蕉分组 `POST /v1beta/models/{model}:generateContent`；快速多轮改图 |
| `gemini-3-pro-image-preview` | Gemini 原生 | 香蕉分组 `POST /v1beta/models/{model}:generateContent`；高精细度多轮改图 |

### 图像调用规则与防断连约定

- **地址归一化**：连接地址支持填写服务根地址 `https://api.klong.lat` 或 `https://api.klong.lat/v1`，脚本会自动归一化，避免 `/v1/v1` 重复拼接。
- **OpenAI Images 通道**：调用 `POST /v1/images/generations`（纯文生图）或 `POST /v1/images/edits`（含参考图或蒙版），鉴权使用 `Authorization: Bearer <API_KEY>`。
- **Gemini 原生通道**：调用 `POST /v1beta/models/{model}:generateContent`，鉴权使用 `x-goog-api-key`；画幅比例与档位只放在 `generationConfig.imageConfig`，不发送 `response_format`。
- **多图并发与代理防断连**：本地 Clash / Nginx 节点常见 60s 空闲首包超时。`generate.py` 已内置底层 Socket TCP Keepalive（15s 心跳）与渐进式 `[partial_json]` 输出；调用 `gpt-image-*` 批量生成多张图时默认 `--concurrency 1` 逐张稳定出图，默认单次请求超时上限为 `600` 秒（支持 `--timeout` 与 `--retries` 自定义）。

---

## 二、视频生成、编辑与延长模型 (`scripts/generate_video.py`)

全系 **11 款视频模型**统一走异步任务链路：
1. 创建任务：`POST /v1/videos`
2. 轮询状态：`GET /v1/videos/{id}`
3. 下载成片：`GET /v1/videos/{id}/content`（若返回同源 `video_url`，需携带 `Authorization: Bearer <API_KEY>` 请求头）

| 模型 ID | 时长范围 | 分辨率档位 | 首帧 / 尾帧 / 多参考图 | 专属参数与注意事项 |
| --- | --- | --- | --- | --- |
| `seedance2.5` | 4-15s | `480p` / `720p` / `1080p` | 首帧参考图 | 支持 `--task-mode generate\|edit\|extend`（编辑/延长需传 `--video-url`） |
| `seedance2.5-flash` | 4-15s | `480p` / `720p` / `1080p` | 首帧参考图 | 高速版；支持 `--task-mode generate\|edit\|extend` |
| `seedance2.5-flash-fixed` | 4-15s | `480p` / `720p` / `1080p` | 首帧 + **`--last-frame` 尾帧** | 固定镜头 / 首尾帧闭环专用；支持 `task_mode` |
| `seedance2.0` | 4-15s | `480p` / `720p` / `1080p` | 首帧 + **`--last-frame` 尾帧** | 标准首尾帧过渡与多模式视频模型；支持 `task_mode` |
| `seedance2.0-fast` | 4-15s | `480p` / `720p` / `1080p` | 首帧参考图 | 快速生成版；支持 `task_mode` |
| `seedance2.0-mini` | 4-15s | `480p` / `720p` | 首帧参考图 | 轻量高性价比版；支持 `task_mode` |
| `grok-imagine-video-1.5` | 1-15s | `480p` / `720p` / `1080p` | 最多 **14 张** `--reference-image` + **`--last-frame` 尾帧** | 1) 仅传单张首帧图时 `--prompt` 可留空；<br>2) 传入尾帧或多张参考图时分辨率最高自动收敛至 `720p` |
| `wan-3.0` | 2-30s | `480p` / `720p` / `1080p` | 首帧参考图 | 通义万相 3.0 超长镜头（最长 30 秒） |
| `magi2` | 4-30s | `1080p` | 首帧参考图 | MAGI-2 高清电影质感，按次计费 |
| `minimax-h3` | 3-15s | `480p` / `768p` / `1088p` / `1440p` | 主体参考图（提示词可用 `<Picture 1>` 引用） | 支持 `--style 1\|2\|3\|4`（`1` 现代文戏、`2` 古装文戏、`3` 现代武戏、`4` 古装武戏） |
| `muse-video` | 4-10s | `720p` / `1080p` | 首帧参考图 | 轻量创意短视频模型 |

### 视频参数强校验规则

- `--task-mode`（`generate` / `edit` / `extend`）仅对 `seedance*` 系列开放，其他模型固定为生成模式。
- `--last-frame`（尾帧控制）仅对 `seedance2.0`、`seedance2.5-flash-fixed` 与 `grok-imagine-video-1.5` 开放。
- 默认轮询超时上限为 `900` 秒（15 分钟），可通过 `--timeout` 调整。
