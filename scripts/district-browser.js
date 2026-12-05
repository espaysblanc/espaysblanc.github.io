/* Mise à jour des scores depuis un onglet ouvert sur epreuves.fff.fr (le District bloque les serveurs).
   Utilisation, dans la console de l'onglet du District :
     const s = await (await fetch('https://espaysblanc.github.io/scripts/district-core.js')).text(); (0, eval)(s);
     const b = await (await fetch('https://espaysblanc.github.io/scripts/district-browser.js')).text(); (0, eval)(b);
     await ESPB_RUN();   // affiche le nouveau fichier dans une zone de texte à copier
*/
window.ESPB_RUN = async function () {
  const C = globalThis.DistrictCore;
  const data = await (await fetch('https://espaysblanc.github.io/data/district.json?t=' + Date.now(), { cache: 'no-store' })).json();
  const get = async (path) => { try { const r = await fetch(path, { credentials: 'omit' }); return r.ok ? await r.text() : null; } catch (e) { return null; } };
  const logs = [];
  const res = await C.runUpdate(data, get, (m) => logs.push(m));
  window.ESPB_RESULT = res.changed ? JSON.stringify(res.data, null, 1) : null;
  let ta = document.getElementById('espb-out');
  if (!ta) { ta = document.createElement('textarea'); ta.id = 'espb-out'; ta.style.cssText = 'position:fixed;inset:20px;z-index:2147483647;width:calc(100vw - 40px);height:calc(100vh - 40px);font:12px monospace;background:#fff;color:#000'; document.body.appendChild(ta); }
  ta.value = window.ESPB_RESULT || '';
  ta.hidden = !window.ESPB_RESULT;
  if (window.ESPB_RESULT) { ta.focus(); ta.select(); }
  return (res.changed ? 'CHANGEMENTS ' : 'AUCUN CHANGEMENT ') + logs.join(' | ') + ' | ' + (window.ESPB_RESULT ? window.ESPB_RESULT.length + ' caractères' : '');
};
