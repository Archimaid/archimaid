import { lstat, readFile, readdir, realpath, stat } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { ArchiMateSourceRange } from '../archimate/diagnostics.js';
import { createArchiMateIndex } from './intelligence.js';
import type { ArchiMateModelIndex } from './intelligence.js';
import { readPropertySchema } from '../archimate/propertySchema.js';
import type { ArchiMatePropertySchema } from '../archimate/propertySchema.js';
import { validateArchiMateModel } from './model.js';
import type { ArchiMateModelDiagnostic, ArchiMateModelSource, ArchiMateSharedModelSources } from './model.js';
import type { ArchiMateModel, ArchiMateSemanticModel } from '../archimate/model.js';
import { resolveArchiMateView } from '../views/resolve.js';
import type { ArchiMateViewSources } from '../views/resolve.js';

export interface ArchiMateRepositoryManifest {
  readonly version: 1;
  readonly properties?: ArchiMatePropertySchema;
  readonly model: readonly string[];
  readonly views: readonly string[];
}

export type ArchiMateRepositoryErrorCode =
  | 'INVALID_MANIFEST'
  | 'REPOSITORY_IO_ERROR'
  | 'NO_MODEL_SOURCES'
  | 'SOURCE_ROLE_CONFLICT'
  | 'UNKNOWN_VIEW'
  | 'INVALID_QUERY'
  | 'INVALID_ANALYSIS';
export type ArchiMateRepositoryDiagnostic =
  | ArchiMateModelDiagnostic
  | (ArchiMateSourceRange & {
      readonly severity: 'error';
      readonly code: ArchiMateRepositoryErrorCode;
      readonly file: string;
      readonly message: string;
    });

export interface ArchiMateRepositoryView {
  readonly model: ArchiMateModel;
  readonly sources: ArchiMateViewSources;
}

export interface ArchiMateRepository {
  readonly root: string;
  readonly manifestFile: string;
  readonly manifest: ArchiMateRepositoryManifest;
  readonly model: ArchiMateSemanticModel;
  readonly index: ArchiMateModelIndex;
  readonly sources: ArchiMateSharedModelSources;
  readonly views: ReadonlyMap<string, ArchiMateRepositoryView>;
}

export interface ArchiMateRepositoryResult {
  readonly root?: string;
  readonly repository?: ArchiMateRepository;
  /** Sources whose model/view checks ran; views wait until the shared model is valid. */
  readonly files: readonly { readonly file: string; readonly kind: 'model' | 'view' }[];
  readonly diagnostics: readonly ArchiMateRepositoryDiagnostic[];
}

const compare = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);
const supported = new Set(['.mmd', '.mermaid']);
const portable = (path: string): string => path.split(sep).join('/');

