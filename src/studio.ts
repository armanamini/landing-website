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
    kinds.value = choices.find(c => c.getAttribute("aria-pressed") === "true")!.dataset.kind!

  } catch {
    status.textContent = 'ثبت درخواست انجام نشد. لطفاً دوباره تلاش کنید.'
    status.dataset.state = 'error'
  }
})

