import { existsSync } from 'node:fs';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';

export interface InitOptions {
  readonly ci: boolean;
}

interface StarterFile {
  readonly path: string;
  readonly content: string;
}

const manifestFile = 'archimaid.json';
const packageFile = 'package.json';
const mermaidRange = '^12.3.0';

const layers = [
  {
    folder: 'strategy',
    summary: 'Strategy elements: capabilities, value streams, resources and courses of action.',
    lines: ['element capability order_management "Order management"'],
  },
  {
    folder: 'business',
    summary: 'Business elements: actors, roles, processes, services and business objects.',
    lines: [
      'element businessProcess handle_order "Handle order"',
      'relationship realization handle_order_realizes_order_management handle_order -> order_management',
    ],
  },
  {
    folder: 'application',
    summary: 'Application elements: components, interfaces, services and data objects.',
    lines: [
      'element applicationComponent order_system "Order system"',
      'relationship serving order_system_serves_handle_order order_system -> handle_order',
    ],
  },
  {
    folder: 'technology',
    summary: 'Technology and physical elements: nodes, devices, system software, networks and equipment.',
    lines: [
      'element node application_server "Application server"',
      'relationship serving application_server_serves_order_system application_server -> order_system',
    ],
  },
  {
    folder: 'motivation',
    summary: 'Motivation elements: stakeholders, drivers, goals, principles and requirements.',
    lines: ['%% For example: element goal fast_delivery "Deliver orders within a day"'],
  },
  {
    folder: 'implementation',
    summary: 'Implementation and migration elements: work packages, deliverables and plateaus.',
    lines: ['%% For example: element workPackage replace_order_system "Replace the order system"'],
  },
] as const;

const overviewIds = ['order_management', 'handle_order', 'order_system', 'application_server'];

function modelFile(summary: string, lines: readonly string[]): string {
  const body = [`%% ${summary}`, '%% Keep each relationship in the file of its source element.', ...lines];
  return ['archimate-model-beta', ...body.map((line) => `  ${line}`), ''].join('\n');
}

// npm names are lowercase URL-safe words; a folder name such as "My Architecture" becomes "my-architecture".
function packageName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[._-]+|-+$/g, '')
    .slice(0, 214);
  return slug || 'architecture';
}

function readme(name: string): string {
  return `# ${name}

[![archimaid](https://img.shields.io/npm/v/archimaid?label=archimaid)](https://www.npmjs.com/package/archimaid)

The enterprise architecture of ${name}, written as text with [Archimaid](https://archimaid.org).

| Path | Contents |
| --- | --- |
| \`archimaid.json\` | Selects the model and view sources |
| \`model/<layer>/\` | Elements and their outgoing relationships, one folder per ArchiMate layer |
| \`views/\` | Views that include model elements by ID |

## Check and render

\`\`\`sh
npm install
npm run validate
npx archimaid repository compile . views/overview.mmd overview.mmd
\`\`\`

\`compile\` writes a self-contained diagram that renders anywhere Mermaid runs with Archimaid, including [Archimaid Designer](https://try.archimaid.org).
`;
}

function agents(): string {
  return `# Agent instructions

This repository holds an enterprise architecture model in Archimaid's text format.

Before changing model or view files, read the skills that ship with the installed \`archimaid\` package. Run \`npm install\` first if \`node_modules\` is missing.

- \`node_modules/archimaid/skills/archimaid-repository/SKILL.md\`: repository structure, reuse and change workflows.
- \`node_modules/archimaid/skills/archimaid-syntax/SKILL.md\`: the model and view language.

## Layout

- \`archimaid.json\` selects \`model/\` and \`views/\`.
- \`model/<layer>/\` holds elements by ArchiMate layer: \`strategy\`, \`business\`, \`application\`, \`technology\` (including physical elements), \`motivation\` and \`implementation\` (implementation and migration).
- Keep each relationship in the file of its source element.
- \`views/\` holds views that include model elements by ID.

## Checks

Run \`npm run validate\` after every change and fix all errors before finishing.
`;
}

function packageJson(name: string, version: string): string {
  const manifest = {
    name: packageName(name),
    private: true,
    scripts: { validate: 'archimaid repository validate .' },
    devDependencies: { archimaid: version, mermaid: mermaidRange },
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

const workflow = `name: Architecture
on: [push, pull_request]
permissions:
  contents: read
jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version: '22'
          cache: npm
      - run: npm ci
      - run: npx --no-install archimaid repository validate . --format github
`;

function starterFiles(name: string, version: string, { ci }: InitOptions): readonly StarterFile[] {
  return [
    { path: manifestFile, content: `${JSON.stringify({ version: 1, model: ['model'], views: ['views'] }, null, 2)}\n` },
    ...layers.map(({ folder, summary, lines }) => ({
      path: `model/${folder}/${folder}.mmd`,
      content: modelFile(summary, lines),
    })),
    {
      path: 'views/overview.mmd',
      content: [
        'archimate-view-beta',
        '  title: Overview',
        `  include ${overviewIds.join(', ')}`,
        '  layout auto',
        '',
      ].join('\n'),
    },
    { path: 'README.md', content: readme(name) },
    { path: 'AGENTS.md', content: agents() },
    { path: packageFile, content: packageJson(name, version) },
    { path: '.gitignore', content: 'node_modules/\n' },
    ...(ci ? [{ path: '.github/workflows/architecture.yml', content: workflow }] : []),
  ];
}

function isErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

async function writeNew(root: string, { path, content }: StarterFile): Promise<boolean> {
  const target = join(root, path);
  await mkdir(dirname(target), { recursive: true });
  try {
    // The exclusive flag refuses existing files and links atomically, so init never replaces someone's work.
    await writeFile(target, content, { encoding: 'utf8', flag: 'wx' });
    return true;
  } catch (error) {
    if (isErrorCode(error, 'EEXIST')) return false;
    throw error;
  }
}

function nextSteps(root: string, version: string, ownPackage: boolean): readonly string[] {
  const shown = relative(process.cwd(), root);
  return [
    ...(shown === '' ? [] : [`cd ${shown.includes(' ') ? JSON.stringify(shown) : shown}`]),
    ...(existsSync(join(root, '.git')) ? [] : ['git init']),
    ownPackage ? 'npm install' : `npm install --save-dev --save-exact archimaid@${version} mermaid@${mermaidRange}`,
    ownPackage ? 'npm run validate' : 'npx archimaid repository validate .',
  ];
}

export async function initRepository(directory: string, version: string, options: InitOptions): Promise<number> {
  const root = resolve(directory);
  const existing = await stat(root).catch((error: unknown) => {
    if (isErrorCode(error, 'ENOENT')) return undefined;
    throw error;
  });
  if (existing && !existing.isDirectory()) {
    console.error(`${directory} exists and is not a directory.`);
    return 1;
  }
  if (existsSync(join(root, manifestFile))) {
    console.error(`${join(directory, manifestFile)} already exists; init only sets up new repositories.`);
    return 1;
  }

  const created: string[] = [];
  const skipped: string[] = [];
  for (const file of starterFiles(basename(root), version, options)) {
    ((await writeNew(root, file)) ? created : skipped).push(file.path);
  }

  console.log(`Created an Archimaid repository in ${relative(process.cwd(), root) || '.'}`);
  for (const path of created) console.log(`  ${path}`);
  if (skipped.length > 0) {
    console.log('Kept existing files:');
    for (const path of skipped) console.log(`  ${path}`);
  }
  console.log('\nNext steps:');
  for (const step of nextSteps(root, version, created.includes(packageFile))) console.log(`  ${step}`);
  return 0;
}
