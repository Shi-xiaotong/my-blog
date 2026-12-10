# AGENT.md — 水星引力m 博客（233002.xyz）配置与服务速查

本仓库是一个 **全免费路线** 的博客 + 自建认证系统。本文档汇总服务、各处配置、DNS 解析记录，供 agent / 维护者快速定位。

---

## 一、服务总览

| 用途 | 服务 | 方案 | 状态 |
|---|---|---|---|
| 认证 API | **Cloudflare Workers** `my-blog-auth` | 免费 | ✅ 已部署 |
| 用户库 | **Cloudflare D1** | 免费 | ✅ |
| 登录方式 | **邮箱+密码** / **GitHub OAuth** / **Google OAuth** | 免费 | ✅ |
| 博客站点 | **Hexo → Cloudflare Pages** | 免费 | ✅ `www` / 根域 |
| 图片 | **Cloudflare R2**（`img.233002.xyz`） | 免费额度 | ✅ |
| 其他子域服务 | **Cloudflare Workers / Pages**（ai/location、hls/ffzy/player） | 免费 | ✅ |

> ⚠️ 邮件模块（Resend 发信 + Cloudflare Email Routing 收件 + 注册/验证码登录/找回密码）已于 2026-12-10 全部移除。登录现在只走邮箱密码 + GitHub/Google OAuth。新用户通过 OAuth 登录后在个人中心设置密码即可用邮箱密码登录。

---

## 二、认证 Worker（`auth.233002.xyz`）

- **源码 / 配置**：`workers/src/index.js`、`workers/wrangler.toml`
- **wrangler.toml 关键项**：
  - `name = "my-blog-auth"`、`main = "src/index.js"`、`compatibility_date = "2025-04-01"`、`workers_dev = true`
  - `[vars]`：`WORKER_URL = "https://auth.233002.xyz"`、`SITE_URL = "https://www.233002.xyz"`
  - `[[d1_databases]]`：`DB` → D1 `my-blog-auth`（database_id `f08bf70a-1daa-48c1-ba9a-6e13304156a5`）
- **Secrets（已设）**：`GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET`、`GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET`
- **端点**：
  - `POST /api/auth/login`（邮箱+密码）
  - `PUT  /api/auth/password`（登录态下修改/设置密码）
  - `GET  /api/auth/me`、`POST /api/auth/logout`、`GET /api/auth/profile`、`POST /api/auth/unlink`、`DELETE /api/auth/account`
  - `GET  /api/auth/github` + `/api/auth/github/callback`
  - `GET  /api/auth/google` + `/api/auth/google/callback`
  - `GET  /api/admin/users`（需 `X-Admin-Secret`）
- **自定义域接线方式**：`auth.233002.xyz` 是 **CNAME → `my-blog-auth.233002.workers.dev`**（已代理），不是 wrangler.toml 里的 `routes`/`domains`。

### 账号体系
- 用户统一存 `anime_users`，邮箱为唯一标识；`password_hash`（PBKDF2）可为空——纯 OAuth 用户没有密码。
- 新用户路径：GitHub/Google OAuth 登录自动建档 → 在个人中心「设置密码」→ 之后可用邮箱+密码登录。
- `api_attempts` 表对 `login` 做失败次数锁定（5 次锁 15 分钟）。

---

## 三、DNS 解析记录（Cloudflare，`233002.xyz`）

### 3.1 站点 / 服务相关（全部保留）
| 名称 | 类型 | 值 | 用途 |
|---|---|---|---|
| `@` | CNAME（扁平化） | `my-blog-3fj.pages.dev` | 博客站根域（已代理，与 MX/TXT 共存靠 CNAME 扁平化） |
| `www` | CNAME | `my-blog-3fj.pages.dev` | 博客站（已代理） |
| `ai` | CNAME | `ai-proxy.233002.workers.dev` | 博客上 AI 小游戏/工具 API 后端（已代理） |
| `auth` | CNAME | `my-blog-auth.233002.workers.dev` | 博客登录认证 API（已代理） |
| `hls` | CNAME | `hls-proxy.32b5283fd99d2ea2abdc19507a5cf8d3.workers.dev` | 直播源代理（已代理） |
| `img` | R2 | bucket `myblog` | 图片资源（已代理） |
| `ffzy` | Worker | `ffzy-proxy` | 聚合站代理（已代理，**在用，勿删**） |
| `location` | Worker | `ip-api` | IP/位置 API，天气组件在用（已代理） |
| `player` | CNAME | `anime-player.233002.workers.dev` | 仿 B 站播放器，video-player / guliguli-native 在用 |

### 3.2 站点验证（保留）
| 名称 | 类型 | 值 | 用途 |
|---|---|---|---|
| `@` | TXT | `google-site-verification=JTqEC0k1y3zppBng3GYG0E4ZYimlunEGQpJ8-Xpcw04` | Google Search Console 站点验证 |

