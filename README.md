# 小恐龙工作台 (Klong Studio)

[![Version](https://img.shields.io/badge/version-v1.0.0-10b981)](https://github.com/yukkcat/klong-studio/releases)
[![Online Studio](https://img.shields.io/badge/Online-studio.klong.lat-3b82f6)](https://studio.klong.lat)
[![Docs](https://img.shields.io/badge/API_Docs-docs.klong.lat-6366f1)](https://docs.klong.lat)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate.svg)](LICENSE)

面向创作者与开发者的开源 **AI 多智能体 + 图像生成 + 视频生成 + 提示词库** 一体化工作台及 Agent Skills 套件。

- **在线工作台**：<https://studio.klong.lat>
- **API 控制台**：<https://api.klong.lat>
- **接口文档**：<https://docs.klong.lat>

---

## 核心特性

- **多引擎 Agent 对话与创作联动**
  - **小恐龙 Agent（内置联网）**：原生支持实时联网搜索、网页正文提取、精选提示词检索，并在对话中直接发起生图与视频任务（支持审批确认或自动执行、流式深度思考展开）。
  - **本机三大智能体无缝连接（桌面/本地模式）**：自动发现并桥接本机 **OpenAI Codex**、**Claude Code / Claude Desktop**、**Google Antigravity (`agy`)**，同步各端模型目录与思考档位（`low / medium / high / xhigh / max / ultra`），支持顶部「AI 配置」一键复制提示词交给 AI 自动挂载。
- **全系图像生成与编辑**
  - 完整对齐 OpenAI Images（`/v1/images/generations`、`/v1/images/edits`）与 Gemini 原生协议（`/v1beta/models/{model}:generateContent`）。
  - 支持 **GPT Image 2 / 2.5 / 2.6**（含 **GIF 动图**帧数/帧间隔控制、**SVG 矢量图**、局部 **Mask 蒙版重绘**、精确像素 `-exact`）、**即梦 Seedream 5.5 / 5.0 Pro**、**Grok Imagine 2.0**、**Nano Banana** 与 **Gemini 3.1 Flash / 3 Pro Image**。
  - 支持最多 16 张参考图混排、1-100 张批量并发生成与原图尺寸解析。
- **全系 11 款视频模型统一工作台**
  - 一套异步任务流（`POST /v1/videos` -> 状态轮询 -> 视频归档）通调 **Seedance 2.5 / 2.0 全系**（支持文生视频、多参考图、首尾帧控制、`edit` 编辑与 `extend` 延长）、**Grok Imagine Video 1.5**、**Wan 3.0**、**MAGI-2**、**MiniMax H3** 与 **Muse Video**。
- **精选提示词库与作品归档**
  - 内置多来源可视化提示词画廊（一键带入 Agent 或生图台），支持作品按类型筛选、搜索、批量打包 ZIP 下载与本地目录同步。
- **双栖安全架构（云端零串号 / 本地全能力）**
  - **纯静态 / Docker / Vercel 模式**：所有 API Key 均采用浏览器原生不可导出 Web Crypto 密钥加密存储于访客本地 IndexedDB，多人共用同一实例完全隔离。
  - **本机 Python 模式**：解锁本机 CLI 智能体桥接、本地磁盘共享作品夹以及一键无损热更新。

---

## 快速开始

### 方式一：本地完整模式（推荐，支持连接本机 Codex / Claude / Antigravity）

环境要求：**Python 3.10+**（无需手动安装第三方 Python 依赖或运行 `npm`）。

```bash
git clone https://github.com/yukkcat/klong-studio.git
cd klong-studio
python3 skills/klong-image/scripts/prompt_studio.py
```

启动后自动打开 `http://127.0.0.1:8765`：
1. 点击右上角 **密钥** 按钮，填入在 [api.klong.lat/keys](https://api.klong.lat/keys) 创建的令牌，点击 **测试并保存** 即可自动按分组识别对话、图片与视频模型。
2. 如需联动本机智能体，点击顶部 **AI 配置**，一键复制配置指令粘贴给你的 Codex / Claude / Antigravity 即可自动挂载 Skill。

### 方式二：Docker 容器自部署（支持服务器 / NAS 多人隔离使用）

使用 GitHub Container Registry 官方多架构镜像（`linux/amd64` 与 `linux/arm64`）：

```bash
docker run -d \
  --name klong-studio \
  -p 8765:80 \
  --restart unless-stopped \
  ghcr.io/yukkcat/klong-studio:latest
```

或使用仓库内置的 `docker-compose.yml` 自行构建启动：

```bash
docker compose up -d --build
```

访问 `http://localhost:8765` 即可使用（可配合 Nginx / Caddy / Cloudflare Tunnel 绑定自定义域名对外服务）。

### 方式三：一键部署到 Vercel / Cloudflare Pages

仓库根目录已内置 `vercel.json`：
- **Vercel**：导入 `yukkcat/klong-studio` 仓库直接点击 Deploy 即可，无需配置任何服务端环境变量。
- **Cloudflare Pages**：构建命令填 `npm --prefix skills/klong-image/web ci && npm --prefix skills/klong-image/web run build`，输出目录填 `skills/klong-image/assets/prompt-studio`。

---

## 作为 Agent Skill 安装使用

你可以将仓库内的 `skills/klong-image` 挂载给 **Codex**、**Claude Code** 或 **Antigravity**，让 AI 在任何工程对话中直接调用小恐龙 API 生图与生视频。

直接把下面这句话发给你的 AI 助手即可自动安装：

```text
请从 https://github.com/yukkcat/klong-studio/tree/main/skills/klong-image 安装 klong-image Skill。
```

或使用命令行手动软链 / 安装：

```bash
# Codex
python3 ~/.codex/skills/.system/skill-installer/scripts/install-skill-from-github.py \
  --repo yukkcat/klong-studio \
  --path skills/klong-image

# Claude Code / Antigravity（克隆仓库后软链）
mkdir -p ~/.claude/skills ~/.gemini/antigravity/skills
ln -sfn "$(pwd)/skills/klong-image" ~/.claude/skills/klong-image
ln -sfn "$(pwd)/skills/klong-image" ~/.gemini/antigravity/skills/klong-image
```

> 不熟悉 Codex 与 CC Switch 配置？可参考图文教程：[使用 CC Switch 配置接入小恐龙 API](docs/codex-cc-switch.md)。

---

## 命令行直调参考

安装或克隆仓库后，也可直接在终端或自动化脚本中调用内置生成引擎：

```bash
# 1. 查询当前密钥可用模型与自动识别分组
python3 skills/klong-image/scripts/generate.py --list-models

# 2. 批量并发文生图 / GIF / SVG
python3 skills/klong-image/scripts/generate.py \
  --model gpt-image-2.6 \
  --prompt "极简立体小恐龙图标，柔和工作室布光" \
  --size 1024x1024 \
  --count 4 \
  --concurrency 2

# 3. 多参考图编辑与蒙版局部重绘
python3 skills/klong-image/scripts/generate.py \
  --model gpt-image-2.6 \
  --input-image source.png \
  --mask mask.png \
  --prompt "将背景替换为清晨雪山"

# 4. 异步视频生成（Seedance 2.5 / Grok / Wan 3.0 / MAGI-2 / MiniMax H3 / Muse）
python3 skills/klong-image/scripts/generate_video.py \
  --model seedance2.5 \
  --prompt "雨夜霓虹街道，电影感缓慢推镜" \
  --seconds 5 \
  --resolution 720p \
  --aspect-ratio 16:9
```

---

## 二次开发

前端源码位于 `skills/klong-image/web`（Vue 3 + TypeScript + Vite），构建产物输出至 `skills/klong-image/assets/prompt-studio`：

```bash
cd skills/klong-image/web
npm install
npm run typecheck
npm run build
```

---

## 相关链接与协议

- 在线工作台：<https://studio.klong.lat>
- 模型定价总览：<https://api.klong.lat/pricing>
- 官方接口文档：<https://docs.klong.lat>
- 安全问题反馈：[SECURITY.md](SECURITY.md)
- 开源协议：[MIT License](LICENSE)
