import { scrypt, createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { KINDS, STATUSES, type Lead } from '../src/requests.ts'

const SESSION_DAYS = 14
const sha = (s: string) => createHash('sha256').update(s).digest()

class Refusal extends Error {
  code: number
  constructor(code: number, message: string) {
    super(message)
    this.code = code
  }
}

export function openDb(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS requests (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, about TEXT NOT NULL,
      source TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', value INTEGER, followUp TEXT,
      createdAt TEXT NOT NULL, firstContactAt TEXT
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY, requestId TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
      type TEXT NOT NULL, text TEXT NOT NULL, at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS events_request ON events(requestId);
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, expiresAt TEXT NOT NULL);
  `)
  return db
}

/** At most `max` tries per address in each window. */
function limiter(max: number, minutes: number) {
  const tries = new Map<string, number>()
  let ends = 0
  return (ip: string) => {
    if (Date.now() > ends) {
      tries.clear()
      ends = Date.now() + minutes * 60_000
    }
    const n = (tries.get(ip) ?? 0) + 1
    tries.set(ip, n)
    if (n > max) throw new Refusal(429, 'تعداد تلاش‌ها زیاد بود. چند دقیقه دیگر دوباره امتحان کنید.')
  }
}

/** Only a proxy on this machine is believed about who the visitor is. */
function address(req: IncomingMessage) {
  const ip = req.socket.remoteAddress ?? ''
  const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim()
  return forwarded && /^(::1|(::ffff:)?127\.)/.test(ip) ? forwarded : ip
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  // a form on another site cannot send this type, so it cannot act as the admin
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Refusal(415, 'قالب درخواست درست نیست.')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 16_384) throw new Refusal(413, 'متن ارسالی خیلی طولانی است.')
    chunks.push(chunk)
  }
  let data: unknown
  try {
    data = JSON.parse(Buffer.concat(chunks).toString())
  } catch {}
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Refusal(400, 'قالب درخواست درست نیست.')
  return data as Record<string, unknown>
}

function text(value: unknown, max: number, what: string, optional = false) {
  const s = typeof value === 'string' ? value.trim() : ''
  if (!s && !optional) throw new Refusal(400, `${what} را وارد کنید.`)
  if (s.length > max) throw new Refusal(400, `${what} خیلی طولانی است.`)
  return s
}

/** Persian and Arabic digits as Latin ones, since it depends on the keyboard which come out. */
const latin = (value: unknown) =>
  String(value ?? '').replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))

export function phoneOf(value: unknown) {
  const phone = latin(value).replace(/[\s()\-\u200c\u200e\u200f]/g, '')
  if (!/^\+?\d{8,15}$/.test(phone)) throw new Refusal(400, 'شماره تماس درست نیست. نمونه: 09123456789')
  return phone
}

export function openApi(db: DatabaseSync, password: string | undefined) {
  const owner = (process.env.ADMIN_USERNAME || 'admin').toLowerCase()
  db.exec('CREATE TABLE IF NOT EXISTS users (username TEXT PRIMARY KEY, role TEXT NOT NULL, salt TEXT NOT NULL, digest BLOB NOT NULL)')
  if (!db.prepare("SELECT 1 FROM pragma_table_info('sessions') WHERE name='username'").get()) {
    db.exec('ALTER TABLE sessions ADD COLUMN username TEXT')
  }
  const derive = (secret: string, salt: string) => new Promise<Buffer>((resolve, reject) => {
    scrypt(secret, salt, 64, (error, key) => error ? reject(error) : resolve(key))
  })
  const loginLimit = limiter(8, 15)
  const requestLimit = limiter(10, 10)
  const streams = new Set<ServerResponse>()
  const tell = (type: string, id: string) => {
    for (const stream of streams) stream.write(`event: ${type}\ndata: ${JSON.stringify(id)}\n\n`)
  }
  setInterval(() => streams.forEach((stream) => stream.write(': still here\n\n')), 25_000).unref()

  const log = (id: string, type: string, words: string, at = new Date().toISOString()) =>
    db.prepare('INSERT INTO events (requestId, type, text, at) VALUES (?, ?, ?, ?)').run(id, type, words, at)
  const find = (id: string) => {
    const lead = db.prepare('SELECT * FROM requests WHERE id = ?').get(id) as Lead | undefined
    if (!lead) throw new Refusal(404, 'این درخواست پیدا نشد.')
    return lead
  }
  const together = <T>(work: () => T) => {
    db.exec('BEGIN')
    try {
      const result = work()
      db.exec('COMMIT')
      return result
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }

  function create(data: Record<string, unknown>, source: Lead['source']) {
    const kind = String(data.kind)
    if (!KINDS.includes(kind)) throw new Refusal(400, 'نوع پروژه را انتخاب کنید.')
    const name = text(data.name, 100, 'نام', source === 'site')
    const phone = phoneOf(data.phone)
    const about = text(data.about, 2500, 'توضیح', source === 'site')
    const id = randomUUID()
    const at = new Date().toISOString()
    together(() => {
      db.prepare('INSERT INTO requests (id, kind, name, phone, about, source, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, kind, name, phone, about, source, at)
      log(id, 'created', source, at)
    })
    tell('created', id)
    return find(id)
  }

  function change(id: string, data: Record<string, unknown>) {
    const old = find(id)
    const next = { status: old.status, value: old.value, followUp: old.followUp }
    if ('status' in data) {
      if (!Object.hasOwn(STATUSES, String(data.status))) throw new Refusal(400, 'وضعیت درست نیست.')
      next.status = data.status as Lead['status']
    }
    if ('value' in data) {
      if (data.value !== null && !(Number.isSafeInteger(data.value) && (data.value as number) >= 0)) throw new Refusal(400, 'مبلغ درست نیست.')
      next.value = data.value as number | null
    }
    if ('followUp' in data) {
      if (data.followUp !== null && !(/^\d{4}-\d\d-\d\d$/.test(String(data.followUp)) && Date.parse(String(data.followUp)))) throw new Refusal(400, 'تاریخ پیگیری درست نیست.')
      next.followUp = data.followUp as string | null
    }
    const note = 'note' in data ? text(data.note, 4000, 'یادداشت') : null
    const at = new Date().toISOString()
    together(() => {
      db.prepare('UPDATE requests SET status = ?, value = ?, followUp = ?, firstContactAt = ? WHERE id = ?')
        .run(next.status, next.value, next.followUp, next.status === 'new' ? null : (old.firstContactAt ?? at), id)
      for (const key of ['status', 'value', 'followUp'] as const) if (next[key] !== old[key]) log(id, key, String(next[key] ?? ''), at)
      if (note) log(id, 'note', note, at)
    })
    tell('changed', id)
    return find(id)
  }

  // the password is part of the hash, so changing it signs everyone out
  const hashOf = (token: string) => sha(`${token}:${password}`).toString('hex')
  const tokenOf = (req: IncomingMessage) => /(?:^|;\s*)enter_admin=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]
  const signedIn = (req: IncomingMessage) => {
    const token = tokenOf(req)
    if (!token || !password) return
    return db.prepare("SELECT s.username, CASE WHEN s.username=? THEN 'admin' ELSE u.role END role FROM sessions s LEFT JOIN users u ON u.username=s.username WHERE hash=? AND expiresAt>?").get(owner,hashOf(token),new Date().toISOString()) as {username:string,role:string} | undefined
  }
  const cookie = (req: IncomingMessage, value: string, age: number) =>
    `enter_admin=${value}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=${age}${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`

  async function answer(req: IncomingMessage, res: ServerResponse, path: string): Promise<unknown> {
    const route = `${req.method} ${path}`
    if (route === 'POST /api/requests') {
      requestLimit(address(req))
      create(await body(req), 'site')
      return { ok: true }
    }
    if (route === 'POST /api/login') {
      if (!password) throw new Refusal(503, 'رمز پنل هنوز تعیین نشده است. ADMIN_PASSWORD را در فایل .env بگذارید و سرور را دوباره اجرا کنید.')
      loginLimit(address(req))
      const input = await body(req)
      const username = String(input.username ?? '').trim().toLowerCase()
      const secret = String(input.password ?? '')
      const user = db.prepare('SELECT salt,digest FROM users WHERE username=?').get(username) as {salt:string,digest:Uint8Array}|undefined
      const valid = username === owner ? timingSafeEqual(sha(latin(secret)),sha(latin(password))) :
        user && timingSafeEqual(await derive(secret,user.salt),user.digest)
      if (!valid) throw new Refusal(401, 'نام کاربری یا رمز درست نیست.')
      const token = randomBytes(32).toString('base64url')
      const now = Date.now()
      db.prepare('DELETE FROM sessions WHERE expiresAt < ?').run(new Date(now).toISOString())
      db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(hashOf(token), new Date(now + SESSION_DAYS * 86_400_000).toISOString(), username)
      res.setHeader('Set-Cookie', cookie(req, token, SESSION_DAYS * 86_400))
      return { ok: true }
    }

    if (!path.startsWith('/api/admin/')) throw new Refusal(404, 'این نشانی وجود ندارد.')
    const account = signedIn(req)
    if (!account?.role) throw new Refusal(401, 'دوباره وارد شوید.')

    if (route === 'POST /api/admin/logout') {
      db.prepare('DELETE FROM sessions WHERE hash = ?').run(hashOf(tokenOf(req)!))
      res.setHeader('Set-Cookie', cookie(req, '', 0))
      return { ok: true }
    }
    if (route === 'GET /api/admin/me') return account
    if (account.role !== 'admin' && (path.startsWith('/api/admin/users') || req.method === 'DELETE' || (account.role === 'viewer' && req.method !== 'GET'))) {
      throw new Refusal(403, 'دسترسی کافی ندارید.')
    }
    if (route === 'GET /api/admin/users') return [{username:owner,role:'admin'}, ...db.prepare('SELECT username,role FROM users ORDER BY username').all()]
    if (route === 'POST /api/admin/users') {
      const input = await body(req)
      const username = String(input.username ?? '').trim().toLowerCase()
      const role = String(input.role)
      if (!/^[a-z0-9_.-]{3,40}$/.test(username) || !['admin','editor','viewer'].includes(role)) throw new Refusal(400,'نام کاربری یا نقش معتبر نیست.')
      if (typeof input.password !== 'string' || input.password.length < 8 || input.password.length > 128) throw new Refusal(400,'رمز باید ۸ تا ۱۲۸ کاراکتر باشد.')
      const salt = randomBytes(16).toString('hex')
      const digest = await derive(input.password,salt)
      if (username === owner || !db.prepare('INSERT OR IGNORE INTO users VALUES (?,?,?,?)').run(username,role,salt,digest).changes) throw new Refusal(409,'این نام کاربری قبلاً ثبت شده.')
      return {ok:true}
    }
    // shortcut: every request in one answer, page it when there are more than a few thousand
    if (route === 'GET /api/admin/requests') return db.prepare('SELECT * FROM requests ORDER BY createdAt DESC').all()
    if (route === 'POST /api/admin/requests') return create(await body(req), 'manual')
    if (route === 'GET /api/admin/stream') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' })
      res.write(': hello\n\n')
      streams.add(res)
      res.on('close', () => streams.delete(res))
      return
    }
    const id = /^\/api\/admin\/requests\/([\w-]+)$/.exec(path)?.[1]
    if (id && req.method === 'GET') return { lead: find(id), events: db.prepare('SELECT id, type, text, at FROM events WHERE requestId = ? ORDER BY id DESC').all(id) }
    if (id && req.method === 'PATCH') return change(id, await body(req))
    if (id && req.method === 'DELETE') {
      find(id)
      db.prepare('DELETE FROM requests WHERE id = ?').run(id)
      tell('changed', id)
      return { ok: true }
    }
    throw new Refusal(404, 'این نشانی وجود ندارد.')
  }

  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = req.url!.split('?')[0]
    if (path === '/admin' || path === '/admin/') req.url = '/admin.html'
    if (!path.startsWith('/api/')) return next()
    let code = 200
    let result: unknown
    try {
      result = await answer(req, res, path)
    } catch (e) {
      if (!(e instanceof Refusal)) console.error(e)
      code = e instanceof Refusal ? e.code : 500
      result = { error: e instanceof Refusal ? e.message : 'خطایی در سرور پیش آمد. دوباره تلاش کنید.' }
    }
    if (res.headersSent) return // the live stream stays open
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
    res.end(JSON.stringify(result))
  }
}

export function apiFromEnv() {
  if (existsSync('.env')) process.loadEnvFile('.env')
  if (!process.env.ADMIN_PASSWORD) console.warn('ADMIN_PASSWORD is not set: nobody can sign in to /admin. See .env.example.')
  return openApi(openDb(process.env.DB_PATH || 'data/enter.db'), process.env.ADMIN_PASSWORD)
}
