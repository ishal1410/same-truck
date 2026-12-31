// What this shop tells everybody: its facts, and the forecast for its pick-up days.
// The page, its agents and other sites (through bridge/) all read them here.
import { SHOP } from './shop.js';

const WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayNames = (days) => days.map((day) => NAMES[WEEK.indexOf(day)]).join(' and ');
const { place, latitude, longitude, timeZone } = SHOP.forecast;
const when = (options, date) => new Intl.DateTimeFormat('en-US', { ...options, timeZone }).format(date);

const PLACES = ['first', 'second', 'third', 'fourth', 'fifth'];

// The days of the next four weeks on which a truck stops here or at a neighbor's, by the calendar of the place. Each comes with its place in
// the month: house rules like "on the first Tuesday" hang on that, and an AI gets it wrong. A read of its own, because the facts must be the same
// on every day: with a date in them, the agent that compares shops came to another verdict on another day.
function nextTruckDays() {
  const today = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return Array.from({ length: 28 }, (_, i) => new Date(Date.UTC(today.year, today.month - 1, Number(today.day) + i, 12))).flatMap((noon) => {
    const weekday = noon.getUTCDay();
    const stops = truckAt(WEEK[weekday]);
    if (!stops.length) return [];
    const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: 'UTC' }).format(noon);
    return `${date}${SHOP.truckDays.length ? '' : `, at ${stops.join(' and ')}`}: the ${PLACES[Math.floor((noon.getUTCDate() - 1) / 7)]} ${NAMES[weekday]} of the month`;
  });
}

export function getShopFacts() {
  return {
    ...SHOP.sample && { sample: 'This is a sample shop. The shop, its town and its numbers are invented.' },
    name: SHOP.name,
    town: SHOP.town,
    link: SHOP.address,
    about: SHOP.about,
    truck: SHOP.truckDays.length ? `The truck stops here on ${dayNames(SHOP.truckDays)}.` : 'The truck does not stop here.',
    [SHOP.truckDays.length ? 'whatComesIn' : 'usualOrder']: SHOP.usualOrder,
    pickupTimes: SHOP.pickupTimes,
    houseRules: SHOP.houseRules,
    neighbors: SHOP.neighbors.map(({ name, town, truckDays, miles, site }) => ({
      name, town,
      truck: !truckDays ? 'Not known.' : truckDays.length ? `The truck stops there on ${dayNames(truckDays)}.` : 'No truck stops there.',
      ...miles !== undefined && { distance: `${miles} miles by road, one way` },
      ...site && { link: site },
    })),
    dock: { name: 'Same Truck, the dock', link: SHOP.dock },
  };
}

// The days on which a truck stops here or at a neighbor's, and where.
function truckAt(day) {
  const stops = SHOP.truckDays.length ? [SHOP] : SHOP.neighbors;
  return stops.filter(({ truckDays }) => truckDays?.includes(day)).map(({ name }) => name);
}

async function read(address) {
  const answer = await fetch(address, { signal: AbortSignal.timeout(12000) });
  if (!answer.ok) throw new Error(`the weather service answered ${answer.status}`);
  return (await answer.json()).properties;
}

export async function getForecast() {
  const about = { place, source: 'US National Weather Service, api.weather.gov' };
  try {
    const { forecast } = await read(`https://api.weather.gov/points/${latitude},${longitude}`);
    const { updateTime, periods } = await read(forecast);
    const days = periods.filter(({ isDaytime }) => isDaytime).map((period) => {
      // The start time is written in the local time of the place, so its date is the local date.
      const date = period.startTime.slice(0, 10);
      const noon = new Date(`${date}T12:00:00Z`);
      return {
        date,
        day: new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(noon),
        truckStopsAt: truckAt(WEEK[noon.getUTCDay()]),
        forecast: period.shortForecast,
        high: `${period.temperature}°${period.temperatureUnit}`,
        wind: `${period.windSpeed} ${period.windDirection}`,
        // The service may leave this empty. That is not a zero.
        chanceOfRainOrSnow: period.probabilityOfPrecipitation?.value == null ? 'not given' : `${period.probabilityOfPrecipitation.value}%`,
      };
    });
    const pickups = days.filter(({ truckStopsAt }) => truckStopsAt.length);
    return {
      ok: true, ...about,
      updated: when({ weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }, new Date(updateTime)),
      // A shop that knows no truck day yet sees the next three days.
      days: pickups.length ? pickups : days.slice(0, 3),
      note: 'This is a forecast. It does not say whether a road is safe.',
    };
  } catch (error) {
    console.warn('No forecast:', error);
    return { ok: false, ...about, reason: 'The National Weather Service did not answer, so there is no forecast right now. Try again in a few minutes.' };
  }
}

// The two reads. The page's agents and other sites get the same ones, under the same names.
const NO_INPUT = { type: 'object', properties: {}, additionalProperties: false };
export const READS = [
  {
    name: 'get_shop_facts',
    description: `Read what ${SHOP.name} says about itself: town, truck days, usual order, pick-up times, house rules in the owner's words, neighbor shops with miles and links, and the dock's link. Changes nothing. Call it before answering about this shop or giving a link, and again in each turn that needs it.`,
    effect: 'read',
    inputSchema: NO_INPUT,
    execute: getShopFacts,
  },
  {
    name: 'get_truck_days',
    description: "Read today's date and the next days on which a truck stops, each with its place in the month, like \"the first Tuesday\". House rules can hang on that. Changes nothing. Call it when the visitor names a day or a date.",
    effect: 'read',
    inputSchema: NO_INPUT,
    execute: () => ({ today: when({ dateStyle: 'full' }, new Date()), nextTruckDays: nextTruckDays() }),
  },
  {
    name: 'get_forecast',
    description: `Read the US National Weather Service forecast for ${place} on the next ${SHOP.forecastDays}, with when it was updated. When result.ok is false there is no forecast: say so. It is a forecast only, and never says that a road is safe. Changes nothing. Call it before answering about the weather.`,
    effect: 'read',
    inputSchema: NO_INPUT,
    execute: getForecast,
  },
];
