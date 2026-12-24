import { randomUUID } from 'node:crypto'
import { rmSync } from 'node:fs'
import { KINDS, type Status } from '../src/requests.ts'
import { openDb } from './api.ts'

/** Fills data/demo.db with invented requests, so `npm run demo` shows the panel at work. Never touches the real database. */
const PATH = 'data/demo.db'
for (const end of ['', '-wal', '-shm']) rmSync(PATH + end, { force: true })
const db = openDb(PATH)

const FIRST = ['نگار', 'سینا', 'مهسا', 'پویا', 'الهام', 'کیان', 'ترانه', 'بابک', 'شیرین', 'آرش', 'لاله', 'فرهاد']
const LAST = ['نمونه', 'آزمایشی', 'فرضی', 'امتحانی', 'نمایشی']
const ABOUT = [
  'یک فروشگاه لباس کودک داریم و می‌خواهیم فروش اینترنتی را شروع کنیم.',
  'سایت فعلی‌مان روی موبایل به هم می‌ریزد و خیلی کند است.',
  'برای کلینیک دندان‌پزشکی نوبت‌دهی آنلاین لازم داریم.',
  'اپلیکیشن سفارش غذا برای سه شعبه رستوران.',
  'می‌خواهیم انبار و سفارش‌ها را در یک پنل ببینیم.',
  'معرفی یک دفتر معماری با نمونه‌کارهای سه‌بعدی.',
  'آموزشگاه زبان هستیم و کلاس آنلاین می‌خواهیم.',
]
const FLOW: Status[][] = [['contacted'], ['contacted', 'proposal'], ['contacted', 'proposal', 'won'], ['contacted', 'lost'], ['contacted', 'proposal', 'won'], ['contacted', 'proposal', 'lost']]

let seed = 7
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]
const HOUR = 3_600_000
const day = (t: number) => new Date(t).toLocaleDateString('en-CA')
const event = db.prepare('INSERT INTO events (requestId, type, text, at) VALUES (?, ?, ?, ?)')

for (let i = 0; i < 74; i++) {
  const age = i < 5 ? 0.4 + i * 3.3 : (i - 4) ** 1.12 * 17 + random() * 14
  const made = Date.now() - age * HOUR
  const id = randomUUID()
  const kind = pick([...KINDS, KINDS[0], KINDS[0], KINDS[2]])
  const steps = i < 5 ? [] : age < 24 * 12 ? pick(FLOW.slice(0, 3)) : pick(FLOW)
  const status = steps.at(-1) ?? 'new'
  const first = made + (0.3 + random() * 9) * HOUR
  const value = status === 'proposal' || status === 'won' ? Math.round(4 + random() * 30) * 10_000_000 : null
  const followUp = status === 'contacted' || status === 'proposal' ? (age < 24 * 30 ? day(Date.now() + Math.floor(random() * 8 - 1) * 24 * HOUR) : null) : null
  const source = i % 9 === 8 ? 'manual' : 'site'
  db.prepare('INSERT INTO requests VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    id, kind, `${FIRST[i % FIRST.length]} ${LAST[i % LAST.length]}`, `0900000${String(i).padStart(4, '0')}`, pick(ABOUT), source, status, value, followUp,
    new Date(made).toISOString(), steps.length ? new Date(Math.min(first, Date.now())).toISOString() : null)
  event.run(id, 'created', source, new Date(made).toISOString())
  steps.forEach((step, k) => event.run(id, 'status', step, new Date(Math.min(first + k * 30 * HOUR, Date.now())).toISOString()))
}
console.log('data/demo.db is ready. Open /admin with the password: 123')
