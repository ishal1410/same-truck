// Gaps in the kit's chat for keyboards, screen readers and people who are no developers, closed from outside so runtime/ stays unchanged.
// Import it in site.js and call it once, after boot.
export function chatAccess() {
  document.querySelector('#ns-input').setAttribute('aria-label', 'Your message')
  // The messages scroll in a box of their own, so the keyboard must be able to get into it.
  Object.assign(document.querySelector('#ns-msgs'), { tabIndex: 0, role: 'log', ariaLabel: 'The chat' })
  // Until the first answer it says "LLM configured — awaiting verification", which reads as if something were unfinished.
  const badge = document.querySelector('.ns-llmbadge.pending')
  if (badge) badge.textContent = 'No question asked yet'
  const list = document.querySelector('#ns-anodes'), modal = document.querySelector('#ns-modal'), card = document.querySelector('#ns-modal-card')
  const label = () => {
    for (const site of list.children) Object.assign(site, { tabIndex: 0, role: 'button' })
    // The runtime redraws this list on every change and drops focus with it.
    if (last >= 0 && document.activeElement === document.body && modal.hidden) list.children[last]?.focus()
  }
  let last = -1
  list.addEventListener('focusin', e => { last = [...list.children].indexOf(e.target) })
  list.addEventListener('focusout', e => { if (e.relatedTarget) last = -1 })
  list.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.target.click() } })
  new MutationObserver(label).observe(list, { childList: true })
  label()

  // The card about one agent: focus goes in, stays in, and comes back.
  Object.assign(card, { role: 'dialog', ariaModal: 'true', ariaLabel: 'About this agent' })
  let from = null
  new MutationObserver(() => {
    const close = card.querySelector('.ns-modal-close')
    if (!modal.hidden) { from = document.activeElement; close.setAttribute('aria-label', 'Close'); close.focus() } else from?.focus()
  }).observe(modal, { attributes: true, attributeFilter: ['hidden'] })
  modal.addEventListener('keydown', e => {
    if (e.key === 'Escape') card.querySelector('.ns-modal-close').click()
    if (e.key === 'Tab') e.preventDefault() // the close button is the card's only control
  })
}
