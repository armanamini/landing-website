import { createReadStream, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { apiFromEnv } from './api.ts'

/** The built site and its API in one process: `npm run build && npm start`. */
const DIST = join(import.meta.dirname, '../dist')
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json',
}
const api = apiFromEnv()
const port = Number(process.env.PORT || 8787)
const host = process.env.HOST

createServer((req, res) => {
  api(req, res, () => {
    let path = ''
    try {
      path = normalize(decodeURIComponent(req.url!.split('?')[0]))
    } catch {}
    if (path.endsWith('/')) path += 'index.html'
    const file = join(DIST, path)
    const size = path && file.startsWith(DIST) && !path.includes('\0') ? statSync(file, { throwIfNoEntry: false }) : undefined
    if (!size?.isFile()) return res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('این صفحه پیدا نشد.')
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'Content-Length': size.size,
      'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      ...(path === '/admin.html' && { 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; frame-ancestors 'none'" }),
    })
    if (req.method === 'HEAD') return res.end()
    createReadStream(file).on('error', () => res.destroy()).pipe(res)
  })
}).listen(port, host, () => console.log(`http://${host || 'localhost'}:${port}  (admin: /admin)`))
