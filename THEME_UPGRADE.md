# Butterfly 主题安全升级指南

> 本文记录主题定制基线、改动清单与升级流程。目标是：**升级官方主题时，自己的定制一条不丢。**

---

## 一、核心机制

主题目录 `themes/butterfly/` 被主仓库直接跟踪，不是 git submodule、也不是 npm 包。它的历史起点（官方 5.5.4）不在 main 的提交历史里，所以无法直接用 Git 三方合并。

解决办法是人为建立"共同祖先"基线分支：

- **`theme-base/5.5.4`**：孤立分支，纯净官方 5.5.4（216 个文件），用于首次升级到 5.7.3。
- **`theme-base/5.7.3`**：升级完成后新建的孤立分支，纯净官方 5.7.3（217 个文件，含新增 `.gitignore` 与 `knocket.pug`）。**下次升级以它为 `base`。**
- **main 上的 `themes/butterfly/`**：你的定制版，即 `ours`。
- **官方目标版本**（如 5.8.x）：`theirs`。

升级脚本会自动选取版本号最大的 `theme-base/*` 作为基线，不需要改脚本。

有了这三者，升级脚本可以对每个文件做三方合并：官方改的自动合入、你改的自动保留、双方都改的才报冲突。

基线分支用 SSH 推送/更新（`git push <本地路径> HEAD:refs/heads/theme-base/5.5.4`），HTTPS 通道常被代理干扰。

---

## 二、定制改动清单（相对纯净 5.5.4）

统计口径：`git diff --name-status theme-base/5.5.4 main -- themes/butterfly`

**解耦前** 21 修改 / 21 新增 / 4 删除；**解耦后相对 5.5.4 基线**降为 **19 修改 / 14 新增 / 4 删除**；**升级到 5.7.3 并重建基线后，相对 `theme-base/5.7.3` 为 19 修改 / 13 新增 / 4 删除**（少的一个新增是官方已移除的 live2d 模板，站点级按钮保留）。

> 2026-12-11 已做一轮"站点层解耦"：能外置的资源全部移到博客根 `source/`，主题内只保留必须在的骨架改动和新增 Pug 模板。详见文末「五、站点层解耦」。

### ⚠️ 高冲突风险：官方若也改了这些文件，需人工比对

这些是官方文件被就地修改的，升级时若官方新版也动了同文件会冲突：

| 文件 | 改动量 | 定制内容 |
|---|---|---|
| `_config.yml` | +518/-428 | 大量配置改动。**重要：真正生效的主配置就是这份主题内 `_config.yml`（含全部 inject head/bottom），根目录 `_config.butterfly.yml` 只是补充少量覆盖项，二者是合并关系。升级时这份必须手动 diff，切勿整份覆盖。** |
| `layout/includes/mixins/indexPostUI.pug` | +69/-3 | 10 种天体 SVG 渐变封面分支（A 类最大硬骨头，保留在主题） |
| `layout/includes/third-party/comments/index.pug` | +44/-43 | 精简评论系统 + `comments.use.length` 判空（bug 修复，新版若已修可丢弃） |
| `layout/includes/header/nav.pug` | +3/-6 | 搜索按钮右移 + 胶囊化（登录栏已外置到 JS） |
| `scripts/helpers/inject_head_js.js` | 小幅 | 官方 5.7.3 已加 try/catch；仅保留"旧版原始字符串值"兼容，避免主题切换报错 |
| `layout/includes/page/404.pug` | +7/-8 | 纯 CSS 404 |
| `layout/includes/third-party/subtitle.pug` | +15/-2 | 打字机副标题相关（已通过配置关闭，可丢弃） |
| `layout/includes/header/index.pug` | +1 | 首页英文副名 wordmark |
| `layout/includes/rightside.pug` | +2 | 看板娘开关按钮：官方 5.7.3 已移除 live2d 功能，但站点 `live2d-toggle.js` 仍提供点击加载，保留 |
| `layout/includes/widget/index.pug` | +2 | 日历/天气 widget 注册（依赖主题内新增 Pug，保留） |
| ~~`layout/includes/head.pug`~~ | — | ✅ 已回归官方基线：天气 CSS 移到站点 `source/css/weather-page.css` + inject |
| ~~`layout/includes/additional-js.pug`~~ | — | ✅ 已回归官方基线：live2d 加载逻辑删除（站点 `live2d-toggle.js` 方案仍在） |
| `layout/page.pug` / `post.pug` / `shuoshuo.pug` | 各 ±1 | 移除影视/CWD 相关 |
| `languages/zh-CN.yml` / `en.yml` | +3/-1 / +1 | 日历、天气文案 |
| `source/js/main.js` | 冲突采用官方 | 5.7.3 重构目录高亮逻辑，已包含原 null 防护；本地补丁已丢弃 |
| `source/js/search/local-search.js` | +2/-1 | 书签页玻璃效果 |
| `source/css/_global/index.styl` | +2 | 统一样式 |

### ✅ 低冲突风险：你新增的文件，官方升级不会覆盖

这些是你独有的文件，官方新版里不存在，升级脚本会原样保留：

