import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const { version, files: packagedFiles } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const layerFiles = ['strategy', 'business', 'application', 'technology', 'motivation', 'implementation'].map(
  (layer) => `model/${layer}/${layer}.mmd`,
);

function run(args, cwd) {
  return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', cwd });
}

function withDirectory(callback) {
  const directory = mkdtempSync(join(tmpdir(), 'archimaid-init-'));
  try {
    callback(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('init creates a repository that validates', () => {
  withDirectory((directory) => {
    const result = run(['init', 'Enterprise Architecture'], directory);
    assert.equal(result.status, 0, result.stderr);
    const root = join(directory, 'Enterprise Architecture');
    for (const file of [
      'archimaid.json',
      ...layerFiles,
      'views/overview.mmd',
      'README.md',
      'AGENTS.md',
      'package.json',
      '.gitignore',
      '.github/workflows/architecture.yml',
    ]) {
      assert.ok(existsSync(join(root, file)), `${file} is missing`);
      assert.match(result.stdout, new RegExp(`^  ${file.replaceAll('.', '\\.')}$`, 'm'));
    }
    assert.match(result.stdout, /^ {2}cd "Enterprise Architecture"$/m);
    assert.match(result.stdout, /^ {2}npm run validate$/m);

    const validation = run(['repository', 'validate', root]);
    assert.equal(validation.status, 0, validation.stderr);
    assert.equal(validation.stderr, '');

    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    assert.equal(manifest.name, 'enterprise-architecture');
    assert.equal(manifest.devDependencies.archimaid, version);
    assert.equal(manifest.scripts.validate, 'archimaid repository validate .');
    assert.match(readFileSync(join(root, 'README.md'), 'utf8'), /^# Enterprise Architecture$/m);
    assert.match(readFileSync(join(root, 'README.md'), 'utf8'), /img\.shields\.io\/npm\/v\/archimaid/);
  });
});

test('the AGENTS.md skill paths exist in the published package', () => {
  withDirectory((directory) => {
    assert.equal(run(['init'], directory).status, 0);
    const skills = [
      ...readFileSync(join(directory, 'AGENTS.md'), 'utf8').matchAll(/node_modules\/archimaid\/(\S+?)`/g),
    ];
    assert.equal(skills.length, 2);
    for (const [, path] of skills) assert.ok(packagedFiles.includes(path), `${path} is not published`);
  });
});

test('init --no-ci leaves out the workflow', () => {
  withDirectory((directory) => {
    const result = run(['init', '--no-ci', '.'], directory);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!existsSync(join(directory, '.github')));
    assert.ok(existsSync(join(directory, 'archimaid.json')));
    assert.doesNotMatch(result.stdout, /^ {2}cd /m);
  });
});

test('init keeps existing files and explains how to add archimaid to an existing package', () => {
  withDirectory((directory) => {
    writeFileSync(join(directory, 'README.md'), 'Mine\n');
    writeFileSync(join(directory, 'package.json'), '{"name":"mine"}\n');
    mkdirSync(join(directory, '.git'));
    const result = run(['init'], directory);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(join(directory, 'README.md'), 'utf8'), 'Mine\n');
    assert.equal(readFileSync(join(directory, 'package.json'), 'utf8'), '{"name":"mine"}\n');
    assert.match(result.stdout, /Kept existing files:\n {2}README\.md\n {2}package\.json\n/);
    assert.match(
      result.stdout,
      new RegExp(`npm install --save-dev --save-exact archimaid@${version.replaceAll('.', '\\.')} `),
    );
    assert.match(result.stdout, /npx archimaid repository validate \./);
    assert.doesNotMatch(result.stdout, /git init/);
  });
});

test('init refuses a directory that already has archimaid.json', () => {
  withDirectory((directory) => {
    writeFileSync(join(directory, 'archimaid.json'), '{"version":1}\n');
    const result = run(['init'], directory);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /archimaid\.json already exists/);
    assert.ok(!existsSync(join(directory, 'model')));
  });
});

test('init refuses a file in place of the directory', () => {
  withDirectory((directory) => {
    writeFileSync(join(directory, 'notes.txt'), '');
    const result = run(['init', 'notes.txt'], directory);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /notes\.txt exists and is not a directory/);
  });
});

test('init rejects misplaced options and extra directories', () => {
  withDirectory((directory) => {
    for (const [args, message] of [
      [['init', 'a', 'b'], /init needs at most one directory/],
      [['init', '--format', 'json'], /init accepts --no-ci only/],
      [['init', '--text', 'crm'], /apply to repository intelligence commands only/],
      [['validate', '--no-ci', 'a.mmd'], /--no-ci applies to init only/],
    ]) {
      const result = run(args, directory);
      assert.equal(result.status, 2, args.join(' '));
      assert.match(result.stderr, message);
    }
    assert.ok(!existsSync(join(directory, 'archimaid.json')));
  });
});
