// Studio local relié à l'atelier : ce que le LLM crée apparaît à l'écran, ce que l'on règle à l'écran est lu par le LLM.
// Les mêmes outils que MCP sont offerts en HTTP, pour une future application. Écoute seulement sur cette machine.
import { createServer } from 'node:http'; import { readFileSync, existsSync, watch, mkdirSync } from 'node:fs';
import { lance, OUTILS, Faute } from './outils.mjs'; import { depose, efface, etat } from './api.mjs';

const ici = (p) => new URL('../' + p, import.meta.url), LOCAUX = ['127.0.0.1', 'localhost'], MAX = 512 * 1024, suivis = new Set();
const dit = (r, code, o, type = 'application/json; charset=utf-8') => { r.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); r.end(typeof o === 'string' || Buffer.isBuffer(o) ? o : JSON.stringify(o)); };
const corps = (q) => new Promise((ok, non) => { const l = []; let n = 0; q.on('data', (d) => { n += d.length; if (n > MAX) { non(new Faute('Demande trop grosse')); q.destroy(); } else l.push(d); }); q.on('end', () => { try { ok(l.length ? JSON.parse(Buffer.concat(l)) : {}); } catch { non(new Faute('JSON illisible')); } }); q.on('error', non); });
const hote = (h) => { try { return LOCAUX.includes(new URL('http://' + h).hostname); } catch { return false; } };

export const serveur = createServer(async (q, r) => {
  try {
    const u = new URL(q.url, 'http://local'), o = q.headers.origin; if (!hote(q.headers.host || '') || (o && o !== `http://${q.headers.host}`)) return dit(r, 403, { erreur: 'Accès local seulement' }); // une page web étrangère ne peut pas piloter l'atelier
    if (q.method === 'GET') {
      if (u.pathname === '/' || u.pathname === '/index.html') return existsSync(ici('dist/index.html')) ? dit(r, 200, readFileSync(ici('dist/index.html')), 'text/html; charset=utf-8') : dit(r, 503, 'Lance d’abord : npm run build', 'text/plain; charset=utf-8');
      if (u.pathname === '/api/etat') return dit(r, 200, etat()); if (u.pathname === '/api/outils') return dit(r, 200, Object.entries(OUTILS).map(([nom, x]) => ({ nom, description: x.description, parametres: x.schema })));
      if (u.pathname === '/api/suivi') { r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); r.write('retry: 2000\n\n'); suivis.add(r); q.on('close', () => suivis.delete(r)); return; }
      return dit(r, 404, { erreur: 'Introuvable' });
    }
    if (q.method !== 'POST') return dit(r, 405, { erreur: 'Méthode refusée' }); if (!/^application\/json/.test(q.headers['content-type'] || '')) return dit(r, 415, { erreur: 'JSON attendu' });
    const m = u.pathname.match(/^\/api\/outil\/([a-z]+)$/), b = await corps(q);
    if (m) { const x = lance(m[1], b); return x.png ? dit(r, 200, x.png, 'image/png') : dit(r, 200, x); }
    if (u.pathname === '/api/fiche') return dit(r, 200, depose(b)); if (u.pathname === '/api/efface') return dit(r, 200, efface(b)); return dit(r, 404, { erreur: 'Introuvable' });
  } catch (e) { if (r.headersSent) return r.end(); if (!(e instanceof Faute)) console.error(e); dit(r, e instanceof Faute ? 400 : 500, { erreur: e instanceof Faute ? e.message : 'Erreur interne' }); }
});
let t; for (const d of ['brouillons', 'exercices', 'machines']) { mkdirSync(ici(d), { recursive: true }); watch(ici(d), () => { clearTimeout(t); t = setTimeout(() => { for (const r of suivis) r.write('data: change\n\n'); }, 120); }); }
const port = +(process.env.PORT || 8750); serveur.listen(port, '127.0.0.1', () => console.log(`Studio : http://127.0.0.1:${serveur.address().port}`));
