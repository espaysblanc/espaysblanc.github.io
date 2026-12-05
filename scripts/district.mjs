// Met à jour data/district.json depuis les pages publiques du District (epreuves.fff.fr).
// Lancé toutes les 10 minutes par GitHub Actions (.github/workflows/site.yml).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('./district-core.js');

const BASE = 'https://epreuves.fff.fr';
const CLUB = '/competition/club/544522-entente-sportive-du-pays-blanc';
const FILE = new URL('../data/district.json', import.meta.url);
const KEEP_DAYS = 70; // résultats gardés sur le site (le reste reste dans les séries de buts)

async function get(path) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(BASE + path, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'accept-language': 'fr-FR,fr;q=0.9,en;q=0.8', 'referer': 'https://epreuves.fff.fr/' } });
      if (r.ok) return await r.text();
      console.warn(path, r.status);
    } catch (e) { console.warn(path, e.message); }
    await new Promise((s) => setTimeout(s, 3000 * (i + 1)));
  }
  return null;
}

const data = JSON.parse(readFileSync(FILE, 'utf8'));
const before = JSON.stringify(Object.assign({}, data, { updated: '' }));
const { VEN, T, SEN } = data;
let MD = data.MD, SM = data.SM;

// 1. Matchs : calendrier du club (mois en cours) + pages des équipes (saison)
const found = {};
const clubHtml = await get(CLUB + '/club');
if (!clubHtml) { console.error('District injoignable : rien à faire.'); process.exit(0); }
C.matchesIn(C.ngState(clubHtml)).forEach((f) => { found[f.maNo] = f; });
for (const id of Object.keys(C.TEAMS)) {
  const html = await get(CLUB + '/equipe/' + id);
  if (!html) continue;
  try { C.matchesIn(C.ngState(html)).forEach((f) => { found[f.maNo] = found[f.maNo] || f; }); } catch (e) { console.warn(id, e.message); }
  const st = C.standingsOf(html);
  const key = C.TEAMS[id];
  if (st && T[key]) {
    const maxJ = Math.max(...st.split(';').map((l) => +l.split('|')[2] || 0));
    T[key][2] = st;
    T[key][1] = T[key][1].replace(/après \d+ journées?/, 'après ' + maxJ + ' journée' + (maxJ > 1 ? 's' : ''));
  }
}

// 2. Fusion avec les matchs déjà connus
const day = (iso) => String(iso || '').slice(0, 10);
const byNo = {}; MD.forEach((m) => { if (m[14]) byNo[m[14]] = m; });
const legacy = (row) => MD.find((m) => !m[14] && m[1] === row[1] && day(m[13]) === day(row[13]));
const known = SEN.map((s) => s[0]);
for (const f of Object.values(found)) {
  const old = byNo[f.maNo] || null;
  const row = C.rowOf(f, old || undefined);
  if (!row) continue;
  const leg = old ? null : legacy(row);
  const prev = old || leg;
  if (prev) { row[10] = row[10] || prev[10]; row[11] = row[11] || prev[11]; row[12] = row[12] || prev[12]; row[0] = prev[0]; }
  // Détails (buts, cartons, changements, stade, arbitre) : match joué sans détail, score changé, ou match à venir sans stade
  if (prev && prev[8] === row[8]) { row[15] = prev[15] || ''; row[16] = prev[16] || ''; }
  const needs = (row[8] && row[15] !== 'd') || (!row[10] && row[16] !== 'v' && Date.parse(row[13]) - Date.now() < 15 * 864e5);
  if (needs) {
    const html = await get('/competition/match/' + (f.slug || f.maNo));
    if (html) {
      try { const d = C.detailsOf(C.ngState(html), VEN); if (d) { if (d.events) row[11] = d.events; if (d.referee) row[12] = d.referee; if (d.venue) row[10] = d.venue; if (row[8]) row[15] = 'd'; row[16] = 'v'; } } catch (e) { console.warn('match', f.maNo, e.message); }
    }
  }
  if (prev) MD[MD.indexOf(prev)] = row; else MD.push(row);
  // Séries de buts des seniors
  if ((row[1] === 'a' || row[1] === 'b') && row[8]) {
    const teamLbl = row[1] === 'a' ? 'ESPB' : 'ESPB 2';
    const scorers = (row[11] || '').split(';').map((e) => e.split('|')).filter((x) => x[1] === 'B' && x[2] === 'E' && !/csc/.test(x[3])).map((x) => C.fullName(x[3], known));
    const line = [teamLbl, C.parisParts(row[13]).short, C.compOf(f).sm, row[6] + ' ' + row[8] + ' ' + row[7], scorers.join(';'), row[13], String(f.maNo)];
    const i = SM.findIndex((s) => s[6] === String(f.maNo) || (!s[6] && s[0] === teamLbl && day(s[5]) === day(row[13])));
    if (i >= 0) { if (!line[4] && SM[i][4]) line[4] = SM[i][4]; SM[i] = line; } else SM.push(line);
  }
}

// 3. Rangement : matchs récents et à venir, séries par date
const limit = Date.now() - KEEP_DAYS * 864e5;
MD = MD.filter((m) => !m[13] || Date.parse(m[13]) >= limit || !m[8]);
MD.sort((a, b) => String(a[13]).localeCompare(String(b[13])));
SM.sort((a, b) => String(a[5]).localeCompare(String(b[5])));
data.MD = MD; data.SM = SM;
const after = JSON.stringify(Object.assign({}, data, { updated: '' }));
if (after !== before) {
  data.updated = new Date().toISOString();
  writeFileSync(FILE, JSON.stringify(data, null, 1));
  console.log('Mis à jour :', Object.keys(found).length, 'matchs lus.');
} else console.log('Rien de nouveau.');
