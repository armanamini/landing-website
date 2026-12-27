import './admin.css'
import { KINDS, STATUSES, type Change, type Lead, type LeadEvent, type Status } from './requests.ts'

const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!

// ── html: whatever visitors wrote is escaped unless it was made here ──

class Markup {
  code: string
  constructor(code: string) {
    this.code = code
  }
}
const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const print = (v: unknown): string =>
  v instanceof Markup ? v.code : Array.isArray(v) ? v.map(print).join('') : v == null || v === false ? '' : String(v).replace(/[&<>"']/g, (c) => ENTITIES[c])
const html = (parts: TemplateStringsArray, ...values: unknown[]) => new Markup(parts.reduce((out, part, i) => out + print(values[i - 1]) + part))

/** Replaces what is in a box, but leaves whoever is typing in it at the same letter. */
function paint(box: Element, markup: Markup) {
  const held = document.activeElement
  const field = held instanceof HTMLInputElement || held instanceof HTMLTextAreaElement ? held : null
  const spot = field && field.type !== 'radio' ? [field.selectionStart, field.selectionEnd] : null
  const id = held && box.contains(held) ? held.id : ''
  box.innerHTML = markup.code
  if (!id) return
  const again = document.getElementById(id)
  again?.focus({ preventScroll: true })
  if (field && spot && again instanceof field.constructor) (again as HTMLInputElement).setSelectionRange(spot[0], spot[1])
}

const ICONS = {
  today: 'M5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A16 16 0 0 1 3 5.7a2 2 0 0 1 2-2.2',
  requests: 'M4 6h16M4 12h16M4 18h10',
  board: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z',
  reports: 'M4 20h16M7 16v-5M12 16V5M17 16V9',
  add: 'M12 5v14M5 12h14',
  find: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13M20 20l-4.8-4.8',
  theme: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5',
  leave: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h9',
  close: 'M6 6l12 12M18 6 6 18',
}
const icon = (name: keyof typeof ICONS) => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}" /></svg>`

// ── numbers and dates, the way they are said here ──

const DAY = 86_400_000
const number = new Intl.NumberFormat('fa-IR')
const compact = new Intl.NumberFormat('fa-IR', { notation: 'compact', maximumFractionDigits: 1 })
const percent = new Intl.NumberFormat('fa-IR', { style: 'percent', maximumFractionDigits: 0 })
const dayMonth = new Intl.DateTimeFormat('fa-IR', { day: 'numeric', month: 'long' })
const weekday = new Intl.DateTimeFormat('fa-IR', { weekday: 'long' })
const moment = new Intl.DateTimeFormat('fa-IR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
const monthName = new Intl.DateTimeFormat('fa-IR', { month: 'long' })
const yearName = new Intl.DateTimeFormat('fa-IR', { year: 'numeric' })
const jalali = new Intl.DateTimeFormat('en-u-ca-persian', { day: 'numeric', month: 'numeric' })

const keyOf = (d: Date) => d.toLocaleDateString('en-CA') // YYYY-MM-DD, local
const dateOf = (key: string) => new Date(`${key}T12:00`)
const plus = (days: number, from = new Date()) => {
  const d = new Date(from)
  d.setDate(d.getDate() + days)
  return d
}
const today = () => keyOf(new Date())
const money = (v: number) => `${compact.format(v)} تومان`
const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))

function duration(ms: number) {
  const minutes = Math.max(1, Math.round(ms / 60_000))
  const [n, unit] = minutes < 60 ? [minutes, 'minute'] : minutes < 48 * 60 ? [Math.round(minutes / 60), 'hour'] : [Math.round(minutes / 1440), 'day']
  return new Intl.NumberFormat('fa-IR', { style: 'unit', unit, unitDisplay: 'long' }).format(n)
}
function dayName(key: string) {
  const away = Math.round((dateOf(key).getTime() - dateOf(today()).getTime()) / DAY)
  return away === 0 ? 'امروز' : away === 1 ? 'فردا' : away === -1 ? 'دیروز' : dayMonth.format(dateOf(key))
}

// ── state ────────────────────────────────────────────────────

const VIEWS = { today: 'امروز', requests: 'درخواست‌ها', board: 'مسیر فروش', reports: 'گزارش' }
type View = keyof typeof VIEWS
const PAGE = 100

let leads: Lead[] = []
let picked = '' // whoever was chosen from the queue by hand
let query = ''
let status: Status | '' = ''
let kind = ''
let sort: { by: 'createdAt' | 'value' | 'followUp'; down: boolean } = { by: 'createdAt', down: true }
let shown = PAGE
let range = 30
let open: { lead: Lead; events: LeadEvent[] } | null = null
let month: Date | null = null // the month the calendar shows, when it is open
let stream: EventSource | null = null
let dragging = false

const viewNow = (): View => {
  const name = location.hash.slice(1)
  return Object.hasOwn(VIEWS, name) ? (name as View) : 'today'
}

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let answer: Response
  try {
    answer = await fetch(`/api/${path}`, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new Error('ارتباط با سرور برقرار نشد. اینترنت را بررسی کنید و دوباره تلاش کنید.')
  }
  const data = await answer.json().catch(() => null)
  if (answer.status === 401 && path !== 'login') showLogin()
  if (!answer.ok) throw new Error(data?.error ?? 'سرور جواب درستی نداد. دوباره تلاش کنید.')
  return data
}

