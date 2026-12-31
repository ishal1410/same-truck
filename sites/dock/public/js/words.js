// How numbers and places are written, everywhere on the page.
export const cents = (amount) => `$${(amount / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const dollars = (amount) => (Number.isInteger(amount) ? `$${amount.toLocaleString('en-US')}` : cents(amount * 100));
export const count = (amount) => amount.toLocaleString('en-US');
const many = (one, more) => (amount) => `${count(amount)} ${amount === 1 ? one : more}`;
export const cases = many('case', 'cases');
export const miles = many('mile', 'miles');
export const longDate = (date) => date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
export const people = (amount) => (amount === null ? 'No count' : `${count(amount)} people`);
export const DAYS = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday' };
export const WINDOWS = ['morning', 'midday', 'afternoon'];
export const all = (words) => new Intl.ListFormat('en-US', { type: 'conjunction' }).format(words);
export const either = (words) => new Intl.ListFormat('en-US', { type: 'disjunction' }).format(words);
const moment = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const dayAndTime = (at) => moment.format(at);
