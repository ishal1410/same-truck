// The chat's own last steps, for tests: visibleText() of runtime/ui.js, which is not exported, and its Markdown. Whatever they make of a text is what a visitor sees.
import { readFileSync } from 'node:fs';
import { renderMarkdown } from '../vendor/agentify-website/runtime/cruse-render.js';
import { StubElement } from '../vendor/agentify-website/templates/tests/stub_element.mjs';

const ui = readFileSync(new URL('../vendor/agentify-website/runtime/ui.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sourceOf = (name) => { const at = ui.indexOf(`function ${name}(`); return ui.slice(at, ui.indexOf('\n}\n', at) + 2); };
export const visibleText = new Function(`${['visibleText', 'unwrapAaosa', 'tolerantParse'].map(sourceOf).join('\n')}\nreturn visibleText;`)();

const linksIn = ({ href, children = [] }) => [...(href ? [href] : []), ...children.flatMap(linksIn)];
/** The links that somebody could press once the chat has drawn this text. The document must be the kit's StubDocument. */
export function linksShown(text) {
  const box = new StubElement('div');
  box.classList = { add() {} };
  document.createTextNode ??= (textContent) => ({ textContent });
  renderMarkdown(box, visibleText(text));
  return linksIn(box);
}
