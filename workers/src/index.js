// 博客认证 Worker：登录、注册、OAuth、个人资料与账号管理。

var CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Admin-Secret"
};

var CSP = {
  "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://img.233002.xyz https://*.cfassets.io https://*.googleusercontent.com https://*.githubusercontent.com; font-src 'self' data:; connect-src 'self' https://ai.233002.xyz https://api.github.com https://accounts.google.com https://oauth.githubusercontent.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
};

function mergeHeaders(...objs) {
  const merged = {};
  for (const obj of objs) {
    if (obj) Object.assign(merged, obj);
  }
  return merged;
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: mergeHeaders(CORS, CSP, { "Content-Type": "application/json; charset=utf-8" })
  });
}

function notFound() {
  return jsonResponse({ error: "Not Found" }, 404);
}

function badRequest(msg) {
  return jsonResponse({ error: msg }, 400);
}

function unauthorized(msg = "Unauthorized") {
  return jsonResponse({ error: msg }, 401);
}

function redirect(url) {
  return Response.redirect(url, 302);
}

function generateToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// ─── New auth utilities ───────────────────────────────────────────────────────

function generateId() {
  return crypto.randomUUID();
}

function generateCode() {
  const range = 900000;
  const limit = Math.floor(0x100000000 / range) * range;
  const buf = new Uint32Array(1);
  let n;
  do {
    crypto.getRandomValues(buf);
    n = buf[0];
  } while (n >= limit);
  return String(100000 + (n % range));
}

// D1 的 datetime('now') 使用 UTC 的 'YYYY-MM-DD HH:MM:SS' 文本。
// 必须保持同一格式，否则字符串比较会把 ISO 里的 'T' 当成更大字符，导致验证码不过期。
function sqliteUtc(offsetMinutes = 0) {
  return new Date(Date.now() + offsetMinutes * 60000)
    .toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
}

async function hashPassword(password) {
  const encoder = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const hash = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial, 256
  );
  const saltHex = Array.from(salt).map(b => b.toString(16).padStart(2, '0')).join('');
  const hashHex = Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
  return `pbkdf2:sha256:100000:${saltHex}:${hashHex}`;
}

async function verifyPassword(password, stored) {
  const parts = stored.split(':');
  if (parts[0] !== 'pbkdf2' || parts[1] !== 'sha256') return false;
  const iterations = parseInt(parts[2], 10);
  const salt = new Uint8Array(parts[3].match(/.{2}/g).map(b => parseInt(b, 16)));
  const storedHash = parts[4];
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const hash = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial, 256
  );
  const hashHex = Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
  return hashHex === storedHash;
}

// ─── Brute-force protection ──────────────────────────────────────────────────

var ATTEMPT_LIMITS = {
  login: { max: 5, lockMinutes: 15 },
  verifycode: { max: 5, lockMinutes: 15 },
  registerverify: { max: 5, lockMinutes: 15 },
  resetverify: { max: 5, lockMinutes: 15 },
};

// Returns a human-readable lockout message, or null when the key is free to try.
async function checkLockout(env, kind, key) {
  const row = await env.DB.prepare(
    "SELECT locked_until FROM api_attempts WHERE kind = ?1 AND key = ?2"
  ).bind(kind, key).first();
  if (!row || !row.locked_until) return null;
  const until = new Date(row.locked_until).getTime();
  if (until <= Date.now()) {
    // 锁定到期后清空失败计数，否则之后任意一次失败都会立刻重新锁定账号。
    await env.DB.prepare("DELETE FROM api_attempts WHERE kind = ?1 AND key = ?2").bind(kind, key).run();
    return null;
  }
  const mins = Math.ceil((until - Date.now()) / 60000);
  return `尝试次数过多，请在 ${mins} 分钟后重试`;
}

// Increments the failure counter; locks the key once the limit is reached.
async function recordFailure(env, kind, key) {
  const cfg = ATTEMPT_LIMITS[kind] || { max: 5, lockMinutes: 15 };
  const row = await env.DB.prepare(
    "SELECT failures FROM api_attempts WHERE kind = ?1 AND key = ?2"
  ).bind(kind, key).first();
  const failures = (row ? row.failures : 0) + 1;
  const lockedUntil = failures >= cfg.max
    ? new Date(Date.now() + cfg.lockMinutes * 60000).toISOString()
    : null;
  await env.DB.prepare(
    `INSERT INTO api_attempts (kind, key, failures, locked_until, last_attempt)
     VALUES (?1, ?2, ?3, ?4, datetime('now'))
     ON CONFLICT(kind, key) DO UPDATE SET
       failures = excluded.failures,
       locked_until = COALESCE(excluded.locked_until, api_attempts.locked_until),
       last_attempt = excluded.last_attempt`
  ).bind(kind, key, failures, lockedUntil).run();
  if (lockedUntil) return { locked: true, remaining: 0 };
  return { locked: false, remaining: cfg.max - failures };
}

async function clearAttempts(env, kind, key) {
  await env.DB.prepare(
    "DELETE FROM api_attempts WHERE kind = ?1 AND key = ?2"
  ).bind(kind, key).run();
}

async function sendEmail(env, to, subject, html) {
  const key = env.RESEND_API_KEY;
  if (!key) {
    console.error('[email] RESEND_API_KEY 未配置，邮件未发送');
    throw new Error('邮件服务未配置（RESEND_API_KEY 缺失）');
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_FROM || '水星引力m 博客 <noreply@233002.xyz>', to, subject, html }),
  });
  if (!res.ok) {
    const err = await res.text();
    console.error('[email] send failed:', err.slice(0, 500));
    throw new Error('邮件发送失败');
  }
}

