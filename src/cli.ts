#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  formatReport,
  outputFormats,
  type CheckedFile,
  type FileDiagnostic,
  type OutputFormat,
  type ReportOutput,
} from './cli/report.js';
import { initRepository } from './cli/init.js';
import { compileRepositoryView, inspectRepository, validateRepository } from './cli/repository.js';
import { collectSources, stdinName } from './cli/sources.js';
import { validateArchiMate } from './language.js';
import type { ArchiMateBackground } from './index.js';

const usage = `Usage:
  archimaid init [--no-ci] [directory]
  archimaid validate [--format text|json|github] <file|directory|->...
  archimaid render [--theme default|base|dark|forest|neutral] [--background theme|transparent] <input.mmd|-> <output.svg>
  archimaid repository validate [--format text|json|github] <directory|archimaid.json>
  archimaid repository compile [--format text|json|github] <directory|archimaid.json> <view-relative-path> <output.mmd|->
  archimaid repository search [--kind element|relationship|all] [--text text] [--type type] [--layer layer] <repository>
  archimaid repository query [--kind element|relationship|all] <repository> <expression>
  archimaid repository dependencies|impact [--direction incoming|outgoing|both] [--depth n] [--relationship-type type] <repository> <element-id>
  archimaid --version
  archimaid --help

init sets up an architecture repository with archimaid.json, model folders per layer, a view, README.md,
AGENTS.md, package.json, .gitignore and a GitHub Actions workflow. It never overwrites existing files.

validate checks .mmd files, and archimate-beta blocks in fenced mermaid code blocks of Markdown files.
Directories are searched recursively for .mmd, .mermaid, .md and .markdown files.`;

class UsageError extends Error {}

const backgrounds = ['theme', 'transparent'] as const satisfies readonly ArchiMateBackground[];

function oneOf<const T extends string>(name: string, value: string | undefined, allowed: readonly T[]): T | undefined {
  if (value === undefined) return undefined;
  const match = allowed.find((candidate) => candidate === value);
  if (match === undefined) throw new UsageError(`--${name} must be one of: ${allowed.join(', ')}.`);
  return match;
}

function write({ stdout, stderr }: ReportOutput): void {
  if (stdout.length > 0) console.log(stdout.join('\n'));
  if (stderr.length > 0) console.error(stderr.join('\n'));
}

async function validate(inputs: readonly string[], format: OutputFormat): Promise<number> {
  if (inputs.length === 0) throw new UsageError('validate needs at least one file, directory or -.');
  const { files, unreadable } = await collectSources(inputs);
  const checked: CheckedFile[] = [];
  const diagnostics: FileDiagnostic[] = [];
  for (const { file, diagrams } of files) {
    let errors = 0;
    for (const { source, lineOffset } of diagrams) {
      for (const diagnostic of validateArchiMate(source, { lineOffset }).diagnostics) {
        diagnostics.push({ ...diagnostic, file });
        if (diagnostic.severity === 'error') errors++;
      }
    }
    checked.push({ file, diagrams: diagrams.length, errors });
  }
  const withDiagrams = checked.filter(({ diagrams }) => diagrams > 0);
  write(formatReport({ files: withDiagrams, diagnostics }, format));
  for (const { file, message } of unreadable) console.error(`${file}: ${message}`);
  if (withDiagrams.length === 0 && unreadable.length === 0) {
    console.error('No archimate-beta diagrams found.');
    return 1;
  }
  return unreadable.length > 0 || checked.some(({ errors }) => errors > 0) ? 1 : 0;
}

async function render(
  inputs: readonly string[],
  theme: string | undefined,
  background: ArchiMateBackground,
): Promise<number> {
  const [input, output, ...extra] = inputs;
  if (input === undefined || output === undefined || extra.length > 0) {
    throw new UsageError('render needs one input file (or -) and one output file.');
  }
  // Loaded on demand so that validate never touches the optional Playwright peer dependency.
  const { mermaidThemes, renderSvg, RenderSetupError } = await import('./cli/render.js');
  const name = input === '-' ? stdinName : input;
  const source = input === '-' ? readFileSync(0, 'utf8') : await readFile(input, 'utf8');
  const { diagnostics } = validateArchiMate(source);
  write(
    formatReport({ files: [], diagnostics: diagnostics.map((diagnostic) => ({ ...diagnostic, file: name })) }, 'text'),
  );
  if (diagnostics.some(({ severity }) => severity === 'error')) return 1;
  try {
    const svg = await renderSvg(source, { theme: oneOf('theme', theme, mermaidThemes), background });
    await writeFile(output, `${svg}\n`, 'utf8');
  } catch (error) {
    if (error instanceof RenderSetupError) {
      console.error(error.message);
      return 1;
    }
    throw error;
  }
  console.log(output);
  return 0;
}

async function packageVersion(): Promise<string> {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as {
    version: string;
  };
  return version;
}

