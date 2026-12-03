import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

const source = stripTypeScriptTypes(readFileSync(new URL('../src/guestbook.ts', import.meta.url), 'utf8')
  .replace(/^import .*\n/gm, '').replaceAll('import.meta.env', 'env'))
const note = { id: 10, name: '<b>visitor</b>', message: '<script>alert(1)</script>', created_at: '2026-12-03T00:00:00Z' }
function setup(configured = true, failInsert = false) {
  const elements = new Map()
  function node() {
    return { value: '', textContent: '', disabled: true, hidden: true, children: [], handlers: {},
      style: { setProperty() {} },
      addEventListener(event, fn) { this.handlers[event] = fn },
      append(...items) { this.children.push(...items) },
      insertBefore(item, next) { const i = this.children.indexOf(next); this.children.splice(i < 0 ? this.children.length : i, 0, item) },
    }
  }
  const get = id => { if (!elements.has(id)) elements.set(id, node()); return elements.get(id) }
  let realtime, subscriptions, inserted = 0
  const client = {
    from() { return {
      select() { return this }, order() { return this }, limit() { return this }, lt() { return this },
      then(resolve) { return Promise.resolve({ data: [], error: null }).then(resolve) },
      insert() { inserted++; return { select() { return this }, async single() { return failInsert ? { error: new Error('offline') } : { data: note } } } },
    } },
    channel() { return { on(_type, _filter, fn) { realtime = fn; return this }, subscribe(fn) { subscriptions = fn } } },
  }
  runInNewContext(source, { document: { getElementById: get, createElement: node, addEventListener() {} },
    env: configured ? { VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' } : {},
    createClient: () => client, URL, Intl, Date, atob,
  })
  return { get, emit: data => realtime({ new: data }), connect: () => subscriptions('SUBSCRIBED'), count: () => inserted }
}
const settle = () => new Promise(resolve => setImmediate(resolve))
test('Unconfigured guestbook disables writing and explains unavailable connection', () => {
  const app = setup(false)
  assert.equal(app.get('guestbook-fields').disabled, true)
  assert.match(app.get('list-status').textContent, /연결/)
})
test('Successful save and realtime event render one safe-text note and clear message', async () => {
  const app = setup()
  await settle()
  app.get('guest-name').value = ' visitor '
  app.get('guest-message').value = note.message
  app.emit(note)
  await app.get('guestbook-form').handlers.submit({ preventDefault() {} })
  assert.equal(app.count(), 1)
  const cards = app.get('notes').children
  assert.equal(cards.length, 1)
  assert.equal(cards[0].children[0].textContent, note.message)
  assert.equal(app.get('guest-message').value, '')
  assert.equal(app.get('guestbook-fields').disabled, false)
  app.emit({ ...note, id: 11 })
  assert.equal(cards.length, 2)
  assert.match(cards[0].className, /new-note/)
})
test('Whitespace is rejected; failed save retains draft and adds no note', async () => {
  const app = setup(true, true)
  await settle()
  app.get('guest-name').value = '   '
  app.get('guest-message').value = 'hello'
  await app.get('guestbook-form').handlers.submit({ preventDefault() {} })
  assert.equal(app.count(), 0)
  app.get('guest-name').value = 'visitor'
  await app.get('guestbook-form').handlers.submit({ preventDefault() {} })
  assert.equal(app.count(), 1)
  assert.equal(app.get('guest-message').value, 'hello')
  assert.equal(app.get('notes').children.length, 0)
  assert.match(app.get('form-status').textContent, /확인하지 못/)
  assert.equal(app.get('guestbook-fields').disabled, false)
})
