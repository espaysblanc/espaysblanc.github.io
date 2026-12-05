/* Lecture des pages publiques du District de Loire-Atlantique (epreuves.fff.fr) et
   mise en forme des données du site. Fonctions pures : utilisées par district.mjs
   (GitHub Actions) et testables dans un navigateur. */
(function (root) {
  const CLUB_ID = '22739';
  const TEAMS = { '2026_22739_SEM_1': 'a', '2026_22739_SEM_3': 'b', '2026_22739_U19_2': 'u18', '2026_22739_U15_7': 'u15', '2026_22739_U13_6': 'u12' };
  const ACR = new Set(['AC', 'AS', 'ASC', 'CS', 'ES', 'FC', 'FCCM', 'FCCS', 'GJ', 'JGE', 'OCA', 'PFC', 'RC', 'SC', 'UMP', 'US', 'AOS', 'JSC', 'CCS', 'SA', 'ASPTT', 'UF', 'GF', 'ACS', 'AL', 'ESL', 'OC', 'FCO']);

  function ngState(html) {
    const m = html.match(/<script id="ng-state" type="application\/json">([\s\S]*?)<\/script>/);
    if (!m) throw new Error('ng-state introuvable');
    return JSON.parse(m[1]);
  }
  function walk(o, fn, seen) {
    seen = seen || new Set();
    if (!o || typeof o !== 'object' || seen.has(o)) return;
    seen.add(o); fn(o);
    for (const k in o) walk(o[k], fn, seen);
  }
  /* Tous les matchs présents dans une page (calendrier du club ou page d'équipe) */
  function matchesIn(state) {
    const out = {};
    walk(state, (o) => {
      const f = o.donneesFormatees && o.donneesFormatees.maNo ? o.donneesFormatees : (o.maNo && o.recevant && o.visiteur ? o : null);
      if (f && f.recevant && f.visiteur) out[f.maNo] = f;
    });
    return Object.values(out);
  }
  const strip = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function titleCase(s) {
    return String(s || '').toLowerCase().split(/(\s+|-|’|')/).map((w) => {
      const up = w.toUpperCase();
      if (ACR.has(up)) return up;
      if (/^(de|du|des|sur|la|le|les|en|et|d|l)$/.test(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join('').replace(/^./, (c) => c.toUpperCase()).replace(/(qu['’])(\p{Lu})/gu, (m, a, b) => a + b.toLowerCase()).replace(/\bU(\d+)/g, 'U$1');
  }
  function sideOf(f) {
    const r = f.recevant && f.recevant.club && String(f.recevant.club.clNo) === CLUB_ID;
    return r ? 'recevant' : 'visiteur';
  }
  function teamName(side, isUs) {
    const nom = side.club ? side.club.nom : '';
    if (isUs) return / 2$/.test(nom) ? 'ESPB 2' : 'ESPB';
    return titleCase(nom);
  }
  function parisParts(iso) {
    const d = new Date(iso);
    const fmt = (o) => new Intl.DateTimeFormat('fr-FR', Object.assign({ timeZone: 'Europe/Paris' }, o)).format(d);
    const wd = fmt({ weekday: 'short' }).replace('.', '');
    const label = wd.charAt(0).toUpperCase() + wd.slice(1) + '. ' + fmt({ day: 'numeric' }) + ' ' + fmt({ month: 'short' });
    const t = fmt({ hour: '2-digit', minute: '2-digit', hour12: false }).replace(':', 'h');
    return { label, time: t, short: fmt({ day: 'numeric' }) + ' ' + fmt({ month: 'short' }) };
  }
  function compOf(f) {
    const c = (f.competition && f.competition.donneesFormatees) || {};
    const nom = String(c.nom || '').replace(/ Masculin/i, '').trim();
    const champ = c.type === 'Championnat' || c.championnat;
    const lvl = nom.match(/^(Départemental|Régional) (\d)/);
    const j = f.journee || {};
    if (champ && lvl) return { short: lvl[1][0] + lvl[2], full: nom + ' · Journée ' + (j.pjNo || '?'), sm: lvl[1][0] + lvl[2] };
    const tour = j.tourNom ? titleCase(j.tourNom) : (j.pjNo ? 'Tour ' + j.pjNo : '');
    const isChal = /challenge/i.test(nom);
    const smName = /coupe de france/i.test(nom) ? 'Coupe de France' : /pays de la loire/i.test(nom) ? 'Coupe des Pays de la Loire' : isChal ? 'Challenge du District' : 'Coupe du District';
    return { short: isChal ? 'Challenge' : 'Coupe', full: nom.replace(/ - .*$/, '') + (tour ? ' · ' + tour : ''), sm: smName };
  }
  function statusOf(f) {
    const lib = strip(f.maStatutLib);
    if (/report|annul|arret/.test(lib)) return 'R';
    const played = lib === 'joue' || f.joue === true;
    return played && !f.scoreIndisponible ? 'P' : 'U';
  }
  function scoreOf(f) {
    const r = f.recevant, v = f.visiteur;
    let s = (r.buts ?? 0) + ' – ' + (v.buts ?? 0);
    if (f.tirsAuBut && (r.tirBut || v.tirBut)) s += ' (tab ' + r.tirBut + '-' + v.tirBut + ')';
    return s;
  }
  function resultOf(f) {
    const us = sideOf(f), them = us === 'recevant' ? 'visiteur' : 'recevant';
    const a = +f[us].buts || 0, b = +f[them].buts || 0;
    if (a !== b) return a > b ? 'V' : 'D';
    if (f.tirsAuBut && (f[us].tirBut || f[them].tirBut)) return +f[us].tirBut > +f[them].tirBut ? 'V' : 'D';
    return 'N';
  }
  /* Détails d'un match : buts, cartons, changements, stade, arbitre */
  function detailsOf(state, VEN) {
    const M = state.MATCH;
    if (!M) return null;
    const us = sideOf(M);
    const nm = (p) => p ? (String(p.prenom || '') + ' ' + String(p.nom || '')).trim().toUpperCase() || 'ANONYME' : 'ANONYME';
    const ev = [];
    (M.momentsForts || []).forEach((x) => {
      const side = x.clubType === us ? 'E' : 'A';
      const min = (x.minute || 0) + (x.minuteProlongation ? '+' + x.minuteProlongation : '');
      const t = String(x.type || '');
      if (t === 'but' || /^but/.test(t)) ev.push([min, 'B', side, nm(x.joueur) + (/contre|csc/.test(t) ? ' (csc)' : '')]);
      else if (t === 'remplacement') ev.push([min, 'C', side, nm(x.remplacant) + '>' + nm(x.joueur)]);
      else if (/carton/.test(t) || x.typeSanction) {
        const k = /rouge/.test(t) || x.typeSanction === 'R' ? 'R' : /jaune/.test(t) || x.typeSanction === 'J' ? 'J' : 'W';
        ev.push([min, k, side, nm(x.joueur)]);
      }
    });
    const events = ev.sort((a, b) => parseInt(a[0], 10) - parseInt(b[0], 10)).map((e) => e.join('|')).join(';');
    const ac = (M.officiels || []).find((o) => o.role_cod === 'AC');
    const referee = ac ? titleCase(((ac.in_prenom || '') + ' ' + (ac.in_nom || '')).trim() || ac.nom) : '';
    let venue = '';
    const st = M.stade || M.terrain;
    if (st && st.nom) {
      const n = strip(st.nom);
      venue = Object.keys(VEN).find((k) => strip(VEN[k][0]) === n || strip(VEN[k][0]) === n.replace(/ 1$/, '') || strip(VEN[k][0]).replace(/ 1$/, '') === n) || '';
      if (!venue) {
        venue = 's' + (st.teNo || n.replace(/ /g, '').slice(0, 10));
        const addr = (st.adresse || []).map((x) => titleCase(x)).join(', ');
        VEN[venue] = [titleCase(st.nom), addr, st.surface || st.surfaceJeu || ''];
      }
    }
    return { events, referee, venue };
  }
  /* Classement détaillé d'une page d'équipe : 'EQUIPE|Pts|J|G|N|P|Bp|Bc|Diff;…' */
  function standingsOf(html) {
    const i = html.indexOf('>Pr.<');
    if (i < 0) return null;
    const t0 = html.lastIndexOf('<table', i), t1 = html.indexOf('</table>', i);
    const rows = html.slice(t0, t1).split(/<tr\b[^>]*>/).slice(1);
    const txt = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&#39;|&apos;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    const out = [];
    rows.forEach((r) => {
      const cells = r.split(/<td\b[^>]*>/).slice(1).map((c) => txt(c.split('</td>')[0]));
      if (cells.length >= 13 && /^\d+$/.test(cells[0])) out.push([cells[2].replace(/'/g, '’'), cells[3], cells[4], cells[5], cells[6], cells[7], cells[10], cells[11], cells[12]].join('|'));
    });
    return out.length ? out.join(';') : null;
  }
  /* Nom complet d'un buteur seniors à partir de « ARNAUD G. » et de la liste des buteurs connus */
  function fullName(abbr, known) {
    const parts = strip(abbr).split(' ').filter(Boolean);
    if (parts.length < 2) return titleCase(abbr);
    const init = parts[parts.length - 1].charAt(0), first = parts[0];
    const hits = known.filter((k) => { const w = strip(k).split(' '); return w[0] === first && w.length > 1 && w[w.length - 1].charAt(0) === init; });
    const uniq = [...new Set(hits)];
    return uniq.length === 1 ? uniq[0] : titleCase(abbr);
  }
  /* Ligne du tableau MD à partir d'un match du District */
  function rowOf(f, old) {
    const us = sideOf(f);
    const key = TEAMS[f[us].equipe && f[us].equipe.id];
    if (!key) return null;
    const p = parisParts(f.date), c = compOf(f), st = statusOf(f);
    const home = teamName(f.recevant, us === 'recevant'), away = teamName(f.visiteur, us === 'visiteur');
    const o = old || [];
    return ['f' + f.maNo, key, p.label, p.time, c.short, c.full, home, away, st === 'P' ? scoreOf(f) : null, st === 'P' ? resultOf(f) : st, o[10] || '', o[11] || '', o[12] || '', f.date, String(f.maNo)];
  }

  /* Mise à jour complète des données à partir du District.
     get(path) renvoie le HTML d'une page de epreuves.fff.fr (ou null). */
  async function runUpdate(data, get, log) {
    log = log || (() => {});
    const CLUB = '/competition/club/544522-entente-sportive-du-pays-blanc';
    const before = JSON.stringify(Object.assign({}, data, { updated: '' }));
    const { VEN, T, SEN } = data;
    let MD = data.MD, SM = data.SM;
    const found = {};
    const clubHtml = await get(CLUB + '/club');
    if (!clubHtml) { log('District injoignable : rien à faire.'); return { data, changed: false, ok: false }; }
    matchesIn(ngState(clubHtml)).forEach((f) => { found[f.maNo] = f; });
    for (const id of Object.keys(TEAMS)) {
      const html = await get(CLUB + '/equipe/' + id);
      if (!html) continue;
      try { matchesIn(ngState(html)).forEach((f) => { found[f.maNo] = found[f.maNo] || f; }); } catch (e) { log(id + ' ' + e.message); }
      const st = standingsOf(html); const key = TEAMS[id];
      if (st && T[key]) {
        const maxJ = Math.max(...st.split(';').map((l) => +l.split('|')[2] || 0));
        T[key][2] = st;
        T[key][1] = T[key][1].replace(/après \d+ journées?/, 'après ' + maxJ + ' journée' + (maxJ > 1 ? 's' : ''));
      }
    }
    const day = (iso) => String(iso || '').slice(0, 10);
    const byNo = {}; MD.forEach((m) => { if (m[14]) byNo[m[14]] = m; });
    const legacy = (row) => MD.find((m) => !m[14] && m[1] === row[1] && day(m[13]) === day(row[13]));
    const known = SEN.map((s) => s[0]);
    for (const f of Object.values(found)) {
      const old = byNo[f.maNo] || null;
      const row = rowOf(f, old || undefined);
      if (!row) continue;
      const prev = old || legacy(row);
      if (prev) { row[10] = row[10] || prev[10]; row[11] = row[11] || prev[11]; row[12] = row[12] || prev[12]; row[0] = prev[0]; }
      if (prev && prev[8] === row[8]) { row[15] = prev[15] || ''; row[16] = prev[16] || ''; }
      const needs = (row[8] && row[15] !== 'd') || (!row[10] && row[16] !== 'v' && Date.parse(row[13]) - Date.now() < 15 * 864e5);
      if (needs) {
        const html = await get('/competition/match/' + (f.slug || f.maNo));
        if (html) {
          try { const d = detailsOf(ngState(html), VEN); if (d) { if (d.events) row[11] = d.events; if (d.referee) row[12] = d.referee; if (d.venue) row[10] = d.venue; if (row[8]) row[15] = 'd'; row[16] = 'v'; } } catch (e) { log('match ' + f.maNo + ' ' + e.message); }
        }
      }
      if (prev) MD[MD.indexOf(prev)] = row; else MD.push(row);
      if ((row[1] === 'a' || row[1] === 'b') && row[8]) {
        const teamLbl = row[1] === 'a' ? 'ESPB' : 'ESPB 2';
        const scorers = (row[11] || '').split(';').map((e) => e.split('|')).filter((x) => x[1] === 'B' && x[2] === 'E' && !/csc/.test(x[3])).map((x) => fullName(x[3], known));
        const line = [teamLbl, parisParts(row[13]).short, compOf(f).sm, row[6] + ' ' + row[8] + ' ' + row[7], scorers.join(';'), row[13], String(f.maNo)];
        const i = SM.findIndex((s) => s[6] === String(f.maNo) || (!s[6] && s[0] === teamLbl && day(s[5]) === day(row[13])));
        if (i >= 0) { if (!line[4] && SM[i][4]) line[4] = SM[i][4]; SM[i] = line; } else SM.push(line);
      }
    }
    const limit = Date.now() - 70 * 864e5;
    MD = MD.filter((m) => !m[13] || Date.parse(m[13]) >= limit || !m[8]);
    MD.sort((a, b) => String(a[13]).localeCompare(String(b[13])));
    SM.sort((a, b) => String(a[5]).localeCompare(String(b[5])));
    data.MD = MD; data.SM = SM;
    const changed = JSON.stringify(Object.assign({}, data, { updated: '' })) !== before;
    if (changed) data.updated = new Date().toISOString();
    log((changed ? 'Mis à jour : ' : 'Rien de nouveau : ') + Object.keys(found).length + ' matchs lus.');
    return { data, changed, ok: true };
  }
  const api = { runUpdate, TEAMS, ngState, matchesIn, titleCase, standingsOf, detailsOf, rowOf, compOf, scoreOf, parisParts, fullName, strip, sideOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DistrictCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
