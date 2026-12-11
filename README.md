# 我的个人博客

基于 Hexo + Butterfly 的静态博客，部署在 Cloudflare Pages；登录能力由 Cloudflare Workers + D1 提供。

站点：https://233002.xyz

## 常用命令

```bash
npm install
npm run server      # 本地预览（Hexo 默认 4000 端口）
npm run build       # 生成 public/，并打包 CSS/JS、写入 _headers
```

- 博客部署：push 到 GitHub 后由 Cloudflare Pages 自动构建，`npm run deploy` 仅执行构建。
- 认证 Worker：在 `workers/` 目录下执行 `npx wrangler deploy`；表结构见 `workers/schema.sql`。
- 服务、DNS、认证、配置与写作规范见 `AGENTS.md`；自定义改动索引见 `docs/CUSTOMIZATIONS.md`。