let toastEnds = 0
function toast(words: string, undo?: () => void) {
  const box = $('#toast')
  paint(box, html`<span>${words}</span>${undo && html`<button type="button">برگردان</button>`}`)
  box.querySelector('button')?.addEventListener('click', () => {
    box.hidePopover()
    undo!()
  })
  // shown again each time, to stand above a dialog that opened later
  box.hidePopover()
  box.showPopover()
  clearTimeout(toastEnds)
  toastEnds = window.setTimeout(() => box.hidePopover(), undo ? 8000 : 4000)
}
/** Runs something that talks to the server and says so when it fails. */
const attempt = (work: () => Promise<unknown>) => work().catch((e: Error) => toast(e.message))

async function load() {
  leads = await api<Lead[]>('GET', 'admin/requests')
  render()
}

async function change(id: string, data: Change) {
  const lead = await api<Lead>('PATCH', `admin/requests/${id}`, data)
  leads = leads.map((l) => (l.id === id ? lead : l))
  if (open?.lead.id === id) await openFile(id)
  render()
  return lead
}

function listen() {
  stream?.close()
  stream = new EventSource('/api/admin/stream')
  stream.addEventListener('changed', () => attempt(load))
  stream.addEventListener('created', (e) => attempt(async () => {
    const id = JSON.parse(e.data)
    await load()
    const lead = leads.find((l) => l.id === id)
    if (lead?.source === 'site') toast(`درخواست تازه از ${lead.name}`)
  }))
  // after a lost connection, catch up with what was missed
  let lost = false
  stream.onerror = () => (lost = true)
  stream.onopen = () => {
    if (lost) attempt(load)
    lost = false
  }
}

// ── today: who to call next ──────────────────────────────────

/** New requests and follow-ups that are due, whoever has waited longest first. */
function queue() {
  const now = today()
  const since = (l: Lead) => (l.followUp ? dateOf(l.followUp).getTime() : Date.parse(l.createdAt))
  return leads
    .filter((l) => (l.followUp ? l.followUp <= now && l.status !== 'won' && l.status !== 'lost' : l.status === 'new'))
    .sort((a, b) => since(a) - since(b))
}
const waiting = (l: Lead) =>
  l.followUp ? (l.followUp < today() ? `پیگیری از ${dayName(l.followUp)} مانده` : 'پیگیری امروز') : `${duration(Date.now() - Date.parse(l.createdAt))} منتظر`
const whatsapp = (phone: string) => `https://wa.me/${phone.replace(/^\+|^00/, '').replace(/^0/, '98')}`
const nextLead = () => {
  const line = queue()
  return line.find((l) => l.id === picked) ?? line[0]
}

function todayView() {
  const line = queue()
  const lead = nextLead()
  const week = Array.from({ length: 7 }, (_, i) => keyOf(plus(i + 1)))
  return html`
    <section class="next">
      ${lead
        ? html`
          <p class="wait">${waiting(lead)}</p>
          <h1>${lead.name}</h1>
          <p class="wish"><b>${lead.kind}</b> ${lead.about}</p>
          <a class="number" dir="ltr" href="tel:${lead.phone}">${lead.phone}</a>
          <div class="row">
            <button class="solid" type="button" data-do="called" data-id="${lead.id}">تماس گرفتم<kbd dir="ltr">Enter ↵</kbd></button>
            <button type="button" data-do="missed" data-id="${lead.id}">جواب نداد، فردا</button>
            <a class="button" href="${whatsapp(lead.phone)}" target="_blank" rel="noreferrer">واتساپ</a>
            <button type="button" data-do="open" data-id="${lead.id}">پرونده</button>
          </div>`
        : html`
          <h1>${leads.length ? 'کسی منتظر نیست' : 'هنوز درخواستی نیامده'}</h1>
          <p class="wish">${leads.length ? 'به همه جواب داده‌اید. درخواست بعدی همین‌جا ظاهر می‌شود.' : 'هر کس فرم سایت را پر کند، همین‌جا ظاهر می‌شود. تماس‌های تلفنی را هم می‌توانید خودتان ثبت کنید.'}</p>
          <div class="row"><button class="solid" type="button" data-do="add">ثبت درخواست</button></div>`}
    </section>
    ${line.length > 1 && html`
      <section class="line">
        <h2>در صف <span>${number.format(line.length)} نفر</span></h2>
        <ul>${line.map((l) => html`
          <li><button type="button" data-do="pick" data-id="${l.id}" aria-pressed="${l === lead}"><b>${l.name}</b><span>${l.kind}</span><small>${waiting(l)}</small></button></li>`)}
        </ul>
      </section>`}
    <section class="week">
      <h2>پیگیری‌های هفت روز بعد</h2>
      <ol>${week.map((key) => {
        const due = leads.filter((l) => l.followUp === key && l.status !== 'won' && l.status !== 'lost')
        return html`<li class="${due.length ? '' : 'free'}"><h3>${weekday.format(dateOf(key))}<span>${dayMonth.format(dateOf(key))}</span></h3>
          ${due.map((l) => html`<button type="button" data-do="open" data-id="${l.id}">${l.name}</button>`)}</li>`
      })}</ol>
    </section>`
}