// ─── Database migration ───────────────────────────────────────────────────────

async function migrateDatabase(env) {
  const addColumn = async (table, column, definition) => {
    try {
      await env.DB.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`).run();
    } catch (e) {
      // 列已存在，忽略
    }
  };
  for (const [column, definition] of [
    ['id', 'TEXT'],
    ['password_hash', 'TEXT'], ['display_name', 'TEXT'], ['avatar_url', 'TEXT'],
    ['website', 'TEXT'], ['created_at', 'TEXT'], ['updated_at', 'TEXT'],
    ['auth_type', 'TEXT'], ['auth_id', 'TEXT'],
  ]) {
    await addColumn('anime_users', column, definition);
  }
  // 旧库可能缺少这两列；新代码会显式写入，因此允许为空。
  await addColumn('anime_sessions', 'id', 'TEXT');
  await addColumn('anime_sessions', 'user_id', 'TEXT');
}

async function ensureTables(env) {
  // Core auth tables
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS anime_users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT,
    display_name TEXT,
    avatar_url TEXT,
    website TEXT,
    auth_type TEXT,
    auth_id TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    last_login TEXT
  )`).run();

  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS anime_user_auth_methods (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    auth_type TEXT NOT NULL,
    auth_id TEXT NOT NULL,
    linked_at TEXT DEFAULT (datetime('now')),
    UNIQUE(auth_type, auth_id)
  )`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_aum_email ON anime_user_auth_methods(email)`).run();

  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS anime_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    email TEXT NOT NULL,
    token TEXT UNIQUE NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
  )`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_as_token ON anime_sessions(token)`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_as_user ON anime_sessions(user_id)`).run();

  // Verification / password reset codes
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS anime_password_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    code TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'register',
    used INTEGER DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  )`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_apc_email ON anime_password_codes(email, code)`).run();

  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS anime_verify_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    code TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  )`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_avc_email ON anime_verify_codes(email)`).run();

  // 一次性 OAuth state（防登录 CSRF）
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS oauth_states (
    state TEXT PRIMARY KEY,
    link_token TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`).run();

  // Brute-force protection: failure counters per (kind, key)
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS api_attempts (
    kind TEXT NOT NULL,
    key TEXT NOT NULL,
    failures INTEGER DEFAULT 0,
    locked_until TEXT,
    last_attempt TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (kind, key)
  )`).run();
}

// ─── Existing auth helpers ────────────────────────────────────────────────────

var ADJECTIVES = ["快乐的", "勇敢的", "聪明的", "温柔的", "酷酷的", "可爱的", "神秘的", "闪耀的", "安静的", "热情的", "优雅的", "调皮的", "幸运的", "自由的", "梦幻的", "星空的", "月光的", "阳光的", "微风的", "彩虹的"];
var NOUNS = ["小猫", "小狗", "兔子", "狐狸", "熊猫", "海豚", "天鹅", "蝴蝶", "松鼠", "企鹅", "白鸽", "鲸鱼", "猎鹰", "鹿", "狮子", "老虎", "龙", "凤凰", "独角兽", "精灵"];

function generateRandomName() {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const num = Math.floor(Math.random() * 1000);
  return adj + noun + (num < 100 ? String(num) : "");
}

async function getAuthEmail(env, request) {
  const auth = request.headers.get("Authorization");
  if (!auth || !auth.startsWith("Bearer ")) return null;
  const token = auth.slice(7);
  const session = await env.DB.prepare(
    "SELECT email FROM anime_sessions WHERE token = ?1 AND expires_at > datetime('now')"
  ).bind(token).first();
  return session ? session.email : null;
}

async function upsertUser(env, email, authType, authId, displayName, avatarUrl) {
  const existing = await env.DB.prepare("SELECT email FROM anime_users WHERE email = ?").bind(email).first();
  if (existing) {
    await env.DB.prepare(
      "UPDATE anime_users SET last_login = datetime('now'), auth_type = ?1, auth_id = ?2, display_name = COALESCE(NULLIF(?3,''), display_name), avatar_url = COALESCE(NULLIF(?4,''), avatar_url), updated_at = datetime('now') WHERE email = ?5"
    ).bind(authType, authId, displayName || "", avatarUrl || "", email).run();
  } else {
    const name = displayName || generateRandomName();
    await env.DB.prepare(
      "INSERT INTO anime_users (id, email, auth_type, auth_id, display_name, avatar_url, created_at, last_login, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, datetime('now'), datetime('now'), datetime('now'))"
    ).bind(generateId(), email, authType, authId, name, avatarUrl || "").run();
  }
  await env.DB.prepare(
    "INSERT OR IGNORE INTO anime_user_auth_methods (email, auth_type, auth_id) VALUES (?1, ?2, ?3)"
  ).bind(email, authType, authId).run();
}

async function createSession(env, email) {
  const token = generateToken();
  const user = await env.DB.prepare("SELECT id FROM anime_users WHERE email = ?1").bind(email).first();
  await env.DB.prepare(
    "INSERT INTO anime_sessions (id, user_id, email, token, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, datetime('now'), datetime('now', '+30 days'))"
  ).bind(generateId(), user?.id || email, email, token).run();
  return token;
}

// ─── New auth handlers ────────────────────────────────────────────────────────

async function handleRegister(env, request) {
  const { email, type } = await request.json();
  if (!email || email.indexOf('@') < 0) return badRequest('请输入有效邮箱');
  const normalized = email.toLowerCase().trim();

  const existing = await env.DB.prepare("SELECT email FROM anime_users WHERE email = ?").bind(normalized).first();
  if (existing) return badRequest('该邮箱已注册，请直接登录');

  const recent = await env.DB.prepare(
    "SELECT created_at FROM anime_password_codes WHERE email = ?1 AND type = 'register' AND created_at > datetime('now', '-60 seconds')"
  ).bind(normalized).first();
  if (recent) return badRequest('请等待60秒后再试');

  const code = generateCode();
  const expiresAt = sqliteUtc(10);
  await env.DB.prepare(
    `UPDATE anime_password_codes SET used = 1 WHERE email = ? AND type = 'register' AND used = 0`
  ).bind(normalized).run();
  await env.DB.prepare(
    "INSERT INTO anime_password_codes (email, code, type, expires_at) VALUES (?1, ?2, 'register', ?3)"
  ).bind(normalized, code, expiresAt).run();

  const htmlContent = `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
    <h2 style="color:#ffd93d">水星引力m Blog</h2>
    <p>您的注册验证码为：</p>
    <div style="font-size:32px;letter-spacing:8px;font-weight:700;color:#ffd93d;background:#1a1a2e;padding:16px;text-align:center;border-radius:8px;margin:16px 0">${code}</div>
    <p style="color:#888">验证码有效期为10分钟，请勿泄露给他人。</p>
  </div>`;

  try {
    await sendEmail(env, normalized, '注册 水星引力m Blog', htmlContent);
  } catch (e) {
    return badRequest('邮件发送失败，请稍后重试');
  }
  return jsonResponse({ success: true, dev_code: env.DEV_MODE === "true" ? code : undefined });
}

async function handleRegisterVerify(env, request) {
  const { email, code, password } = await request.json();
  if (!email || !code || !password) return badRequest('请填写完整信息');
  if (password.length < 6) return badRequest('密码至少6位');
  const normalized = email.toLowerCase().trim();

  const locked = await checkLockout(env, 'registerverify', normalized);
  if (locked) {
    await env.DB.prepare(`UPDATE anime_password_codes SET used = 1 WHERE email = ? AND type = 'register'`).bind(normalized).run();
    return jsonResponse({ error: locked, locked: true }, 429);
  }

  const existing = await env.DB.prepare("SELECT email FROM anime_users WHERE email = ?").bind(normalized).first();
  if (existing) return badRequest('该邮箱已注册');

  const vc = await env.DB.prepare(
    `SELECT id, code FROM anime_password_codes WHERE email = ? AND type = 'register' AND used = 0 AND expires_at > datetime('now') ORDER BY created_at DESC LIMIT 1`
  ).bind(normalized).first();
  if (!vc) return badRequest('验证码已过期，请重新获取');
  if (vc.code !== code) {
    const r = await recordFailure(env, 'registerverify', normalized);
    if (r.locked) {
      await env.DB.prepare(`UPDATE anime_password_codes SET used = 1 WHERE id = ?`).bind(vc.id).run();
      return jsonResponse({ error: '验证码错误次数过多，请重新获取', locked: true }, 429);
    }
    return jsonResponse({ error: `验证码错误，还可尝试 ${r.remaining} 次`, remaining: r.remaining }, 400);
  }
  await clearAttempts(env, 'registerverify', normalized);

  await env.DB.prepare(`UPDATE anime_password_codes SET used = 1 WHERE id = ?`).bind(vc.id).run();

  const passwordHash = await hashPassword(password);
  const name = generateRandomName();
  await env.DB.prepare(
    "INSERT INTO anime_users (id, email, auth_type, password_hash, display_name, created_at, last_login, updated_at) VALUES (?1, ?2, 'email', ?3, ?4, datetime('now'), datetime('now'), datetime('now'))"
  ).bind(generateId(), normalized, passwordHash, name).run();

  const sessionToken = await createSession(env, normalized);
  const user = await env.DB.prepare("SELECT email, display_name, avatar_url, created_at FROM anime_users WHERE email = ?").bind(normalized).first();
  return jsonResponse({ token: sessionToken, user });
}

async function handleLogin(env, request) {
  const { email, password } = await request.json();
  if (!email || !password) return badRequest('请输入邮箱和密码');
  const normalized = email.toLowerCase().trim();

  const locked = await checkLockout(env, 'login', normalized);
  if (locked) return jsonResponse({ error: locked, locked: true }, 429);

  const user = await env.DB.prepare("SELECT * FROM anime_users WHERE email = ?").bind(normalized).first();
  if (!user) return badRequest('邮箱未注册');

  if (!user.password_hash) {
    return jsonResponse({ error: '请使用 OAuth 登录或重置密码', need_reset: true });
  }

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    const r = await recordFailure(env, 'login', normalized);
    if (r.locked) return jsonResponse({ error: '密码错误次数过多，账号已锁定 15 分钟', locked: true }, 429);
    return jsonResponse({ error: `密码错误，还可尝试 ${r.remaining} 次`, remaining: r.remaining }, 400);
  }
  await clearAttempts(env, 'login', normalized);

  await env.DB.prepare("UPDATE anime_users SET last_login = datetime('now') WHERE email = ?").bind(normalized).run();
  const sessionToken = await createSession(env, normalized);
  return jsonResponse({
    token: sessionToken,
    user: { email: user.email, display_name: user.display_name, avatar_url: user.avatar_url, created_at: user.created_at },
  });
}

async function handleChangePassword(env, request) {
  const email = await getAuthEmail(env, request);
  if (!email) return unauthorized();

  const { old_password, new_password } = await request.json();
  if (!new_password) return badRequest('请填写新密码');
  if (new_password.length < 6) return badRequest('密码至少6位');

  const user = await env.DB.prepare("SELECT password_hash FROM anime_users WHERE email = ?").bind(email).first();

  if (user && user.password_hash) {
    if (!old_password) return badRequest('请填写当前密码');
    const valid = await verifyPassword(old_password, user.password_hash);
    if (!valid) return badRequest('当前密码错误');
  }

  const newHash = await hashPassword(new_password);
  await env.DB.prepare("UPDATE anime_users SET password_hash = ?, updated_at = datetime('now') WHERE email = ?").bind(newHash, email).run();
  return jsonResponse({ success: true, message: '密码设置成功' });
}

async function handlePasswordReset(env, request) {
  const { email, type } = await request.json();
  if (!email || email.indexOf('@') < 0) return badRequest('请输入有效邮箱');
  const normalized = email.toLowerCase().trim();

  const existing = await env.DB.prepare("SELECT email FROM anime_users WHERE email = ?").bind(normalized).first();
  if (!existing) return badRequest('该邮箱未注册');

  const recent = await env.DB.prepare(
    "SELECT created_at FROM anime_password_codes WHERE email = ?1 AND type = 'reset' AND created_at > datetime('now', '-60 seconds')"
  ).bind(normalized).first();
  if (recent) return badRequest('请等待60秒后再试');

  const code = generateCode();
  const expiresAt = sqliteUtc(10);
  await env.DB.prepare(
    `UPDATE anime_password_codes SET used = 1 WHERE email = ? AND type = 'reset' AND used = 0`
  ).bind(normalized).run();
  await env.DB.prepare(
    "INSERT INTO anime_password_codes (email, code, type, expires_at) VALUES (?1, ?2, 'reset', ?3)"
  ).bind(normalized, code, expiresAt).run();

  const htmlContent = `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
    <h2 style="color:#ffd93d">水星引力m Blog</h2>
    <p>您的重置密码验证码为：</p>
    <div style="font-size:32px;letter-spacing:8px;font-weight:700;color:#ffd93d;background:#1a1a2e;padding:16px;text-align:center;border-radius:8px;margin:16px 0">${code}</div>
    <p style="color:#888">验证码有效期为10分钟，请勿泄露给他人。</p>
  </div>`;

  try {
    await sendEmail(env, normalized, '重置密码 - 水星引力m Blog', htmlContent);
  } catch (e) {
    return badRequest('邮件发送失败，请稍后重试');
  }
  return jsonResponse({ success: true, dev_code: env.DEV_MODE === "true" ? code : undefined });
}

async function handlePasswordResetVerify(env, request) {
  const { email, code, password } = await request.json();
  if (!email || !code || !password) return badRequest('请填写完整信息');
  if (password.length < 6) return badRequest('密码至少6位');
  const normalized = email.toLowerCase().trim();

  const locked = await checkLockout(env, 'resetverify', normalized);
  if (locked) {
    await env.DB.prepare(`UPDATE anime_password_codes SET used = 1 WHERE email = ? AND type = 'reset'`).bind(normalized).run();
    return jsonResponse({ error: locked, locked: true }, 429);
  }

  const user = await env.DB.prepare("SELECT email FROM anime_users WHERE email = ?").bind(normalized).first();
  if (!user) return badRequest('该邮箱未注册');

  const vc = await env.DB.prepare(
    `SELECT id, code FROM anime_password_codes WHERE email = ? AND type = 'reset' AND used = 0 AND expires_at > datetime('now') ORDER BY created_at DESC LIMIT 1`
  ).bind(normalized).first();
  if (!vc) return badRequest('验证码已过期，请重新获取');
  if (vc.code !== code) {
    const r = await recordFailure(env, 'resetverify', normalized);
    if (r.locked) {
      await env.DB.prepare(`UPDATE anime_password_codes SET used = 1 WHERE id = ?`).bind(vc.id).run();
      return jsonResponse({ error: '验证码错误次数过多，请重新获取', locked: true }, 429);
    }
    return jsonResponse({ error: `验证码错误，还可尝试 ${r.remaining} 次`, remaining: r.remaining }, 400);
  }
  await clearAttempts(env, 'resetverify', normalized);

  await env.DB.prepare(`UPDATE anime_password_codes SET used = 1 WHERE id = ?`).bind(vc.id).run();

  const newHash = await hashPassword(password);
  await env.DB.prepare("UPDATE anime_users SET password_hash = ?, updated_at = datetime('now') WHERE email = ?").bind(newHash, normalized).run();

  const sessionToken = await createSession(env, normalized);
  const userData = await env.DB.prepare("SELECT email, display_name, avatar_url, created_at FROM anime_users WHERE email = ?").bind(normalized).first();
  return jsonResponse({ token: sessionToken, user: userData });
}

// ─── Existing auth handlers (modified) ────────────────────────────────────────

async function handleSendCode(env, request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return badRequest("Invalid JSON");
  }
  const { email } = body;
  if (!email || !email.includes("@")) return badRequest("Valid email required");
  const normalizedEmail = email.toLowerCase().trim();
  const recent = await env.DB.prepare(
    "SELECT created_at FROM anime_verify_codes WHERE email = ?1 AND created_at > datetime('now', '-60 seconds')"
  ).bind(normalizedEmail).first();
  if (recent) return badRequest("请等待60秒后再试");
  const code = generateCode();
  await env.DB.prepare(
    "INSERT OR REPLACE INTO anime_verify_codes (email, code, created_at) VALUES (?1, ?2, datetime('now'))"
  ).bind(normalizedEmail, code).run();
  if (env.DEV_MODE !== "true") {
    const html = `<div style="font-family:sans-serif;max-width:400px;margin:0 auto;padding:20px"><h2 style="color:#ffd93d">水星引力m 博客</h2><p>你的登录验证码是：</p><div style="font-size:32px;font-weight:bold;letter-spacing:8px;padding:16px;background:#1a1a2e;border-radius:8px;text-align:center;color:#ffd93d">${code}</div><p style="color:#888;font-size:13px">验证码 5 分钟内有效，请勿泄露给他人。</p></div>`;
    try {
      await sendEmail(env, normalizedEmail, "登录验证码 - 水星引力m 博客", html);
    } catch {
      return jsonResponse({ error: "邮件发送失败，请稍后重试" }, 500);
    }
  }
  return jsonResponse({ success: true, ...env.DEV_MODE === "true" ? { dev_code: code } : {} });
}

async function handleVerifyCode(env, request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return badRequest("Invalid JSON");
  }
  const { email, code } = body;
  if (!email || !code) return badRequest("Email and code required");
  const normalizedEmail = email.toLowerCase().trim();
  const locked = await checkLockout(env, 'verifycode', normalizedEmail);
  if (locked) {
    await env.DB.prepare("DELETE FROM anime_verify_codes WHERE email = ?").bind(normalizedEmail).run();
    return jsonResponse({ error: locked, locked: true }, 429);
  }

  const record = await env.DB.prepare(
    "SELECT code, created_at FROM anime_verify_codes WHERE email = ?"
  ).bind(normalizedEmail).first();
  if (!record) return badRequest("请先获取验证码");
  if (record.code !== code) {
    const r = await recordFailure(env, 'verifycode', normalizedEmail);
    if (r.locked) {
      await env.DB.prepare("DELETE FROM anime_verify_codes WHERE email = ?").bind(normalizedEmail).run();
      return jsonResponse({ error: "验证码错误次数过多，请重新获取", locked: true }, 429);
    }
    return jsonResponse({ error: `验证码错误，还可尝试 ${r.remaining} 次`, remaining: r.remaining }, 400);
  }
  await clearAttempts(env, 'verifycode', normalizedEmail);
  const codeTime = (new Date(record.created_at + "Z")).getTime();
  if (Date.now() - codeTime > 5 * 60 * 1000) return badRequest("验证码已过期，请重新获取");
  await env.DB.prepare("DELETE FROM anime_verify_codes WHERE email = ?").bind(normalizedEmail).run();
  await upsertUser(env, normalizedEmail, "email", `email:${normalizedEmail}`, "", "");
  const sessionToken = await createSession(env, normalizedEmail);
  const user = await env.DB.prepare("SELECT email, display_name, avatar_url FROM anime_users WHERE email = ?").bind(normalizedEmail).first();
  return jsonResponse({ token: sessionToken, user });
}

async function handleAuthMe(env, request) {
  const email = await getAuthEmail(env, request);
  if (!email) return unauthorized();
  const user = await env.DB.prepare(
    "SELECT email, display_name, avatar_url, website, created_at, last_login FROM anime_users WHERE email = ?"
  ).bind(email).first();
  if (!user) return unauthorized("User not found");
  const { results: linked } = await env.DB.prepare(
    "SELECT auth_type, auth_id, linked_at FROM anime_user_auth_methods WHERE email = ?"
  ).bind(email).all();
  const hasPassword = await env.DB.prepare("SELECT password_hash FROM anime_users WHERE email = ?").bind(email).first();
  return jsonResponse({ user, linked: linked || [], has_password: !!hasPassword?.password_hash });
}

async function handleAuthLogout(env, request) {
  const auth = request.headers.get("Authorization");
  if (auth && auth.startsWith("Bearer ")) {
    await env.DB.prepare("DELETE FROM anime_sessions WHERE token = ?").bind(auth.slice(7)).run();
  }
  return jsonResponse({ success: true });
}

async function handleProfile(env, request) {
  const email = await getAuthEmail(env, request);
  if (!email) return unauthorized();
  if (request.method === "GET") {
      const user = await env.DB.prepare(
        "SELECT email, display_name, avatar_url, website, created_at, last_login FROM anime_users WHERE email = ?"
      ).bind(email).first();
    if (!user) return unauthorized("User not found");
    return jsonResponse({ user });
  }
  if (request.method === "PUT") {
    let body;
    try {
      body = await request.json();
    } catch {
      return badRequest("Invalid JSON");
    }
    const { display_name, avatar_url, website } = body;
        if (display_name !== void 0) {
          await env.DB.prepare("UPDATE anime_users SET display_name = ?1, updated_at = datetime('now') WHERE email = ?2").bind(display_name.trim() || "", email).run();
        }
        if (avatar_url !== void 0) {
          await env.DB.prepare("UPDATE anime_users SET avatar_url = ?1, updated_at = datetime('now') WHERE email = ?2").bind(avatar_url, email).run();
        }
        if (website !== void 0) {
          await env.DB.prepare("UPDATE anime_users SET website = ?1, updated_at = datetime('now') WHERE email = ?2").bind(website.trim() || "", email).run();
        }
        const user = await env.DB.prepare("SELECT email, display_name, avatar_url, website, created_at FROM anime_users WHERE email = ?").bind(email).first();
    return jsonResponse({ success: true, user });
  }
  return badRequest("Method not allowed");
}

async function handleUnlinkAccount(env, request) {
  const email = await getAuthEmail(env, request);
  if (!email) return unauthorized();
  let body;
  try {
    body = await request.json();
  } catch {
    return badRequest("Invalid JSON");
  }
  const { type } = body;
  if (!type || !["github", "google"].includes(type)) return badRequest("Invalid auth type");
  const { results: methods } = await env.DB.prepare(
    "SELECT auth_type FROM anime_user_auth_methods WHERE email = ?"
  ).bind(email).all();
  const hasPassword = await env.DB.prepare("SELECT password_hash FROM anime_users WHERE email = ?").bind(email).first();
  const totalMethods = (methods?.length || 0) + (hasPassword?.password_hash ? 1 : 0);
  if (totalMethods < 2) return badRequest("至少需要保留一种登录方式");
  await env.DB.prepare(
    "DELETE FROM anime_user_auth_methods WHERE email = ?1 AND auth_type = ?2"
  ).bind(email, type).run();
  const user = await env.DB.prepare("SELECT auth_type FROM anime_users WHERE email = ?").bind(email).first();
  if (user && user.auth_type === type) {
    const remaining = methods.filter((m) => m.auth_type !== type);
    if (remaining.length > 0) {
      await env.DB.prepare("UPDATE anime_users SET auth_type = ?1 WHERE email = ?2").bind(remaining[0].auth_type, email).run();
    }
  }
  return jsonResponse({ success: true });
}

async function handleDeleteAccount(env, request) {
  const email = await getAuthEmail(env, request);
  if (!email) return unauthorized();

  const { password } = await request.json();
  const user = await env.DB.prepare("SELECT password_hash FROM anime_users WHERE email = ?").bind(email).first();
  if (user?.password_hash) {
    if (!password) return badRequest('需要输入密码确认注销');
    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) return badRequest('密码错误');
  }

  await env.DB.prepare("DELETE FROM anime_user_auth_methods WHERE email = ?").bind(email).run();
  await env.DB.prepare("DELETE FROM anime_sessions WHERE email = ?").bind(email).run();
  await env.DB.prepare("DELETE FROM anime_users WHERE email = ?").bind(email).run();
  return jsonResponse({ success: true });
}

// ─── OAuth handlers ──────────────────────────────────────────────────────────

async function saveOAuthState(env, state, linkToken) {
  await env.DB.prepare(
    "INSERT INTO oauth_states (state, link_token, created_at) VALUES (?1, ?2, datetime('now'))"
  ).bind(state, linkToken || "").run();
}

// 返回 null 表示 state 无效/过期；返回字符串（可能为空）表示有效。
async function consumeOAuthState(env, state) {
  if (!state) return null;
  const row = await env.DB.prepare(
    "SELECT link_token, created_at FROM oauth_states WHERE state = ?1"
  ).bind(state).first();
  await env.DB.prepare("DELETE FROM oauth_states WHERE state = ?1").bind(state).run();
  if (!row) return null;
  const created = new Date(row.created_at.replace(' ', 'T') + 'Z').getTime();
  if (!Number.isFinite(created) || Date.now() - created > 10 * 60 * 1000) return null;
  return row.link_token || "";
}

async function handleGithubLogin(env, url) {
  const linkToken = url.searchParams.get("link_token") || "";
  const state = generateToken().slice(0, 16);
  await saveOAuthState(env, state, linkToken);
  const params = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: `${env.WORKER_URL}/api/auth/github/callback`,
    scope: "read:user user:email",
    state
  });
  return redirect(`https://github.com/login/oauth/authorize?${params}`);
}

