# Butterfly 主题安全升级指南

> 本文记录主题定制基线、改动清单与升级流程。目标是：**升级官方主题时，自己的定制一条不丢。**

---

## 一、核心机制

主题目录 `themes/butterfly/` 被主仓库直接跟踪，不是 git submodule、也不是 npm 包。它的历史起点（官方 5.5.4）不在 main 的提交历史里，所以无法直接用 Git 三方合并。

解决办法是人为建立"共同祖先"基线分支：

- **`theme-base/5.5.4`**：一个孤立分支，存放**纯净官方 5.5.4**（216 个文件，无任何定制，与 main 无共同祖先）。它就是三方合并里的 `base`。
- **main 上的 `themes/butterfly/`**：你的定制版，即 `ours`。
- **官方目标版本**（如 5.7.3）：`theirs`。

有了这三者，升级脚本可以对每个文件做三方合并：官方改的自动合入、你改的自动保留、双方都改的才报冲突。

基线分支用 SSH 推送/更新（`git push <本地路径> HEAD:refs/heads/theme-base/5.5.4`），HTTPS 通道常被代理干扰。

---

## 二、定制改动清单（相对纯净 5.5.4）

统计口径：`git diff --name-status theme-base/5.5.4 main -- themes/butterfly`
合计 **21 修改 / 21 新增 / 4 删除**，约 11,800 行新增、500 行删除。

### ⚠️ 高冲突风险：官方若也改了这些文件，需人工比对

这些是官方文件被就地修改的，升级时若官方新版也动了同文件会冲突：

| 文件 | 改动量 | 定制内容 |
|---|---|---|
| `_config.yml` | +518/-428 | 大量配置改动（含 brand/subtitle 等）。**注意：主配置已外置到根目录 `_config.butterfly.yml`，升级后你的外置配置仍优先生效；但主题内这份也别直接被覆盖，先 diff。** |
| `layout/includes/mixins/indexPostUI.pug` | +69/-3 | 10 种天体 SVG 渐变封面分支 |
| `layout/includes/third-party/comments/index.pug` | +44/-43 | 移除 CWD 评论、精简评论系统 |
| `layout/includes/header/nav.pug` | +10/-6 | 搜索按钮右移 + 胶囊化 |
| `scripts/helpers/inject_head_js.js` | +9/-5 | 修复 localStorage key 冲突（tools 用 tool-theme） |
| `layout/includes/page/404.pug` | +7/-8 | 友链模板、工具箱样式、anime CDN |
| `layout/includes/third-party/subtitle.pug` | +15/-2 | 打字机副标题相关（现已通过配置关闭，但文件被改过） |
| `layout/includes/header/index.pug` | +1 | 首页英文副名 wordmark |
| `layout/includes/head.pug` | +4 | 天气页注入 |
| `layout/includes/rightside.pug` | +2 | 书签页毛玻璃、自研应用置顶 |
| `layout/includes/widget/index.pug` | +2 | 日历/天气 widget 注册 |
| `layout/includes/additional-js.pug` | +3 | Live2D 本地化 |
| `layout/page.pug` / `post.pug` / `shuoshuo.pug` | 各 ±1 | 移除影视/CWD 相关 |
| `languages/zh-CN.yml` / `en.yml` | +3/-1 / +1 | 日历、天气文案 |
| `source/js/main.js` | ±1 | 友链评论、parent.matches 报错修复 |
| `source/js/search/local-search.js` | +2/-1 | 书签页玻璃效果 |
| `source/css/_global/index.styl` | +2 | 统一样式 |

### ✅ 低冲突风险：你新增的文件，官方升级不会覆盖

这些是你独有的文件，官方新版里不存在，升级脚本会原样保留：

- **页面模板**：`bookmarks-page.pug`、`calendar-page.pug`、`links-page.pug`、`weather-page.pug`
- **Widget**：`card_calendar.pug`、`card_weather.pug`、`third-party/live2d.pug`
- **CSS**：`_layout/calendar.styl`、`_layout/weather.styl`、`_page/calendar-page.styl`、`_page/weather-page.styl`、`weather-page.css`
- **JS**：`calendar-page.js`、`calendar-widget.js`、`lunar.js`（万年历核心，8538 行）、`weather-page.js`、`weather-store.js`、`weather-widget.js`
- **favicon**：`favicon-32/48/64.png`
- **.github/**：FUNDING、ISSUE_TEMPLATE、workflows（这些其实官方也有，但不影响站点渲染）

### 🗑️ 你删除的官方文件（升级后确认是否被官方重新引入）

`source/img/404.jpg`、`butterfly-icon.png`、`error-page.png`、`friend_404.gif`（均为清理掉的旧图）

---

## 三、升级流程（每次执行）

### 准备（一次性，已完成）

- [x] 基线分支 `theme-base/5.5.4` 已建立并推送到远程（216 个纯净文件）
- [x] 本清单已生成
- [x] 升级脚本 `scripts/theme-upgrade.sh` 已写好并通过 5.7.3 全流程验证

**实测验证结果**（对 5.7.3 的 dry-run + apply 演练，事后已回退，未改动线上主题）：

- 采纳官方更新 67 个 / 保留你的定制 153 个 / 官方新增 2 个 / 真冲突仅 4 个
- 4 个冲突文件：`_config.yml`、`comments/index.pug`、`inject_head_js.js`、`main.js`（均为本清单标注的高风险文件，符合预期）
- 你的新增文件（lunar.js 万年历、天气/日历/书签页等）全部原样保留
- 备份 tag 自动创建、`--apply` 与回退均验证通过
- 脚本已内置 CRLF→LF 归一化，避免官方 CRLF 换行造成的假冲突

### 每次升级步骤

```bash
# 1. 确认工作区干净并打备份 tag
git status --short                       # 必须为空
git tag pre-theme-<目标版本> main          # 例：pre-theme-5.7.3

# 2. 开升级分支
git switch -c upgrade/theme-<目标版本>

# 3. 跑升级脚本（dry-run 先看冲突报告）
bash scripts/theme-upgrade.sh 5.7.3 --dry-run

# 4. 确认报告无致命冲突后，正式执行
bash scripts/theme-upgrade.sh 5.7.3 --apply

# 5. 按报告处理冲突文件（<<<<<<< 处人工决策）
# 6. 构建验证
npm run build

# 7. 浏览器逐页实测：首页/文章/关于/导航/书签/日历/天气/数独
# 8. 没问题则合并回 main
git switch main && git merge upgrade/theme-<目标版本>
git push origin main

# 出问题一键回退：git reset --hard pre-theme-<目标版本>
```

### 冲突处理原则

- 官方修了 bug、但与你定制不冲突 → 取官方
- 同一处双方都改、你的定制更有价值 → 保留你的（保留后在本清单补充记录）
- 拿不准 → 用 `git diff theme-base/5.5.4 <目标基线>` 看官方到底改了什么

### 配置增量（必做）

对比官方新版 `_config.yml` 与基线，把**新增的配置项**手工补进根目录 `_config.butterfly.yml`（不补则新功能不生效）。脚本会在报告末尾列出官方配置 diff 供参考。

---

## 四、日常降低冲突的习惯

1. 新定制优先写进根目录 `_config.butterfly.yml` 的 `inject.head/bottom`，或放博客根 `source/`（Hexo 会与主题 source 合并，且不参与主题升级），少改主题内部文件。
2. 每次定制单独小提交，写清改了哪个文件哪一块——这些提交信息就是活的改动清单（本清单的"定制内容"列即来源于此）。
3. 主题 `_config.yml`、`package.json` 尽量不动。
