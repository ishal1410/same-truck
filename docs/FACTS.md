# Facts, and where they come from

Every claim about the real world on the page and in the README is in this list. Numbers about made-up weeks come only from
`sim/results.json`, numbers about planted texts only from `tests/obedient.json`.

| What we say | Source |
|---|---|
| "Our store is too small to meet the weekly purchasing minimums." The owner of the grocery in Selden, Kansas. | [Kansas State University](https://www.ruralgrocery.org/learn/rural-grocery-spotlight/selden-grocery.html), page updated March 31, 2026 |
| A grocer in Hoxie sends her order in with his. | The same page |
| Hoxie is about 21 miles away by road. | A route planner (router.project-osrm.org): 21.2 miles, 14.4 in a straight line |
| Trips like this are longer by road than in a straight line. | Three real pairs, same route planner: 14.4 to 21.2 miles, 8.7 to about 12, 10.9 to about 15.5 |
| In North Dakota, three stores formed a cooperative, with a $200,000 grant, other funding and a refrigerated truck. Sales at the two small stores rose at least 16 percent in a year. | [North Dakota State University](https://ndsu.edu/fileadmin/csr/Community_Building/2024RADRoadmap_FinalReport_MainBody.pdf), February 2025 |
| Many grocers saw each other as competitors and feared losing their suppliers. For these three stores, that loss did not happen. | The same report |
| We found only one wholesaler on record as accepting linked accounts. | The same report names it and calls the arrangement unique. We searched, but not everywhere. |
| In a 2017 survey, 49 of 58 North Dakota grocers called their minimum order "about right". | [Survey, December 2017](https://ndsu.edu/fileadmin/csr/Community_Building/RAD_Roadmap_AppendixB.pdf). It does not split this by store size. |
| At least 1,191 groceries outside the big chains are in towns of 1,000 people or fewer, and 1,101 of these have a grocery in a bigger town within 30 miles, in a straight line. | Our own count, `data/counts.json`. The government's list has only stores that accept SNAP, and we do not know the town size of one grocery in five, so this is a lower bound. |
| The government's list does not say where a grocery truck stops. | The fields of the list that we read (`data/build.mjs`): name, town, state, kind of store and location. |
| 76.5 cents a mile is the IRS business rate for 2027. | [IRS, December 28, 2026](https://www.irs.gov/newsroom/irs-sets-an-increase-in-the-business-standard-mileage-rate-to-76-point-5-cents-per-mile-for-2027) |
| In Kansas, a store that holds food for another shop may need a food processing plant license. | [K.S.A. 65-656](https://www.ksrevisor.org/statutes/chapters/ch65/065_006_0056.html), our own reading of it. This is no legal advice. |
| Cloudflare can restore stored data to any point in the past 30 days. | [Cloudflare's documentation](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) |

What we do not claim: that the fee is fair, that honest limits are always the best move, or that being too small for the truck is why
small groceries close. No grocer or wholesaler has tried Same Truck yet.