async function main(args: readonly string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...args],
    allowPositionals: true,
    allowNegative: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
      format: { type: 'string' },
      theme: { type: 'string' },
      background: { type: 'string' },
      kind: { type: 'string' },
      text: { type: 'string' },
      type: { type: 'string' },
      layer: { type: 'string' },
      direction: { type: 'string' },
      depth: { type: 'string' },
      'relationship-type': { type: 'string', multiple: true },
      ci: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log(usage);
    return 0;
  }
  if (values.version) {
    console.log(await packageVersion());
    return 0;
  }
  const [command, ...inputs] = positionals;
  const filtering =
    values.kind !== undefined || values.text !== undefined || values.type !== undefined || values.layer !== undefined;
  const traversing =
    values.direction !== undefined || values.depth !== undefined || values['relationship-type'] !== undefined;
  if (command !== 'repository' && (filtering || traversing))
    throw new UsageError('Search and traversal options apply to repository intelligence commands only.');
  if (values.ci !== undefined && command !== 'init') throw new UsageError('--no-ci applies to init only.');
  if (command === 'init') {
    if (values.format !== undefined || values.theme !== undefined || values.background !== undefined)
      throw new UsageError('init accepts --no-ci only.');
    if (inputs.length > 1) throw new UsageError('init needs at most one directory.');
    return initRepository(inputs[0] ?? '.', await packageVersion(), { ci: values.ci ?? true });
  }
  if (command === 'repository') {
    if (values.theme !== undefined || values.background !== undefined)
      throw new UsageError('--theme and --background apply to render only.');
    const format = oneOf('format', values.format, outputFormats) ?? 'text';
    const [action, input, view, output, ...extra] = inputs;
    if (
      action !== 'search' &&
      action !== 'query' &&
      action !== 'dependencies' &&
      action !== 'impact' &&
      (filtering || traversing)
    )
      throw new UsageError('Search and traversal options apply to repository intelligence commands only.');
    if (
      (action === 'search' || action === 'query' || action === 'dependencies' || action === 'impact') &&
      input !== undefined &&
      output === undefined
    ) {
      if ((action === 'search' && view !== undefined) || (action !== 'search' && view === undefined))
        throw new UsageError(
          'Search needs one repository; query/analysis need a repository and expression or element ID.',
        );
      if ((action === 'search' || action === 'query') && traversing)
        throw new UsageError('Traversal options apply to dependencies and impact only.');
      if ((action === 'dependencies' || action === 'impact') && filtering)
        throw new UsageError('Search options apply to search and query only.');
      if (action === 'query' && (values.text !== undefined || values.type !== undefined || values.layer !== undefined))
        throw new UsageError('Query accepts --kind; put other filters in the query expression.');
      const kind = oneOf('kind', values.kind, ['element', 'relationship', 'all'] as const);
      const direction = oneOf('direction', values.direction, ['incoming', 'outgoing', 'both'] as const);
      const depth = values.depth === undefined ? undefined : Number(values.depth);
      if (depth !== undefined && (!Number.isSafeInteger(depth) || depth < 0))
        throw new UsageError('--depth must be a nonnegative safe integer.');
      return inspectRepository(
        action,
        input,
        view,
        format,
        {
          ...(kind && { kind }),
          ...(values.text !== undefined && { text: values.text }),
          ...(values.type !== undefined && { type: values.type }),
          ...(values.layer !== undefined && { layer: values.layer }),
        },
        {
          ...(direction && { direction }),
          ...(depth !== undefined && { depth }),
          ...(values['relationship-type'] && { relationshipTypes: values['relationship-type'] }),
        },
      );
    }
    if (action === 'validate' && input !== undefined && view === undefined) return validateRepository(input, format);
    if (
      action === 'compile' &&
      input !== undefined &&
      view !== undefined &&
      output !== undefined &&
      extra.length === 0
    ) {
      return compileRepositoryView(input, view, output, format);
    }
    throw new UsageError(
      'repository needs validate <directory|manifest> or compile <directory|manifest> <view> <output.mmd|->.',
    );
  }
  if (command === 'validate') {
    if (values.theme !== undefined || values.background !== undefined) {
      throw new UsageError('--theme and --background apply to render only.');
    }
    return validate(inputs, oneOf('format', values.format, outputFormats) ?? 'text');
  }
  if (command === 'render') {
    if (values.format !== undefined) throw new UsageError('--format applies to validate only.');
    return render(inputs, values.theme, oneOf('background', values.background, backgrounds) ?? 'theme');
  }
  throw new UsageError(command === undefined ? 'Missing command.' : `Unknown command "${command}".`);
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  if (
    error instanceof UsageError ||
    (error instanceof Error && 'code' in error && String(error.code).startsWith('ERR_PARSE_ARGS'))
  ) {
    console.error(usage);
    process.exitCode = 2;
  } else {
    process.exitCode = 1;
  }
}