const called = (id: string) => attempt(async () => {
  const old = leads.find((l) => l.id === id)!
  picked = ''
  await change(id, { status: old.status === 'new' ? 'contacted' : old.status, followUp: null, ...(old.status !== 'new' && { note: 'تماس گرفته شد' }) })
  toast(`تماس با ${old.name} ثبت شد`, () => attempt(() => change(id, { status: old.status, followUp: old.followUp })))
})
const missed = (id: string) => attempt(async () => {
  const old = leads.find((l) => l.id === id)!
  picked = ''
  await change(id, { followUp: keyOf(plus(1)), note: 'جواب نداد' })
  toast(`${old.name} رفت برای فردا`, () => attempt(() => change(id, { followUp: old.followUp })))
})

// ── the list ─────────────────────────────────────────────────

const badge = (s: Status) => html`<span class="badge" data-status="${s}">${STATUSES[s]}</span>`
const matches = (l: Lead, words: string) => {
  const q = latin(words.trim().toLowerCase())
  return !q || latin(`${l.name} ${l.about} ${l.kind}`.toLowerCase()).includes(q) || (/^[\d\s+-]+$/.test(q) && l.phone.includes(q.replace(/[\s-]/g, '')))
}
function filtered() {
  const side = sort.down ? -1 : 1
  return leads
    .filter((l) => (!status || l.status === status) && (!kind || l.kind === kind) && matches(l, query))
    .sort((a, b) => {
      const x = a[sort.by]
      const y = b[sort.by]
      if (x === y) return 0
      if (x === null) return 1 // the empty ones stay last either way
      if (y === null) return -1
      return x < y ? -side : side
    })
}

function requestsView() {
  const found = filtered()
  const near = leads.filter((l) => (!kind || l.kind === kind) && matches(l, query))
  const head = (by: typeof sort.by, label: string) =>
    html`<th aria-sort="${sort.by === by ? (sort.down ? 'descending' : 'ascending') : 'none'}"><button type="button" id="sort-${by}" data-do="sort" data-by="${by}">${label}</button></th>`
  return html`
    <header class="top"><h1>درخواست‌ها</h1>
      <button type="button" data-do="export" ${found.length ? '' : new Markup('disabled')}>خروجی اکسل (CSV)</button>
    </header>
    <div class="tools">
      <label class="search">${icon('find')}<input id="q" type="search" placeholder="نام، شماره یا توضیح" aria-label="جست‌وجو" value="${query}" /></label>
      <div class="tabs" role="group" aria-label="وضعیت">
        <button type="button" id="s-all" data-do="status" data-status="" aria-pressed="${!status}">همه <i>${number.format(near.length)}</i></button>
        ${Object.entries(STATUSES).map(([key, label]) => html`<button type="button" id="s-${key}" data-do="status" data-status="${key}" aria-pressed="${status === key}">${label} <i>${number.format(near.filter((l) => l.status === key).length)}</i></button>`)}
      </div>
      <select id="kind" aria-label="خدمت"><option value="">همه خدمات</option>${KINDS.map((k) => html`<option ${k === kind && 'selected'}>${k}</option>`)}</select>
    </div>
    ${found.length
      ? html`<table class="list"><thead><tr><th>نام</th><th>خدمت</th><th>وضعیت</th>${head('value', 'مبلغ')}${head('followUp', 'پیگیری')}${head('createdAt', 'ثبت')}</tr></thead>
        <tbody>${found.slice(0, shown).map((l) => html`<tr>
          <td><button type="button" id="r-${l.id}" data-do="open" data-id="${l.id}">${l.name}</button><p>${l.about}</p></td>
          <td>${l.kind}</td><td>${badge(l.status)}</td><td>${l.value !== null && money(l.value)}</td>
          <td class="${l.followUp && l.followUp < today() ? 'late' : ''}">${l.followUp && dayName(l.followUp)}</td>
          <td title="${moment.format(new Date(l.createdAt))}">${dayName(keyOf(new Date(l.createdAt)))}</td></tr>`)}
        </tbody></table>
        ${found.length > shown && html`<button class="more" type="button" data-do="more">نمایش ${number.format(Math.min(PAGE, found.length - shown))} مورد بعدی</button>`}`
      : html`<div class="empty"><p>${leads.length ? 'چیزی با این جست‌وجو پیدا نشد.' : 'هنوز درخواستی ثبت نشده است.'}</p>
        ${leads.length ? html`<button type="button" data-do="clear">پاک کردن فیلترها</button>` : html`<button type="button" data-do="add">ثبت درخواست</button>`}</div>`}`
}

