---
name: klong-image
description: Launch Klong Studio (小恐龙工作台), deploy it via Docker/1Panel, browse curated prompt libraries, or generate and edit images (GPT Image 2/2.5/2.6 with GIF/SVG/Mask, Seedream 5.5, Grok Imagine 2.0, Nano Banana, Gemini) and videos (all 11 models including Seedance 2.5/2.0, Grok Imagine Video 1.5, Wan 3.0, MAGI-2, MiniMax H3, Muse Video) through the Klong API.
---

# 小恐龙工作台 & 多模态创作 Skill (Klong Studio)

仓库地址：<https://github.com/yukkcat/klong-studio>  
在线工作台：<https://studio.klong.lat>  
接口文档：<https://docs.klong.lat>  
模型参数速查：[references/models.md](references/models.md)

> **安全准则**：严禁将真实 API Key 写入提示词正文、源码或 Git 提交记录。命令行脚本（`generate.py`、`generate_video.py`）与本地工作台（`prompt_studio.py`）自动共享 `~/.klong-image/settings.json` 中的已配置密钥与默认输出目录，也支持通过环境变量 `KLONG_API_KEY` 与 `KLONG_BASE_URL` 注入。

---

## 1. 启动本地工作台或服务器一键部署

- **当用户要求打开本地小恐龙工作台时**：
  先检查 `http://127.0.0.1:8765` 是否已在运行；若未运行，直接后台拉起：
  ```bash
  python3 <skill-dir>/scripts/prompt_studio.py
  ```
  支持 `--port <端口>` 自定义端口、`--output-dir <目录>` 指定共享作品目录、`--no-browser` 无头启动。本地模式原生支持自动发现并连接本机 **Codex**、**Claude Code / Claude Desktop** 与 **Google Antigravity (`agy`)**。

- **当用户要求在 Linux 服务器 / 1Panel 上部署或更新 Klong Studio 时**：
  优先使用仓库内置的一键脚本（详见仓库根目录 `docs/deploy.md`）：
  ```bash
  curl -fsSL https://raw.githubusercontent.com/yukkcat/klong-studio/main/deploy/install.sh \
    | bash -s -- install --mode docker --install-dir /opt/klong-studio --port 8765 --bind 127.0.0.1 --non-interactive
  ```
  配置 OpenResty / Nginx 反向代理时，务必设置 `proxy_read_timeout 600s;` 与 `proxy_send_timeout 600s;`。

---

## 2. 图像生成与编辑 (`scripts/generate.py`)

支持全系模型与协议自动路由（OpenAI Images `/v1/images/generations`、`/v1/images/edits` 与香蕉分组 Gemini `/v1beta/models/{model}:generateContent`）：
- **GPT Image 2 / 2.5 / 2.6**（`gpt-image-2.6` 支持 `--output-format gif` + `--frame-count` + `--frame-duration-ms` + `--gif-only`、`--output-format svg`，以及 `--mask` 蒙版局部重绘；`-exact` 后缀支持严格像素缩放）
- **Seedream 系列**（`seedream-5.5`、`seedream-5.5-b`、`seedream-5.0-pro`，支持 1K/2K/4K 与中英文排版）
- **Grok Imagine 2.0**（`grok-imagine-image-2.0`，支持最多 14 张参考图融合）
- **Nano Banana / Gemini 系列**（`nano-banana-pro`、`nano-banana2`、`gemini-3.1-flash-image-preview`、`gemini-3-pro-image-preview`）

```bash
# 查看当前密钥可用模型（自动区分图像 / 视频 / 对话分组）
python3 <skill-dir>/scripts/generate.py --list-models

# 文生图 / 多张出图
python3 <skill-dir>/scripts/generate.py \
  --model gpt-image-2.6 \
  --prompt "极简立体小恐龙图标，柔和棚拍布光" \
  --size 1024x1024 \
  --count 2 \
  --concurrency 1

# 参考图编辑与局部蒙版重绘
python3 <skill-dir>/scripts/generate.py \
  --model gpt-image-2.6 \
  --input-image source.png \
  --mask mask.png \
  --prompt "将画面背景替换为清晨雪山"
```

---

## 3. 视频生成、编辑与首尾帧控制 (`scripts/generate_video.py`)

通过统一异步接口（`POST /v1/videos` -> 轮询 `/v1/videos/{id}` -> 下载 `/v1/videos/{id}/content`）支持全站 **11 款视频模型**：
- `seedance2.5` / `seedance2.5-flash` / `seedance2.5-flash-fixed` / `seedance2.0` / `seedance2.0-fast` / `seedance2.0-mini`（支持 `--task-mode generate|edit|extend`；`seedance2.0` 与 `seedance2.5-flash-fixed` 支持 `--last-frame`）
- `grok-imagine-video-1.5`（1-15s，支持最多 14 张 `--reference-image`、首尾帧 `--last-frame`，仅传单张首帧时提示词可省略）
- `wan-3.0`（2-30s，480p/720p/1080p）
- `magi2`（4-30s，1080p 按次计费）
- `minimax-h3`（3-15s，480p/768p/1088p/1440p，支持 `--style 1|2|3|4` 文戏/武戏风格）
- `muse-video`（720p/1080p 轻量视频）

```bash
python3 <skill-dir>/scripts/generate_video.py \
  --model seedance2.5 \
  --prompt "雨夜霓虹街道，穿风衣的主角走过积水倒影，电影感缓慢推镜" \
  --seconds 5 \
  --resolution 720p \
  --aspect-ratio 16:9
```

脚本会在 `stderr` 实时汇报排队与渲染进度，完成后在 `stdout` 输出结构化任务 JSON 并将 `.mp4` 归档至共享作品目录。