### 3.3 已清理 / 待手动删除的记录
- ✅ 已删：`admin`（CWD 管理后台 Pages）、`cwd-api`（CWD API Worker）——后端服务已下线，DNS 残留记录待在控制台手动删。
- 🗑️ **待用户在 Cloudflare 控制台手动删除的邮件记录**（邮件模块已移除）：
  - `resend._domainkey`（TXT）、`rsend`（CNAME）、`send`（CNAME）——Resend 发信
  - `@` MX ×3（`route1/2/3.mx.cloudflare.net`）、`@` TXT SPF（`v=spf1 include:_spf.mx.cloudflare.net ~all`）、`cf2024-1._domainkey`（TXT）、`_dmarc`（TXT）——Cloudflare Email Routing 收件 + 反伪造；用户确认整组删掉，不再需要域名邮箱。

> 注：读取完整 DNS 列表需 `dns_records:read` 权限（本机 wrangler OAuth token 仅 `zone:read`），以上来自人工核对的控制台导出。

---

## 四、外部服务配置要点

- **GitHub OAuth App**：`GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`（secrets）；回调必须填 `https://auth.233002.xyz/api/auth/github/callback`。
- **Google OAuth App**：`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`（secrets）；回调 `https://auth.233002.xyz/api/auth/google/callback`。
- **Google Search Console**：通过根域 TXT `google-site-verification=...` 验证。

---

## 五、代码位置

| 内容 | 路径 |
|---|---|
| Worker 逻辑 | `workers/src/index.js`（邮箱密码登录 + OAuth + 资料/账号管理） |
| Worker 配置 | `workers/wrangler.toml` |
| D1 Schema | `workers/schema.sql` |
| 前端认证 UI / 请求 | `source/js/site-auth.js`、`source/js/user-center.js` |
| 静态安全响应头 | 由 `_scripts/post-build.js` 生成 `public/_headers` |
| 博客（Hexo） | 根 `_config.yml`、`_config.butterfly.yml` |

---

## 六、当前状态 & 待办

- ✅ **已移除邮件模块**（2026-12-10）：删除注册/邮箱验证码登录/找回密码全部接口与前端 UI；Worker 删除 `sendEmail` 及验证码表 `anime_password_codes` / `anime_verify_codes`；`RESEND_API_KEY` / `EMAIL_FROM` / `DEV_MODE` 等待清理的 secret；邮件 DNS 记录在控制台手动删除。
- ✅ **已移除影视播放、CWD 评论与站点统计**：`source/anime/`（播放/追番/历史页）、`tools/update-anime-source.py`、CWD 前端/主题文件及 Worker 中的代理/历史/弹幕接口均已删除；Butterfly 评论已设为 `use: []`；站点统计脚本（`site-stats.js`、各工具页 `track.js`）已移除。**动漫文章（`source/_posts/anime/` 5 篇）与「动漫」分类保留**，与影视播放功能无关。
- ✅ **CWD 线上服务已下线**（2026-12-10）：Worker `cwd-api`、Pages `cwd-admin` 已删除；D1 库 `CWD_DB` 保留（与博客登录共用），仅保留 auth 所需表。**hls / ffzy / player 聚合站未动，仍在使用**。
- ✅ **已修复的问题**：OAuth state 校验、锁定计数过期清零、随机值 CSPRNG、D1 schema 漂移、CORS 分层、静态站安全响应头。
- 📤 **部署**：博客静态站 **push 到 GitHub 后由 Cloudflare Pages 自动构建，无需手动构建/上传**。根目录 `npm run deploy` 只做本地构建，日常上线用不到。
- ⚙️ **Worker/D1 是独立服务**（认证改动若需在生产生效，按需单独处理，与 Pages 构建无关）：
  - 生产 D1 删除已废弃的验证码表：`wrangler d1 execute my-blog-auth --command "DROP TABLE IF EXISTS anime_password_codes; DROP TABLE IF EXISTS anime_verify_codes;"`
  - 删除废弃 secrets：`wrangler secret delete RESEND_API_KEY`（以及 `EMAIL_FROM`、`DEV_MODE`，若存在）
  - `cd workers && npx wrangler deploy`

---

## 七、常用命令

```bash
# Worker 相关（需先 export PATH 到 nvm node，例如：
# export PATH="/Users/shixiaotong/.nvm/versions/node/v24.15.0/bin:$PATH"）
cd workers
npx wrangler secret list --name my-blog-auth                 # 列出密钥
npx wrangler secret delete RESEND_API_KEY --name my-blog-auth # 删除废弃密钥
npx wrangler deploy                                          # 部署
npx wrangler tail --name my-blog-auth                        # 实时日志

# 生产 D1 清理验证码表
npx wrangler d1 execute my-blog-auth --command "DROP TABLE IF EXISTS anime_password_codes; DROP TABLE IF EXISTS anime_verify_codes;"

# 本地 git 状态
git --no-pager log --oneline origin/main..HEAD               # 未推送提交
```
