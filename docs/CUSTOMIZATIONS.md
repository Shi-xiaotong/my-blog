# 自定义改动索引

> 目标：升级 Hexo / Butterfly 时一条定制都不丢。本文只回答“改了什么、改在哪、为什么不能挪”。

## 0. 先记住两条硬约束

1. **Hexo 是「主题 source 优先」**：`themes/butterfly/source/xxx` 与 `source/xxx` 同名时，生效的是主题那份。所以外置资源必须“主题删除 + 站点提供”，不能靠同名覆盖。
2. **模板必须在主题里**：`layout/**/*.pug` 与参与 Stylus 通配编译的 `.styl` 无法搬到站点根 `source/`，只能留在主题。因此“物理集中所有定制”做不到，改为“文件各归其位 + 本文集中索引”。

配置唯一真相源是 `themes/butterfly/_config.yml`。根目录已删除 `_config.butterfly.yml`，所有 inject/theme_color/busuanzi 覆盖项都并入了主题配置。

---

## 1. 主题内定制（升级时必须三方合并保留）

相对基线分支 `theme-base/5.7.3` 的差异：**19 修改 / 13 新增 / 4 删除**。

### 修改的官方文件

| 文件 | 定制内容 |
|---|---|
| `_config.yml` | 全部生效配置：inject head/bottom、主题色 `#3A6EA5`、busuanzi 关闭、自托管 CDN 覆盖、pjax 排除 `/games/`、`/bookmarks/` |
| `layout/includes/mixins/indexPostUI.pug` | CSS 渐变封面 + 10 种天体 SVG（`gd-cover-art`），避免重复标题 |
| `layout/includes/header/nav.pug` | 搜索按钮右移并胶囊化，与登录按钮成组；静态登录栏已外置到 JS |
| `layout/includes/header/index.pug` | 首页英文副名 `MERCURY GRAVITY` |
| `layout/includes/third-party/comments/index.pug` | `theme.comments.use.length` 判空，避免关闭评论后 Pug 报错 |
| `layout/includes/page/404.pug` | 纯 CSS 404，不依赖图片 |
| `layout/includes/page/shuoshuo.pug`、`layout/page.pug`、`layout/post.pug` | 移除影视/CWD 残留 |
| `layout/includes/rightside.pug` | 看板娘切换按钮（站点 `live2d-toggle.js` 提供逻辑） |
| `layout/includes/widget/index.pug` | 注册自定义日历 / 天气 widget |
| `languages/zh-CN.yml`、`languages/en.yml` | 日历、天气文案 |
| `scripts/helpers/inject_head_js.js` | 官方 expiry 守卫 + 旧版原始字符串 localStorage 值兼容 |
| `source/css/_global/index.styl` | 统一样式补充 |
| `source/js/main.js` | 5.7.3 已采用官方重构，本地补丁已丢弃 |
| `source/js/search/local-search.js` | 书签页玻璃效果相关的判空修复 |
| 4 个图片删除 | `404.jpg`、`butterfly-icon.png`、`error-page.png`、`friend_404.gif`（旧图清理） |

### 新增的主题文件（官方无同名，升级原样保留）

- 页面模板：`layout/bookmarks-page.pug`、`calendar-page.pug`、`weather-page.pug`、`links-page.pug`
- Widget：`layout/includes/widget/card_calendar.pug`、`card_weather.pug`
- Stylus（参与主题编译链，不能外置）：`source/css/_layout/calendar.styl`、`weather.styl`，`source/css/_page/calendar-page.styl`、`weather-page.styl`
- favicon：`source/img/favicon-32/48/64.png`

> 官方 5.7.3 已移除 live2d 与 aplayer：主题内失效的 `third-party/live2d.pug` 与 `aplayerInject` 配置已删除。站点级看板娘按钮仍保留。

---

## 2. 站点 `source/` 定制（不参与主题合并）

### CSS

`tokens.css`（主色与变量，改色只动这里）→ `ui.css` → `theme-skin.css` → `butterfly-adapter.css` → `custom.css`，顺序写在主题 inject 注释里，勿调整。

另有 `bookmarks-page.css`、`weather-page.css`、`site-auth.css`、`user-center.css`、`music-player.css` 与 `components/{navbar,note,search,typography}.css`。

> `weather-page.css` 里与万年历同名的通用类必须保留 `body.type-weather` 作用域，否则万年历详情会变空框。

### JS

- 认证：`site-auth.js`、`user-center.js`（post-build 会打包成 bundle）
- 日历/天气：`lunar.js`、`calendar-page.js`、`calendar-widget.js`、`weather-page.js`、`weather-store.js`、`weather-widget.js`
- 页面：`bookmarks-page.js`、`widget-loader.js`、`live2d-toggle.js`、`music-player.js`
- 杂项：`site-config.js`、`typed-polyfill.js`

### 页面与资源

`tools/`（独立工具页）、`games/`（含数独）、`emotion/`、`live2d/`、`about/`、`bookmarks/`、`calendar/`、`weather/`、`links/`、`user/`、`assets/fontawesome`、`assets/libs`。

---

## 3. 配置、脚本与服务

| 位置 | 说明 |
|---|---|
| `_config.yml` | Hexo 自身配置；`skip_render` 列出独立 HTML/JS/JSON |
| `themes/butterfly/_config.yml` | 主题唯一生效配置（含全部 inject 与覆盖项） |
| `_scripts/post-build.js` | 构建后打包、去重、生成 `_headers`、图片 WebP、清理搜索索引 |
| `_scripts/clean-search.js` | 由 post-build 调用 |
| `_scripts/theme-upgrade.sh` | 主题三方合并升级，见 `docs/THEME_UPGRADE.md` |
| `scripts/r2-upload.js` | 手动压缩转 WebP 并上传 R2 |
| `workers/src/index.js`、`schema.sql`、`wrangler.toml` | 认证 Worker 与 D1 |

---

## 4. 升级资产

- 基线分支：`theme-base/5.5.4`（216 个纯官方文件）、`theme-base/5.7.3`（217 个）；脚本自动选最高版本。
- 回退标签：`pre-theme-5.7.3`（升级前 main 的快照）。
- 日常不要改：`public/`（构建产物）、`db.json`（Hexo 缓存）、`node_modules/`、`.temp/`、`.wrangler/`、`.idea/`、`.openidea/`（均已 gitignore）。
- npm 包 `hexo-theme-butterfly` 只用于依赖版本记录，真正渲染的是 `themes/butterfly/`。

---

## 5. 新增定制时的习惯

1. 能放站点 `source/` 的 CSS/JS 就别塞主题；确认主题里没有同名文件。
2. 必须改主题时单独小提交，写清改了哪个文件哪一块。
3. 新 inject 加在 `themes/butterfly/_config.yml`，不要重建根目录 `_config.butterfly.yml`。
4. 改完 `npm run clean && npm run build`，以构建产物为准验证。
