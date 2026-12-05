import { randomUUID } from 'node:crypto';
import { open, realpath, rename, rm } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, posix, resolve } from 'node:path';
import { serializeArchiMate } from '../archimate/serialize.js';
import { loadArchiMateRepository, repositoryError } from '../repository/load.js';
import type { ArchiMateRepositoryResult } from '../repository/load.js';
import { formatReport } from './report.js';
import type { CheckedFile, FileDiagnostic, OutputFormat, ValidationReport } from './report.js';

type RepositoryReport = ValidationReport & { readonly output?: string };

function reportFor(result: ArchiMateRepositoryResult): RepositoryReport {
  const fileName = (file: string): string => (isAbsolute(file) ? file : resolve(result.root ?? '.', file));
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
        resolve(repository.root, viewPath),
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
