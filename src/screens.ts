import { fill } from './swarm.ts'

/** Small demo interfaces, drawn once and used on the 3D objects and in the hero preview. */
export type Kind = 'app' | 'site' | 'shop' | 'panel'
const FONT = "'Estedad Variable'"

function sheet(w: number, h: number, back: string) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')!
  c.direction = 'rtl'
  c.textBaseline = 'middle'
  c.fillStyle = back
  c.fillRect(0, 0, w, h)
  const box = (x: number, y: number, bw: number, bh: number, r: number, fill: string | CanvasGradient) => {
    c.fillStyle = fill
    c.beginPath()
    c.roundRect(x, y, bw, bh, r)
    c.fill()
  }
  const text = (s: string, x: number, y: number, size: number, fill: string, weight = 500, align: CanvasTextAlign = 'right') => {
    c.font = `${weight} ${size}px ${FONT}`
    c.fillStyle = fill
    c.textAlign = align
    c.fillText(s, x, y)
  }
  const fade = (x0: number, y0: number, x1: number, y1: number, ...stops: string[]) => {
    const g = c.createLinearGradient(x0, y0, x1, y1)
    stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s))
    return g
  }
  return { canvas, c, box, text, fade }
}

function app() {
  const { canvas, c, box, text, fade } = sheet(720, 1500, '#f5f5fb')
  text('۹:۴۱', 100, 62, 32, '#0d0d12', 650, 'center')
  text('امروز', 660, 190, 76, '#0d0d12', 700)
  text('سه‌شنبه، ۱ دی', 660, 262, 32, '#6d6d80')
  box(48, 330, 624, 430, 56, fade(48, 330, 672, 760, '#8a6bff', '#4a2cf0'))
  c.lineWidth = 34
  c.lineCap = 'round'
  c.strokeStyle = 'rgb(255 255 255 / .25)'
  c.beginPath()
  c.arc(225, 545, 118, 0, 7)
  c.stroke()
  c.strokeStyle = '#fff'
  c.beginPath()
  c.arc(225, 545, 118, -Math.PI / 2, Math.PI * 0.95)
  c.stroke()
  text('۷۲٪', 225, 549, 56, '#fff', 700, 'center')
  text('هدف امروز', 620, 500, 46, '#fff', 650)
  text('۵ کار از ۷ کار', 620, 565, 32, '#ffffffcc')
  ;[
    ['پیاده‌روی', '۳۰ دقیقه', '#ffb59d'],
    ['مطالعه', '۲۰ صفحه', '#9fc0ff'],
    ['نوشیدن آب', '۸ لیوان', '#a5e3d3'],
  ].forEach(([name, much, color], i) => {
    const y = 810 + i * 170
    box(48, y, 624, 146, 42, '#fff')
    box(552, y + 25, 96, 96, 30, color)
    text(name, 520, y + 52, 38, '#0d0d12', 600)
    text(much, 520, y + 100, 28, '#6d6d80')
    box(80, y + 46, 54, 54, 27, i ? '#ebebf4' : '#5b3df5')
  })
  box(48, 1350, 624, 104, 52, '#0d0d12')
  text('افزودن کار تازه', 360, 1404, 36, '#fff', 600, 'center')
  return canvas
}

function site() {
  const { canvas, box, text, fade } = sheet(1440, 1000, '#0c1430')
  box(0, 0, 1440, 1000, 0, fade(0, 0, 1300, 1000, '#10206a', '#3d62ff', '#ffc2ad'))
  text('معماری نور', 1350, 80, 38, '#fff', 700)
  ;['پروژه‌ها', 'درباره', 'تماس'].forEach((s, i) => text(s, 760 - i * 170, 80, 28, '#ffffffd0', 500, 'center'))
  box(70, 46, 190, 70, 35, '#ffffff')
  text('گفت‌وگو', 165, 83, 28, '#10206a', 600, 'center')
  text('خانه‌هایی که', 1350, 330, 150, '#fff', 300)
  text('نفس می‌کشند', 1350, 500, 150, '#fff', 300)
  text('طراحی و بازسازی خانه با نور طبیعی', 1350, 640, 38, '#ffffffd0', 400)
  ;[0, 1, 2].forEach((i) => box(70 + i * 220, 720, 196, 210, 28, `rgb(255 255 255 / ${0.18 + i * 0.12})`))
  return canvas
}