export function repositoryError(
  file: string,
  code: ArchiMateRepositoryErrorCode,
  message: string,
): ArchiMateRepositoryDiagnostic {
  return { file, code, message, severity: 'error', line: 1, column: 1, endLine: 1, endColumn: 1 };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function inside(root: string, file: string): boolean {
  const path = relative(root, file);
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readManifest(
  value: unknown,
  file: string,
  diagnostics: ArchiMateRepositoryDiagnostic[],
): ArchiMateRepositoryManifest | undefined {
  if (!isObject(value)) {
    diagnostics.push(repositoryError(file, 'INVALID_MANIFEST', 'The manifest must be a JSON object.'));
    return undefined;
  }
  const fields: Record<string, unknown> = value;
  for (const key of Object.keys(fields).sort(compare)) {
    if (!['version', 'model', 'views', 'properties'].includes(key))
      diagnostics.push(repositoryError(file, 'INVALID_MANIFEST', 'Unknown manifest field "' + key + '".'));
  }
  if (fields.version !== 1) diagnostics.push(repositoryError(file, 'INVALID_MANIFEST', 'Manifest version must be 1.'));
  const paths = (key: 'model' | 'views'): string[] | undefined => {
    const entries = fields[key];
    if (entries === undefined) return [key];
    if (!Array.isArray(entries)) {
      diagnostics.push(
        repositoryError(
          file,
          'INVALID_MANIFEST',
          'Manifest "' + key + '" must be an array of relative file or directory paths.',
        ),
      );
      return undefined;
    }
    const values: unknown[] = entries;
    const result: string[] = [];
    for (const entry of values) {
      if (
        typeof entry !== 'string' ||
        entry.trim() === '' ||
        /^[a-zA-Z]:|^[/\\]/u.test(entry) ||
        entry.includes('\\') ||
        entry.split('/').includes('..') ||
        entry.includes(String.fromCharCode(0)) ||
        /[*?]/u.test(entry)
      ) {
        diagnostics.push(
          repositoryError(
            file,
            'INVALID_MANIFEST',
            'Manifest "' + key + '" entries must be local relative paths using /, without .. or glob patterns.',
          ),
        );
      } else {
        result.push(entry);
      }
    }
    return result;
  };
  let schema: ArchiMatePropertySchema | undefined;
  if (fields.properties !== undefined) {
    const checked = readPropertySchema(fields.properties);
    schema = checked.schema;
    for (const message of checked.errors) diagnostics.push(repositoryError(file, 'INVALID_MANIFEST', message));
  }
  const model = paths('model');
  const views = paths('views');
  if (diagnostics.length > 0 || !model || !views) return undefined;
  return { version: 1, model, views, ...(schema && { properties: schema }) };
}

/** Load one local repository. Model semantics and view projection remain browser-independent. */
export async function loadArchiMateRepository(input: string): Promise<ArchiMateRepositoryResult> {
  const diagnostics: ArchiMateRepositoryDiagnostic[] = [];
  const files: { file: string; kind: 'model' | 'view' }[] = [];
  let root: string | undefined;
  const fail = (): ArchiMateRepositoryResult => ({ ...(root !== undefined && { root }), files, diagnostics });
  let manifestFile = resolve(input);
  let manifest: ArchiMateRepositoryManifest | undefined;
  try {
    if ((await stat(manifestFile)).isDirectory()) manifestFile = join(manifestFile, 'archimaid.json');
    manifestFile = await realpath(manifestFile);
    root = dirname(manifestFile);
    const text = await readFile(manifestFile, 'utf8');
    let value: unknown;
    try {
      value = JSON.parse(text.startsWith('\uFEFF') ? text.slice(1) : text);
    } catch (error) {
      diagnostics.push(
        repositoryError(manifestFile, 'INVALID_MANIFEST', 'Cannot parse manifest JSON: ' + errorMessage(error)),
      );
      return fail();
    }
    manifest = readManifest(value, manifestFile, diagnostics);
  } catch (error) {
    diagnostics.push(repositoryError(manifestFile, 'REPOSITORY_IO_ERROR', errorMessage(error)));
    return fail();
  }
  if (!manifest || !root) return fail();
  const repositoryRoot = root;
  const loaded = new Map<string, { kind: 'model' | 'view'; source: string }>();
  const collect = async (entries: readonly string[], kind: 'model' | 'view'): Promise<void> => {
    const visited = new Set<string>();
    const visit = async (path: string, explicit: boolean): Promise<void> => {
      const name = portable(relative(repositoryRoot, path));
      try {
        const info = await lstat(path);
        if (info.isSymbolicLink()) {
          if (explicit)
            diagnostics.push(repositoryError(name, 'REPOSITORY_IO_ERROR', 'Source entries cannot be symbolic links.'));
          return;
        }
        const canonical = await realpath(path);
        if (!inside(repositoryRoot, canonical)) {
          diagnostics.push(
            repositoryError(name, 'REPOSITORY_IO_ERROR', 'Source path resolves outside the repository.'),
          );
          return;
        }
        if (info.isDirectory()) {
          if (visited.has(canonical)) return;
          visited.add(canonical);
          const children = await readdir(canonical, { withFileTypes: true });
          for (const child of children
            .filter(({ name }) => !name.startsWith('.') && name !== 'node_modules')
            .sort((a, b) => compare(a.name, b.name))) {
            await visit(join(canonical, child.name), false);
          }
        } else if (info.isFile() && supported.has(extname(canonical).toLowerCase())) {
          const file = portable(relative(repositoryRoot, canonical));
          const previous = loaded.get(file);
          if (previous?.kind === kind) return;
          if (previous) {
            diagnostics.push(repositoryError(file, 'SOURCE_ROLE_CONFLICT', 'Source is listed as both model and view.'));
            return;
          }
          loaded.set(file, { kind, source: await readFile(canonical, 'utf8') });
        } else if (explicit) {
          diagnostics.push(
            repositoryError(name, 'REPOSITORY_IO_ERROR', 'Source must be a directory or a .mmd/.mermaid file.'),
          );
        }
      } catch (error) {
        diagnostics.push(repositoryError(name, 'REPOSITORY_IO_ERROR', errorMessage(error)));
      }
    };
    for (const entry of [...new Set(entries)].sort(compare)) await visit(resolve(repositoryRoot, entry), true);
  };
  await collect(manifest.model, 'model');
  await collect(manifest.views, 'view');
  if (diagnostics.length > 0) return fail();
  const ordered = [...loaded].sort(([left], [right]) => compare(left, right));
  const models: ArchiMateModelSource[] = ordered
    .filter(([, entry]) => entry.kind === 'model')
    .map(([file, { source }]) => ({ file, source }));
  if (models.length === 0) {
    diagnostics.push(repositoryError(manifestFile, 'NO_MODEL_SOURCES', 'The manifest selects no model sources.'));
    return fail();
  }
  const validated = validateArchiMateModel(models, { ...(manifest.properties && { properties: manifest.properties }) });
  files.push(...models.map(({ file }) => ({ file, kind: 'model' as const })));
  diagnostics.push(...validated.diagnostics);
  if (!validated.model || !validated.sources) return fail();
  const views = new Map<string, ArchiMateRepositoryView>();
  for (const [file, entry] of ordered) {
    if (entry.kind !== 'view') continue;
    const view = resolveArchiMateView(validated.model, { file, source: entry.source });
    files.push({ file, kind: 'view' });
    diagnostics.push(...view.diagnostics);
    if (view.model && view.sources) views.set(file, { model: view.model, sources: view.sources });
  }
  if (diagnostics.some(({ severity }) => severity === 'error')) return fail();
  return {
    root,
    repository: {
      root,
      manifestFile,
      manifest,
      model: validated.model,
      sources: validated.sources,
      views,
      index: createArchiMateIndex(validated.model, new Map(Array.from(views, ([id, view]) => [id, view.model]))),
    },
    files,
    diagnostics,
  };
}
