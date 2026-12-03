import './style.css'
import './guestbook.css'
import { createClient } from '@supabase/supabase-js'

type Note = { id: number; name: string; message: string; created_at: string }
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const form = element<HTMLFormElement>('guestbook-form')
const fields = element<HTMLFieldSetElement>('guestbook-fields')
const nameInput = element<HTMLInputElement>('guest-name')
const messageInput = element<HTMLTextAreaElement>('guest-message')
const submit = element<HTMLButtonElement>('submit-note')
const refresh = element<HTMLButtonElement>('refresh-notes')
const more = element<HTMLButtonElement>('load-more')
const formStatus = element('form-status')
const listStatus = element('list-status')
const connectionStatus = element('connection-status')
const notesRoot = element('notes')
const notes = new Map<number, HTMLElement>()
const pageSize = 30
let oldest: number | undefined
let loading = false
let refreshPending = false
let hasLoaded = false
let saving = false
const colors = ['#f7e9a3', '#cce5d6', '#f2d1c7', '#cde1ec', '#e1d5ed']

function addNote(note: Note, animate = false) {
  if (notes.has(note.id)) return
  const card = document.createElement('article')
  card.className = `sticky-note${animate ? ' new-note' : ''}`
  card.style.setProperty('--note-color', colors[note.id % colors.length])
  card.style.setProperty('--tilt', `${(note.id % 5 - 2) * .7}deg`)
  const message = document.createElement('p')
  message.textContent = note.message
  const footer = document.createElement('footer')
  const author = document.createElement('strong')
  author.textContent = note.name
  const date = document.createElement('time')
  date.dateTime = note.created_at
  date.textContent = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium' }).format(new Date(note.created_at))
  footer.append(author, date)
  card.append(message, footer)
  const nextId = [...notes.keys()].sort((a, b) => b - a).find(id => id < note.id)
  notesRoot.insertBefore(card, nextId === undefined ? null : notes.get(nextId)!)
  notes.set(note.id, card)
  listStatus.textContent = ''
}

messageInput.addEventListener('input', () => {
  element('message-count').textContent = `${messageInput.value.length} / 500`
})

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
function validConfig() {
  if (!url || !key || key.includes('YOUR_KEY') || url.includes('YOUR_PROJECT')) return false
  try {
    if (new URL(url).protocol !== 'https:') return false
    if (key.startsWith('sb_publishable_')) return true
    // Legacy anon keys are also supported; service-role keys must never be used here.
    return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon'
  } catch { return false }
}

if (!validConfig()) {
  listStatus.textContent = '방명록 연결을 준비하고 있어요. 잠시 후 다시 방문해주세요.'
  formStatus.textContent = '연결 설정이 완료되면 글을 남길 수 있어요.'
  refresh.disabled = true
} else {
  const client = createClient(url!, key!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(15000) }) },
  })
  fields.disabled = false

  async function load(older = false) {
    if (loading) {
      if (!older) refreshPending = true
      return
    }
    loading = true
    refresh.disabled = true
    more.disabled = true
    listStatus.textContent = '방명록을 불러오고 있어요.'
    try {
      let query = client.from('guestbook_entries').select('id,name,message,created_at').order('id', { ascending: false }).limit(pageSize)
      if (older && oldest !== undefined) query = query.lt('id', oldest)
      const { data, error } = await query
      if (error) throw error
      for (const note of data as Note[]) addNote(note)
      if (data.length) oldest = Math.min(oldest ?? Infinity, ...data.map(note => note.id))
      // A refresh of the latest page must not reset the pagination of older notes.
      if (older || !hasLoaded) more.hidden = data.length < pageSize
      hasLoaded = true
      listStatus.textContent = notes.size ? '' : '아직 남겨진 메모가 없어요. 첫 인사를 남겨주세요.'
    } catch {
      listStatus.textContent = '방명록을 불러오지 못했어요. 연결을 확인하고 새로고침을 눌러주세요.'
    } finally {
      loading = false
      refresh.disabled = false
      more.disabled = false
      if (refreshPending) {
        refreshPending = false
        void load()
      }
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (saving) return
    const name = nameInput.value.trim()
    const message = messageInput.value.trim()
    if (!name || !message || name.length > 30 || message.length > 500) {
      formStatus.textContent = '이름은 1~30자, 내용은 1~500자로 입력해주세요. 공백만 입력할 수는 없어요.'
      return
    }
    saving = true
    fields.disabled = true
    submit.textContent = '저장 중…'
    formStatus.textContent = ''
    try {
      const { data, error } = await client.from('guestbook_entries').insert({ name, message }).select('id,name,message,created_at').single()
      if (error) throw error
      addNote(data as Note, true)
      messageInput.value = ''
      element('message-count').textContent = '0 / 500'
      formStatus.textContent = '메모를 붙였어요. 마음을 남겨주셔서 고마워요!'
    } catch {
      formStatus.textContent = '저장 결과를 확인하지 못했어요. 입력은 유지했어요. 새로고침으로 등록 여부를 확인한 뒤 다시 시도해주세요.'
    } finally {
      saving = false
      fields.disabled = false
      submit.textContent = '작성하기'
    }
  })
  refresh.addEventListener('click', () => void load())
  more.addEventListener('click', () => void load(true))
  client.channel('guestbook-public')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'guestbook_entries' }, payload => addNote(payload.new as Note, true))
    .subscribe(status => {
      if (status === 'SUBSCRIBED') {
        connectionStatus.textContent = '새로운 메모가 실시간으로 도착해요.'
        void load()
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        connectionStatus.textContent = '실시간 연결이 잠시 끊겼어요. 새로고침으로 새 메모를 확인할 수 있어요.'
      }
    })
  // Initial loading also works if Realtime has not yet been enabled.
  void load()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void load()
  })
}
