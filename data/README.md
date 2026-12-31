# Town finder data

Real public data behind "type your town". Real stores appear here only as names on a public list. None of them
has joined Same Truck.

    node data/build.mjs            # build from data/cache, downloading on the first run
    node data/build.mjs --fresh    # download the three sources again (a minute or two)
    node --test "data/*.test.mjs"

| File | What it is |
|---|---|
| `build.mjs` | Downloads the sources, writes everything in `sites/dock/public/data/` and `counts.json` |
| `rules.mjs` | Which rows count as an independent grocery |
| `finder.mjs` | Search and distance code for browser and Node. The build copies it to `/data/finder.mjs` |
| `counts.json` | The US count, its method and its limits |
| `cache/` | Raw downloads, git-ignored |

## Use

```js
import { createFinder, missingStore } from '/data/finder.mjs';
const finder = createFinder((path) => fetch('/data/' + path).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }));

const found = await finder.search('Selden');       // {status:'found', town} | {status:'ask', towns, more} | {status:'none'}
const { stores, suggestion, read } = await finder.near(found.town ?? found.towns[0], {
  miles: 40,                                       // 1 to 150, straight line
  added: [{ name: 'My Store', town }],             // stores the visitor says are missing; town comes from search()
});
```

- `suggestion` is one of `stores`, or `null`. Always call it a suggestion on the page.
- `town.people` is `null` when the Census gives no estimate. Then there is a list but never a suggestion.
- `missingStore(name, town)` checks a typed-in store and throws a readable error. `near` runs it on everything in `added`.
- Show store and town names as text, never as HTML.
- `read.stores.read` is the date we read the list; `read.stores.updated` is when the government last changed it.

`index.json` (5.5 KB) is the only data file needed at first. A search adds one small file of towns, chosen by the
first two letters. `near` adds one file for each state within reach. Finding Selden's neighbours takes under 60 KB in
all, uncompressed. The largest state files are New York (181 KB) and California (168 KB), about 60 KB each when gzipped.

## Sources

| Source | Changed by its owner | Read |
|---|---|---|
| [USDA list of stores that accept SNAP food benefits](https://services1.arcgis.com/RLQu0rK7h4kbsBq5/arcgis/rest/services/snap_retailer_location_data/FeatureServer/0) | 2026-12-17 | 2026-12-27 |
| [Census population estimates for July 1, 2025](https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025.csv) ([layout](https://www2.census.gov/programs-surveys/popest/technical-documentation/file-layouts/2020-2025/SUB-EST2025.pdf)) | 2026-05-14 | 2026-12-27 |
| [Census 2026 Gazetteer, places](https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2026_Gazetteer/2026_Gaz_place_national.zip) | 2026-09-08 | 2026-12-27 |

The live dates are in `counts.json` and `index.json`. Paging the store list follows the
[ArcGIS query documentation](https://developers.arcgis.com/rest/services-reference/enterprise/query-feature-service-layer/).

## Terms of use

We looked for terms on December 27, 2026. None of the three files comes with a licence.

- **Store list.** The service's licence field (`licenseInfo`) and its copyright and credit fields are empty. Its
  [description](https://www.arcgis.com/sharing/rest/content/items/8b260f9a10b0459aa441ad8588c2251c?f=json) says: "The
  data is a list of all currently authorized retailers in the USDA SNAP program. The data is updated every 2 weeks."
  The [locator page](https://www.fna.usda.gov/snap/retailer-locator) says: "SNAP Retailer Locator data, including
  latitude and longitude coordinates, is available for download, in a comma-separated values (CSV) file".
- **Census files.** We found no terms on the Gazetteer page or in the population file's layout. The Census Bureau's
  [citation page](https://www.census.gov/about/policies/citation.html) says: "Use the suggested citation if one is
  provided with the publication, data, code, or tool."
- **Census API terms.** The [API terms](https://www.census.gov/data/developers/about/terms-of-service.html) cover
  content "made available to you through the API". We download files and do not use the API. Two lines are still worth
  keeping to: "You may not use the Census Bureau name, or the like to imply endorsement of any product, service, or
  entity" and "You may not modify or falsely represent content accessed through the API and still claim the source is
  the Census Bureau."
- **Copyright in general.** [17 U.S.C. 105(a)](https://www.law.cornell.edu/uscode/text/17/105): "Copyright protection
  under this title is not available for any work of the United States Government".
- **Not read.** USDA's own policy page (usda.gov) refused our request with error 403.

Citation: U.S. Census Bureau, "Subcounty Resident Population Estimates: April 1, 2020 to July 1, 2025" (SUB-EST2025),
May 2026; U.S. Census Bureau, "2026 Gazetteer Files: Places". Both accessed on December 27, 2026.

## Which stores are kept

The list has no "independent" field, so the rule reads names. It will be wrong for some stores.

1. Keep the types Grocery Store, Supermarket, Super Store and Other. Convenience stores, farmers' markets, specialty
   shops and restaurants are left out.
2. Leave out named chains. The list of names in `rules.mjs` was read by hand from the most repeated names.
3. Leave out any other name that appears 10 or more times, ignoring numbers and words like Inc. Everyday names
   ("Village Market") and banners shared by separately owned stores (IGA, Piggly Wiggly, Super Valu) stay, so a few
   company-owned stores under those banners stay too. Chains with fewer than 10 stores also stay.
4. Leave out shops that sell one kind of thing (meat, produce, baby formula, drink, fuel, drugs, meals), unless the name
   also says grocery, foods or market.
5. For the type Other, which is mostly dollar and drug stores, the name must say grocery, foods, market or similar.

Only the 50 states and DC are covered.

## The suggestion rule

"The nearest grocery in a bigger town", measured in a straight line from the town's centre. Known cases:

| Small shop | Rule says | Really used | |
|---|---|---|---|
| Selden, Kansas | Jamboree Foods, Hoxie, 14.4 miles | the same | hit |
| Edinburg, North Dakota | Jim's Super Valu, Park River, 8.7 miles | the same | hit |
| Hoople, North Dakota | Jim's Super Valu, Park River, 10.9 miles | the same | hit |
| shops around Gove, Kansas | never Gove | Gove | miss |

This is a check, not proof. "In a bigger town" was added after seeing the answers: plain "nearest" picks Edinburg for
Hoople. Two of the three hits share one receiving store. The store rule was also written knowing that the list files
Jim's Super Valu under Other. Gove City has 77 people (Census, 2025), yet its store took in the order for four other
groceries, so no "bigger town" rule can find it.

## Limits

- Only stores that accept SNAP are listed. Selden's own grocery and Hoople's are missing, which is why visitors can add one.
- A store's town is its mailing town. It is matched by name to a Census place, so a store just outside town counts as in it.
- About one kept store in five has a town with no population in our file: unincorporated places, New England style
  towns, and parts of cities such as Brooklyn. They are shown, but never suggested.
- The Census puts the centre of San Francisco at sea and Anchorage's far from its stores. When five or more of a town's
  stores centre over 15 miles from the Census point, the finder uses the middle of the stores.
- Road miles are longer: Selden to Hoxie is about 21 miles by road and 14.4 in a straight line.

## The US count

In `counts.json`: 1,191 independent groceries on the list are in 1,128 towns of 1,000 people or fewer. For 1,101 of them
(92.4%) there is a grocery in a bigger town within 30 straight-line miles, store to store. The numbers depend on the
store rule above. They show that a neighbour exists, not that the two stores could share a truck.