function exportCsv() {
  // a cell that opens with one of these would run as a formula in Excel
  const cell = (v: unknown) => `"${String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`
  const rows = filtered().map((l) => [l.name, l.phone, l.kind, STATUSES[l.status], l.value, l.followUp && dateOf(l.followUp).toLocaleDateString('fa-IR'), new Date(l.createdAt).toLocaleString('fa-IR'), l.about])
  const text = [['نام', 'شماره', 'خدمت', 'وضعیت', 'مبلغ (تومان)', 'پیگیری', 'ثبت', 'توضیح'], ...rows].map((row) => row.map(cell).join(',')).join('\r\n')
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/csv' })), download: `enter-${today()}.csv` })
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

// ── the board ────────────────────────────────────────────────

function boardView() {
  return html`
    <header class="top"><h1>مسیر فروش</h1><p>کارت‌ها را بین ستون‌ها بکشید، یا بازشان کنید و وضعیت را عوض کنید.</p></header>
    <div class="board">${(Object.keys(STATUSES) as Status[]).map((s) => {
      const here = leads.filter((l) => l.status === s)
      const worth = here.reduce((sum, l) => sum + (l.value ?? 0), 0)
      return html`<section data-column="${s}" aria-label="${STATUSES[s]}">
        <h2>${badge(s)}<span>${number.format(here.length)}</span>${worth > 0 && html`<small>${money(worth)}</small>`}</h2>
        <ul>${here.slice(0, PAGE).map((l) => html`<li><button type="button" id="c-${l.id}" draggable="true" data-do="open" data-id="${l.id}">
          <b>${l.name}</b><span>${l.kind}</span>
          <small>${l.value !== null ? money(l.value) : dayName(keyOf(new Date(l.createdAt)))} ${l.followUp && html`<em class="${l.followUp < today() ? 'late' : ''}">پیگیری ${dayName(l.followUp)}</em>`}</small></button></li>`)}
          ${here.length > PAGE && html`<li class="rest">${number.format(here.length - PAGE)} مورد دیگر در فهرست درخواست‌هاست.</li>`}
        </ul></section>`
    })}</div>`
}

const move = (id: string, to: Status) => attempt(async () => {
  const old = leads.find((l) => l.id === id)
  if (!old || old.status === to) return
  await change(id, { status: to })
  toast(`${old.name}: ${STATUSES[to]}`, () => attempt(() => change(id, { status: old.status })))
})

// ── reports ──────────────────────────────────────────────────

const RANGES: [number, string][] = [[7, 'هفت روز'], [30, 'سی روز'], [91, 'سه ماه']]

function reportsView() {
  const from = dateOf(keyOf(plus(1 - range))).setHours(0, 0, 0, 0)
  const before = dateOf(keyOf(plus(1 - 2 * range))).setHours(0, 0, 0, 0)
  const made = (l: Lead) => Date.parse(l.createdAt)
  const here = leads.filter((l) => made(l) >= from)
  const earlier = leads.filter((l) => made(l) >= before && made(l) < from).length
  const waits = here.filter((l) => l.firstContactAt).map((l) => Date.parse(l.firstContactAt!) - made(l)).sort((a, b) => a - b)
  const won = here.filter((l) => l.status === 'won')
  const closed = won.length + here.filter((l) => l.status === 'lost').length
  const worth = won.reduce((sum, l) => sum + (l.value ?? 0), 0)
  const more = here.length - earlier

  const step = range === 91 ? 7 : 1
  const perDay: Record<string, number> = {}
  for (const l of here) {
    const key = keyOf(new Date(l.createdAt))
    perDay[key] = (perDay[key] ?? 0) + 1
  }
  const bins = Array.from({ length: range / step }, (_, i) => {
    const days = Array.from({ length: step }, (_, k) => plus(1 - range + i * step + k))
    return {
      label: step === 1 ? dayMonth.format(days[0]) : `${dayMonth.format(days[0])} تا ${dayMonth.format(days.at(-1)!)}`,
      n: days.reduce((sum, d) => sum + (perDay[keyOf(d)] ?? 0), 0),
    }
  })
  const peak = Math.max(2, ...bins.map((b) => b.n))
  const top = peak + (peak % 2) // so that half of it is a whole number too
  const every = Math.ceil(bins.length / 6)

  const bars = (rows: [string, number][]) => {
    const most = Math.max(1, ...rows.map(([, n]) => n))
    return html`<dl class="bars">${rows.map(([label, n]) => html`<div><dt>${label}</dt><dd><i style="width:${(n / most) * 100}%"></i>${number.format(n)}</dd></div>`)}</dl>`
  }
  return html`
    <header class="top"><h1>گزارش</h1>
      <div class="tabs" role="group" aria-label="بازه">${RANGES.map(([days, label]) => html`<button type="button" id="g-${days}" data-do="range" data-days="${days}" aria-pressed="${range === days}">${label}</button>`)}</div>
    </header>
    <dl class="facts">
      <div><dt>درخواست</dt><dd>${number.format(here.length)}</dd><dd>${more === 0 ? 'برابر با دوره قبل' : `${number.format(Math.abs(more))} تا ${more > 0 ? 'بیشتر' : 'کمتر'} از دوره قبل`}</dd></div>
      <div><dt>زمان تا اولین تماس</dt><dd>${waits.length ? duration(waits[Math.floor(waits.length / 2)]) : '—'}</dd><dd>میانه، برای ${number.format(waits.length)} درخواست</dd></div>
      <div><dt>تبدیل به قرارداد</dt><dd>${closed ? percent.format(won.length / closed) : '—'}</dd><dd>${number.format(won.length)} از ${number.format(closed)} درخواست بسته‌شده</dd></div>
      <div><dt>ارزش قراردادها</dt><dd>${worth ? compact.format(worth) : '—'}</dd><dd>تومان</dd></div>
    </dl>
    <section class="chart">
      <h2>درخواست‌ها ${step === 1 ? 'در هر روز' : 'در هر هفته'}</h2>
      <div class="plot"><span style="bottom:100%">${number.format(top)}</span><span style="bottom:50%">${number.format(top / 2)}</span>
        <ol>${bins.map((b, i) => html`<li tabindex="0" aria-label="${b.label}: ${number.format(b.n)} درخواست" class="${(i / every) % 2 === 1 ? 'minor' : ''}" data-label="${i % every === 0 ? (step === 1 ? b.label : b.label.split(' تا ')[0]) : ''}"><i style="height:${(b.n / top) * 100}%"></i><span class="tip"><b>${number.format(b.n)}</b> ${b.label}</span></li>`)}</ol>
      </div>
      <details><summary>دیدن به شکل جدول</summary><table><thead><tr><th>${step === 1 ? 'روز' : 'هفته'}</th><th>درخواست</th></tr></thead><tbody>${bins.map((b) => html`<tr><td>${b.label}</td><td>${number.format(b.n)}</td></tr>`)}</tbody></table></details>
    </section>
    <div class="pair">
      <section><h2>به تفکیک خدمت</h2>${bars(KINDS.map((k): [string, number] => [k, here.filter((l) => l.kind === k).length]).sort((a, b) => b[1] - a[1]))}</section>
      <section><h2>الان در کدام مرحله‌اند</h2>${bars((Object.keys(STATUSES) as Status[]).map((s) => [STATUSES[s], here.filter((l) => l.status === s).length]))}</section>
    </div>`
}

// ── one request, in full ─────────────────────────────────────

const file = $<HTMLDialogElement>('#file')
async function openFile(id: string) {
  if (open?.lead.id !== id) {
    month = null
    file.replaceChildren()
  }
  open = await api<{ lead: Lead; events: LeadEvent[] }>('GET', `admin/requests/${id}`)
  paintFile()
  if (!file.open) file.showModal()
}
file.addEventListener('close', () => {
  open = null
  file.replaceChildren()
})

function calendar(chosen: string | null) {
  if (!month) return null
  const [m, d] = jalali.format(month).split('/').map(Number)
  const first = plus(1 - d, month)
  const days: Date[] = []
  for (let day = first; Number(jalali.format(day).split('/')[0]) === m; day = plus(1, day)) days.push(day)
  const lead = (first.getDay() + 1) % 7 // the week starts on Saturday
  return html`<div class="calendar">
    <div><button type="button" id="m-back" data-do="month" data-by="-1" aria-label="ماه قبل">‹</button><b>${monthName.format(month)} ${yearName.format(month)}</b><button type="button" id="m-on" data-do="month" data-by="1" aria-label="ماه بعد">›</button></div>
    <ol>${['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'].map((w) => html`<li aria-hidden="true">${w}</li>`)}
      ${days.map((day, i) => html`<li style="${i ? '' : `grid-column:${lead + 1}`}"><button type="button" data-do="follow" data-day="${keyOf(day)}" aria-label="${weekday.format(day)} ${dayMonth.format(day)}" aria-pressed="${keyOf(day) === chosen}" ${keyOf(day) < today() ? new Markup('disabled') : ''}>${number.format(i + 1)}</button></li>`)}
    </ol></div>`
}

function said(e: LeadEvent) {
  if (e.type === 'created') return e.text === 'site' ? 'از فرم سایت رسید' : 'دستی ثبت شد'
  if (e.type === 'status') return `وضعیت شد «${STATUSES[e.text as Status]}»`
  if (e.type === 'value') return e.text ? `مبلغ شد ${number.format(Number(e.text))} تومان` : 'مبلغ پاک شد'
  if (e.type === 'followUp') return e.text ? `پیگیری برای ${dayMonth.format(dateOf(e.text))}` : 'پیگیری برداشته شد'
  return e.text
}

function paintFile() {
  const { lead, events } = open!
  // half-written words survive a repaint
  const note = file.querySelector<HTMLTextAreaElement>('#note')?.value ?? ''
  const price = document.activeElement?.id === 'price' ? $<HTMLInputElement>('#price').value : lead.value === null ? '' : number.format(lead.value)
  const chips: [string, string][] = [['فردا', keyOf(plus(1))], ['سه روز دیگر', keyOf(plus(3))], ['هفته بعد', keyOf(plus(7))]]
  paint(file, html`
    <header><div><h2>${lead.name}</h2><p>${lead.kind}، ${moment.format(new Date(lead.createdAt))}</p></div>
      <button class="round" type="button" data-do="close" aria-label="بستن">${icon('close')}</button></header>
    <p class="about">${lead.about}</p>
    <div class="row"><a class="button solid" dir="ltr" href="tel:${lead.phone}">${lead.phone}</a>
      <a class="button" href="${whatsapp(lead.phone)}" target="_blank" rel="noreferrer">واتساپ</a>
      <button type="button" id="copy" data-do="copy">کپی شماره</button></div>
    <h3>وضعیت</h3>
    <div class="tabs" role="group" aria-label="وضعیت">${Object.entries(STATUSES).map(([key, label]) => html`<button type="button" id="f-${key}" data-do="set-status" data-status="${key}" aria-pressed="${lead.status === key}">${label}</button>`)}</div>
    <h3>پیگیری ${lead.followUp && html`<span>${dayName(lead.followUp)}</span>`}</h3>
    <div class="row">${chips.map(([label, key], i) => html`<button type="button" id="p-${i}" data-do="follow" data-day="${key}" aria-pressed="${lead.followUp === key}">${label}</button>`)}
      <button type="button" id="p-cal" data-do="calendar" aria-expanded="${!!month}">تاریخ دیگر</button>
      ${lead.followUp && html`<button type="button" data-do="follow" data-day="">بدون پیگیری</button>`}</div>
    ${calendar(lead.followUp)}
    <form id="price-form"><label for="price">مبلغ پروژه (تومان)</label><div class="join"><input id="price" inputmode="numeric" autocomplete="off" value="${price}" /><button>ذخیره مبلغ</button></div></form>
    <form id="note-form"><label for="note">یادداشت</label><textarea id="note" rows="3" maxlength="4000" placeholder="در تماس چه گفتید؟">${note}</textarea><button>ثبت یادداشت</button></form>
    <h3>سابقه</h3>
    <ol class="past">${events.map((e) => html`<li class="${e.type}"><p>${said(e)}</p><time datetime="${e.at}">${moment.format(new Date(e.at))}</time></li>`)}</ol>
    <footer><button class="danger" type="button" data-do="delete">حذف درخواست</button></footer>`)
}

// ── adding by hand, and finding fast ─────────────────────────

const add = $<HTMLDialogElement>('#add')
function openAdd() {
  paint(add, html`<form id="add-form">
    <header><h2 id="add-title">ثبت درخواست</h2><button class="round" type="button" data-do="close" aria-label="بستن">${icon('close')}</button></header>
    <label>نام<input name="name" maxlength="100" required /></label>
    <label>شماره تماس<input name="phone" type="tel" dir="ltr" required /></label>
    <label>خدمت<select name="kind">${KINDS.map((k) => html`<option>${k}</option>`)}</select></label>
    <label>چه می‌خواهد؟<textarea name="about" rows="3" maxlength="2000" required></textarea></label>
    <output class="error" aria-live="polite"></output>
    <button class="solid">ثبت درخواست</button></form>`)
  add.showModal()
}

const finder = $<HTMLDialogElement>('#find')
let at = 0
function openFinder() {
  at = 0
  paint(finder, html`<input id="find-q" type="search" role="combobox" aria-expanded="true" aria-controls="find-list" aria-label="جست‌وجوی سریع" placeholder="نام، شماره یا نام صفحه" autocomplete="off" autofocus /><ul id="find-list" role="listbox"></ul>`)
  finder.showModal()
  paintFinder()
}
function paintFinder() {
  const words = $<HTMLInputElement>('#find-q').value
  const pages = Object.entries(VIEWS).filter(([, label]) => label.includes(words.trim()))
  const found = leads.filter((l) => matches(l, words)).slice(0, 7)
  const items = [
    ...found.map((l) => html`data-do="open" data-id="${l.id}"><b>${l.name}</b><span>${l.kind}</span>${badge(l.status)}`),
    ...pages.map(([key, label]) => html`data-do="go" data-view="${key}"><b>${label}</b><span>رفتن به صفحه</span>`),
  ]
  at = Math.max(0, Math.min(at, items.length - 1))
  paint($('#find-list'), items.length ? html`${items.map((item, i) => html`<li role="option" id="o-${i}" aria-selected="${i === at}" ${item}</li>`)}` : html`<li class="none">چیزی پیدا نشد.</li>`)
  $('#find-q').setAttribute('aria-activedescendant', items.length ? `o-${at}` : '')
  $(`#o-${at}`)?.scrollIntoView({ block: 'nearest' })
}

// ── the frame around it ──────────────────────────────────────

let role = ''
const roles = {admin:'مدیر',editor:'کارشناس',viewer:'مشاهده‌گر'}
async function users() {
  const list = await api('GET','admin/users') as {username:string,role:keyof typeof roles}[]
  const dialog = document.querySelector<HTMLDialogElement>('#accounts')!
  paint(dialog, html`<header><h2>مدیریت کاربران</h2><button type="button" data-do="close">بستن</button></header>
    <form id="new-user"><label>نام کاربری<input name="username" dir="ltr" required pattern="[a-zA-Z0-9_.\\-]{3,40}" placeholder="reza"></label>
    <label>رمز عبور<input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label>
    <label>سطح دسترسی<select name="role"><option value="viewer">مشاهده‌گر · فقط خواندن</option><option value="editor">کارشناس · ثبت و ویرایش درخواست‌ها</option><option value="admin">مدیر · دسترسی کامل</option></select></label>
    <button class="solid">ساخت کاربر</button><output aria-live="polite"></output></form>
    <h3>کاربران</h3>${list.map(item=>html`<p><bdi>${item.username}</bdi> · ${roles[item.role]}</p>`)}`)
  if (!dialog.open) dialog.showModal()
}
function render() {
  if (dragging) return
  document.body.dataset.role = role
  const view = viewNow()
  const calls = queue().length
  document.title = `${calls ? `(${number.format(calls)}) ` : ''}${VIEWS[view]} | ENTER`
  if (!$('#view')) {
    paint($('#app'), html`<nav class="side" aria-label="بخش‌ها"><a class="logo" dir="ltr" href="./">ENTER</a><div id="links"></div>
      <div class="extra"><button type="button" data-do="users">مدیریت کاربران</button><button type="button" data-do="add">${icon('add')}<span>ثبت درخواست</span></button>
      <button type="button" data-do="find">${icon('find')}<span>جست‌وجو</span><kbd dir="ltr">${/Mac|iP/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd></button>
      <button type="button" data-do="theme">${icon('theme')}<span>روشن یا تیره</span></button>
      <button type="button" data-do="leave">${icon('leave')}<span>خروج</span></button></div></nav><main id="view" tabindex="-1"></main><dialog id="accounts"></dialog>`)
  }
  paint($('#links'), html`${(Object.keys(VIEWS) as View[]).map((key) => html`<a id="l-${key}" href="#${key}" ${key === view && new Markup('aria-current="page"')}>${icon(key)}<span>${VIEWS[key]}</span>${key === 'today' && calls > 0 && html`<i>${number.format(calls)}</i>`}</a>`)}`)
  const main = $('#view')
  main.className = `${view}-view`
  paint(main, { today: todayView, requests: requestsView, board: boardView, reports: reportsView }[view]())
}

function showLogin() {
  stream?.close()
  stream = null
  leads = []
  for (const dialog of document.querySelectorAll('dialog')) dialog.close()
  document.title = 'ورود | ENTER'
  paint($('#app'), html`<form id="login"><h1 class="logo" dir="ltr">ENTER</h1>
    <label for="username">نام کاربری</label><input id="username" autocomplete="username" required autofocus><label for="password">رمز پنل مدیریت</label><input id="password" type="password" autocomplete="current-password" required autofocus />
    <output class="error" aria-live="polite"></output><button class="solid">ورود<kbd dir="ltr">Enter ↵</kbd></button></form>`)
  $('#username').focus()
}

async function start() {
  role = (await api("GET","admin/me") as {role:string}).role
  await load()
  listen()
}

// ── what the hands do ────────────────────────────────────────

const actions: Record<string, (el: HTMLElement) => unknown> = {
  called: (el) => called(el.dataset.id!),
  missed: (el) => missed(el.dataset.id!),
  pick: (el) => { picked = el.dataset.id!; render(); scrollTo({ top: 0 }) },
  open: (el) => { finder.close(); return attempt(() => openFile(el.dataset.id!)) },
  users: () => attempt(users),
  add: openAdd,
  find: openFinder,
  close: (el) => el.closest('dialog')!.close(),
  go: (el) => { finder.close(); location.hash = el.dataset.view! },
  sort: (el) => { const by = el.dataset.by as typeof sort.by; sort = { by, down: sort.by === by ? !sort.down : true }; render() },
  status: (el) => { status = el.dataset.status as Status | ''; shown = PAGE; render() },
  range: (el) => { range = Number(el.dataset.days); render() },
  more: () => { shown += PAGE; render() },
  clear: () => { query = status = kind = ''; render() },
  export: exportCsv,
  copy: () => navigator.clipboard.writeText(open!.lead.phone).then(() => toast('شماره کپی شد'), () => toast('کپی نشد. شماره را دستی انتخاب کنید.')),
  'set-status': (el) => attempt(() => change(open!.lead.id, { status: el.dataset.status as Status })),
  follow: (el) => { month = null; return attempt(() => change(open!.lead.id, { followUp: el.dataset.day || null })) },
  calendar: () => { month = month ? null : dateOf(open!.lead.followUp ?? today()); paintFile() },
  month: (el) => {
    // from the middle of a month, thirty days lead to the middle of the next
    const day = Number(jalali.format(month!).split('/')[1])
    month = plus(15 - day + 30 * Number(el.dataset.by), month!)
    paintFile()
  },
  delete: (el) => {
    if (el.dataset.sure) {
      const { id, name } = open!.lead
      return attempt(async () => {
        await api('DELETE', `admin/requests/${id}`)
        file.close()
        await load()
        toast(`درخواست ${name} حذف شد`)
      })
    }
    el.dataset.sure = 'yes'
    el.textContent = 'برای همیشه حذف شود؟ دوباره بزنید'
  },
  theme: () => {
    const dark = getComputedStyle(document.documentElement).colorScheme === 'dark' || (getComputedStyle(document.documentElement).colorScheme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
    document.documentElement.style.colorScheme = dark ? 'light' : 'dark'
    try { localStorage.setItem('enter.theme', dark ? 'light' : 'dark') } catch {}
  },
  leave: () => attempt(async () => { await api('POST', 'admin/logout', {}); showLogin() }),
}
addEventListener('click', (e) => {
  const el = (e.target as Element).closest<HTMLElement>('[data-do]')
  if (el) actions[el.dataset.do!](el)
  else if (e.target instanceof HTMLDialogElement) e.target.close() // the dark around it
})

addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement
  if (el.id === 'q') { query = el.value; shown = PAGE; render() }
  if (el.id === 'kind') { kind = el.value; shown = PAGE; render() }
  if (el.id === 'find-q') { at = 0; paintFinder() }
  if (el.id === 'price') {
    const digits = latin(el.value).replace(/\D/g, '').slice(0, 13)
    el.value = digits && number.format(Number(digits))
  }
})

