# Cave Diver Guide

A free, public website for cave divers:

- A homepage with one photo square per world region; each region page has photos, countries, a cave list and a map.
- A world map with every diving cave in the guide (OpenStreetMap or satellite view).
- **Caves near me**: the browser asks for the visitor's location, shows it on the map and lists the closest caves with distances.
- Search by name, and filter by dive status, world region, country and distance.
- **Cave photos**: every cave page shows free-licence photos from Wikimedia Commons and Wikidata (found in the visitor's browser by name and map point, credited), plus a satellite view of the spot. Caves with no free photo show the satellite view, and visitors can send their own photo through a GitHub issue.
- A page for each cave: dive status, depth, certification, access and operators, season, risks, rock type, passage shape, decoration, biodiversity and sources, with links to Google Maps and directions.

It is a plain static site (HTML, CSS, JavaScript and one JSON data file), so it can be hosted for free on GitHub Pages, Netlify or Cloudflare Pages. Nothing is sent to a server: the visitor's location stays in their browser.

Live at **https://cavediverguide.com/** (GitHub Pages, custom domain set by the `CNAME` file; DNS at Cloudflare).

## Files

- `index.html`, `style.css`, `app.js`: the website.
- `data/caves.json`: the cave data the site shows.
- `data/photos.json`, `img/photos/`: the region photos, with author, licence and source page for each. In each region the first photo is the square on the homepage; `ids` lists the caves a photo shows.
- `tools/build_data.py`: rebuilds `data/caves.json` from the project's cave rows file.
- `vendor/leaflet/`: the map library (Leaflet 1.9.4 and Leaflet.markercluster 1.5.3, BSD-2 and MIT licences).

## Changing the design

After any change to `style.css` or `app.js`, run `python3 -I tools/stamp.py` and commit the pages it changes. It gives both files a new address, so visitors never get a new page with old files.

## Updating the caves

1. Export the cave rows as JSON (one list per cave, in the table's column order; optional latitude, longitude and location precision as extra columns at the end).
2. Run `python3 -I tools/build_data.py cave_rows.json data/caves.json`.
3. Commit and push. GitHub Pages publishes the change in about a minute.

## Safety

Cave diving is dangerous. Information here may be out of date or unchecked; always confirm access and conditions with local operators before diving.
