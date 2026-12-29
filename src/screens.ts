import { fill } from './swarm.ts'

/** Small demo interfaces, drawn once and used on the 3D objects and in the hero preview. */
export type Kind = 'app' | 'site' | 'shop' | 'panel'
const FONT = "'Peyda'"
export const APP_SCREEN_DENSITY = 2

function sheet(w: number, h: number, back: string, density = 1) {
  const canvas = document.createElement('canvas')
  canvas.width = w * density
  canvas.height = h * density
  const c = canvas.getContext('2d')!
  c.scale(density, density)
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
  const { canvas, c, box, text, fade } = sheet(720, 1565, '#f7f7f7', APP_SCREEN_DENSITY)
  box(248, 32, 224, 52, 26, '#0a0a0a')
  box(438, 49, 18, 18, 9, '#303030')
  text('۹:۴۱', 100, 62, 32, '#0d0d0d', 650, 'center')
  box(592, 48, 47, 22, 6, '#0d0d0d')
  box(597, 52, 33, 14, 3, '#e8e8e8')
  for (let i = 0; i < 4; i++) box(548 + i * 8, 63 - i * 4, 5, 5 + i * 4, 2, '#0d0d0d')
  box(642, 54, 4, 10, 2, '#0d0d0d')
  text('امروز', 660, 190, 76, '#0d0d0d', 700)
  text('سه‌شنبه، ۱ دی', 660, 262, 32, '#6e6e6e')
  box(48, 330, 624, 430, 56, fade(48, 330, 672, 760, '#4e4e4e', '#2b2b2b'))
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
    ['پیاده‌روی', '۳۰ دقیقه', '#b6b6b6'],
    ['مطالعه', '۲۰ صفحه', '#d1d1d1'],
    ['نوشیدن آب', '۸ لیوان', '#c2c2c2'],
  ].forEach(([name, much, color], i) => {
    const y = 810 + i * 170
    box(48, y, 624, 146, 42, '#fff')
    box(552, y + 25, 96, 96, 30, color)
    text(name, 520, y + 52, 38, '#0d0d0d', 600)
    text(much, 520, y + 100, 28, '#6e6e6e')
    box(80, y + 46, 54, 54, 27, i ? '#ececec' : '#606060')
  })
  box(48, 1400, 624, 104, 52, '#0d0d0d')
  text('افزودن کار تازه', 360, 1454, 36, '#fff', 600, 'center')
  box(235, 1534, 250, 8, 4, '#0d0d0d')
  return canvas
}

function site() {
  const { canvas, box, text, fade } = sheet(1440, 1000, '#e8e8ea')
  box(0, 0, 1440, 1000, 0, fade(0, 0, 1300, 1000, '#f4f4f5', '#d2d2d5', '#e4d7c4'))
  text('ATK Team', 1350, 80, 48, '#242424', 700)
  ;['خدمات', 'درباره', 'تماس'].forEach((s, i) => text(s, 760 - i * 170, 80, 28, '#4b4b4b', 500, 'center'))
  box(70, 46, 190, 70, 35, '#292929')
  text('شروع پروژه', 165, 83, 28, '#f2eee7', 600, 'center')
  text('ایده‌ات را', 1350, 330, 150, '#252525', 300)
  text('دیجیتال کن', 1350, 500, 150, '#252525', 300)
  text('طراحی و توسعه اختصاصی سایت و اپلیکیشن', 1350, 640, 38, '#454545', 400)
  ;[0, 1, 2].forEach((i) => box(70 + i * 220, 720, 196, 210, 28, `rgb(83 83 85 / ${0.10 + i * 0.06})`))
  return canvas
}

function shop() {
  const { canvas, c, box, text } = sheet(1200, 1000, '#e5e5e5')
  text('تازه‌ها', 1130, 100, 64, '#282828', 700)
  box(70, 60, 170, 76, 38, '#282828')
  text('سبد ۲', 155, 100, 30, '#fff', 600, 'center')
  ;[
    ['کیف چرمی', '#9e9e9e'],
    ['لیوان سفالی', '#c4c4c4'],
    ['چراغ رومیزی', '#a4a4a4'],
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
    if (i === 2) box(x + 160, 440, 14, 120, 7, '#6b6b6b')
    text(name, x + 305, 705, 36, '#282828', 600)
    box(x + 24, 800, 287, 92, 46, i ? '#e2e2e2' : '#9c9c9c')
    text('افزودن', x + 167, 848, 32, i ? '#282828' : '#282828', 600, 'center')
  })
  return canvas
}

function panel() {
  const { canvas, c, box, text, fade } = sheet(1440, 1000, '#101010')
  box(1160, 0, 280, 1000, 0, '#1a1a1a')
  text('پنل', 1390, 90, 48, '#fff', 700)
  ;['نمای کلی', 'سفارش‌ها', 'مشتریان', 'گزارش'].forEach((s, i) => {
    if (!i) box(1185, 170, 230, 74, 22, '#b5b5b5')
    text(s, 1390, 208 + i * 88, 32, i ? '#a5a5a5' : '#272727', 550)
  })
  ;['فروش امروز', 'سفارش تازه', 'بازدید'].forEach((s, i) => {
    const x = 800 - i * 365
    box(x, 60, 325, 210, 32, '#1d1d1d')
    text(s, x + 290, 120, 30, '#a5a5a5')
    text(['۴۸', '۱۲', '۹۳۰'][i], x + 290, 205, 72, '#fff', 650)
  })
  box(70, 310, 1055, 630, 36, '#1d1d1d')
  text('هفت روز گذشته', 1085, 375, 34, '#fff', 600)
  ;[210, 300, 250, 380, 330, 430, 400].forEach((h, i) => box(130 + i * 140, 890 - h, 86, h, 26, i === 5 ? '#b5b5b5' : fade(0, 890 - h, 0, 890, '#3f3f3f', '#292929')))
  c.globalAlpha = 1
  return canvas
}

export const draw: Record<Kind, () => HTMLCanvasElement> = { app, site, shop, panel }

/** Parts of each screen that lift off when the product is opened, back to front: [x, y, w, h, corner] in pixels. */
export const parts: Record<Kind, [x: number, y: number, w: number, h: number, r: number][]> = {
  app: [[48, 330, 624, 430, 56], [48, 810, 624, 146, 42], [48, 980, 624, 146, 42], [48, 1150, 624, 146, 42], [48, 1400, 624, 104, 52]],
  site: [[430, 225, 960, 460, 44], [70, 720, 196, 210, 28], [290, 720, 196, 210, 28], [510, 720, 196, 210, 28], [70, 46, 190, 70, 35]],
  shop: [[800, 200, 335, 720, 44], [435, 200, 335, 720, 44], [70, 200, 335, 720, 44], [70, 60, 170, 76, 38]],
  panel: [[70, 310, 1055, 630, 36], [800, 60, 325, 210, 32], [435, 60, 325, 210, 32], [70, 60, 325, 210, 32], [1185, 170, 230, 74, 22]],
}

/** Draws a word once, one unit wide, and fills it with beads. */
export function spell(word: string, count: number, layers: number, family = 'Estedad Variable') {
  const size = 1200
  const canvas = document.createElement('canvas')
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  const font = (px: number) => `900 ${px}px '${family}'`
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