addEventListener('submit', (e) => {
  const form = e.target as HTMLFormElement
  e.preventDefault()
  const fail = (error: Error) => (form.querySelector('output')!.textContent = error.message)
  if (form.id === 'new-user') {
    const button = form.querySelector('button')!
    button.disabled = true
    api('POST','admin/users',Object.fromEntries(new FormData(form))).then(users).catch(error => {
      form.querySelector('output')!.textContent = error.message
      button.disabled = false
    })
    return
  }
  if (form.id === 'login') api('POST', 'login', { username: $<HTMLInputElement>('#username').value, password: $<HTMLInputElement>('#password').value }).then(start).catch(fail)
  if (form.id === 'add-form')
    api<Lead>('POST', 'admin/requests', Object.fromEntries(new FormData(form))).then(async (lead) => {
      add.close()
      await load()
      toast(`درخواست ${lead.name} ثبت شد`)
    }).catch(fail)
  if (form.id === 'price-form') {
    const digits = latin($<HTMLInputElement>('#price').value).replace(/\D/g, '')
    attempt(async () => { await change(open!.lead.id, { value: digits ? Number(digits) : null }); toast('مبلغ ذخیره شد') })
  }
  if (form.id === 'note-form') {
    const box = $<HTMLTextAreaElement>('#note')
    const note = box.value.trim()
    if (!note) return box.focus()
    attempt(async () => {
      box.value = ''
      try {
        await change(open!.lead.id, { note })
      } catch (error) {
        $<HTMLTextAreaElement>('#note').value = note
        throw error
      }
    })
  }
})

