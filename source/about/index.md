---
title: 关于我
date: 2026-04-28 10:52:24
type: about
---

<style>
/* 本页主内容已有完整名片（头像/昵称/简介/社交/数据），隐藏侧栏同款博主卡避免重复。仅作用于 about 页。 */
#body-wrap.type-about #aside-content .card-info { display: none !important; }

.about-v2 {
  --ac: var(--primary);
  --ac-soft: var(--primary-light);
  max-width: 900px;
  margin: 0 auto;
  font-family: var(--font-sans);
  color: var(--text);
}
.about-v2 *, .about-v2 *::before, .about-v2 *::after { box-sizing: border-box; }

/* 通用卡片 */
.gl-card {
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  transition: box-shadow var(--duration-normal) var(--ease-out), transform var(--duration-normal) var(--ease-out), border-color var(--duration-normal) var(--ease-out);
}
.gl-card:hover { box-shadow: var(--shadow-md); }

/* 区块标题 */
.gl-sec-title {
  display: flex; align-items: center; gap: 10px;
  font-size: var(--text-xl); font-weight: 700;
  color: var(--text-strong);
  margin: 0 0 18px;
}
.gl-sec-title::before {
  content: ''; width: 4px; height: 1.05em; border-radius: 3px;
  background: var(--ac);
}

