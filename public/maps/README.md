# MUET campus overview

The app can display campus streets and buildings from its own origin while online map tiles load or if the tile service is unreachable. The overview covers longitude 68.240 to 68.274 and latitude 25.389 to 25.424, in WGS84. It does not cover all of Hyderabad.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), licensed under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The [underlying campus extract](./muet-campus.geojson) is available under the same licence. Place names in the overview are derived from mapped features.

To refresh the artwork and the extract, download this [bounded OSM XML export](https://api.openstreetmap.org/api/0.6/map?bbox=68.240,25.389,68.274,25.424), then run `python scripts/build-campus-map.py muet.osm`. The generator projects the coordinates into Web Mercator and omits contributor metadata. Online street tiles are requested only for the visible area in Leaflet and use normal browser caching.