addEventListener('keydown', (e) => {
  if (!$('#view')) return
  if ((e.metaKey || e.ctrlKey) && e.code === 'KeyK') {
    e.preventDefault()
    if (finder.open) finder.close()
    else if (!add.open) openFinder()
    return
  }
  if (finder.open) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      at += e.key === 'ArrowDown' ? 1 : -1
      paintFinder()
    }
    if (e.key === 'Enter') $(`#o-${at}`)?.click()
    return
  }
  // Enter does what the studio is named after: this call is made, on to the next
  if (e.key === 'Enter' && !e.repeat && viewNow() === 'today' && !document.querySelector('dialog[open]') && (e.target === document.body || e.target === $('#view'))) {
    const lead = nextLead()
    if (lead) called(lead.id)
  }
})

const column = (e: DragEvent) => (e.target as Element).closest?.<HTMLElement>('[data-column]')
const aim = (over?: HTMLElement | null) => { for (const c of document.querySelectorAll('[data-column]')) c.classList.toggle('over', c === over) }
addEventListener('dragstart', (e) => {
  const id = (e.target as HTMLElement).dataset?.id
  if (!id) return
  dragging = true
  e.dataTransfer!.setData('text/plain', id)
  e.dataTransfer!.effectAllowed = 'move'
})
addEventListener('dragover', (e) => {
  const over = dragging ? column(e) : null
  if (over) e.preventDefault()
  aim(over)
})
addEventListener('drop', (e) => {
  const over = column(e)
  if (!dragging || !over) return
  e.preventDefault()
  dragging = false
  move(e.dataTransfer!.getData('text/plain'), over.dataset.column as Status)
})
addEventListener('dragend', () => {
  dragging = false
  aim()
  render()
})

addEventListener('hashchange', () => {
  if (!$('#view')) return
  render()
  scrollTo({ top: 0 })
})
// "three hours waiting" has to keep up with the clock
setInterval(() => $('#view') && document.visibilityState === 'visible' && render(), 60_000)

try {
  document.documentElement.style.colorScheme = localStorage.getItem('enter.theme') ?? ''
} catch {}
start().catch((e: Error) => {
  if ($('#login')) return // not signed in yet, and the form is already there
  paint($('#app'), html`<div class="empty"><p>${e.message}</p><button type="button" id="again">تلاش دوباره</button></div>`)
  $('#again').addEventListener('click', () => location.reload())
})
