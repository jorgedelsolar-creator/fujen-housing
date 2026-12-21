#!/usr/bin/env node
/* Builds assets/nearby-snapshot.json: the fallback that "What's nearby" shows when every live Overpass
   server is busy. It reuses NEAR_CATS and the query from assets/app.js, so both always ask the same thing.
   Usage: node scripts/build-nearby-snapshot.js listings.json [overpass-url]
   listings.json = [{ "id": 4, "lat": 25.0376, "lng": 121.4341 }, ...]  (e.g. exported from the listings table) */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'assets/app.js'), 'utf8');
const NEAR_CATS = eval(src.match(/const NEAR_CATS = (\[[\s\S]*?\n\]);/)[1]);
const nearbyQuery = new Function('NEAR_CATS', 'return ' + src.match(/function nearbyQuery[\s\S]*?\n}/)[0])(NEAR_CATS);
const [list, url = 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'] = process.argv.slice(2);
const keep = ['name', 'name:en', 'brand', 'railway', 'highway', 'shop', 'amenity'];
(async () => {
  const file = path.join(root, 'assets/nearby-snapshot.json');
  const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { listings: {} };
  const out = { generated_at: new Date().toISOString(), source: url, listings: { ...prev.listings } }; // keeps homes that fail this run
  for (const l of JSON.parse(fs.readFileSync(list, 'utf8'))) {
    for (let attempt = 1; ; attempt++) {
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(nearbyQuery(l.lat, l.lng)) });
        const j = JSON.parse(await r.text());
        const elements = j.elements.map(e => ({ lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon,
          tags: Object.fromEntries(Object.entries(e.tags || {}).filter(([k]) => keep.includes(k))) })).filter(e => e.lat != null);
        out.listings[l.id] = { lat: l.lat, lng: l.lng, elements };
        console.log(`listing ${l.id}: ${elements.length} places`);
        break;
      } catch (e) {
        if (attempt >= 3) { console.error(`listing ${l.id}: failed (${e.message})`); break; }
        await new Promise(r => setTimeout(r, 10000 * attempt));
      }
    }
  }
  if (!Object.keys(out.listings).length) { console.error('no listing succeeded; snapshot left unchanged'); process.exit(1); }
  fs.writeFileSync(file, JSON.stringify(out));
  console.log('wrote assets/nearby-snapshot.json');
})();
