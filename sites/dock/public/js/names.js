// What may be the name of a shop and of a town. The form and the dock's server (sites/dock/facts.mjs) use the same rules.
// Whoever starts a ride types both for everybody in it, and they stand in the page's own sentences on every slip. So neither may be a sentence itself:
// few words, no full stop behind a whole word, nothing that a reader cannot see, no piles of accents, no mark at the start of a word, and not our own name.
const LETTERS = /^[\p{L}\p{M}\p{N} &'’.,()/#+-]{1,60}$/u;
const NEVER = /[\p{Default_Ignorable_Code_Point}\u2800]|\p{M}{4}|\p{L}{4}\. |(?:^| )['’]|\b(?:the dock|same truck|ai agent|assistant)\b/iu;
const wordsIn = (value) => value.trim().split(/ +/).length;

/** As it is kept: two blanks would look like one. */
export const tidy = (value) => value.trim().replace(/ +/g, ' ');
/** Two names that look the same to a reader count as one. */
export const asRead = (name) => tidy(name.normalize('NFKC').toLowerCase());
export const isName = (value) => typeof value === 'string' && Boolean(value.trim()) && LETTERS.test(value) && !NEVER.test(value) && wordsIn(value) <= 7;
export const isTown = (value) => isName(value) && !/[\p{N}()#/+]/u.test(value) && wordsIn(value) <= 5;
/** A name from the list of stores, as this page can take it. */
export const asName = (name) => tidy(name.replace(/[^\p{L}\p{M}\p{N} &'’.,()/#+-]/gu, ' ').replace(/(^| )['’]/g, '$1').replace(/(\p{L}{4})\. /gu, '$1 ')).split(' ').slice(0, 7).join(' ').slice(0, 60).trim();
