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
const site = form.querySelector<HTMLInputElement>('[name=website]')!
const phone = form.querySelector<HTMLInputElement>('[name=phone]')!
const submit = form.querySelector('button')!
function updateSite() {
  site.disabled = kinds.value !== 'بازسازی سایت'
  site.closest('label')!.hidden = site.disabled
}
updateSite()
form.addEventListener('change', updateSite)
for (const choice of choices) choice.addEventListener('click', updateSite)
addEventListener('hashchange', updateSite)
phone.addEventListener('input', () => phone.setCustomValidity(''))
form.addEventListener('submit', async event => {
  event.preventDefault()
  const number = phone.value.replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) % 16)).replace(/[\s()-]/g,'')
  if (!/^(?:0|\+98|0098)?9\d{9}$|^0[1-8]\d{9}$/.test(number)) {
    phone.setCustomValidity('شماره تماس معتبر وارد کن.')
    phone.reportValidity()
    return
  }
  submit.disabled = true
  status.textContent = 'در حال ثبت درخواست…'
  try {
    const data = new FormData(form)
    const address = String(data.get('website') ?? '').trim()
    if (address) data.set('about', [data.get('about'), 'سایت فعلی: ' + address].filter(Boolean).join('\n'))
    const response = await fetch('/api/requests', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({...Object.fromEntries(data), phone:number})
    })
    if (!response.ok) throw Error()

    status.textContent = 'درخواست شما ثبت شد. کارشناسان ما در اولین فرصت با شما تماس خواهند گرفت.'
    form.reset()
    kinds.value = choices.find(c => c.getAttribute('aria-pressed') === 'true')!.dataset.kind!
    updateSite()
  } catch {
    status.textContent = 'ثبت درخواست انجام نشد. لطفاً دوباره تلاش کنید.'
  } finally {
    submit.disabled = false

  }

})

const menu = document.querySelector<HTMLButtonElement>('.menu-toggle')!
function closeMenu() {
  menu.setAttribute('aria-expanded', 'false')
}
menu.addEventListener('click', () => menu.setAttribute('aria-expanded', String(menu.getAttribute('aria-expanded') !== 'true')))
document.addEventListener('click', event => {
  if (!menu.contains(event.target as Node)) closeMenu()
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    closeMenu()
    menu.focus()
  }
})

for (const link of document.querySelectorAll<HTMLAnchorElement>('footer nav a')) {
  const choice = choices.find(item => link.hash === '#' + item.dataset.id)
  if (!choice) continue
  link.addEventListener('click', event => {
    event.preventDefault()
    choice.click()
    document.querySelector('#services')!.scrollIntoView()
    choice.focus({preventScroll:true})
  })
}
