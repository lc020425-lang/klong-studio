<p align="center">
  <img src="skills/klong-image/web/public/logo.png" width="96" alt="Klong Studio Logo" />
</p>

<h1 align="center">小恐龙工作台 (Klong Studio)</h1>

<p align="center">面向创作者与开发者的开源 AI 多智能体 + 全系图像生成 + 全系视频生成 + 提示词库一体化工作台 &amp; Agent Skills。</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v1.0.1-111827" alt="Version v1.0.1" />
  <img src="https://img.shields.io/badge/Vue-3.5-42b883?logo=vuedotjs&logoColor=white" alt="Vue 3.5" />
  <img src="https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white" alt="Python 3.10+" />
  <img src="https://img.shields.io/badge/Docker-Multi--Arch-2496ED?logo=docker&logoColor=white" alt="Docker Ready" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-10b981" alt="MIT License" /></a>
</p>

<p align="center">
  <a href="https://studio.klong.lat">在线工作台 (studio.klong.lat)</a>
  &nbsp;|&nbsp; <a href="./docs/deploy.md">AI 一键部署与更新指南</a>
  &nbsp;|&nbsp; <a href="https://docs.klong.lat">接口文档 (docs.klong.lat)</a>
  &nbsp;|&nbsp; <a href="https://api.klong.lat/keys">获取 API 密钥</a>
</p>

---

## 核心能力

|       | 领域           | 能力说明                                                                                                                               |
| :---: | :------------- | :------------------------------------------------------------------------------------------------------------------------------------- |
|  🤖   | 多智能体工作台 | 内置联网「小恐龙 Agent」，本地模式自动发现并桥接本机 **Codex**、**Claude Code / Claude Desktop**、**Google Antigravity**，同步模型与思考档位 |
|  🎨   | 全系生图与精修 | 完整支持 **GPT Image 2 / 2.5 / 2.6**（含 **GIF 多帧动图**、**SVG 矢量图**、**Mask 局部蒙版**、`-exact` 精确像素）、**Seedream 5.5**、**Grok Imagine 2.0**、**Nano Banana** 与 **Gemini** |
|  🎬   | 11 款视频模型  | 一套标准异步任务流通调 **Seedance 2.5 / 2.0 全系**（生成/编辑/延长/首尾帧）、**Grok Video 1.5**（1-15s + 14 图参考 + 首尾帧）、**Wan 3.0**、**MAGI-2**、**MiniMax H3**、**Muse Video** |
|  📚   | 精选提示词画廊 | 内置 1,700+ 多来源高质量提示词卡片，支持关键词检索、分类筛选、参考图预览以及一键带入生图台或 Agent 对话创作                             |
|  🔒   | 双栖零串号架构 | **Docker / 云端托管**下访客密钥采用不可导出 Web Crypto 密钥加密隔离于各自浏览器 IndexedDB；**本机 Python 模式**解锁本地 CLI 桥接与共享图库 |
|  ⚡   | 一键部署与热更 | 提供交互式命令行菜单脚本（一键安装 / 一键无缝升级），本机桌面模式自带 GitHub 版本检测与无损一键热更新                                  |

---

## 界面展示

<table width="100%">
  <tr>
    <td width="50%" align="center">
      <img src="docs/img/studio-agent.png" alt="多引擎 Agent 对话工作台" />
      <br /><sub><strong>多引擎 Agent 台</strong> — 内置联网检索 + 无缝切换 Codex / Claude Code / Antigravity 模型与思考档位</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/img/studio-image.png" alt="全系图像创作工作台" />
      <br /><sub><strong>图像创作台</strong> — 12 种画幅比例、1K/2K/4K 档位、GIF/SVG/蒙版重绘与渐进式多图舞台</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/img/studio-video.png" alt="全系视频生成工作台" />
      <br /><sub><strong>视频放映台</strong> — 通调 Seedance 2.5 / Grok 1.5 / Wan 3.0 等 11 款模型，支持多参考图与首尾帧控制</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/img/studio-prompts.png" alt="精选提示词画廊" />
      <br /><sub><strong>提示词画廊</strong> — 多来源精选创意模板瀑布流，支持搜索筛选与一键做同款</sub>
    </td>
  </tr>
</table>

---

## 快速部署与一键更新

宿主机只需 `curl` 与 `Docker`（本机联动 CLI 模式只需 `git` 与 `Python 3.10+`，无需安装 Node.js 或任何第三方依赖）。

### 方式一：交互式一键部署 / 一键更新（推荐）

