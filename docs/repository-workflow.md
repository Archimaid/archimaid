# Shared architecture repositories

Archimaid separates canonical model definitions from curated views. Model and view semantics are browser-independent; the Node-only repository adapter loads local files. Studio can use the same semantics through its interface.

These features are implemented in the source checkout and are experimental until released. The current published version may not contain them. During development, build this checkout with `npm ci` and `npm run build`, then invoke `node dist/cli.js` from the checkout or use its absolute path from another repository. No server or database is required.

## Manifest version 1

Place `archimaid.json` at the architecture repository root:

```json
{
  "version": 1,
  "model": ["model"],
  "views": ["views"]
}
```

`version` is required and must be `1`. `model` and `views` are optional arrays of relative file or directory paths; they default to `["model"]` and `["views"]`. Unknown fields and invalid types fail validation. Set `views` to `[]` for a model-only repository. At least one model source file must be selected; that file may initially contain an empty model.

Paths are relative to the manifest directory, regardless of the current working directory. Use `/` separators. Absolute paths, parent traversal and glob patterns are unsupported in version 1. Configure several directories or individual files instead. For example, the included shared-model example lists its model files explicitly and uses a directory for views. Folder and file names are configurable.

Directory loading is recursive and accepts `.mmd` and `.mermaid` sources. It skips hidden entries, `node_modules`, other file types and discovered symbolic links. An explicitly configured symbolic link is rejected; paths resolving outside the repository are rejected. Overlapping entries are deduplicated by canonical file path. A file cannot serve both model and view roles. Sources are sorted by a fixed lexical comparison, so filesystem enumeration and manifest entry order cannot change graph or output ordering. Version 1 does not extract model/view sources from Markdown; legacy standalone diagram validation still supports its existing Markdown fences.

All selected model files must start with `archimate-model-beta`; all selected view files must start with `archimate-view-beta`. A normal self-contained `archimate-beta` diagram remains independent of this manifest and continues to use the existing diagram commands.

## Validate and compile

From the built Archimaid checkout:

```sh
node dist/cli.js repository validate examples/shared-model
node dist/cli.js repository validate examples/shared-model --format json
node dist/cli.js repository validate examples/shared-model --format github
node dist/cli.js repository compile examples/shared-model views/sales-landscape.mmd /tmp/sales.mmd
node dist/cli.js validate /tmp/sales.mmd
node dist/cli.js render /tmp/sales.mmd /tmp/sales.svg
```

Both repository commands accept a repository directory or an explicit manifest filename. Compilation identifies the view by its path relative to the manifest, not by a displayed title. The output path is relative to the caller's working directory. Its parent directory must already exist. Use `-` for the output to stream only self-contained diagram source to stdout.

`repository validate` loads all model sources, resolves their cross-file references, then checks every view. Model errors prevent view resolution; loading/configuration errors prevent graph resolution. Syntax and semantic diagnostics retain the original source file, line and column. Duplicate IDs include their first declaration as a related location. JSON retains structured related locations; text and GitHub annotations show them in the message as well. Manifest/configuration and filesystem errors point to the manifest or affected input at line 1, column 1.

`repository compile` requires the entire repository to validate, including views other than the requested one. It generates deterministic `archimate-beta` text with explicit relationship IDs and preserves selected elements, descriptions, links, metadata, notes, nesting, positions and anchors. It does not rewrite the canonical sources. Compilation refuses to overwrite a manifest or selected source, including through a symbolic link. Output replacement uses a temporary sibling and rename, so failures before replacement preserve an existing artifact. Generated diagrams and SVGs are derivatives; edit the canonical source files and rebuild them.

Both commands support `--format text|json|github`. Validation reports go to stdout in JSON/GitHub modes, with no mixed plain-text status lines. File compilation in JSON mode includes an `output` field in the report. When compiling to stdout, all reports and warnings go to stderr, leaving stdout usable as diagram source even in JSON/GitHub modes. Errors produce exit status `1`; invalid command usage/options produce `2`; successful validation or compilation, including warnings, produces `0`. Repository commands do not load Playwright. Rendering remains the existing separate command and requires its documented browser dependencies.

## Node and browser APIs

```js
import { loadArchiMateRepository } from 'archimaid/repository';
import { serializeArchiMate } from 'archimaid/language';

const result = await loadArchiMateRepository('./enterprise-architecture');
if (result.repository) {
  const view = result.repository.views.get('views/sales.mmd');
  if (view) console.log(serializeArchiMate(view.model));
} else {
  console.error(result.diagnostics);
}
```

The repository adapter is Node-only. Its result has optional `repository`, optional canonical `root`, the sources whose checks ran in `files`, and `diagnostics`. A successful repository includes its canonical root/manifest path, normalized manifest, semantic model/source map, and resolved views keyed by portable repository-relative path. Semantic diagnostic filenames and source spans use those relative paths; the CLI resolves them to absolute files for diagnostics from any working directory.

For browser hosts, import `validateArchiMateModel`, `resolveArchiMateView` and `serializeArchiMate` from `archimaid/language` and supply text directly. `serializeArchiMate` expects a validated diagram model, preserves its array order and does not mutate canonical objects. Quoted text, empty descriptions/tooltips, access modes, directed associations, layout defaults and source strings containing literal percent signs round-trip through the parser. The existing Mermaid renderer consumes either a resolved model through a host integration or a compiled standalone diagram; unresolved view text cannot discover its repository inside Mermaid.

## Continuous integration

A minimal CI check in a checkout containing this implementation is:

```sh
npm ci
npm run build
node dist/cli.js repository validate examples/shared-model --format github
node dist/cli.js repository compile examples/shared-model views/sales-landscape.mmd /tmp/sales.mmd --format github
node dist/cli.js validate /tmp/sales.mmd --format github
```

When a release containing these capabilities is available, architecture repositories can pin that Archimaid version and run the same `archimaid repository ...` commands through their installed CLI. Release tagging and publication are separate maintainer actions.

## Scope

This completes the phase 01 foundation: shared sources, curated views, local repository loading, validation and compilation. Typed custom properties, indexing, queries, dynamic views and dependency/impact analysis remain phase 02. Governance automation, semantic diffs, Studio interfaces, federation and architecture states remain later phases. Structural validation does not claim full ArchiMate Appendix B relationship type-pair conformance.
