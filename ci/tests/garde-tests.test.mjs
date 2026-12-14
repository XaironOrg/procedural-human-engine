// Tests de la garde des tests (ci/garde-tests.mjs), hors de tests/ pour ne pas compter dans la suite du projet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verdict } from '../garde-tests.mjs';

const resume = (n) => Object.entries(n).map(([cle, val]) => `# ${cle} ${val}`).join('\n');
const sain = { tests: 47, suites: 0, pass: 47, fail: 0, cancelled: 0, skipped: 0, todo: 0 };

test('suite saine acceptée', () => {
  assert.equal(verdict(`TAP version 13\nok 1 - a\n1..47\n${resume(sain)}\n`).ok, true);
});

test('aucun test refusé', () => {
  assert.equal(verdict(resume({ ...sain, tests: 0, pass: 0 })).ok, false);
});

test('test sauté refusé', () => {
  assert.equal(verdict(resume({ ...sain, pass: 46, skipped: 1 })).ok, false);
});

test('test à faire (todo) refusé', () => {
  assert.equal(verdict(resume({ ...sain, pass: 46, todo: 1 })).ok, false);
});

test('échec ou annulation refusés', () => {
  assert.equal(verdict(resume({ ...sain, pass: 46, fail: 1 })).ok, false);
  assert.equal(verdict(resume({ ...sain, pass: 46, cancelled: 1 })).ok, false);
});

test('rapport sans résumé refusé', () => {
  assert.equal(verdict('TAP version 13\n').ok, false);
});

test('rapport spec accepté', () => {
  const spec = Object.entries(sain).map(([cle, val]) => `ℹ ${cle} ${val}`).join('\n');
  assert.equal(verdict(`✔ a (1ms)\n${spec}\n`).ok, true);
  assert.equal(verdict(spec.replace('ℹ skipped 0', 'ℹ skipped 2')).ok, false);
});

test('seul le dernier résumé compte (sous-tests imbriqués)', () => {
  const imbrique = `    # tests 0\n${resume(sain)}`;
  assert.equal(verdict(imbrique).ok, true);
});

test('plancher : moins de tests que le minimum refusé', () => {
  assert.equal(verdict(resume(sain), 47).ok, true);
  assert.equal(verdict(resume({ ...sain, tests: 40, pass: 40 }), 47).ok, false);
});
