# 水星引力（233002.xyz）· 维护指南

本文件是仓库唯一的 Agent / 维护者入口。历史上有过 `AGENT.md`，内容已合并到这里并删除，避免两份说明互相打架。

## 0. 文档索引

| 用途 | 文件 |
|---|---|
| 本文件：项目概览、服务、配置、构建、部署、写作规范 | `AGENTS.md` |
| 自定义改动都在哪、升级时哪些不能丢 | `docs/CUSTOMIZATIONS.md` |
| Butterfly 主题升级 SOP / 三方合并底座 | `docs/THEME_UPGRADE.md` |
| 写稿速查（标签、格式、坑） | `docs/WRITING.md` |

> 配置只有一个真相源：`themes/butterfly/_config.yml`。根目录已不再保留 `_config.butterfly.yml`，所有 inject 与覆盖项都并入了主题内配置。

---

## 1. 项目概览

- **站点**：Hexo **8.1.2** + Butterfly **5.7.3**，静态产物 `public/`，push 到 GitHub 后 Cloudflare Pages 自动构建。
- **分支**：`main`；`origin` 的 fetch/push 均为 SSH：`git@github.com:Shi-xiaotong/my-blog.git`。
- **主题**：以仓库内 `themes/butterfly/` 为准。npm 包 `hexo-theme-butterfly` 只用于锁文件/依赖升级提示，不参与实际渲染。
- **Node**：本机默认 shell 里 `node` 常不在 PATH，不要照抄历史路径，先探测：
  ```bash
  for c in node nodejs; do command -v "$c" && "$c" -v; done
  ```
- **内容**：技术文章、动漫图文（纯文字，无播放器）、工具页、小游戏、生活/科学/推荐类手写文章。

### 服务总览

| 用途 | 服务 | 状态 |
|---|---|---|
| 博客静态站 | Hexo → Cloudflare Pages（`www` / 根域） | 在用 |
| 认证 API | Cloudflare Workers `my-blog-auth`（`auth.233002.xyz`） | 在用 |
| 用户库 | Cloudflare D1 `my-blog-auth` | 在用 |
| 图片 | Cloudflare R2 `myblog`（`img.233002.xyz`） | 在用 |
| AI / 位置 | Workers `ai-proxy` / `ip-api` | 在用 |
| 直播 / 播放 | `hls` / `ffzy` / `player` 代理与播放器 | 在用，勿删 |
| 邮件 / 评论 / 统计 / 影视播放 | Resend、CWD、site-stats、anime 播放器 | 已移除 |

---

## 2. 服务、认证与 DNS

### 认证 Worker

- 源码：`workers/src/index.js`；配置：`workers/wrangler.toml`；表结构：`workers/schema.sql`。
- `wrangler.toml`：`name = "my-blog-auth"`，`main = "src/index.js"`，D1 绑定 `DB` → `my-blog-auth`。
- 自定义域：`auth.233002.xyz` 是 **CNAME → `my-blog-auth.233002.workers.dev`**（已代理），不靠 wrangler 的 `routes/domains`。
- Secrets：`GITHUB_CLIENT_ID/SECRET`、`GOOGLE_CLIENT_ID/SECRET`；OAuth 回调必须是：
  - `https://auth.233002.xyz/api/auth/github/callback`
  - `https://auth.233002.xyz/api/auth/google/callback`

**端点**

- `POST /api/auth/login`（邮箱+密码）
- `PUT /api/auth/password`（登录态设置/修改密码）
- `GET /api/auth/me`、`POST /api/auth/logout`、`GET /api/auth/profile`、`POST /api/auth/unlink`、`DELETE /api/auth/account`
- `GET /api/auth/github` + `/api/auth/github/callback`
- `GET /api/auth/google` + `/api/auth/google/callback`
- `GET /api/admin/users`（需 `X-Admin-Secret`）

**账号模型**：统一存 `anime_users`，邮箱唯一；纯 OAuth 用户 `password_hash` 可为空，登录后可在个人中心设置密码。`api_attempts` 对 login 失败 5 次锁 15 分钟。邮件验证码/找回密码已下线，相关表和 secrets 不再需要。

### DNS（Cloudflare，`233002.xyz`）

| 名称 | 类型 | 指向 | 用途 |
|---|---|---|---|
| `@` | CNAME（扁平化） | `my-blog-3fj.pages.dev` | 博客根域 |
| `www` | CNAME | `my-blog-3fj.pages.dev` | 博客站 |
| `ai` | CNAME | `ai-proxy.233002.workers.dev` | AI 工具后端 |
| `auth` | CNAME | `my-blog-auth.233002.workers.dev` | 认证 API |
| `hls` | CNAME | `hls-proxy.…workers.dev` | 直播源代理 |
| `img` | R2 | bucket `myblog` | 图片 |
| `ffzy` | Worker | `ffzy-proxy` | 聚合站代理，在用 |
| `location` | Worker | `ip-api` | 天气组件位置 API |
| `player` | CNAME | `anime-player.233002.workers.dev` | 播放器 |
| `@` | TXT | `google-site-verification=JTqEC0k1y3zppBng3GYG0E4ZYimlunEGQpJ8-Xpcw04` | Google 站点验证 |