async function handleGithubCallback(env, url) {
  const code = url.searchParams.get("code");
  if (!code) return badRequest("Missing code");
  const stateRaw = url.searchParams.get("state") || "";
  const linkToken = await consumeOAuthState(env, stateRaw);
  if (linkToken === null) return badRequest("Invalid or expired OAuth state");
  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code })
  });
  const tokenData = await tokenRes.json();
  if (!tokenData.access_token) return badRequest("GitHub auth failed");
  const [userRes, emailRes] = await Promise.all([
    fetch("https://api.github.com/user", { headers: { Authorization: `Bearer ${tokenData.access_token}`, "User-Agent": "my-blog-auth" } }),
    fetch("https://api.github.com/user/emails", { headers: { Authorization: `Bearer ${tokenData.access_token}`, "User-Agent": "my-blog-auth" } })
  ]);
  const ghUser = await userRes.json();
  const emails = await emailRes.json();
  const primaryEmail = (emails.find((e) => e.primary && e.verified) || emails.find((e) => e.verified) || {}).email || `github_${ghUser.id}@users.233002.xyz`;
  const authId = `github:${ghUser.id}`;
  if (linkToken) {
    const linkSession = await env.DB.prepare("SELECT email FROM anime_sessions WHERE token = ?1 AND expires_at > datetime('now')").bind(linkToken).first();
    if (linkSession) {
      const existingEmail = linkSession.email;
      const existingLink = await env.DB.prepare("SELECT email FROM anime_user_auth_methods WHERE auth_type = 'github' AND auth_id = ?").bind(authId).first();
      if (existingLink && existingLink.email !== existingEmail) {
        return redirect(`${env.SITE_URL || "https://www.233002.xyz"}/user/?error=github_already_linked`);
      }
      await env.DB.prepare("INSERT OR IGNORE INTO anime_user_auth_methods (email, auth_type, auth_id) VALUES (?1, 'github', ?2)").bind(existingEmail, authId).run();
      await env.DB.prepare("UPDATE anime_users SET avatar_url = COALESCE(NULLIF(avatar_url,''), ?1), updated_at = datetime('now') WHERE email = ?2 AND avatar_url = ''").bind(ghUser.avatar_url || "", existingEmail).run();
      const sessionToken2 = await createSession(env, existingEmail);
      const user2 = await env.DB.prepare("SELECT email, display_name, avatar_url FROM anime_users WHERE email = ?").bind(existingEmail).first();
      const encoded2 = encodeURIComponent(JSON.stringify({ token: sessionToken2, user: user2 }));
      return redirect(`${env.SITE_URL || "https://www.233002.xyz"}/user/?auth=${encoded2}`);
    }
  }
  // Before upsert: check if this GitHub account is already linked to an existing user
  const existingGithubLink = await env.DB.prepare("SELECT email FROM anime_user_auth_methods WHERE auth_type = 'github' AND auth_id = ?").bind(authId).first();
  if (existingGithubLink) {
    await env.DB.prepare("UPDATE anime_users SET last_login = datetime('now'), avatar_url = COALESCE(NULLIF(?1,''), avatar_url), display_name = COALESCE(NULLIF(?2,''), display_name), updated_at = datetime('now') WHERE email = ?3").bind(ghUser.avatar_url || "", ghUser.login || "", existingGithubLink.email).run();
    const sessionToken3 = await createSession(env, existingGithubLink.email);
    const user3 = await env.DB.prepare("SELECT email, display_name, avatar_url FROM anime_users WHERE email = ?").bind(existingGithubLink.email).first();
    const encoded3 = encodeURIComponent(JSON.stringify({ token: sessionToken3, user: user3 }));
    return redirect(`${env.SITE_URL || "https://www.233002.xyz"}/?auth=${encoded3}`);
  }
  await upsertUser(env, primaryEmail, "github", authId, ghUser.login || "", ghUser.avatar_url || "");
  const sessionToken = await createSession(env, primaryEmail);
  const user = await env.DB.prepare("SELECT email, display_name, avatar_url FROM anime_users WHERE email = ?").bind(primaryEmail).first();
  const encoded = encodeURIComponent(JSON.stringify({ token: sessionToken, user }));
  return redirect(`${env.SITE_URL || "https://www.233002.xyz"}/?auth=${encoded}`);
}