在服务器或本地终端运行以下同一条命令，即可打开中文数字选择菜单（支持选择 **Docker 容器部署**、**本机 Python 部署** 或 **一键无缝更新**）：

```bash
curl -fsSL https://raw.githubusercontent.com/yukkcat/klong-studio/main/deploy/install.sh | bash
```

无交互极速安装（适合脚本或交给 AI 执行）：

```bash
# 服务器 / 1Panel Docker 部署（默认监听 127.0.0.1:8765 供反代使用）
curl -fsSL https://raw.githubusercontent.com/yukkcat/klong-studio/main/deploy/install.sh \
  | bash -s -- install --mode docker --install-dir /opt/klong-studio --port 8765 --bind 127.0.0.1 --non-interactive

# 日后一键无缝升级至最新镜像（保留所有配置）
curl -fsSL https://raw.githubusercontent.com/yukkcat/klong-studio/main/deploy/install.sh \
  | bash -s -- update --install-dir /opt/klong-studio --non-interactive
```

### 方式二：复制一段话交给 AI 自动部署

直接把下面这段指令复制发给你的 **Claude Code / Codex / Antigravity / Cursor / 1Panel 助手**：

```text
请参考 https://raw.githubusercontent.com/yukkcat/klong-studio/main/docs/deploy.md 帮我一键部署「小恐龙工作台 (Klong Studio)」，不要影响现有服务；若配置 OpenResty / Nginx 反向代理请将 proxy_read_timeout 与 proxy_send_timeout 设为 600s。
```

> 完整 1Panel 编排截图级步骤、反向代理防超时配置与多端指南请查看：[docs/deploy.md](./docs/deploy.md)。

### 方式三：手动 Docker Compose（免克隆源码，单文件即起）

在任意目录新建 `docker-compose.yml` 并执行 `docker compose up -d`：

```yaml
services:
  klong-studio:
    image: ghcr.io/yukkcat/klong-studio:latest
    container_name: klong-studio
    ports:
      - "127.0.0.1:8765:80"
    restart: unless-stopped
```

| 入口                 | 默认地址 / 说明                                                                 |
| :------------------- | :------------------------------------------------------------------------------ |
| 在线演示台           | <https://studio.klong.lat>                                                      |
| 本地 / 容器默认入口  | `http://127.0.0.1:8765`                                                         |
| 反向代理超时建议     | OpenResty / Nginx 请设置 `proxy_read_timeout 600s; proxy_send_timeout 600s;`    |

---

## 作为 Agent Skill 挂载给 AI 助手

仓库内置 `skills/klong-image`，可直接挂载给 **Codex**、**Claude Code** 或 **Antigravity**，让 AI 在日常编程与创作对话中直接生图、修图与生成视频。

直接发给 AI 一句话即可自动安装：

```text
请从 https://github.com/yukkcat/klong-studio/tree/main/skills/klong-image 安装 klong-image Skill。
```

或在本机启动桌面工作台后，点击顶部导航栏的 **「AI 配置」**，一键复制专属自动配置文案粘贴给对应智能体即可。不熟悉 CC Switch 配置可参考：[Codex + CC Switch 接入教程](docs/codex-cc-switch.md)。

---

## 命令行直调示例

```bash
# 查看当前密钥已开放的图像 / 视频 / 对话模型
python3 skills/klong-image/scripts/generate.py --list-models

# GPT Image 2.6 文生图 / GIF 动图 / Mask 蒙版编辑
python3 skills/klong-image/scripts/generate.py \
  --model gpt-image-2.6 \
  --prompt "夏日溪边戴草帽的小橘猫钓鱼，治愈系插画" \
  --size 1024x1024 \
  --count 2

# 统一视频异步接口（Seedance 2.5 / Grok 1.5 / Wan 3.0 / MAGI-2 / MiniMax H3 / Muse）
python3 skills/klong-image/scripts/generate_video.py \
  --model grok-imagine-video-1.5 \
  --prompt "海面金色日出，海鸥掠过波光浪花，镜头缓慢推进" \
  --seconds 6 \
  --resolution 720p \
  --aspect-ratio 16:9
```

---

## 相关链接与开源协议

- 在线工作台：<https://studio.klong.lat>
- 部署与升级文档：[docs/deploy.md](docs/deploy.md)
- 模型价格目录：<https://api.klong.lat/pricing>
- 官方接口文档：<https://docs.klong.lat>
- 安全反馈说明：[SECURITY.md](SECURITY.md)
- 开源协议：[MIT License](LICENSE)
