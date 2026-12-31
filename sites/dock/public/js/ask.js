// The way from the page into the chat. site.js puts the chat's message box and its button on the page.
import { $ } from './dom.js';

// While a ride is open, the way back to it stands above the chat, and both fit the window.
const showChat = () => ($('#back-to-ride').hidden ? $('#agent-app [data-ns-slot=chat]') : $('#back-to-ride')).scrollIntoView();
let waiting;

/** Sends the assistant a question and shows the chat. then(points): gets what the agents found. -> null, or {isBusy, reason} when nothing was sent */
export function askAssistant(question, then) {
  const box = $('#ns-input');
  const send = $('#ns-send');
  if (!box || !send || send.disabled) return { isBusy: false, reason: "The assistant is not running. The house rules are on the shops' own sites, linked above." };
  // Sent now, it would only become a hint for the question they are on.
  if (send.classList.contains('ns-send-steering')) return { isBusy: true, reason: 'The agents are still on your last question. Look at the chat, then press this again.' };
  waiting = { question, then };
  box.value = question;
  box.dispatchEvent(new Event('input', { bubbles: true }));
  box.focus({ preventScroll: true });
  send.click();
  showChat();
  return null;
}

/** site.js calls it with the points of every answer that compares shops: {settle: [{about, says}], fits}. */
export const hear = (question, points) => { if (waiting?.question === question) waiting.then?.(points); };

// The ready-made questions stay hidden until site.js shows them.
$('#questions').addEventListener('click', ({ target }) => {
  const question = target.closest('button');
  if (question && askAssistant(question.textContent)?.isBusy) showChat();
});