async function handleGoogleLogin(env, url) {
  const linkToken = url.searchParams.get("link_token") || "";
  const state = generateToken().slice(0, 16);
  await saveOAuthState(env, state, linkToken);
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${env.WORKER_URL}/api/auth/google/callback`,
    response_type: "code",
    scope: "openid email profile",
    state
  });
  return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}

async function handleGoogleCallback(env, url) {
  const code = url.searchParams.get("code");
  if (!code) return badRequest("Missing code");
  const stateRaw = url.searchParams.get("state") || "";
  const linkToken = await consumeOAuthState(env, stateRaw);
  if (linkToken === null) return badRequest("Invalid or expired OAuth state");
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${env.WORKER_URL}/api/auth/google/callback`,
      grant_type: "authorization_code"
    })
  });
  const tokenData = await tokenRes.json();
  if (!tokenData.access_token) return badRequest("Google auth failed");
  const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` }
  });
  const gUser = await userRes.json();
  if (!gUser.email) return badRequest("Google email not available");
  const authId = `google:${gUser.id}`;
  if (linkToken) {
    const linkSession = await env.DB.prepare("SELECT email FROM anime_sessions WHERE token = ?1 AND expires_at > datetime('now')").bind(linkToken).first();
    if (linkSession) {
      const existingEmail = linkSession.email;
      const existingLink = await env.DB.prepare("SELECT email FROM anime_user_auth_methods WHERE auth_type = 'google' AND auth_id = ?").bind(authId).first();
      if (existingLink && existingLink.email !== existingEmail) {
        return redirect(`${env.SITE_URL || "https://www.233002.xyz"}/user/?error=google_already_linked`);
      }
      await env.DB.prepare("INSERT OR IGNORE INTO anime_user_auth_methods (email, auth_type, auth_id) VALUES (?1, 'google', ?2)").bind(existingEmail, authId).run();
      await env.DB.prepare("UPDATE anime_users SET avatar_url = COALESCE(NULLIF(avatar_url,''), ?1), updated_at = datetime('now') WHERE email = ?2 AND avatar_url = ''").bind(gUser.picture || "", existingEmail).run();
      const sessionToken2 = await createSession(env, existingEmail);
      const user2 = await env.DB.prepare("SELECT email, display_name, avatar_url FROM anime_users WHERE email = ?").bind(existingEmail).first();
      const encoded2 = encodeURIComponent(JSON.stringify({ token: sessionToken2, user: user2 }));
      return redirect(`${env.SITE_URL || "https://www.233002.xyz"}/user/?auth=${encoded2}`);
    }
  }
  // Before upsert: check if this Google account is already linked to an existing user
  const existingGoogleLink = await env.DB.prepare("SELECT email FROM anime_user_auth_methods WHERE auth_type = 'google' AND auth_id = ?").bind(authId).first();
  if (existingGoogleLink) {
    // Already linked — log in as that user instead of creating a new one
    await env.DB.prepare("UPDATE anime_users SET last_login = datetime('now'), avatar_url = COALESCE(NULLIF(?1,''), avatar_url), display_name = COALESCE(NULLIF(?2,''), display_name), updated_at = datetime('now') WHERE email = ?3").bind(gUser.picture || "", gUser.name || "", existingGoogleLink.email).run();
    const sessionToken3 = await createSession(env, existingGoogleLink.email);
    const user3 = await env.DB.prepare("SELECT email, display_name, avatar_url FROM anime_users WHERE email = ?").bind(existingGoogleLink.email).first();
    const encoded3 = encodeURIComponent(JSON.stringify({ token: sessionToken3, user: user3 }));
    return redirect(`${env.SITE_URL || "https://www.233002.xyz"}/?auth=${encoded3}`);
  }
  await upsertUser(env, gUser.email, "google", authId, gUser.name || "", gUser.picture || "");
  const sessionToken = await createSession(env, gUser.email);
  const user = await env.DB.prepare("SELECT email, display_name, avatar_url FROM anime_users WHERE email = ?").bind(gUser.email).first();
  const encoded = encodeURIComponent(JSON.stringify({ token: sessionToken, user }));
  return redirect(`${env.SITE_URL || "https://www.233002.xyz"}/?auth=${encoded}`);
}

async function handleAdminUsers(env, request) {
  const adminSecret = request.headers.get("X-Admin-Secret");
  if (!adminSecret || adminSecret !== env.ADMIN_SECRET) return unauthorized("Admin access required");
  if (request.method === "GET") {
    const { results } = await env.DB.prepare(
      `SELECT u.email, u.auth_type, u.display_name, u.avatar_url, u.created_at, u.last_login
       FROM anime_users u ORDER BY u.last_login DESC`
    ).all();
    return jsonResponse({ users: results });
  }
  if (request.method === "DELETE") {
    const email = new URL(request.url).searchParams.get("email");
    if (!email) return badRequest("email required");
    await env.DB.prepare("DELETE FROM anime_users WHERE email = ?").bind(email).run();
    await env.DB.prepare("DELETE FROM anime_sessions WHERE email = ?").bind(email).run();
    return jsonResponse({ success: true });
  }
  return badRequest("Method not allowed");
}

// ─── Router ───────────────────────────────────────────────────────────────────

// 所有接口都只响应白名单来源，避免用户数据被任意站点读取。
var PRIVATE_PREFIXES = ["/api/"];

var ALLOWED_AUTH_ORIGINS = [
  "https://www.233002.xyz",
  "https://233002.xyz",
  "https://admin.233002.xyz",
  "http://localhost:4000",
  "http://127.0.0.1:4000",
];

function privateCors(request) {
  const origin = request.headers.get("Origin");
  const allowOrigin = origin && ALLOWED_AUTH_ORIGINS.indexOf(origin) !== -1
    ? origin
    : "https://www.233002.xyz";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": CORS["Access-Control-Allow-Methods"],
    "Access-Control-Allow-Headers": CORS["Access-Control-Allow-Headers"],
    "Access-Control-Allow-Credentials": "true",
    "Vary": "Origin",
  };
}

function withPrivateCors(res, request) {
  const headers = new Headers(res.headers);
  const cors = privateCors(request);
  for (const k of Object.keys(cors)) headers.set(k, cors[k]);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

async function handleRequest(request, env) {
    if (request.method === "OPTIONS") {
      const path = new URL(request.url).pathname;
      const corsHeaders = path.startsWith("/api/") ? privateCors(request) : CORS;
      return new Response(null, { headers: mergeHeaders(corsHeaders, CSP) });
    }

    // Run migration on each deploy (first request)
    try { await migrateDatabase(env); await ensureTables(env); } catch (e) { console.error('[migrate]', e); }

    const url = new URL(request.url);
    const path = url.pathname;

    // ── New auth routes ──
    if (path === "/api/auth/login" && request.method === "POST") return handleLogin(env, request);
    if (path === "/api/auth/register" && request.method === "POST") return handleRegister(env, request);
    if (path === "/api/auth/register/verify" && request.method === "POST") return handleRegisterVerify(env, request);
    if (path === "/api/auth/password" && request.method === "PUT") return handleChangePassword(env, request);
    if (path === "/api/auth/password/reset" && request.method === "POST") return handlePasswordReset(env, request);
    if (path === "/api/auth/password/reset/verify" && request.method === "POST") return handlePasswordResetVerify(env, request);

    // ── Existing auth routes ──
    if (path === "/api/auth/github") return handleGithubLogin(env, url);
    if (path === "/api/auth/github/callback") return handleGithubCallback(env, url);
    if (path === "/api/auth/google") return handleGoogleLogin(env, url);
    if (path === "/api/auth/google/callback") return handleGoogleCallback(env, url);
    if (path === "/api/auth/email/send" && request.method === "POST") return handleSendCode(env, request);
    if (path === "/api/auth/email/verify" && request.method === "POST") return handleVerifyCode(env, request);
    if (path === "/api/auth/me" && request.method === "GET") return handleAuthMe(env, request);
    if (path === "/api/auth/logout" && request.method === "POST") return handleAuthLogout(env, request);
    if (path === "/api/auth/profile") return handleProfile(env, request);
    if (path === "/api/auth/unlink" && request.method === "POST") return handleUnlinkAccount(env, request);
    if (path === "/api/auth/account" && request.method === "DELETE") return handleDeleteAccount(env, request);

    if (path === "/api/admin/users") return handleAdminUsers(env, request);

    return notFound();
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const isPrivate = PRIVATE_PREFIXES.some((p) => path.startsWith(p));
    const res = await handleRequest(request, env);
    return isPrivate ? withPrivateCors(res, request) : res;
  }
};
