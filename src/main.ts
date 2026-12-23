import './style.css'
import type { mountScene } from './scene.ts'
import { where } from './swarm.ts'

const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const $$ = <T extends Element = HTMLElement>(selector: string) => [...document.querySelectorAll<T>(selector)]
const root = document.documentElement
const stops = $$('.stop')

// ── 3D ───────────────────────────────────────────────────────

let page = 0
let scene: ReturnType<typeof mountScene> | null = null
// Keep navigation and the form usable while the renderer downloads.
Promise.all([import('./scene.ts'), document.fonts.load("900 40px 'Peyda'").catch(() => [])]).then(([module]) => {
  scene = module.mountScene($('.stage'), still, () => page)
  scene.open(root.classList.contains('open'))
  pick()
}).catch((error) => {
  root.classList.remove('gl')
  console.warn(error)
})

function open(on: boolean) {
  root.classList.toggle('open', on)
  scene?.open(on)
  stops.forEach((s, i) => {
    const mine = on && i === Math.round(page)
    s.querySelector('.unwrap')?.setAttribute('aria-expanded', String(mine))
    s.querySelector('.more')?.toggleAttribute('inert', !mine)
  })
}
for (const button of $$('.unwrap')) button.addEventListener('click', () => open(!root.classList.contains('open')))
addEventListener('keydown', (e) => e.key === 'Escape' && open(false))

// ── scroll ───────────────────────────────────────────────────

const turn = $('.turn')
const serviceLinks = $$<HTMLAnchorElement>('.header-nav a[href^="#"]')
let current = -1
let tops: number[] = []
let viewport = 0
function measure() {
  tops = stops.map((s) => s.offsetTop)
  viewport = innerHeight
  onScroll()
}
function onScroll() {
  const next = where(scrollY, tops, viewport)
  if (next === page && current >= 0) return
  page = next
  scene?.invalidate()
  const now = Math.round(page)
  stops.forEach((s, i) => s.style.setProperty('--near', String(Math.max(0, 1 - Math.abs(i - page) * 2.2))))
  if (now === current) return
  current = now
  serviceLinks.forEach((link) => link.setAttribute('aria-current', String(link.hash === `#${stops[now].id}`)))
  root.dataset.tone = stops[now].dataset.tone
  for (const name of ['--tint', '--deep']) root.style.setProperty(name, stops[now].style.getPropertyValue(name))
  turn.hidden = !stops[now].matches('.work')
  turn.querySelector<HTMLButtonElement>('[data-go="-1"]')!.disabled = now === 0
  stops.forEach((s, i) => (s.inert = i !== now))
  open(stops[now].matches('.work')) // every product greets the visitor open, even after another was closed
}
addEventListener('scroll', onScroll, { passive: true })
addEventListener('resize', measure)
const layout = new ResizeObserver(measure)
stops.forEach((s) => layout.observe(s))
measure()
for (const button of $$('[data-go]')) {
  button.addEventListener('click', () => scrollTo({ top: stops[Math.round(page) + Number(button.dataset.go)].offsetTop }))
}

// ── brief ────────────────────────────────────────────────────

const form = $<HTMLFormElement>('form')
/** The 3D beside the form builds whatever is chosen in it. */
function pick() {
  const selected = $$<HTMLInputElement>('[name="kind"]').findIndex((radio) => radio.checked)
  scene?.pick(selected === 4 ? 0 : selected)
}
form.addEventListener('change', pick)
for (const link of $$('[data-kind]')) {
  link.addEventListener('click', () => {
    const kinds = form.elements.namedItem('kind') as RadioNodeList
    kinds.value = link.dataset.kind!
    pick()
  })
}
// someone who comes from a demo in the 3D world has already chosen
const asked = new URLSearchParams(location.search).get('kind')
if (asked && $$<HTMLInputElement>('[name="kind"]').some((radio) => radio.value === asked)) {
  (form.elements.namedItem('kind') as RadioNodeList).value = asked
}
const status = form.querySelector('output')!
form.addEventListener('submit', (e) => {
  e.preventDefault()
  const data = new FormData(form)
  const request = {
    id: crypto.randomUUID(),
    kind: String(data.get('kind')),
    name: String(data.get('name')).trim(),
    phone: String(data.get('phone')).trim(),
    about: String(data.get('about')).trim(),
    createdAt: new Date().toISOString(),
    status: 'new',
  }

  // Local preview storage until the management panel and its server API exist.
  try {
    const requests = JSON.parse(localStorage.getItem('shafaf.requests') ?? '[]')
    localStorage.setItem('shafaf.requests', JSON.stringify([...requests, request]))
    status.textContent = 'درخواست شما ثبت شد. کارشناسان ما در اولین فرصت با شما تماس خواهند گرفت.'
    status.dataset.state = 'success'
    form.reset()
    pick()
    scene?.burst(12)
  } catch {
    status.textContent = 'ثبت درخواست انجام نشد. لطفاً دوباره تلاش کنید.'
    status.dataset.state = 'error'
  }
})
