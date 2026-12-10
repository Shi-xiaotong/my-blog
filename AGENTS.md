# 水星引力 (233002.xyz) — AI Agent Development Guide

## Project Overview

Hexo 7 + Butterfly 5.5.4 blog, deployed via Cloudflare Pages (auto-deploy on push to GitHub).
Content: tech articles, anime recommendation/review posts (text only, no player), tools, games, plus hand-written life/science/recommendations posts.

**Tech stack:** Node.js 24, Python 3.11, Hexo, Stylus, Pug, Cloudflare Workers/Pages, R2.

**Repo:** `github.com/Shi-xiaotong/my-blog` (master branch)

---

## Git Workflow

### Remote
- Default: `https://github.com/Shi-xiaotong/my-blog.git`
- When HTTPS is blocked (GFW): switch to `git@github.com:Shi-xiaotong/my-blog.git` (SSH), then switch back after push
- **Always restore HTTPS after SSH push** — `git remote set-url origin https://github.com/Shi-xiaotong/my-blog.git`

### Commit Rules
- One commit per logical change (don't bundle unrelated fixes)
- Commit message format: `type: description` (e.g. `fix:`, `feat:`, `chore:`)
- **Commit before making changes** — the user workflow is: commit → make changes → preview → user approves "push" → push
- Never push without user approval unless it's an urgent fix

### Node.js

`node` 路径随机器变化，**不要照抄路径**，先确认再执行：

```
for c in node nodejs; do command -v $c && $c -v; done
```

- **Windows**: `C:\Users\Administrator\AppData\Local\nvm\v24.16.0` (nvm-windows)，切换 `nvm use 24.16.0`，PATH 前置 `PATH="/c/nvm4w/nodejs:$PATH"`
- **macOS (当前机器)**: 默认 shell 中 `node` 常不在 PATH。可用 `/Users/shixiaotong/.hermes/node/bin/node` (v22)，或 `~/.nvm/versions/node/v24.15.0/bin/node` (nvm，需先 `source ~/.zshrc`)
- Build: `npm run build` (= `hexo generate && node _scripts/post-build.js`)

---

## Build System

### `npm run build` pipeline
1. `hexo generate` — generates static HTML from markdown
2. `node _scripts/post-build.js` — CSS/JS bundling, HTML post-processing
3. 媒体上传走 `hexo deploy`（hexo-cloudflare-r2-media，配置见 `_config.yml` 的 `r2_media` + `deploy: - type: r2-media`）。**只在本地手动执行，CI / Cloudflare Pages 不跑 deploy**

### Known Build Failures

#### `post-build.js` TDZ Error (Node 24)
- **Symptom:** `ReferenceError: Cannot access 'jsHash' before initialization`
- **Cause:** `const jsBundleName = \`bundle.${jsHash}\`` uses `jsHash` before its `const` declaration on line 48
- **Fix:** Change `const jsBundleName` to `let jsBundleName = 'bundle.js'` — assign real value after `jsHash` is computed
- **File:** `_scripts/post-build.js` line 41

#### `cwebp` Not Installed
- **Symptom:** `[post-build] ⚠️ cwebp 未安装，跳过图片优化`
- **Impact:** 静默降级：本机有 cwebp 时 `public/` 内相对引用的图会被转 WebP，CI / Cloudflare Pages 无 cwebp 则跳过，线上用原图。**此本地优化与 R2 托管的图无关**（见 Deployment → 媒体 R2 上传流程）。
- **Fix:** `brew install libwebp` (macOS)；CI 需在构建前装 `webp`。注意 Cloudflare Pages 的构建命令在 CF 控制台配置，不在本仓库内，改不到就接受"线上无 WebP"这一事实。想让 R2 图也是 webp，得在放进 `source/_posts/<文章>/` 前自己转好。

---

## Daily Content Pipeline (GitHub Actions) — 已移除

自动出稿工作流已停用，相关 Python 脚本也已从仓库清理；博客不自动生成文章。
所有内容均为手写，遵循下方写作规则即可。

---

## Content Generation Rules

### Forbidden Words (AI cliché blacklist)
Must not appear in generated content:
```
聚焦于, 旨在, 折射出, 上述动态, 与此同时,
值得关注的是, 引发了广泛讨论, 综上所述, 值得一提的是,
不可忽视的是, 标志着, 进一步加剧了, 后续进展值得持续跟踪
```

### Writing Style — 统一文风内核（所有文章类型通用）

**任何 agent 写任何类型的文章，都必须先读这一节。这是「水星引力」的声音，不随文章类型改变。**

- System prompt: "你是「水星引力」博客的博主"
- First-person voice, conversational tone（第一人称、像跟朋友聊天）
- At least one subjective expression per article ("我觉得"/"说实话"/"好家伙"/"坦白说"/"我的体会是")
- Start directly, no preamble（开头不铺垫、不"随着…的发展"）
- End casually, like chatting with a friend（结尾随意，像聊天收尾，不"综上所述"）

**文风四要素（保持风格一致的关键）：**

1. **一个真实的人在做判断，不是在陈述事实。** 每件事都要带上"我为什么这么选"，而不是只写"我做了什么"。读者看的是取舍逻辑，不是改动清单。
2. **短句为主，敢用口语。** 长句拆成短句；适当用"图什么呢？""于是就……""结果呢？"这类口语转折。避免书面腔和排比堆砌。
3. **金句单独成段。** 每篇文章沉淀 2-4 句可独立引用的判断句，用 `>` 引用块单独成段，例如：
   > 最简不是少做事，是把复杂度花在刀刃上。
4. **诚实 > 完美。** 写踩坑、写走错的路、写"我一开始想错了"，比写一路顺风更有价值。禁用 AI 式的全知口吻和营销腔。

**章节组织通用原则：**
- 用 `##` 分节，每节一个明确的认知点，标题口语化（"现实给我上了一课"而非"技术难点分析"）。
- 关键结论用引用块或加粗单独强调。
- 技术细节讲"为什么这么选"，配置代码能省则省。
- `<!-- more -->` 放在第一节之后（主页卡片预览截断）。

**配图原则：**
- 图放在 `https://img.233002.xyz/blog/<文章名>/` 下（R2，见 Deployment 上传流程），正文用 Markdown 图片引用。
- 图片不进 git 仓库。
- 优先用真实截图（效果对比、前后变化），比示意图可信。

### Article Format (Daily News)

```
格式模板：
# 标题（单 #，15-25字，有钩子，不用"X月X日热搜"这种通用标题）

## 话题一（## 双井号）
正文...

<!-- more -->（第一段后插入，用于首页卡片预览）

## 话题二
正文...

## 话题三
正文...

---（结尾剪刀虚线，且只在文章结尾出现一次）

互动结尾（"你们怎么看？"类问题）
```

### 严格规则（踩坑记录，不要违反）

1. **`---` 分隔线只在文章结尾出现一次**，版权声明上方。不要在话题之间加 `---`，否则每个话题后面都会出现剪刀虚线样式，破坏阅读体验。

2. **标题不要用"名词、名词、名词——今天热搜XX"的格式**。这是用户明确不喜欢的风格。标题应该聚焦一个核心话题，例如：
   - ✅ `哈兰德身价破纪录，但世界杯公信力先破了`
   - ❌ `台风登陆、医疗翻车、长辈模式劝退：今天热搜有点重`

3. **`#` 标题用单井号，话题用 `##` 双井号**。AI 经常搞混，必须检查。

4. **`<!-- more -->` 必须存在**，放在第一段之后。没有它，首页卡片不会显示预览。

5. **description 字段**必须从正文中提取，不能包含 AI 思考过程、自检内容、格式指令等。

6. **正文中不要出现任何 AI 思考痕迹**，包括：
   - `*Topic N:*` 标记
   - `Wait, constraint N says...`
   - `Check tone per topic:`
   - `Self-Correction/Refinement during thought:`
   - `Let's draft carefully.`
   - 禁用词检查列表、格式检查列表等

7. **Font Awesome 用 `all.min.css`**（完整版），不要用 `fa-subset.min.css`（子集版缺少大部分图标）。

8. **每篇文章必须有至少一句主观表达**："说实话"/"我觉得"/"好家伙"/"个人看法"。

### Article Template: 复盘 / 叙事类（Retrospective）

区别于上面的「每日资讯」模板。当文章主题是"记录一次折腾/重构/做减法的经历"时用这套结构。

```
---
title: 有钩子、口语化的标题（如"折腾一圈，我把博客改回了最简"）
date: YYYY-MM-DD HH:mm:ss
tags: ["相关标签"]
categories:
  - 技术        # 或 生活 / 动漫 / 科学 / 笔记
description: 一句话概括文章的核心认知，不用 AI 腔
---

> 一句定调金句（引用块，全文主旨）

开篇：直接说这是份复盘/记录，交代背景，不铺垫。
<!-- more -->

## 一、起点：问题是怎么来的
讲清楚最初的状态和为什么会变。

## 二、第一轮：...
## 三、第二轮：...
按时间或逻辑分阶段，每节标题口语化、带一个小认知。

## 最典型的取舍：...
（可选）放一个最能体现主题的决策案例，写清"想法 → 现实 → 换思路 → 更好的结果"的转折。

## 细节里的较真
（可选）几个小问题的处理，体现质感。

## 踩坑清单
编号列出，每条"现象 + 原因 + 结论"。这段对读者价值最高，别省。

## 结论
回扣开篇金句，升华一句"我真正想明白的事"。

*结尾斜体署名行，交代文章记录的时间和背景。*
```

**写作要点：**
- 每节都要有"我"的判断，不是纯记录操作步骤。
- 转折（`一开始我想…` → `结果…` → `后来想明白…`）是叙事的灵魂，务必保留。
- 踩坑清单写具体（错误信息、命令、现象），别写空话。
- 不写"首先/其次/最后"这种八股连接词，用口语过渡。

**参考范文：** `source/_posts/tech/blog-subtraction-journey.md`（本规范的标杆文章，新 agent 写复盘类文章前先读它找语感）。

---

## Deployment

### Cloudflare Pages
- Auto-deploys on every push to master branch
- Build command: `npm run build`
- Output directory: `public/`
- No manual deploy needed — just push to GitHub

### Workers
- `workers/src/index.js` — auth Worker (邮箱密码登录、GitHub/Google OAuth、个人资料)
- Deploy from `workers/`: `npx wrangler deploy`（与 Pages 分开）
- `npm run deploy` at repo root only builds static files; Pages deploys on git push.

### 媒体 / 图片：R2 上传完整流程（图片不进 git）

**原则**：原图不提交 git（否则仓库膨胀）。本地 压缩 + 转 WebP → 上传 R2，原图留在仓库外（如 `~/Pictures`、U 盘）。仓库只存 markdown 对 `https://img.233002.xyz/...` 的 URL 引用。

**R2 存储结构**
- Bucket：`myblog`；对外域名：`https://img.233002.xyz`
- 博客图对象键：`blog/<文件名>.webp`（扁平，无分类/日期层级）
- 其它资源（头像/logo/bgm）：`assets/<文件名>.webp`

**前置条件（一次性）**
- `.env` 含 `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_ENDPOINT` / `R2_BUCKET` / `R2_PUBLIC_URL`（已 gitignore，凭证当前可用）。
- 转码工具其三选一：`cwebp`（最佳）、ImageMagick `magick`、node `sharp`（本机均已具备）。
- 运行环境：`node` 不在默认 PATH，先 `export PATH="$HOME/.hermes/node/bin:$PATH"`（或 `source ~/.zshrc` 启用 nvm）。

**端到端步骤**
1. 原图放仓库外目录，按「文章前缀 + 序号」改名避免撞名：如 `jinan-daming-lake-1.jpg`、`nvidia-drop-1.png`（**务必加前缀**，key 扁平、同名会覆盖）。
2. 运行脚本（自动压缩转 webp + 上传 + 打印 URL）：
   ```bash
   node scripts/r2-upload.js ~/Pictures/jinan/jinan-daming-lake-1.jpg
   node scripts/r2-upload.js --dir ~/Pictures/jinan        # 整目录批量
   node scripts/r2-upload.js --prefix assets 头像.webp      # 头像/logo 等非 blog 资源
   node scripts/r2-upload.js --q 75 大图.png                # 降质换更小体积(默认 q=82)
   ```
3. 复制终端打印的 `https://img.233002.xyz/blog/jinan-daming-lake-1.webp`。
4. 粘进文章（**直接写绝对 URL**，不要相对路径）：
   ```md
   ![护城河](https://img.233002.xyz/blog/jinan-daming-lake-1.webp)
   ```
5. 验证：`curl -I https://img.233002.xyz/blog/jinan-daming-lake-1.webp` 应返回 `200`。

**脚本行为**
- 转换优先级 `cwebp` → `ImageMagick` → `sharp`；临时 webp 只落在 `/tmp`，上传后自动清理，**不写入仓库、不碰 git**。
- 上传 key = `<prefix>/<原文件名去扩展名>.webp`（默认 prefix=`blog`）；已存在则覆盖（可用于重传更新）。
- 终端显示压缩比（如 `原 3KB → webp 1KB (省 66%)`）。

**排错**
- `❌ 缺少 R2 凭证`：没 `source .env` 或 `.env` 缺字段 → 先 `source .env`，或去 CF 面板 → R2 → myblog → 管理 R2 API 令牌 重发。
- `node: 未找到命令`：没把 node 加进 PATH（见前置条件）。
- 转换失败（无可用工具）：`brew install libwebp`（cwebp）或 `brew install imagemagick`，或 `npm i sharp`。
- 上传成功但页面 404：文章 URL 文件名是否与上传 key 完全一致（含前缀 `blog/`）；用 `curl -I` 核对。

**不推荐 / 历史路径**
- `hexo-cloudflare-r2-media` 插件（`npx hexo deploy`）也能传图，但要求图放 `source/_posts/<文章>/` 且会随 git 提交，与"图片不进 git"冲突，不作默认。
- 存量 webp 多为早年 `r2.js`（已删）手动上传，不属于任何当前自动化、也无本地备份——R2 对象误删即永久丢失，原图请自己留底。

---

## Common Pitfalls

- **CF 构建静默失败**：`post-build.js` / `hexo generate` 出错时，Cloudflare Pages 只报构建错误、旧站仍在。查 CF Pages 控制台构建日志。
- **GFW 挡 GitHub HTTPS**：改 SSH（`git@github.com:Shi-xiaotong/my-blog.git`），推完务必还原 HTTPS。
- **Windows CRLF 警告**：无害，仅提示。
- **Emotion/OwO**：新表情放 `source/emotion/`，跑 `node source/emotion/generate-owo.cjs` 重生成。
- **Font Awesome v7**：本地子集 `source/assets/fontawesome/css/fa-subset.min.css`，用 `inject.head` 预加载。
- **图片 / 后缀坑**：见 Deployment → 媒体 R2 上传流程；改 `.png/.jpg`→`.webp` 前先 `curl -I` 确认目标 webp 存在（同目录 `blog-feature-*` 仅 png 可达，别误改）。
- **TDZ**：见 Build System → Known Build Failures。

---

## File Structure Quick Reference

```
my-blog/
├── _scripts/
│   ├── post-build.js          # 构建后处理：CSS/JS 打包、_headers、图片 WebP
│   └── clean-search.js        # 搜索索引清理
├── source/
│   ├── _posts/                # 手写文章（anime[纯文字]/tech/life/science/games/recommendations）
│   ├── tools/                 # 工具页（独立 HTML）
│   ├── games/                 # 小游戏页
│   └── emotion/               # 表情资源
├── workers/
│   ├── src/index.js           # 认证 Worker（登录/OAuth/资料）
│   ├── schema.sql             # D1 schema
│   └── wrangler.toml          # Worker 配置
├── .github/workflows/
│   └── daily-news.yml         # 已禁用（if: false）
├── _config.yml                # Hexo 配置
├── themes/butterfly/          # 主题（评论已关闭）
└── AGENTS.md                  # ← This file
```

---

## Manual Post Templates (scaffolds/)

手写稿（生活 / 游戏 / 历史 / 科学 / 推荐 / 部分技术）用 Hexo 原生 `scaffolds/` 起步，**只填内容、不操心排版**：

- `hexo new post "标题"` —— 通用默认（`scaffolds/post.md`）
- `hexo new review "书名/片名/游戏名"` —— 书 / 影 / 游评（`scaffolds/review.md`）
- `hexo new essay "主题"` —— 历史 / 科普 / 随笔（`scaffolds/essay.md`）

富标签（note / label / hide / timeline / tabs / blockquote）、禁用手写 `---` 结尾（变剪刀）、必带 `<!-- more -->`、用 `##` 分节出目录等规则，见 **`docs/WRITING.md`**（写稿前先读）。
