import test, { after, before } from 'node:test'; import assert from 'node:assert/strict'; import { spawn } from 'node:child_process'; import { createInterface } from 'node:readline'; import { request } from 'node:http'; import { existsSync } from 'node:fs'; import { join } from 'node:path'; import { copieAtelier } from './atelier.mjs';
const A = copieAtelier(), enfants = []; let port; after(() => { for (const e of enfants) e.kill(); A.fin(); });
const http = (chemin, { corps, ...tetes } = {}) => new Promise((ok, non) => { const q = request({ port, host: '127.0.0.1', path: chemin, method: corps === undefined ? 'GET' : 'POST', headers: { ...(corps === undefined ? {} : { 'content-type': 'application/json' }), ...tetes } }, (r) => { const l = []; r.on('data', (d) => l.push(d)); r.on('end', () => ok({ code: r.statusCode, t: Buffer.concat(l) })); }); q.on('error', non); q.end(corps === undefined ? undefined : typeof corps === 'string' ? corps : JSON.stringify(corps)); });

let demande, id = 0;
before(async () => {
  const s = spawn('node', ['ia/serveur.mjs'], { cwd: A.d, env: { ...process.env, PORT: '0' } }); enfants.push(s); port = await new Promise((ok) => createInterface({ input: s.stdout }).on('line', (l) => ok(+l.match(/:(\d+)$/)[1])));
  const m = spawn('node', ['ia/mcp.mjs'], { cwd: A.d }), attend = new Map(); enfants.push(m); createInterface({ input: m.stdout }).on('line', (l) => { const r = JSON.parse(l); attend.get(r.id)?.(r); });
  demande = (method, params) => new Promise((ok) => { attend.set(++id, ok); m.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
});
const outil = async (name, args) => (await demande('tools/call', { name, arguments: args })).result;

test('MCP : présentation et liste', async () => { assert.equal((await demande('initialize', { protocolVersion: '2025-06-18' })).result.protocolVersion, '2025-06-18'); const { tools } = (await demande('tools/list')).result; assert.equal(tools.length, 9); assert.ok(tools.every((t) => t.inputSchema.type === 'object')); });
test('MCP : fautes claires', async () => { for (const [n, a] of [['inconnu', {}], ['lire', {}], ['lire', { cle: '../../etc/passwd' }], ['lire', { cle: 'squat-barre', x: 1 }], ['modifier', { cle: 'squat-barre', changements: { '__proto__.x': 1 } }]]) { const r = await outil(n, a); assert.equal(r.isError, true, JSON.stringify([n, a])); assert.doesNotMatch(r.content[0].text, /interne/i); } assert.equal((await demande('oups')).error.code, -32601); });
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
