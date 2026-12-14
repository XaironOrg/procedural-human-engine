import test, { after, before } from 'node:test'; import assert from 'node:assert/strict'; import { spawn } from 'node:child_process'; import { createInterface } from 'node:readline'; import { request } from 'node:http'; import { existsSync } from 'node:fs'; import { join } from 'node:path'; import { copieAtelier } from './atelier.mjs';
const A = copieAtelier(), enfants = []; let port; after(() => { for (const e of enfants) e.kill(); A.fin(); });
const http = (chemin, { corps, ...tetes } = {}) => new Promise((ok, non) => { const q = request({ port, host: '127.0.0.1', path: chemin, method: corps === undefined ? 'GET' : 'POST', headers: { ...(corps === undefined ? {} : { 'content-type': 'application/json' }), ...tetes } }, (r) => { const l = []; r.on('data', (d) => l.push(d)); r.on('end', () => ok({ code: r.statusCode, t: Buffer.concat(l) })); }); q.on('error', non); q.end(corps === undefined ? undefined : typeof corps === 'string' ? corps : JSON.stringify(corps)); });

let demande, id = 0;
// Un serveur qui meurt au démarrage fait échouer les tests au lieu de les bloquer.
const mort = (e, nom) => e.on('exit', (code) => { for (const r of rejets) r(new Error(`${nom} arrêté (code ${code})`)); }), rejets = new Set();
before(async () => {
  const s = spawn('node', ['ia/serveur.mjs'], { cwd: A.d, env: { ...process.env, PORT: '0' } }); enfants.push(s); mort(s, 'ia/serveur.mjs'); port = await new Promise((ok, non) => { rejets.add(non); createInterface({ input: s.stdout }).on('line', (l) => ok(+l.match(/:(\d+)$/)[1])); });
  const m = spawn('node', ['ia/mcp.mjs'], { cwd: A.d }), attend = new Map(); enfants.push(m); mort(m, 'ia/mcp.mjs'); createInterface({ input: m.stdout }).on('line', (l) => { const r = JSON.parse(l); attend.get(r.id)?.(r); });
  demande = (method, params) => new Promise((ok, non) => { rejets.add(non); attend.set(++id, ok); m.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
}, { timeout: 30000 });
const outil = async (name, args) => (await demande('tools/call', { name, arguments: args })).result;

test('MCP : présentation et liste', async () => { assert.equal((await demande('initialize', { protocolVersion: '2025-06-18' })).result.protocolVersion, '2025-06-18'); const { tools } = (await demande('tools/list')).result; assert.equal(tools.length, 9); assert.ok(tools.every((t) => t.inputSchema.type === 'object')); });
test('MCP : fautes claires', async () => { for (const [n, a] of [['inconnu', {}], ['lire', {}], ['lire', { cle: '../../etc/passwd' }], ['lire', { cle: 'squat-barre', x: 1 }], ['modifier', { cle: 'squat-barre', changements: { '__proto__.x': 1 } }], ['modifier', { cle: 'squat-barre', changements: { 'mains.toString.call': 5 } }]]) { const r = await outil(n, a); assert.equal(r.isError, true, JSON.stringify([n, a])); assert.doesNotMatch(r.content[0].text, /interne/i); } assert.equal((await demande('oups')).error.code, -32601); });
test('MCP : créer, modifier, voir, valider', async () => {
  let r = await outil('creer', { modele: 'squat-barre', cle: 'essai', nom: 'Essai', changements: { 'charge.kg': 50 } }); assert.ok(!r.isError, r.content[0].text); assert.ok(existsSync(join(A.d, 'brouillons/essai.json')));
  r = await outil('modifier', { cle: 'essai', changements: { 'charge.kg': 70 } }); assert.ok(!r.isError, r.content[0].text);
  r = await outil('voir', { cle: 'essai' }); assert.equal(Buffer.from(r.content[0].data, 'base64').toString('latin1', 1, 4), 'PNG');
  r = await outil('valider', { cle: 'essai' }); assert.ok(!r.isError, r.content[0].text); assert.ok(existsSync(join(A.d, 'exercices/essai.json')));
});
test('HTTP : réservé à cette machine', async () => {
  assert.equal((await http('/api/etat')).code, 200); assert.equal((await http('/api/etat', { origin: 'https://exemple.org' })).code, 403); assert.equal((await http('/api/etat', { host: 'exemple.org' })).code, 403);
  assert.equal((await http('/api/fiche', { corps: '{}', 'content-type': 'text/plain' })).code, 415); assert.equal((await http('/api/fiche', { corps: '{' })).code, 400); assert.equal((await http('/../package.json')).code, 404);
});
test('HTTP : mêmes outils que MCP', async () => { const r = await http('/api/outil/chercher', { corps: { texte: 'curl', limite: 3 } }); assert.equal(r.code, 200); assert.match(JSON.parse(r.t).texte, /curl/i); });
/* Défauts trouvés en laissant un petit modèle se servir de l'outil. */
test('outil : matériel en écriture courte', async () => { const r = await outil('creer', { modele: 'elevations-laterales', cle: 'court', nom: 'Court', changements: { materiel: ['halteres'] } }); assert.ok(!r.isError, r.content[0].text); });
test('outil : le modèle proposé suit le geste, le matériel et la posture', async () => { // 136, curl marteau à un bras : le modèle à un bras passe avant le marteau à deux bras
  for (const [catalogue, attendu] of [[136, /unilatéral/i], [94, /^Point de départ : Curl biceps aux haltères$/], [108, /hip thrust/i], [404, /curl .*à la barre/i]]) { const r = await outil('creer', { catalogue, cle: `essai-${catalogue}` }); assert.ok(!r.isError, r.content[0].text); assert.match(r.content[0].text.split('\n')[0], attendu); }
});
test('outil : un réglage sans effet est signalé', async () => { const r = await outil('creer', { modele: 'curl-barre', cle: 'sans-effet', nom: 'Sans effet', changements: { 'mains.coude': [10, 120] } }); assert.match(r.content[0].text, /SANS EFFET ici : mains\.coude/); });
test('outil : mauvais geste ou mauvaise posture, jamais validé', async () => {
  let r = await outil('creer', { modele: 'souleve-de-terre', cle: 'faux', nom: 'Faux', geste: 'flexion-coude', position: 'allonge' }); assert.match(r.content[0].text, /ERREUR Le mouvement est bien celui du geste/); assert.match(r.content[0].text, /ERREUR La posture est bien celle annoncée/);
  r = await outil('valider', { cle: 'faux' }); assert.equal(r.isError, true);
});
test('outil : un réglage impossible garde une réponse lisible', async () => { const r = await outil('creer', { modele: 'souleve-de-terre', cle: 'fou', nom: 'Fou', changements: { 'bassin.angle': [0, 90], 'bassin.y': [0.7, 0.45] } }); assert.match(r.content[0].text, /ERREUR/); assert.doesNotMatch(r.content[0].text, /\d{4,}(,\d)? cm/); });
/* Geste × position, genou imposé, brouillon refait : en un seul appel. */
test('outil : donner une position déplace le corps', async () => {
  let r = await outil('creer', { cle: 'oh-assis', nom: 'Développé assis', modele: 'developpe-epaules-barre', position: 'assis-dossier' }); assert.match(r.content[0].text, /Corps mis en position/); assert.doesNotMatch(r.content[0].text, /ERREUR/);
  r = await outil('creer', { cle: 'curl-assis', nom: 'Curl assis', modele: 'curl-halteres', position: 'assis' }); assert.doesNotMatch(r.content[0].text, /ERREUR|attention Contact/);
  r = await outil('modifier', { cle: 'curl-assis', changements: { 'bassin.y': 1.1 } }); assert.match(r.content[0].text, /ERREUR Le bassin est à la hauteur annoncée/);
});
test('outil : le pli du genou suffit à placer le bassin, bras tendus', async () => {
  const r = await outil('creer', { catalogue: 223, cle: 'rdl', changements: { 'jambes.genou': [18, 12], 'bassin.angle': [78, 0], 'dos.flexion': 0 } }); assert.doesNotMatch(r.content[0].text, /ERREUR/); assert.doesNotMatch(r.content[0].text, /plier le coude/);
});
test('outil : un brouillon se refait, ajuster prend des changements', async () => {
  const o = { modele: 'curl-barre', cle: 'refait', nom: 'Refait' }; await outil('creer', o); let r = await outil('creer', o); assert.ok(!r.isError, r.content[0].text);
  r = await outil('ajuster', { cle: 'refait', changements: { 'charge.kg': 40 }, secondes: 3 }); assert.ok(!r.isError, r.content[0].text); assert.match((await outil('lire', { cle: 'refait', complet: true })).content[0].text, /"kg": ?40/);
});
test('outil : le nom promet, le contrôle vérifie', async () => {
  const cas = async (catalogue, cle, changements) => (await outil('creer', { catalogue, cle, changements })).content[0].text, faute = /ERREUR Le nom est respecté/;
  assert.match(await cas(279, 'fs', {}), faute); assert.doesNotMatch(await cas(279, 'fs', { 'charge.cote': 'avant', 'bassin.angle': [4, 36], 'mains.largeur': 0.26, 'mains.poignet': -20, 'mains.prise': 0, 'mains.coudes': { x: 0.2, y: 0.1, z: 1 }, 'dos.omoplates': 10 }), faute); // barre derrière, puis devant
  assert.match(await cas(404, 'large', { 'mains.largeur': 0.24 }), faute); assert.doesNotMatch(await cas(404, 'large', { 'mains.largeur': 0.32 }), /ERREUR/);
  assert.match(await cas(351, 'uni', {}), faute); assert.equal((await outil('valider', { cle: 'uni' })).isError, true);
});
test('outil : régler un seul côté', async () => {
  assert.match((await outil('guide', {})).content[0].text, /droite\.inverse/); assert.match((await outil('guide', { sujet: 'reglages' })).content[0].text, /droite\.mainLibre/);
  const ch = { 'charge.kg': 12, 'droite.mainLibre': true, 'droite.mains.elevation': 4, 'droite.mains.plan': 90, 'droite.mains.coude': 8, 'droite.mains.prise': 90, 'droite.muscles.principaux': [], 'droite.muscles.secondaires': [] };
  let r = await outil('creer', { modele: 'curl-halteres', cle: 'un-bras', nom: 'Curl à un bras', changements: ch }); assert.ok(!r.isError, r.content[0].text); assert.doesNotMatch(r.content[0].text, /ERREUR|SANS EFFET/);
  assert.match((await outil('lire', { cle: 'un-bras' })).content[0].text, /"droite":\{"mainLibre":true/);
  r = await outil('ajuster', { cle: 'un-bras', changements: { 'droite.mains.coude': 30 }, secondes: 2 }); assert.ok(!r.isError, r.content[0].text); assert.doesNotMatch(r.content[0].text, /ERREUR/);
  r = await outil('modifier', { cle: 'un-bras', changements: { droite: null } }); assert.match(r.content[0].text, /ERREUR Le nom est respecté/); assert.equal((await outil('valider', { cle: 'un-bras' })).isError, true);
  for (const c of [{ 'droite.mains.coude': 400 }, { 'droite.tete': 1 }, { 'droite.mains.toString': 1 }]) assert.equal((await outil('modifier', { cle: 'un-bras', changements: c })).isError, true, JSON.stringify(c));
});
