// Builds page parts. Words always go in as text, so a name from data can never become HTML.
const make = (create) => (name, props = {}, ...children) => {
  const node = create(name);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (typeof value === 'boolean') node[key] = value;
    else if (value !== null && value !== undefined) node.setAttribute(key, value);
  }
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
};
export const el = make((name) => document.createElement(name));
export const svg = make((name) => document.createElementNS('http://www.w3.org/2000/svg', name));
export const $ = (selector, within = document) => within.querySelector(selector);

// First line says what happened, second what to do.
export const notice = (kind, what, then, ...buttons) => el('div', { class: `notice notice--${kind}`, role: kind === 'stop' ? 'alert' : null },
  el('p', {}, el('b', {}, what), then), ...buttons);

/** Copy, Share where the browser has it, and how it went. what() -> the words. failed() is told when nothing could be copied, and says what to do. */
export function handOn(what, { kind = '', label = 'Copy', failed, shared = () => ({ text: what() }) }) {
  const done = el('span', { role: 'status' });
  const button = (words, look, onclick) => el('button', { type: 'button', class: `button ${look}`, onclick }, words);
  const copy = button(label, kind, async () => {
    try {
      await navigator.clipboard.writeText(what());
      done.textContent = 'Copied';
    } catch {
      done.textContent = failed();
    }
  });
  // shared: null for what nobody else should get
  const share = shared && navigator.share ? button('Share', 'button--plain', () => navigator.share({ title: 'Same Truck', ...shared() }).catch(() => {})) : null;
  return el('div', { class: 'keep__acts' }, copy, share, done);
}

/** Prints one sheet and nothing else (the print rules in dock.css look for .prints). An open letter is the page's usual sheet. */
export function printOnly(sheet) {
  const usual = $('.prints');
  usual?.classList.remove('prints');
  sheet.classList.add('prints');
  window.addEventListener('afterprint', () => { sheet.classList.remove('prints'); usual?.classList.add('prints'); }, { once: true });
  window.print();
}

/** Shows a button as working while its work runs. */
export async function busy(button, word, work) {
  const label = button.textContent;
  button.setAttribute('aria-busy', 'true');
  button.textContent = word;
  try {
    return await work();
  } finally {
    button.removeAttribute('aria-busy');
    button.textContent = label;
  }
}
