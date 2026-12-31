// Gives this page's agents its two reads, as website_get_shop_facts and website_get_forecast.
import { READS } from './js/facts.js';

export const registerActions = (actions) => READS.forEach((read) => actions.register(read));
