import { randomUUID } from 'node:crypto';
import { open, realpath, rename, rm } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, posix, relative, resolve } from 'node:path';
import {
  ArchiMateQueryError,
  impactArchiMate,
  queryArchiMate,
  searchArchiMate,
  traverseArchiMate,
} from '../repository/intelligence.js';
import type { ArchiMateSearchOptions, ArchiMateTraversalOptions } from '../repository/intelligence.js';
import { serializeArchiMate } from '../archimate/serialize.js';
import { loadArchiMateRepository, repositoryError } from '../repository/load.js';
import type { ArchiMateRepositoryResult } from '../repository/load.js';
import { formatReport } from './report.js';
import type { CheckedFile, FileDiagnostic, OutputFormat, ValidationReport } from './report.js';

type RepositoryReport = ValidationReport & { readonly output?: string };

// The loader reports repository-relative paths; the CLI shows them relative to the working directory, like `validate`,
// so text output stays readable and GitHub annotations resolve against the workspace.
function displayPath(root: string | undefined, file: string): string {
  return relative(process.cwd(), isAbsolute(file) ? file : resolve(root ?? '.', file)) || '.';
}

function reportFor(result: ArchiMateRepositoryResult): RepositoryReport {
  const fileName = (file: string): string => displayPath(result.root, file);
  const diagnostics: FileDiagnostic[] = result.diagnostics.map((diagnostic) => {
    const related = 'related' in diagnostic ? diagnostic.related : undefined;
    return {
      ...diagnostic,
      file: fileName(diagnostic.file),
      ...(related && { related: related.map((location) => ({ ...location, file: fileName(location.file) })) }),
    };
  });
  const files: CheckedFile[] = result.files.map(({ file, kind }) => ({
    file: fileName(file),
    kind,
    diagrams: 1,
    errors: diagnostics.filter((diagnostic) => diagnostic.file === fileName(file) && diagnostic.severity === 'error')
      .length,
  }));
  return { files, diagnostics };
}

function print(report: RepositoryReport, format: OutputFormat, sourceOnStdout = false): void {
  const output = formatReport(report, format);
  if (sourceOnStdout) {
    for (const line of [...output.stdout, ...output.stderr]) console.error(line);
  } else {
    for (const line of output.stdout) console.log(line);
    for (const line of output.stderr) console.error(line);
  }
}

async function writeCompiledSource(target: string, source: string): Promise<void> {
  const temporary = join(dirname(target), '.' + basename(target) + '.archimaid-' + randomUUID() + '.tmp');
  const handle = await open(temporary, 'wx');
  try {
    try {
      await handle.writeFile(source, 'utf8');
    } finally {
      await handle.close();
    }
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function validateRepository(input: string, format: OutputFormat): Promise<number> {
  const result = await loadArchiMateRepository(input);
  print(reportFor(result), format);
  return result.repository ? 0 : 1;
}

export async function compileRepositoryView(
  input: string,
  viewPath: string,
  output: string,
  format: OutputFormat,
): Promise<number> {
  const result = await loadArchiMateRepository(input);
  const report = reportFor(result);
  const diagnostics = [...report.diagnostics];
  const { repository } = result;
  const key = posix.normalize(viewPath);
  const view = repository?.views.get(key);
  if (repository && !view) {
    diagnostics.push(
      repositoryError(
        displayPath(repository.root, viewPath),
        'UNKNOWN_VIEW',
        'No repository view named "' + viewPath + '". Use its path relative to the manifest.',
      ),
    );
  }
  if (!repository || !view) {
    print({ ...report, diagnostics }, format, output === '-');
    return 1;
  }
  const source = serializeArchiMate(view.model);
  if (output !== '-') {
    try {
      const target = resolve(output);
      let canonical = target;
      try {
        canonical = await realpath(target);
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
      }
      const inputPaths = new Set([
        repository.manifestFile,
        ...result.files.map(({ file }) => resolve(repository.root, file)),
      ]);
      if (inputPaths.has(canonical) || inputPaths.has(target))
        throw new Error('Compiled output cannot overwrite a manifest or repository source.');
      await writeCompiledSource(target, source);
    } catch (error) {
      diagnostics.push(
        repositoryError(output, 'REPOSITORY_IO_ERROR', error instanceof Error ? error.message : String(error)),
      );
      print({ ...report, diagnostics }, format);
      return 1;
    }
  }
  const finalReport = { ...report, files: format === 'text' ? [] : report.files, diagnostics, output };
  print(finalReport, format, output === '-');
  if (output === '-') process.stdout.write(source);
  else if (format === 'text') console.log(output);
  return 0;
}

export async function inspectRepository(
  action: 'search' | 'query' | 'dependencies' | 'impact',
  input: string,
  argument: string | undefined,
  format: OutputFormat,
  search: ArchiMateSearchOptions,
  traversal: ArchiMateTraversalOptions,
): Promise<number> {
  const loaded = await loadArchiMateRepository(input);
  const report = reportFor(loaded);
  if (!loaded.repository) {
    print(report, format);
    return 1;
  }
  let results: unknown;
  try {
    const index = loaded.repository.index;
    switch (action) {
      case 'search':
        results = searchArchiMate(index, search);
        break;
      case 'query':
        results = queryArchiMate(index, argument ?? '', { ...(search.kind && { kind: search.kind }) });
        break;
      case 'dependencies':
        results = traverseArchiMate(index, argument ?? '', traversal);
        break;
      case 'impact':
        results = impactArchiMate(index, argument ?? '', traversal);
        break;
    }
  } catch (error) {
    if (!(error instanceof ArchiMateQueryError) && !(error instanceof RangeError) && !(error instanceof TypeError))
      throw error;
    const diagnostic = repositoryError(
      '<' + action + '>',
      error instanceof ArchiMateQueryError ? 'INVALID_QUERY' : 'INVALID_ANALYSIS',
      error.message,
    );
    const located =
      error instanceof ArchiMateQueryError
        ? { ...diagnostic, column: error.column, endColumn: error.column }
        : diagnostic;
    print({ ...report, files: [], diagnostics: [...report.diagnostics, located] }, format);
    return 1;
  }
  if (format === 'json') console.log(JSON.stringify({ results, diagnostics: report.diagnostics }, null, 2));
  else {
    print({ files: [], diagnostics: report.diagnostics }, format);
    console.log(JSON.stringify(results, null, 2));
  }
  return 0;
}
