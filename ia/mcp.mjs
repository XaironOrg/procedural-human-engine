#!/usr/bin/env node
// Serveur MCP (entrée et sortie standard) : un LLM pilote la boîte à outils. Aucune dépendance, aucun réseau.
import { createInterface } from 'node:readline';
import { OUTILS, lance, Faute } from './outils.mjs';

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'], envoie = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
const METHODES = {
  initialize: (p) => ({ protocolVersion: VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: 'procedural-human-engine', version: '0.1.0' }, instructions: 'Crée des exercices de musculation animés en 3D. Commence par « guide ». Le moteur calcule les corps, les contacts et les efforts : donne seulement quelques réglages.' }),
  ping: () => ({}),
  'tools/list': () => ({ tools: Object.entries(OUTILS).map(([name, o]) => ({ name, description: o.description, inputSchema: o.schema, annotations: { readOnlyHint: ['guide', 'chercher', 'lire', 'voir'].includes(name), destructiveHint: false, openWorldHint: false } })) }),
  'tools/call': (p) => { try { const r = lance(p.name, p.arguments); return { content: [r.png ? { type: 'image', data: r.png.toString('base64'), mimeType: 'image/png' } : { type: 'text', text: r.texte }] }; } catch (e) { if (!(e instanceof Faute)) console.error(e); return { isError: true, content: [{ type: 'text', text: e instanceof Faute ? e.message : `Erreur interne : ${e.message}` }] }; } },
};
createInterface({ input: process.stdin }).on('line', (l) => {
  if (!l.trim()) return; let m; try { m = JSON.parse(l); } catch { return envoie({ id: null, error: { code: -32700, message: 'JSON illisible' } }); }
  if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.method !== 'string') return m?.id !== undefined && m.result === undefined && m.error === undefined ? envoie({ id: m.id, error: { code: -32600, message: 'Requête invalide' } }) : undefined;
  if (m.id === undefined) return; // notification
  if (!Object.hasOwn(METHODES, m.method)) return envoie({ id: m.id, error: { code: -32601, message: `Méthode inconnue : ${m.method}` } });
  try { envoie({ id: m.id, result: METHODES[m.method](m.params || {}) }); } catch (e) { envoie({ id: m.id, error: { code: -32603, message: e.message } }); }
});