function shop() {
  const { canvas, c, box, text } = sheet(1200, 1000, '#fff4ef')
  text('تازه‌ها', 1130, 100, 64, '#1b0d08', 700)
  box(70, 60, 170, 76, 38, '#1b0d08')
  text('سبد ۲', 155, 100, 30, '#fff', 600, 'center')
  ;[
    ['کیف چرمی', '#ff8457'],
    ['لیوان سفالی', '#ffc857'],
    ['چراغ رومیزی', '#7b93ff'],
  ].forEach(([name, color], i) => {
    const x = 800 - i * 365
    box(x, 200, 335, 720, 44, '#fff')
    box(x + 24, 224, 287, 420, 32, color + '55')
    c.fillStyle = color
    c.beginPath()
    if (i === 0) c.roundRect(x + 80, 390, 175, 160, 28)
    else if (i === 1) c.roundRect(x + 105, 360, 125, 190, [14, 14, 60, 60])
    else c.arc(x + 167, 440, 85, Math.PI, 0)
    c.fill()
    if (i === 2) box(x + 160, 440, 14, 120, 7, '#4a5fd0')
    text(name, x + 305, 705, 36, '#1b0d08', 600)
    box(x + 24, 800, 287, 92, 46, i ? '#f6e6de' : '#ff6a35')
    text('افزودن', x + 167, 848, 32, i ? '#1b0d08' : '#2b0b00', 600, 'center')
  })
  return canvas
}

function panel() {
  const { canvas, c, box, text, fade } = sheet(1440, 1000, '#0d1016')
  box(1160, 0, 280, 1000, 0, '#151a23')
  text('پنل', 1390, 90, 48, '#fff', 700)
  ;['نمای کلی', 'سفارش‌ها', 'مشتریان', 'گزارش'].forEach((s, i) => {
    if (!i) box(1185, 170, 230, 74, 22, '#2bd3a2')
    text(s, 1390, 208 + i * 88, 32, i ? '#9aa6b8' : '#04251b', 550)
  })
  ;['فروش امروز', 'سفارش تازه', 'بازدید'].forEach((s, i) => {
    const x = 800 - i * 365
    box(x, 60, 325, 210, 32, '#171d28')
    text(s, x + 290, 120, 30, '#9aa6b8')
    text(['۴۸', '۱۲', '۹۳۰'][i], x + 290, 205, 72, '#fff', 650)
  })
  box(70, 310, 1055, 630, 36, '#171d28')
  text('هفت روز گذشته', 1085, 375, 34, '#fff', 600)
  ;[210, 300, 250, 380, 330, 430, 400].forEach((h, i) => box(130 + i * 140, 890 - h, 86, h, 26, i === 5 ? '#2bd3a2' : fade(0, 890 - h, 0, 890, '#31405a', '#202a3b')))
  c.globalAlpha = 1
  return canvas
}

export const draw: Record<Kind, () => HTMLCanvasElement> = { app, site, shop, panel }

/** Parts of each screen that lift off when the product is opened, back to front: [x, y, w, h, corner] in pixels. */
export const parts: Record<Kind, [x: number, y: number, w: number, h: number, r: number][]> = {
  app: [[48, 330, 624, 430, 56], [48, 810, 624, 146, 42], [48, 980, 624, 146, 42], [48, 1150, 624, 146, 42], [48, 1350, 624, 104, 52]],
  site: [[430, 225, 960, 460, 44], [70, 720, 196, 210, 28], [290, 720, 196, 210, 28], [510, 720, 196, 210, 28], [70, 46, 190, 70, 35]],
  shop: [[800, 200, 335, 720, 44], [435, 200, 335, 720, 44], [70, 200, 335, 720, 44], [70, 60, 170, 76, 38]],
  panel: [[70, 310, 1055, 630, 36], [800, 60, 325, 210, 32], [435, 60, 325, 210, 32], [70, 60, 325, 210, 32], [1185, 170, 230, 74, 22]],
}

/** Draws a word once, one unit wide, and fills it with beads. */
export function spell(word: string, count: number, layers: number) {
  const size = 1200
  const canvas = document.createElement('canvas')
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  const font = (px: number) => `900 ${px}px 'Estedad Variable'`
  c.font = font(400)
  c.direction = 'rtl'
  let m = c.measureText(word)
  const px = (400 * size) / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight)
  c.font = font(px)
  m = c.measureText(word)
  canvas.width = size
  canvas.height = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)
  c.font = font(px) // resizing the canvas resets it
  c.direction = 'rtl'
  c.fillText(word, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent)
  const { data, width, height } = c.getImageData(0, 0, canvas.width, canvas.height)
  const h = height / width
  const inside = (x: number, y: number) => {
    const i = Math.floor((x + 0.5) * width)
    const j = Math.floor((h / 2 - y) * width)
    return i >= 0 && j >= 0 && i < width && j < height && data[(j * width + i) * 4 + 3] > 127
  }
  return { h, ...fill(inside, count, 0.5, h / 2, layers) }
}
