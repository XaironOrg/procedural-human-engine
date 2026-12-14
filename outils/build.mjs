// Assemble le studio en une seule page autonome : dist/index.html (corps, fiches et catalogue inclus).
import { build } from 'esbuild'; import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
const ici = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
const donnees = { name: 'donnees', setup(b) {
  b.onResolve({ filter: /^donnees$/ }, () => ({ path: 'donnees', namespace: 'phe' }));
  b.onLoad({ filter: /.*/, namespace: 'phe' }, () => { const lis = (d) => (existsSync(ici(d)) ? readdirSync(ici(d)) : []).filter((n) => n.endsWith('.json')).map((n) => JSON.parse(readFileSync(ici(`${d}/${n}`), 'utf8'))); return { contents: `export const FICHES=${JSON.stringify(lis('exercices'))};export const LES_MACHINES=${JSON.stringify(lis('machines'))};export const CSV=${JSON.stringify(readFileSync(ici('catalogue/exercices.csv'), 'utf8'))};`, loader: 'js' }; });
} };
const r = await build({ entryPoints: [ici('studio/main.js')], bundle: true, minify: true, format: 'esm', loader: { '.gz': 'binary' }, plugins: [donnees], write: false, charset: 'utf8' });
mkdirSync(ici('dist'), { recursive: true }); const html = readFileSync(ici('studio/page.html'), 'utf8').replace('/*CSS*/', () => readFileSync(ici('studio/style.css'), 'utf8')).replace('/*JS*/', () => r.outputFiles[0].text.replaceAll('</script', '<\\/script'));
writeFileSync(ici('dist/index.html'), html); console.log(`dist/index.html : ${(Buffer.byteLength(html) / 1e6).toFixed(1)} Mo`);
