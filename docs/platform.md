# 图绘账号版

## 启动

图绘账号版位于 `tuhui` 分支，`main` 用于跟踪上游。首次部署时获取图绘分支：

```sh
git clone --branch tuhui https://github.com/lc020425-lang/klong-studio.git
cd klong-studio
```

将 `.env.example` 复制为 `.env`，设置 `STUDIO_ADMIN_USERNAME` 和至少 12 个字符、最多 72 字节的 `STUDIO_ADMIN_PASSWORD`。首次启动创建管理员。后续启动复用数据卷里的账号。

```sh
docker compose up -d --build
```

在浏览器打开 `http://127.0.0.1:8765`。对外部署时，将 `STUDIO_PUBLIC_ORIGIN` 设为浏览器实际访问的 HTTPS 源（协议、域名及非默认端口），用反向代理将该域名转发到本机 8765。HTTPS 模式使用 Secure、HttpOnly 会话 Cookie。同源服务提供静态文件和平台 API。生产代理应允许 32 MB 的请求体及耗时较长的生成请求。

本机验证可使用 Node.js 24。安装依赖、构建网页后，从仓库根目录启动。默认监听本机，账号数据保存在根目录的 `.studio-data`。

```sh
npm --prefix server ci
npm --prefix skills/klong-image/web ci
npm --prefix skills/klong-image/web run build
node --env-file=.env server/index.js
```

## 配置

管理员输入 Key 拉取模型时，网页使用与 Klong「刷新模型」相同的请求。Key 留空或供应商限制跨域访问时，由服务端拉取。平台生成也由服务端执行。如果部署主机需要代理访问供应商，可在 `.env` 中设置 `STUDIO_PROVIDER_PROXY` 为该主机可访问的 HTTP(S) 代理地址，重启服务生效。此选项需要 Node.js 24.14 或更新版本；使用 Docker 时请填写容器内可达的代理地址。

1. 用管理员账号登录，打开右上角「管理后台 → 供应商管理 → 添加供应商」，填写名称、地址和供应商 Key，点击「拉取模型」。搜索或按类型筛选，勾选要开放的模型，核对图片、视频、对话分类后点击「保存供应商」。同一地址可留空密钥重新拉取。刷新列表会保留已选模型，并标注上游本次未返回的条目。
2. 在「成员管理」搜索账号，查看今日用量和最近登录，创建成员、编辑每日额度和启用状态，也可重置密码或删除普通成员。重置密码、停用和删除都会使原会话失效。删除同时清除该成员的服务端视频任务关联和用量记录。
3. 成员用账号密码登录，首次登录会生成专属随机平台凭据，服务端保存指纹并据此累计用量。模型菜单按供应商名称分组，同名模型可按来源选择。网页取得登录会话和模型清单。自定义供应商可在右上角供应商设置中添加，使用成员自己的密钥并由浏览器直连，需要供应商支持浏览器跨域访问。
4. 平台每日额度以北京时间零点为界，图片、视频和对话每次上游提交各占一次，视频查询与下载不计。上游明确拒绝请求（HTTP 4xx）会退还额度。上游超时、5xx 或已受理后失败的任务保留提交次数，避免状态不明时重复生成。用户可在「账户」查看剩余额度。

平台支持多家兼容供应商，各自保存地址、密钥和开放的模型。升级时原有供应商自动迁移为「平台提供」，可在后台改名。支持工作台已有的 OpenAI 风格图片、视频、对话接口及 Gemini 原生生图协议。供应商密钥加密保存在服务端。备份时应将 SQLite 数据和同一卷里的 `encryption.key` 一并保存。浏览器中的作品、任务、对话和自定义密钥按成员分开存储在当前浏览器配置文件中。使用公用设备时应使用各自的浏览器配置文件。

## 导入旧图绘成员

导入器接受每行一个 JSON 对象，使用原图绘 `User` 表的 `id`、`username`、`password`（bcrypt 哈希）、`isActive`、`approvalStatus`、`canUseWorkspace`、`dailyGenerationQuota`。只启用审核通过、已启用且有工作台权限的成员。账号版管理员单独初始化。原图绘的管理员绑定账号如与新管理员同名，应在导出时排除该行，或使用独立的新管理员名称。

在旧图绘的 Compose 目录中用 Bash 读取成员数据。请将导出文件保存在受限目录。

```sh
umask 077
docker compose exec -T postgres sh -c 'exec psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > members.ndjson <<'SQL'
SELECT row_to_json(m) FROM (
  SELECT id, username, password, "isActive", "approvalStatus", "canUseWorkspace", "dailyGenerationQuota"
  FROM "User"
) AS m;
SQL
```

在新项目目录运行以下命令，将路径换成实际导出文件的位置。导入器在单个事务中执行，重复导入同一旧账号会更新其密码、状态和额度，并注销其旧会话。遇到其他来源的同名账号时，整次导入会回滚。

```sh
docker compose exec -T klong-studio node server/import-users.js < /path/to/members.ndjson
```

迁移范围为成员账号和每日上限。新库从零开始累计用量，旧图绘作品和配额使用流水仍在旧系统中。可选择在北京时间零点切换，避免当天重复分配可用次数。先用一个普通成员在新站完成登录、参考图生成和退出，再切换访问域名。