百度站长验证通过主题 inject 的 `<meta name="baidu-site-verification" ...>` 提供。旧邮件 DNS（Resend/SPF/DKIM/DMARC/MX）与 CWD 相关记录均已清理或待控制台手动删除，不要恢复。

---

## 3. Git、Node 与构建

### Git 约定

- `origin` 已经是 SSH，**不要再切回 HTTPS**（历史上 HTTPS 常被代理干扰）。
- 一个逻辑改动一个提交，消息用 `type: description`。
- 默认**不主动 push**；除非用户明确要求或紧急修复。
- 主题升级基线是孤立分支 `theme-base/5.5.4` 与 `theme-base/5.7.3`，推送方式见 `docs/THEME_UPGRADE.md`。

### 构建

```bash
npm run build      # hexo generate && node _scripts/post-build.js
npm run clean      # hexo clean（改 Stylus 后必做，避免缓存不生效）
npm run server     # 本地预览
```

`_scripts/post-build.js` 负责：CSS/JS 打包成 `public/assets/bundle.HASH.css|js` 并去重、生成 `_headers`、图片 WebP 优化、清理 `search.xml`、给工具页补 description。注意 `site-auth.js/user-center.js` 等会被替换成 bundle 路径，grep 独立文件名会误判“没加载”。

本机有 `cwebp` 时会额外生成 WebP；Cloudflare Pages 没有该工具时会静默跳过，线上用原图，不影响构建。

`_scripts/clean-search.js` 由 post-build 调用；`scripts/r2-upload.js` 是手动传图工具。一次性脚本和已停用的自动出稿流水线已删除。

---

## 4. 自定义内容在哪里

Hexo 的限制决定了不可能把所有定制物理挪到一个目录：页面模板必须在主题的 `layout/`，Stylus 编译链必须在主题的 `source/`。所以采取的是**“文件各归其位 + 文档集中索引”**：

- **主题内必留**：渐变封面 `indexPostUI.pug`、导航 `nav.pug`、页头 `header/index.pug`、新增页面 Pug（bookmarks/calendar/weather/links）、widget Pug、`_layout/*.styl`、`_page/*.styl`。
- **站点 `source/`**：全站 CSS（`tokens/ui/theme-skin/butterfly-adapter/custom`）、认证/日历/天气/书签/数独 JS、Font Awesome 与自托管 libs、live2d 资源、tools/games/emotion 页面。
- **配置**：所有生效配置与 inject 均在 `themes/butterfly/_config.yml`；根 `_config.yml` 只放 Hexo 自身设置。
- **服务端**：`workers/`；**构建脚本**：`_scripts/`；**手动工具**：`scripts/r2-upload.js`。

改颜色只动 `source/css/tokens.css` 的 `--primary`，主题编译色已在 `_config.yml` 的 `theme_color` 同步为 `#3A6EA5`。完整清单见 `docs/CUSTOMIZATIONS.md`；升级主题时按 `docs/THEME_UPGRADE.md` 走三方合并。

---

## 5. 部署与图片

### Cloudflare Pages

- push 到 `main` 自动构建，构建命令 `npm run build`，输出 `public/`。
- `npm run deploy` 只是本地构建，不是上线命令。
- Worker 独立：`cd workers && npx wrangler deploy`，与 Pages 构建无关。

### R2 图片（图片不进 git）

Bucket `myblog`，对外 `https://img.233002.xyz`，文章图对象键 `blog/<文件名>.webp`（扁平），其他资源 `assets/<文件名>.webp`。

1. 原图放仓库外，按“文章前缀+序号”改名，如 `jinan-daming-lake-1.jpg`。
2. 先 `source .env`（凭证字段见 `.env.example`），再执行：
   ```bash
   node scripts/r2-upload.js ~/Pictures/jinan/jinan-daming-lake-1.jpg
   node scripts/r2-upload.js --dir ~/Pictures/jinan
   node scripts/r2-upload.js --prefix assets 头像.webp
   node scripts/r2-upload.js --q 75 大图.png
   ```
3. 正文直接写绝对 URL：`![说明](https://img.233002.xyz/blog/jinan-daming-lake-1.webp)`。
4. `curl -I` 确认 200。转换优先级 `cwebp` → ImageMagick → sharp；临时文件只落 `/tmp`。

旧的 `hexo-cloudflare-r2-media` 插件配置仍保留在根 `_config.yml` 兼容存量，但**不作为默认上传方式**。

---

## 6. 写作规范

无论哪个 agent 写什么文章，先读这一节和 `docs/WRITING.md`。