- **页面模板**：`bookmarks-page.pug`、`calendar-page.pug`、`links-page.pug`、`weather-page.pug`
- **Widget**：`card_calendar.pug`、`card_weather.pug`、`third-party/live2d.pug`
- **CSS（必须留主题）**：`_layout/calendar.styl`、`_layout/weather.styl`、`_page/calendar-page.styl`、`_page/weather-page.styl` —— 这些是主题 Stylus 编译链的一部分（被 `index.styl` 的通配 `@import` 引入），移到站点不会编译
- **favicon**：`favicon-32/48/64.png`（无引用，可忽略）
- **.github/**：FUNDING、ISSUE_TEMPLATE、workflows（官方也有，不影响渲染）

**已迁出主题 → 站点 `source/`（升级时主题侧不再有这些文件）：**

- **CSS**：`weather-page.css`（站点 `source/css/weather-page.css`，经 inject 引入）
- **JS**：`lunar.js`（8538 行万年历核心）、`calendar-page.js`、`calendar-widget.js`、`weather-page.js`、`weather-store.js`、`weather-widget.js` —— 全部在站点 `source/js/`，页面用 `/js/xxx.js` 绝对路径引用，主题删掉后由站点提供，浏览器实测日历/天气页正常

### 🗑️ 你删除的官方文件（升级后确认是否被官方重新引入）

`source/img/404.jpg`、`butterfly-icon.png`、`error-page.png`、`friend_404.gif`（均为清理掉的旧图）

---

## 三、升级流程（每次执行）

### 准备（一次性，已完成）

- [x] 基线分支 `theme-base/5.5.4` 已建立并推送到远程（216 个纯净文件）
- [x] 本清单已生成
- [x] 升级脚本 `_scripts/theme-upgrade.sh` 已写好并通过 5.7.3 全流程验证

**2026-12-11 实际升级结果（5.5.4 → 5.7.3，已合并到 main）：**

- 采纳官方更新 69 个 / 保留定制 146 个 / 官方新增 2 个（`.gitignore`、`chat/knocket.pug`）/ 双方改动 10 个 / 真冲突 4 个
- 4 个冲突文件：`_config.yml`、`comments/index.pug`、`inject_head_js.js`、`main.js`，均按上文原则处理
- 官方新增的 `knocket` 聊天模板已纳入；官方移除 `aplayer.pug` 与 live2d 配置，站点未使用，主题侧失效模板已删除
- 构建通过（Butterfly 5.7.3，119 页），并实测首页/文章/关于/导航/万年历/数独无回归
- 升级前自动打备份 tag `pre-theme-5.7.3`；出问题可 `git reset --hard pre-theme-5.7.3` 回退
- 升级后新建 `theme-base/5.7.3` 基线（217 个纯净文件），下次升级直接以它为 base

### 每次升级步骤

```bash
# 1. 确认工作区干净并打备份 tag
git status --short                       # 必须为空
git tag pre-theme-<目标版本> main          # 例：pre-theme-5.7.3

# 2. 开升级分支
git switch -c upgrade/theme-<目标版本>

# 3. 跑升级脚本（dry-run 先看冲突报告）
bash _scripts/theme-upgrade.sh 5.7.3 --dry-run

# 4. 确认报告无致命冲突后，正式执行
bash _scripts/theme-upgrade.sh 5.7.3 --apply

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

1. 新定制的 JS/CSS/图片放博客根 `source/`（不参与主题升级）；注入脚本/样式写进**主题内 `_config.yml`** 的 `inject.head/bottom`（这份才是生效主配置）。**注意：Hexo 是「主题 source 优先」——同名文件主题会盖过站点。所以往站点放资源时，务必确认主题里没有同名文件，否则不生效。**
2. 每次定制单独小提交，写清改了哪个文件哪一块——这些提交信息就是活的改动清单（本清单的"定制内容"列即来源于此）。
3. 主题 `package.json` 尽量不动；`_config.yml` 已是定制主配置，改动时写清增量。

---

## 五、站点层解耦（2026-12-11 完成）

### 一个必须记住的事实

**Hexo 是「主题 source 优先」**：同名文件（`source/xxx` 与 `themes/butterfly/source/xxx`）同时存在时，`public/` 里用的是**主题**那份。所以"把文件挪到站点、靠同名覆盖"的做法无效，正确姿势是**主题删除 + 站点提供**。

**配置方面**：真正生效的是**主题内 `_config.yml`**（inject head/bottom 全在里面）；根目录 `_config.butterfly.yml` 只补充少量覆盖项，二者是合并关系。别以为改根配置就一定生效——改完以构建产物为准验证。

### 本轮解耦动作（均已构建 + 浏览器实测通过）

| 原主题内改动 | 现在归属 | 效果 |
|---|---|---|
| `head.pug` 天气 CSS 条件引用 | 站点 `source/css/weather-page.css` + inject.head | `head.pug` 回归官方基线 |
| `additional-js.pug` live2d 加载 2 行 | 删除（站点 `live2d-toggle.js` 方案仍在，用户点击按钮才加载） | `additional-js.pug` 回归官方基线 |
| `nav.pug` 静态 `#site-auth-bar` | `site-auth.js` 的 `ensureBar()` 动态注入（已随 bundle 加载） | 登录栏从模板移出，功能不变 |
| 6 个功能 JS（lunar/weather/calendar） | 站点 `source/js/` | 主题 source/js 只剩官方文件 |

**收益**：主题相对基线的改动从 **21M/21A/4D** 降到 **19M/14A/4D**；升级时这些外置资源完全不参与主题合并，零冲突。

### 仍留在主题的改动（无法/无需外置）

- `indexPostUI.pug`（渐变封面 SVG）、`nav.pug`（搜索按钮定位）、`header/index.pug`（英文副名）等骨架改动
- 主题内新增 Pug 模板（bookmarks/calendar/weather/links 页与 widget）—— Hexo 规定模板必须在主题 `layout/` 下，无法外置，但官方新版无同名文件，升级时原样保留
- `.styl` 编译链文件 —— 必须留在主题 source 参与 Stylus 编译
- 若干官方 bug 修复（comments.use.length、local-search.js 判空等）—— 升级到新版若已修，直接丢弃本地改动即可；`main.js` 与 `inject_head_js.js` 的本地补丁已在 5.7.3 升级中处理完毕
