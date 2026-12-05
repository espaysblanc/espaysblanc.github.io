// Met à jour data/district.json depuis les pages publiques du District (epreuves.fff.fr).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('./district-core.js');
const BASE = 'https://epreuves.fff.fr';
const FILE = new URL('../data/district.json', import.meta.url);
async function get(path) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(BASE + path, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'accept-language': 'fr-FR,fr;q=0.9' } });
      if (r.ok) return await r.text();
      console.warn(path, r.status);
    } catch (e) { console.warn(path, e.message); }
    await new Promise((s) => setTimeout(s, 3000 * (i + 1)));
  }
  return null;
}
const data = JSON.parse(readFileSync(FILE, 'utf8'));
const res = await C.runUpdate(data, get, console.log);
if (res.changed) writeFileSync(FILE, JSON.stringify(res.data, null, 1));