/* ── 名片 Hero ── */
.about-hero {
  padding: 30px 32px;
  margin-bottom: 16px;
  position: relative;
  overflow: hidden;
}
.about-hero::before {
  content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px;
  background: linear-gradient(90deg, var(--primary), var(--secondary), var(--accent));
}
.about-hero-top { display: flex; align-items: center; gap: 22px; flex-wrap: wrap; }
.about-avatar {
  width: 92px; height: 92px; border-radius: 50%; flex-shrink: 0;
  padding: 4px; border: 2px solid var(--ac);
  background: var(--ac-soft);
  display: flex; align-items: center; justify-content: center;
  overflow: hidden;
}
.about-avatar img { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; display: block; }
.about-avatar .avatar-fallback {
  font-size: 34px; font-weight: 700; color: var(--ac);
  width: 100%; height: 100%; border-radius: 50%;
  display: none; align-items: center; justify-content: center;
}
.about-avatar.no-img img { display: none; }
.about-avatar.no-img .avatar-fallback { display: flex; }
.about-hero-info { flex: 1; min-width: 220px; }
.about-eyebrow {
  font-size: var(--text-xs); letter-spacing: .22em; font-weight: 600;
  color: var(--text-tertiary); margin-bottom: 6px;
}
.about-name {
  font-size: var(--text-3xl); font-weight: 800; line-height: 1.15;
  color: var(--text-strong); margin: 0;
}
.about-name-en {
  font-size: var(--text-sm); letter-spacing: .3em; font-weight: 600;
  color: var(--ac); margin-top: 5px; padding-left: .3em;
}
.about-tagline {
  font-size: var(--text-base); color: var(--text-secondary);
  line-height: 1.7; margin: 12px 0 0;
}
.about-socials {
  display: flex; flex-wrap: wrap; gap: 10px;
  margin-top: 24px; padding-top: 20px; border-top: 1px solid var(--border);
}
.about-social {
  display: inline-flex; align-items: center; gap: 7px;
  padding: 8px 15px; border-radius: var(--radius-full);
  background: var(--bg); border: 1px solid var(--border);
  color: var(--text-secondary); font-size: var(--text-sm); font-weight: 500;
  text-decoration: none !important;
  transition: all var(--duration-fast) var(--ease-out);
}
.about-social i { color: var(--ac); font-size: 1em; }
.about-social:hover {
  background: var(--ac); border-color: var(--ac); color: #fff;
  transform: translateY(-2px); text-decoration: none !important;
}
.about-social:hover i { color: #fff; }

/* ── 数据卡片 ── */
.about-stats {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px; margin-bottom: 16px;
}
.about-stat {
  background: var(--card-bg); border: 1px solid var(--border);
  border-radius: var(--radius-md); padding: 18px 16px; text-align: center;
  transition: transform var(--duration-normal) var(--ease-out), box-shadow var(--duration-normal) var(--ease-out);
}
.about-stat:hover { transform: translateY(-3px); box-shadow: var(--shadow-md); }
.about-stat-val {
  font-size: var(--text-3xl); font-weight: 800; line-height: 1;
  color: var(--ac); font-family: var(--font-mono);
}
.about-stat-val small { font-size: var(--text-sm); font-weight: 600; margin-left: 2px; }
.about-stat-label { font-size: var(--text-sm); color: var(--text-secondary); margin-top: 8px; }

/* ── 双栏 ── */
.about-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
.about-panel { padding: 24px 26px; }

/* 我在做什么 */
.about-do-list { display: flex; flex-direction: column; gap: 4px; }
.about-do {
  display: flex; align-items: flex-start; gap: 14px;
  padding: 12px 10px; border-radius: var(--radius-sm);
  transition: background var(--duration-fast) var(--ease-out);
}
.about-do:hover { background: var(--ac-soft); }
.about-do-icon {
  width: 40px; height: 40px; border-radius: 12px; flex-shrink: 0;
  background: var(--ac-soft); color: var(--ac);
  display: flex; align-items: center; justify-content: center; font-size: 1.15em;
}
.about-do-title { font-weight: 600; color: var(--text-strong); font-size: var(--text-base); }
.about-do-desc { font-size: var(--text-sm); color: var(--text-secondary); margin-top: 3px; line-height: 1.5; }

/* 技术栈 */
.about-stack-group { margin-bottom: 16px; }
.about-stack-group:last-child { margin-bottom: 0; }
.about-stack-label {
  font-size: var(--text-xs); font-weight: 600; letter-spacing: .08em;
  color: var(--text-tertiary); margin-bottom: 9px;
}
.about-tags { display: flex; flex-wrap: wrap; gap: 8px; }
.about-tag {
  font-size: var(--text-sm); font-weight: 500;
  padding: 6px 13px; border-radius: var(--radius-full);
  background: var(--ac-soft); color: var(--ac);
  border: 1px solid transparent;
  transition: all var(--duration-fast) var(--ease-out);
}
.about-tag:hover { border-color: var(--ac); transform: translateY(-2px); }

/* ── 简介正文 ── */
.about-prose { padding: 26px 30px; margin-bottom: 16px; }
.about-prose p { color: var(--text-secondary); line-height: 1.9; margin: 0 0 14px; }
.about-prose p:last-child { margin-bottom: 0; }
.about-prose strong { color: var(--text-strong); }
.about-prose code {
  background: var(--ac-soft); color: var(--ac);
  padding: 2px 7px; border-radius: 6px; font-family: var(--font-mono); font-size: .9em;
}
.about-quote {
  margin: 18px 0 0; padding: 14px 18px;
  background: var(--ac-soft); border-left: 3px solid var(--ac);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  color: var(--text-secondary); font-style: italic; line-height: 1.7;
}
.about-quote cite { display: block; font-style: normal; font-size: var(--text-sm); color: var(--text-tertiary); margin-top: 6px; }
.about-details {
  margin-top: 16px; padding: 12px 16px;
  background: var(--bg); border: 1px dashed var(--border-hover);
  border-radius: var(--radius-sm); font-size: var(--text-sm);
}
.about-details summary { cursor: pointer; color: var(--ac); font-weight: 600; list-style: none; }
.about-details summary::-webkit-details-marker { display: none; }
.about-details[open] summary { margin-bottom: 10px; }
.about-details p { margin: 0; color: var(--text-secondary); line-height: 1.8; font-size: var(--text-sm); }

/* ── 联系 ── */
.about-contact { padding: 24px 26px; margin-bottom: 16px; }
.about-contact-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.about-contact-card {
  display: flex; align-items: center; gap: 12px;
  padding: 14px 16px; border-radius: var(--radius-md);
  background: var(--bg); border: 1px solid var(--border);
  text-decoration: none !important; color: var(--text);
  transition: all var(--duration-fast) var(--ease-out);
}
.about-contact-card:hover {
  border-color: var(--ac); background: var(--ac-soft);
  transform: translateY(-2px); text-decoration: none !important;
}
.about-contact-icon {
  width: 42px; height: 42px; border-radius: 12px; flex-shrink: 0;
  background: var(--ac-soft); color: var(--ac);
  display: flex; align-items: center; justify-content: center; font-size: 1.25em;
}
.about-contact-card:hover .about-contact-icon { background: var(--card-bg); }
.about-contact-name { font-weight: 600; color: var(--text-strong); font-size: var(--text-base); }
.about-contact-sub { font-size: var(--text-xs); color: var(--text-secondary); margin-top: 2px; word-break: break-all; }

/* ── 页脚 ── */
.about-foot { text-align: center; color: var(--text-tertiary); font-size: var(--text-sm); line-height: 1.9; padding: 12px 0 24px; }
.about-foot a { color: var(--ac); text-decoration: none; }
.about-foot a:hover { text-decoration: underline; }

/* ── 响应式 ── */
@media (max-width: 720px) {
  .about-hero { padding: 24px 20px; }
  .about-avatar { width: 76px; height: 76px; }
  .about-name { font-size: var(--text-2xl); }
  .about-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .about-grid { grid-template-columns: 1fr; }
  .about-panel, .about-prose, .about-contact { padding: 20px; }
  .about-contact-grid { grid-template-columns: 1fr; }
}
</style>

<div class="about-v2">

  <!-- 名片 -->
  <section class="about-hero gl-card">
    <div class="about-hero-top">
      <div class="about-avatar" id="aboutAvatar">
        <img src="https://img.233002.xyz/assets/avatar.webp" alt="水星引力" onerror="document.getElementById('aboutAvatar').classList.add('no-img');">
        <span class="avatar-fallback">星</span>
      </div>
      <div class="about-hero-info">
        <div class="about-eyebrow">ABOUT · 关于我</div>
        <h1 class="about-name">水星引力</h1>
        <div class="about-name-en">MERCURY GRAVITY</div>
        <p class="about-tagline">独立开发者 · 全栈折腾爱好者 · 在 bug 的海洋里寻找 bug 之外的东西。</p>
      </div>
    </div>
    <div class="about-socials">
      <a href="https://github.com/Shi-xiaotong" class="about-social" target="_blank" rel="noopener noreferrer"><i class="fab fa-github"></i> GitHub</a>
      <a href="mailto:505350617@qq.com" class="about-social"><i class="fas fa-envelope"></i> Email</a>
      <a href="https://wpa.qq.com/msgrd?v=3&amp;uin=505350617" class="about-social" target="_blank" rel="noopener noreferrer"><i class="fab fa-qq"></i> QQ</a>
      <a href="/links/" class="about-social"><i class="fas fa-link"></i> 友链</a>
    </div>
  </section>

  <!-- 数据 -->
  <section class="about-stats">
    <div class="about-stat"><div class="about-stat-val">38</div><div class="about-stat-label">已写文章</div></div>
    <div class="about-stat"><div class="about-stat-val">∞</div><div class="about-stat-label">咖啡消耗</div></div>
    <div class="about-stat"><div class="about-stat-val">99<small>Lv.</small></div><div class="about-stat-label">摸鱼等级</div></div>
    <div class="about-stat"><div class="about-stat-val">0<small>已修复</small></div><div class="about-stat-label">线上 Bug</div></div>
  </section>

  <!-- 我在做什么 + 技术栈 -->
  <section class="about-grid">
    <div class="about-panel gl-card">
      <h2 class="gl-sec-title">我在做什么</h2>
      <div class="about-do-list">
        <div class="about-do">
          <span class="about-do-icon"><i class="fas fa-code"></i></span>
          <div><div class="about-do-title">写代码</div><div class="about-do-desc">白天假装在写代码，实际上在写 bug；晚上假装在 debug。</div></div>
        </div>
        <div class="about-do">
          <span class="about-do-icon"><i class="fas fa-cloud"></i></span>
          <div><div class="about-do-title">折腾运维</div><div class="about-do-desc">Serverless、Cloudflare、半夜三点部署服务是常态。</div></div>
        </div>
        <div class="about-do">
          <span class="about-do-icon"><i class="fas fa-pen-nib"></i></span>
          <div><div class="about-do-title">写博客</div><div class="about-do-desc">踩过的坑和学到的东西，在忘掉之前赶紧记下来。</div></div>
        </div>
      </div>
    </div>
    <div class="about-panel gl-card">
      <h2 class="gl-sec-title">技术栈</h2>
      <div class="about-stack-group">
        <div class="about-stack-label">语言</div>
        <div class="about-tags">
          <span class="about-tag">Python</span><span class="about-tag">JavaScript</span><span class="about-tag">Rust</span><span class="about-tag">SQL</span>
        </div>
      </div>
      <div class="about-stack-group">
        <div class="about-stack-label">前端</div>
        <div class="about-tags">
          <span class="about-tag">Hexo</span><span class="about-tag">Vue</span><span class="about-tag">CSS</span>
        </div>
      </div>
      <div class="about-stack-group">
        <div class="about-stack-label">运维 · 云 · 其他</div>
        <div class="about-tags">
          <span class="about-tag">Linux</span><span class="about-tag">Cloudflare</span><span class="about-tag">Docker</span><span class="about-tag">AI</span>
        </div>
      </div>
    </div>
  </section>

  <!-- 简介正文 -->
  <section class="about-prose gl-card">
    <h2 class="gl-sec-title">关于我</h2>
    <p>嗨，我是 <strong>水星引力</strong>。一个被代码选中的普通少年（自封的）。技能树严重偏科：前端勉强能看，后端勉强能跑，运维勉强没崩 —— 唯一点满的技能，是「在凌晨三点找到最后一个分号」。</p>
    <p>人生信条：<code>只要我 commit 够快，bug 就追不上我。</code> 当然，更多时候现实是下面这样。</p>
    <div class="about-quote">
      “Code is cheap, show me the bug.”
      <cite>—— 每一个在凌晨 debug 的程序员</cite>
    </div>
    <details class="about-details">
      <summary>🌌 中二病发作时的自我介绍（点击展开）</summary>
      <p>吾乃降临于无尽虚空中的观测者，曾亲手封印过三个崩坏的宇宙。右手缠绕着连神都畏惧的“黑炎龙”，为了守护这个世界的平衡，我自愿将力量封印在左眼。如果你在深夜看到我的 ID 亮起，请记住 —— 那不是在线，而是次元裂缝的共鸣。</p>
    </details>
  </section>

  <!-- 关于博客 + 联系方式 -->
  <section class="about-contact gl-card">
    <h2 class="gl-sec-title">关于这个博客 &amp; 联系方式</h2>
    <p style="color:var(--text-secondary);line-height:1.8;margin:0 0 16px;">
      这里是水星引力的秘密基地（本质是一个 Hexo 博客），记录我踩过的坑、学到的东西，以及凌晨三点的瞎折腾。想聊天、想帮我 debug，或者想交换友链，都可以找到我：
    </p>
    <div class="about-contact-grid">
      <a href="https://github.com/Shi-xiaotong" class="about-contact-card" target="_blank" rel="noopener noreferrer">
        <span class="about-contact-icon"><i class="fab fa-github"></i></span>
        <span><span class="about-contact-name">GitHub</span><span class="about-contact-sub">看我写的烂代码</span></span>
      </a>
      <a href="mailto:505350617@qq.com" class="about-contact-card">
        <span class="about-contact-icon"><i class="fas fa-envelope"></i></span>
        <span><span class="about-contact-name">Email</span><span class="about-contact-sub">505350617@qq.com</span></span>
      </a>
      <a href="https://wpa.qq.com/msgrd?v=3&amp;uin=505350617" class="about-contact-card" target="_blank" rel="noopener noreferrer">
        <span class="about-contact-icon"><i class="fab fa-qq"></i></span>
        <span><span class="about-contact-name">QQ</span><span class="about-contact-sub">最原始的联系方式</span></span>
      </a>
    </div>
  </section>

  <div class="about-foot">
    本站基于 <a href="https://hexo.io/" target="_blank" rel="noopener noreferrer">Hexo</a> + Butterfly 搭建，看板娘来自 <a href="https://github.com/stevenjoezhang/live2d-widget" target="_blank" rel="noopener noreferrer">Live2D Widget</a>（模型版权归 bilibili 所有，如有侵权请联系删除）。<br>
    背景音乐来自 <a href="https://v.douyin.com/dASj3_YY95A/" target="_blank" rel="noopener noreferrer">Bogo Cat 猫猫乐队</a> 的翻唱。感谢这些优秀的开源项目与作者。
  </div>

</div>
