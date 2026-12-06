> 图绘账号版请按 [账号版部署指南](platform.md) 从本 fork 构建。下文记录上游 Klong 的部署方式。

# 小恐龙工作台 (Klong Studio) 部署与自动更新指南

本文档提供 **复制发给 AI 自动部署**、**一行命令交互式部署/更新**、**1Panel 面板编排与反代配置** 以及 **本机多智能体联动部署** 四种上手方式。

---

## 一、复制文案发给 AI 一键部署（最省心）

如果你正在使用 **Antigravity / Claude Code / Codex / Cursor / 宝塔或 1Panel 助手**，直接复制对应场景的提示词发给 AI，AI 会自动帮你完成安装、启动与反代检查。

### 1. 发给 AI：在 Linux 服务器 / 1Panel 上部署（Docker 容器版）

```text
请帮我在当前服务器上部署「小恐龙工作台 (Klong Studio)」，不要影响现有的任何容器或站点：
1. 创建目录 /opt/klong-studio（如果我指定了其他目录则以我指定的为准），拉取官方多架构镜像 ghcr.io/yukkcat/klong-studio:latest。
2. 直接执行官方无交互安装命令（若 8765 端口已被占用则自动换一个空闲端口，绑定 127.0.0.1 供反代使用）：
   curl -fsSL https://raw.githubusercontent.com/yukkcat/klong-studio/main/deploy/install.sh | bash -s -- install --mode docker --install-dir /opt/klong-studio --port 8765 --bind 127.0.0.1 --non-interactive
3. 如果服务器上有 OpenResty / Nginx / 1Panel 站点反代，请将自定义域名反向代理到 http://127.0.0.1:8765，并务必设置 proxy_read_timeout 600s; 和 proxy_send_timeout 600s; 防止高分辨率生图或长思考超过 60 秒断连。
4. 验证容器健康运行并告诉我最终访问地址与一键更新命令。
```

### 2. 发给 AI：在自己电脑（macOS / Windows / Linux）部署并联动 CLI 智能体

```text
请帮我在本机安装并启动「小恐龙工作台 (Klong Studio)」，同时挂载 Agent Skill：
1. 将 https://github.com/yukkcat/klong-studio.git 克隆到 ~/klong-studio（若已存在则 git pull 更新）。
2. 将仓库内的 skills/klong-image 软链或复制到本机 ~/.codex/skills/klong-image、~/.claude/skills/klong-image 和 ~/.gemini/antigravity/skills/klong-image。
3. 在后台启动工作台服务：python3 ~/klong-studio/skills/klong-image/scripts/prompt_studio.py --port 8765
4. 确认 http://127.0.0.1:8765/api/health 返回正常后告诉我访问链接。
```

---

## 二、一行命令交互式安装与一键更新

宿主机只需安装 `curl` 与 `Docker`（本机桌面模式只需 `git` 与 `Python 3.10+`），执行下面同一条命令即可唤起中文交互菜单：

```bash
curl -fsSL https://raw.githubusercontent.com/yukkcat/klong-studio/main/deploy/install.sh | bash
```

菜单内可通过数字直接选择：
- **`1` 一键安装部署（Docker 容器版）**：交互确认安装目录、监听端口、绑定范围与镜像地址，30 秒内完成拉取与自检。
- **`2` 一键安装启动（本机 Python 完整版）**：自动克隆代码、挂载 `Codex / Claude Code / Antigravity` 技能并后台启动。
- **`3` 一键无缝更新至最新版**：自动识别已有安装目录，拉取最新镜像重建容器或更新代码，**保留全部配置与本地数据**。

也可以在脚本或定时任务中直接调用无交互更新命令：

```bash
curl -fsSL https://raw.githubusercontent.com/yukkcat/klong-studio/main/deploy/install.sh \
  | bash -s -- update --install-dir /opt/klong-studio --non-interactive
```

---

## 三、1Panel 面板手动部署与反向代理要点

如果你习惯直接在 **1Panel 面板** 图形界面操作，只需两步：

### 第一步：创建编排（容器 -> 编排 -> 创建编排）

例如目录填 `/AI/studio`，粘贴以下 `docker-compose.yml`：

```yaml
services:
  klong-studio:
    image: ghcr.io/yukkcat/klong-studio:latest
    container_name: klong-studio
    ports:
      - "127.0.0.1:8765:80"
    restart: unless-stopped
```

> 说明：纯前端/容器模式下，每位访问者填写的 API Key 均通过浏览器不可导出 Web Crypto 密钥加密保存在其个人浏览器的 IndexedDB 中，服务端不落盘任何密钥，多人同时访问天然隔离、互不可见。

### 第二步：创建反向代理网站并调大超时（关键！）

1. 在 **1Panel -> 网站 -> 创建网站 -> 反向代理** 中：
   - 主域名填你的域名（例如 `studio.klong.lat`）
   - 代理地址填 `http://127.0.0.1:8765`
2. 创建完成后，进入该网站 **配置 -> 反向代理 -> 配置文件（或高级设置）**，将超时从默认的 `60s` 调至 **`600s`（10 分钟）**：

```nginx
proxy_connect_timeout 60s;
proxy_send_timeout 600s;
proxy_read_timeout 600s;
```

> 为什么要调成 `600s`？OpenResty / Nginx 默认 `proxy_read_timeout` 为 `60s`；当浏览器通过网关请求高分辨率 4K 生图、GIF 多帧动图或深度思考模型超过 60 秒时，保持 `600s` 可彻底避免连接被网关提前断开（如果你自己的 API 网关也由 OpenResty 反代，建议同样将该网关站点的 `proxy_read_timeout` 设为 `600s`）。

---

## 四、本机桌面模式的一键自动更新

使用本机 Python 模式启动时，工作台内置了热更新中心：
1. 每 12 小时自动静默检查 `yukkcat/klong-studio` 最新版本标签；发现新版时左上角版本号旁会亮起 **「可更新」** 徽标。
2. 点击右上角密钥胶囊进入 **设置 -> 更新 -> 一键更新**，工作台会自动下载最新发行包、校验完整性、同步更新本机 Skill 副本并自动平滑重启，不会触碰你已保存的 API Key 与本地作品库。
