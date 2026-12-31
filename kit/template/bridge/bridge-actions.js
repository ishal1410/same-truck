// Shares the same two reads with the agents of every other site. They hold only what this shop's page shows.
import { READS } from '../js/facts.js';

export const registerActions = (actions) => READS.forEach((read) => actions.register({ ...read, availability: 'bridge', callerOrigins: ['*'] }));
