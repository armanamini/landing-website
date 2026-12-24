import './studio.css'
const form = document.querySelector('form')!
const kinds = form.elements.namedItem('kind') as RadioNodeList
const choices = Array.from(document.querySelectorAll<HTMLButtonElement>('.choices button'))
const art = document.querySelector<HTMLElement>('.art')!
function select(choice: HTMLButtonElement) {
  for (const item of choices) item.setAttribute('aria-pressed',String(item === choice))
  for (const panel of document.querySelectorAll<HTMLElement>('[data-panel]')) panel.hidden = panel.dataset.panel !== choice.dataset.id
  art.dataset.view = choice.dataset.id
  art.querySelector<HTMLElement>('.demo')!.hidden = choice.dataset.id !== 'dashboard'
  kinds.value = choice.dataset.kind!
}
function fromHash() {
  const match = choices.find(c => '#'+c.dataset.id === location.hash)
  if (match) select(match)
}
select(choices[0])
fromHash()
addEventListener('hashchange',fromHash)
for (const choice of choices) choice.addEventListener('click', () => {
  select(choice)
  history.replaceState(null,'','#'+choice.dataset.id)
})
const asked = new URLSearchParams(location.search).get('kind')
if (asked && Array.from(form.querySelectorAll<HTMLInputElement>('[name=kind]')).some(r => r.value === asked)) kinds.value = asked
const status = form.querySelector('output')!
const send = form.querySelector<HTMLButtonElement>('[type=submit]')!
form.addEventListener('submit', async (e) => {
  e.preventDefault()
  send.disabled = true
  try {
    const answer = await fetch('/api/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    })
    if (!answer.ok) throw new Error((await answer.json().catch(() => null))?.error ?? '')
    status.textContent = 'درخواست شما ثبت شد. کارشناسان ما در اولین فرصت با شما تماس خواهند گرفت.'
    status.dataset.state = 'success'
    form.reset()
    kinds.value = choices.find(c => c.getAttribute("aria-pressed") === "true")!.dataset.kind!
  } catch (e) {
    // the server says what to fix; without its answer the connection is what failed
    const said = e instanceof TypeError ? '' : (e as Error).message
    status.textContent = said || 'ثبت درخواست انجام نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.'
    status.dataset.state = 'error'
  }
  send.disabled = false
})
