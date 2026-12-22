import '@fontsource-variable/estedad'
import './style.css'
import { mountScene } from './scene.ts'
import { where } from './swarm.ts'

// TODO: آی‌دی تلگرام استودیو، بدون @
const TELEGRAM_ID = ''

const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const $$ = <T extends Element = HTMLElement>(selector: string) => [...document.querySelectorAll<T>(selector)]
const root = document.documentElement
const stops = $$('.stop')

// ── 3D ───────────────────────────────────────────────────────

let page = 0
let scene: ReturnType<typeof mountScene> | null = null
// the words are cut out of the page font, so it has to be there first
document.fonts.load("900 40px 'Estedad Variable'", 'وب‌سایت۱۲۳').then(() => {
  try {
    scene = mountScene($('.stage'), still, () => page)
    scene.open(root.classList.contains('open'))
    pick()
  } catch (error) {
    // no WebGL: the headings show themselves as plain text
    root.classList.remove('gl')
    console.warn(error)
  }
})

// ── opening a product ────────────────────────────────────────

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
let current = -1
function onScroll() {
  page = where(scrollY, stops.map((s) => s.offsetTop), innerHeight)
  const now = Math.round(page)
  stops.forEach((s, i) => s.style.setProperty('--near', String(Math.max(0, 1 - Math.abs(i - page) * 2.2))))
  if (now === current) return
  current = now
  root.dataset.tone = stops[now].dataset.tone
  for (const name of ['--tint', '--deep']) root.style.setProperty(name, stops[now].style.getPropertyValue(name))
  turn.hidden = !stops[now].matches('.work')
  turn.querySelector<HTMLButtonElement>('[data-go="-1"]')!.disabled = now === 0
  stops.forEach((s, i) => (s.inert = i !== now))
  open(stops[now].matches('.work')) // every product greets the visitor open, even after another was closed
}
addEventListener('scroll', onScroll, { passive: true })
addEventListener('resize', onScroll)
onScroll()
for (const button of $$('[data-go]')) {
  button.addEventListener('click', () => scrollTo({ top: stops[Math.round(page) + Number(button.dataset.go)].offsetTop }))
}

// ── brief ────────────────────────────────────────────────────

const form = $<HTMLFormElement>('form')
/** The 3D beside the form builds whatever is chosen in it. */
function pick() {
  scene?.pick($$<HTMLInputElement>('[name="kind"]').findIndex((radio) => radio.checked))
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
if (asked) (form.elements.namedItem('kind') as RadioNodeList).value = asked
const status = form.querySelector('output')!
form.addEventListener('submit', (e) => {
  e.preventDefault()
  if (!TELEGRAM_ID) {
    status.textContent = 'آی‌دی تلگرام هنوز تنظیم نشده است. آن را در src/main.ts وارد کنید.'
    return
  }
  scene?.burst(12)
  const data = new FormData(form)
  const text = `سلام، من ${data.get('name')} هستم. برای ${data.get('about')} ${data.get('kind')} لازم دارم.`
  window.open(`https://t.me/${TELEGRAM_ID}?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
})
