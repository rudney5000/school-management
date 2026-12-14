# Places suggested by the school sign-up form

`frontend/public/geo/<ISO3>.json` holds a country's cities and towns with their
arrondissements or communes and their quarters. Only DZA, AGO, BEN, BWA and COG are built
so far; the script covers the 54 African countries, and the form falls back to free typing
for a country without a file.

```bash
node scripts/geo/build-places.mjs <cache-dir>           # all countries
node scripts/geo/build-places.mjs <cache-dir> COG CMR   # some
```

- **Source**: OpenStreetMap, through the public Overpass API. overpass-api.de banned our
  queries after a run of 502 answers: use another Overpass server (change `SERVER`) or your own. © OpenStreetMap
  contributors, under the [ODbL](https://opendatacommons.org/licenses/odbl/): keep the
  credit shown by the form, and share changes to the database under the same licence.
- **Coverage is uneven and incomplete**, especially for quarters. These are suggestions:
  the form always accepts a name that is not in the list.
- **Grouping is by distance**, not by boundaries: a place goes to the city within 25 km of
  it, else to the nearest town within 7 km. Quarters are not nested under their
  arrondissement, and some near a border or between two towns can be listed under the
  wrong one.
- Villages are left out.
