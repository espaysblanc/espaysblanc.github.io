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
  const api = { TEAMS, ngState, matchesIn, titleCase, standingsOf, detailsOf, rowOf, compOf, scoreOf, parisParts, fullName, strip, sideOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DistrictCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
