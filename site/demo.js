const demo = document.querySelector('[data-demo]')
const visitors = JSON.parse(document.querySelector('#visitors').textContent)
const counts = { A: 0, B: 0 }
let next = 0

const send = demo.querySelector('[data-send]')
const status = demo.querySelector('[data-visitor]')
const edit = demo.querySelector('[data-edit]')
status.setAttribute('role', 'status')
send.hidden = false
edit.hidden = false

send.addEventListener('click', () => {
  const { id, variant } = visitors[next++ % visitors.length]
  counts[variant] += 1
  status.textContent = `Visitor ${id} gets Hero_${variant}.tsx, on this visit and every later one.`
  for (const figure of demo.querySelectorAll('[data-variant]')) {
    const each = figure.dataset.variant
    figure.toggleAttribute('data-chosen', each === variant)
    figure.querySelector('[data-count]').textContent =
      `${counts[each]} ${counts[each] === 1 ? 'visitor' : 'visitors'}`
  }
})

edit.addEventListener('submit', (event) => event.preventDefault())
edit.addEventListener('input', ({ target }) => {
  for (const node of demo.querySelectorAll(`[data-text="${target.name}"]`)) node.textContent = target.value
})
