import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { isArchiMateSource } from '../dist/cli/sources.js';
import {
  resolveArchiMateView,
  serializeArchiMate,
  validateArchiMate,
  validateArchiMateModel,
} from '../dist/language.js';

const documents = ['README.md', 'skills/archimaid-syntax/SKILL.md', 'skills/archimaid-repository/SKILL.md'];

function fencedBlocks(markdown) {
  const blocks = [];
  const pattern = /^(`{3,}|~{3,})[^\n]*\n([\s\S]*?)^\1[ \t]*$/gmu;
  for (const match of markdown.matchAll(pattern)) {
    const line = markdown.slice(0, match.index).split('\n').length;
    blocks.push({ line, source: match[2] });
  }
  return blocks;
}

test('all archimate-beta examples in the README and agent skills validate', async () => {
  let checked = 0;
  for (const document of documents) {
    const markdown = await readFile(new URL(`../${document}`, import.meta.url), 'utf8');
    for (const { line, source } of fencedBlocks(markdown).filter(({ source }) => isArchiMateSource(source))) {
      const errors = validateArchiMate(source).diagnostics.filter(({ severity }) => severity === 'error');
      assert.deepEqual(
        errors.map(({ message }) => message),
        [],
        `${document}:${line}`,
      );
      checked++;
    }
  }
  assert.ok(checked >= 4, `only ${checked} examples found`);
});

test('the syntax skill model and view examples resolve and compile to a standalone diagram', async () => {
  const markdown = await readFile(new URL('../skills/archimaid-syntax/SKILL.md', import.meta.url), 'utf8');
  const blocks = fencedBlocks(markdown);
  const models = blocks.filter(({ source }) => source.startsWith('archimate-model-beta'));
  const views = blocks.filter(({ source }) => source.startsWith('archimate-view-beta'));
  assert.ok(models.length > 0);
  assert.ok(views.length > 0);
  const canonical = validateArchiMateModel(
    models.map(({ line, source }) => ({ file: 'skills/archimaid-syntax/SKILL.md', source, lineOffset: line })),
  );
  assert.deepEqual(canonical.diagnostics, []);
  for (const { line, source } of views) {
    const result = resolveArchiMateView(canonical.model, {
      file: 'skills/archimaid-syntax/SKILL.md',
      source,
      lineOffset: line,
    });
    assert.deepEqual(result.diagnostics, []);
    const compiled = validateArchiMate(serializeArchiMate(result.model));
    assert.deepEqual(compiled.diagnostics, []);
    assert.deepEqual(compiled.model.elements.map(({ id }) => id).sort(), ['crm', 'sales']);
    assert.deepEqual(
      compiled.model.relationships.map(({ id }) => id),
      ['supports'],
    );
    assert.equal(compiled.model.elements.find(({ id }) => id === 'crm').properties.critical, true);
  }
});

test('both skills and their relative references are available in the npm package', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const [pack] = JSON.parse(
    execFileSync('npm', ['pack', '--dry-run', '--ignore-scripts', '--json'], { cwd: root, encoding: 'utf8' }),
  );
  const files = new Set(pack.files.map(({ path }) => path));
  assert.ok(!files.has('skills/archimaid/SKILL.md'), 'obsolete combined skill is still packaged');
  for (const document of documents.filter((path) => path.startsWith('skills/'))) {
    assert.ok(files.has(document), `${document} is missing from the package`);
    const markdown = await readFile(new URL(`../${document}`, import.meta.url), 'utf8');
    for (const [, target] of markdown.matchAll(/\[[^\]]*\]\(([^)]+)\)/gu)) {
      if (/^[a-z]+:|^#/iu.test(target)) continue;
      const path = posix.normalize(posix.join(posix.dirname(document), target.split('#')[0]));
      assert.ok(files.has(path), `${document} links to unpackaged reference ${target}`);
    }
  }
});
