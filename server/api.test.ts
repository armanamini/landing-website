import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, test } from 'node:test'
import type { Lead, LeadEvent } from '../src/requests.ts'
import { openApi, openDb } from './api.ts'

const db = openDb(':memory:')
const api = openApi(db, 'right1')
const server = createServer((req, res) => void api(req, res, () => res.writeHead(404).end())).listen(0, '127.0.0.1')
await new Promise((done) => server.once('listening', done))
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
after(() => server.closeAllConnections() ?? server.close())

let cookie = ''
const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  fetch(base + path, { method, headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), cookie, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
const good = { kind: 'فروشگاه', name: ' نگار ', phone: '۰۹۰۰ ۰۰۰-۰۰۰۱', about: '<b>کفش</b>' }

test('a visitor can send a request but not read any', async () => {
  assert.equal((await call('POST', '/api/requests', good)).status, 200)
  for (const [method, path] of [['GET', '/api/admin/requests'], ['GET', '/api/admin/stream'], ['POST', '/api/admin/requests'], ['DELETE', '/api/admin/requests/x']])
    assert.equal((await call(method, path)).status, 401)
})

test('bad requests are refused with a reason', async () => {
  for (const wrong of [{ phone: '12' }, { phone: undefined }, { kind: 'x' }, { about: 'a'.repeat(2501) }]) {
    const answer = await call('POST', '/api/requests', { ...good, ...wrong }, { 'x-forwarded-for': '1.1.1.1' })
    assert.equal(answer.status, 400)
    assert.ok(((await answer.json()) as { error: string }).error)
  }
  assert.equal((await fetch(base + '/api/requests', { method: 'POST', body: JSON.stringify(good), headers: { 'Content-Type': 'text/plain' } })).status, 415)
})

test('the admin signs in, works a request and signs out', async () => {
  assert.equal((await call('POST', '/api/login', { username: 'admin', password: 'wrong' })).status, 401)
  const login = await call('POST', '/api/login', { username: 'admin', password: 'right1' })
  assert.match(login.headers.get('set-cookie')!, /HttpOnly; SameSite=Strict/)
  cookie = login.headers.get('set-cookie')!.split(';')[0]

  const [lead] = (await (await call('GET', '/api/admin/requests')).json()) as Lead[]
  assert.equal(lead.phone, '09000000001')
  assert.equal(lead.name, 'نگار')
  const at = `/api/admin/requests/${lead.id}`

  const changed = (await (await call('PATCH', at, { status: 'contacted', value: 5_000_000, followUp: '2027-01-02', note: 'فردا' })).json()) as Lead
  assert.ok(changed.firstContactAt)
  assert.equal(changed.value, 5_000_000)
  for (const wrong of [{ status: 'toString' }, { value: -1 }, { value: 1.5 }, { followUp: '2027-13-40' }, { note: '' }]) assert.equal((await call('PATCH', at, wrong)).status, 400)
  const { events } = (await (await call('GET', at)).json()) as { events: LeadEvent[] }
  assert.deepEqual(events.map((e) => e.type), ['note', 'followUp', 'value', 'status', 'created'])

  // taking a mistaken call back also takes back the response time
  assert.equal(((await (await call('PATCH', at, { status: 'new' })).json()) as Lead).firstContactAt, null)

  assert.equal((await call('DELETE', at)).status, 200)
  assert.equal((await call('GET', at)).status, 404)
  assert.equal(db.prepare('SELECT count(*) n FROM events').get()!.n, 0)

  await call('POST', '/api/admin/logout', {})
  assert.equal((await call('GET', '/api/admin/requests')).status, 401)
})

test('guessing the password and flooding the form are cut short', async () => {
  const from = { 'x-forwarded-for': '9.9.9.9' }
  const codes = []
  for (let i = 0; i < 9; i++) codes.push((await call('POST', '/api/login', { username: 'admin', password: 'no' }, from)).status)
  assert.equal(codes.at(-1), 429)
  assert.equal((await call('POST', '/api/login', { username: 'admin', password: 'right۱' }, { 'x-forwarded-for': '8.8.8.8' })).status, 200)
})

test('staff permissions are checked on the server', async () => {
  const signIn = async (username:string,password:string) => {
    const login = await call('POST','/api/login',{username,password})
    assert.equal(login.status,200)
    cookie = login.headers.get('set-cookie')!.split(';')[0]
  }
  await signIn('admin','right1')
  for (const role of ['viewer','editor']) {
    const user = {username:role,role,password:'test-only-123'}
    assert.equal((await call('POST','/api/admin/users',user)).status,200)
  }
  await signIn('viewer','test-only-123')
  assert.equal((await call('GET','/api/admin/requests')).status,200)
  assert.equal((await call('POST','/api/admin/requests',good)).status,403)
  await signIn('editor','test-only-123')
  assert.equal((await call('POST','/api/admin/requests',good)).status,200)
  assert.equal((await call('DELETE','/api/admin/requests/x')).status,403)
  assert.equal((await call('GET','/api/admin/users')).status,403)
})