**禁用词**（不得出现）：`聚焦于、旨在、折射出、上述动态、与此同时、值得关注的是、引发了广泛讨论、综上所述、值得一提的是、不可忽视的是、标志着、进一步加剧了、后续进展值得持续跟踪`。

**本站专属风格「水星手记体」**（任何 agent 写稿前必读 `docs/WRITING.md` 该节，并对照两份基准样本）：

一句话人格：**写给同行，不写给课堂。说完就停。** 只交代前提、机制、边界和代价，不铺路、不代读者总结、不证明自己逻辑通顺。硬规则摘要：

1. `##` 标题写名词，不写「怎么把 X 摊开」这类教学动作。
2. 删掉讲解层：禁止「这一句把……定下来了」「这就是……的原因」「这也解释了为什么……」等指向文章自身的元话语与段末判词。
3. 不挂教学路牌（「先要纠正一个直觉」「换句话说」「到这儿」「拆开看就明白」），靠内容顺序衔接。
4. 比喻最多点一两次，不搭全篇骨架；「不是 A，而是 B」全文 ≤ 2 处；不按「机制→前提→收益→代价→天花板」同序填格。
5. 第一人称只用于带理由的取舍和坦白，不堆「说实话 / 好家伙」等口语叹词；结尾停在事实上，不写清单式总结或升华。
6. 真实 compose 原文、服务名、路径、库名、业务字段名、日志原文不上页面；通用命令、参数、版本号、通用数字可以写。

**四要素**：

1. 讲清「为什么这样」和「代价在哪」，不是只列「怎么做」。
2. 短句为主，判断要有证据（机制、参数、命令、执行计划）支撑。
3. `>` 引用块全文 0–1 句，只放技术判断，不写抒情金句或对仗句。
4. 诚实写边界与失效条件，不把单一方案包装成万能最佳实践。

**格式硬规则**：

- 标题单 `#`，话题 `##`；`<!-- more -->` 放导语之后、第一节之前。
- 正文不要出现独占一行的 `---`（frontmatter 除外；Butterfly 会把它渲染成剪刀虚线）。
- `description` 从正文提炼，不能混入自检/格式指令。
- 正文不要出现任何 AI 思考痕迹（如 `*Topic N:*`、`Self-Correction` 之类）。
- Font Awesome 用 `all.min.css`，不要用已删除的子集版。
- 配图用 R2 绝对 URL，图不进 git；优先真实截图。

**基准样本**：`source/_posts/tech/mysql-pagination-index-performance.md`、`source/_posts/tech/docker-137-memory-and-disk.md`（按「水星手记体」删改定稿）。写“折腾/重构/做减法”类文章另可参考 `source/_posts/tech/blog-subtraction-journey.md` 的口语节奏，但不要照搬其日记式结构。

---

## 7. 文件结构速查

```text
my-blog/
├── AGENTS.md                 # 本文件，唯一入口
├── docs/
│   ├── CUSTOMIZATIONS.md     # 自定义改动索引
│   ├── THEME_UPGRADE.md      # 主题升级 SOP
│   └── WRITING.md            # 写稿速查
├── _config.yml               # Hexo 自身配置
├── _scripts/
│   ├── post-build.js         # 构建后处理
│   ├── clean-search.js       # 搜索索引清理（post-build 调用）
│   └── theme-upgrade.sh      # 主题三方合并升级脚本
├── scripts/r2-upload.js      # 手动压缩转 WebP 并上传 R2
├── source/
│   ├── _posts/               # 文章（anime 为纯文字）
│   ├── css/ js/              # 站点级定制样式与脚本
│   ├── tools/ games/         # 独立 HTML 页面
│   ├── emotion/ live2d/      # 表情与看板娘资源
│   └── about/ bookmarks/ calendar/ weather/ links/ user/
├── themes/butterfly/         # 本地主题（唯一生效配置在 _config.yml）
├── workers/                  # 认证 Worker + D1 schema
└── scaffolds/                # hexo new 模板
```

---

## 8. 常用命令与排错

```bash
# Worker（先确认 node 在 PATH）
cd workers
npx wrangler secret list --name my-blog-auth
npx wrangler tail --name my-blog-auth
npx wrangler deploy

# 未推送提交
git --no-pager log --oneline origin/main..HEAD

# 博客
npm run clean && npm run build
```

- **CF 构建“成功但站点没变”**：查 Cloudflare Pages 构建日志；Pages 只在 push 后构建，本地 build 不会上线。
- **样式改了不生效**：先 `npm run clean` 再 build，Stylus 有缓存。
- **HTTPS 被墙**：origin 已是 SSH；若临时换回过，记得改回 SSH。
- **Windows CRLF 警告**：无害；主题升级脚本会归一化换行。
- **图片 404**：核对 R2 对象键与文章 URL 是否完全一致（含 `blog/` 前缀），用 `curl -I` 查。
- **主题升级**：按 `docs/THEME_UPGRADE.md` 先 dry-run 再 apply，出问题用 `pre-theme-<版本>` tag 回退。
