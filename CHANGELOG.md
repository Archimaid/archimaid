# Changelog

All notable changes to this package are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package uses [semantic versioning](https://semver.org/). During 0.x releases, the beta source syntax remains experimental.

## Unreleased

### Command line

- Add `archimaid init [directory]` to start an architecture repository. It writes `archimaid.json`, a model folder per ArchiMate layer with a small example whose relationships sit beside their source elements, an overview view, a README with an npm version badge, `AGENTS.md` pointing agents at the packaged skills, a `package.json` that pins the running version, `.gitignore` and a GitHub Actions validation workflow (`--no-ci` leaves it out). It refuses a directory that already has `archimaid.json` and never overwrites existing files.
- Report file paths in `repository validate`, `compile`, `search`, `query`, `dependencies` and `impact` diagnostics relative to the working directory, as `validate` does, in text, JSON and GitHub output. GitHub annotations now carry workspace-relative paths when run from the repository root. `loadArchiMateRepository` still returns repository-relative paths and an absolute `root`.

## 0.3.1

### Language

- Name the default automatic layout `auto`; framework and custom layouts remain available.
- Remove graph layout and diagram direction syntax, including the direction model property, `ArchiMateDirection` type and `INVALID_DIRECTION` error code.

### Rendering

- Remove Archimaid's ELK renderer, direct `elkjs` dependency, graph-layout bundle and bundled ELK licence notices. Auto, framework and custom layouts use the existing placement and orthogonal routing engines.

### Project

- Clean generated output before builds so deleted modules cannot remain in the package.
- Align examples, packaged skills, documentation and site copy with the supported layouts.

## 0.3.0

### Language

- Add experimental `archimate-model-beta` sources for canonical elements, relationships, descriptions, links and properties across files. Resolve forward references together and retain original file locations and related duplicate origins. Existing standalone `archimate-beta` diagrams remain supported.
- Add experimental `archimate-view-beta` sources: curated element includes, automatic relationships between selected endpoints, exclusions, nesting, notes and layout. Dynamic `include query "<expression>"` selectors reuse the same canonical model.
- Add string, finite-number and boolean `property` statements to shared models and standalone diagrams. Optional manifest schemas validate required keys, types, typed enums and concept scopes.
- Export browser-safe `validateArchiMateModel`, `resolveArchiMateView`, `serializeArchiMate`, `readPropertySchema`, `validatePropertySchema`, `createArchiMateIndex`, `searchArchiMate`, `queryArchiMate`, `traverseArchiMate`, `impactArchiMate` and `ArchiMateQueryError` from `archimaid/language`, with semantic, property, schema, source-map and result types. Shared-model property locations use `sources.properties`; dynamic view selectors use `sources.queries`.
- Add error codes `INVALID_MODEL_STATEMENT`, `INVALID_VIEW_STATEMENT`, `INVALID_VIEW_REFERENCE`, `INVALID_PROPERTY`, `DUPLICATE_PROPERTY`, `MISSING_PROPERTY`, `INVALID_PROPERTY_SCHEMA` and `INVALID_QUERY`.

### Rendering

- Update the graph-layout engine `elkjs` from 0.12.1 to 0.12.2.

### Command line

- Add `archimaid repository validate` and `repository compile`, with whole-repository validation, deterministic self-contained diagram output, source-input protection, atomic file replacement and clean source output when compiling to `-`.
- Add `repository search`, `query`, `dependencies` and `impact`. Search supports kind/text/type/layer filters; dependency and impact analysis supports direction, depth and repeated relationship-type filters. Both analyses return declared paths; impact also identifies affected curated/dynamic views.
- Preserve text, JSON and GitHub diagnostics and standalone commands. Invalid usage exits with status 2; validation errors with 1; success, including warnings, with 0. Repository diagnostics include `INVALID_MANIFEST`, `REPOSITORY_IO_ERROR`, `NO_MODEL_SOURCES`, `SOURCE_ROLE_CONFLICT`, `UNKNOWN_VIEW`, `INVALID_QUERY` and `INVALID_ANALYSIS`.

### Examples

- Package a complete multi-domain repository with a versioned manifest, business/application/technology sources, typed properties and schema, three curated views and one dynamic view. Compile these views before rendering through Mermaid.

### Project

- Update development tooling, including Mermaid 12.4.1 and Playwright 1.65.2, and refresh the transitive `cross-spawn` and DOMPurify resolutions to 7.1.2 and 3.5.1 respectively, clearing the remaining dependency audit findings.

- Split the agent guidance into packaged `archimaid-syntax` (language, modelling, validation and standalone diagrams) and `archimaid-repository` (canonical reuse, lifecycle metadata, integrity and Git workflows). The repository skill explicitly consults the syntax skill for model/view changes. Update discovery, catalogue generation and documentation checks for both skills.

- Add Node-only `archimaid/repository` with `loadArchiMateRepository` and public manifest, repository, view, diagnostic and result types. Manifest version 1 loads local relative files/directories deterministically; derived indexes track identities, types, layers, properties, endpoints and view membership.
- Document repository authoring, installed CLI and GitHub CI workflows, safe bounded queries, analysis limits and the architecture/roadmap. This is a 0.x release ahead of 1.0; beta syntax remains experimental and later governance, portal and federation phases remain deferred.
- Include third-party licence texts, attribution and upstream source links with the browser distribution.

## 0.2.2

### Language

- `validateArchiMate` returns `sources` next to the model: where each element, relationship, note, position and anchor is written, with spans for their parts. Spans carry 0-based `offset` and `endOffset` into the source as well as lines and columns, so editors can change one part of the text without searching for it. New types `ArchiMateSourceMap`, `ArchiMateSourceSpan` and one per kind of statement.
- `archimaid/language` exports `gridUnit` and `layoutPadding`, the grid geometry that custom layout positions refer to.

### Rendering

- Every element's SVG group carries `data-archimate-header-height`, the height of its header, below which custom layout starts the grid for nested elements.

## 0.2.1

### Language

- Custom layout no longer warns about a nested element without a position. It is placed inside its parent, so leaving it out is a choice, not an omission. Top-level elements without a position still warn.

## 0.2.0

### Language

- `layout custom` with a `positions { … }` block pins elements and standalone notes to a 20-pixel grid with `id at x y` and an optional minimum `size WxH`. Nested elements are positioned relative to their parent.
- `source connector target from T to B` or `relationshipId from T to B` in the block chooses the sides where a relationship leaves its source and enters its target.
- New warnings for positions that refer to undeclared IDs, are ignored, are missing in custom layout, or sit closer than 2 grid units to a neighbour. New error code `INVALID_POSITION`.
- `ArchiMateModel` gains optional `positions` and `anchors`, exported with the `ArchiMatePosition`, `ArchiMateAnchor` and `ArchiMateSide` types.

### Rendering

- Custom layout places pinned elements as written, routes relationships with the architecture router, and places elements without a position with architecture layout. Other layouts ignore the `positions` block.

### Examples

- The packaged examples write relationships in shorthand, and a custom layout example is added.

### Project

- [Archimaid Designer](https://design.archimaid.org) draws diagrams on a canvas: drag elements in, name and connect them, move and resize them, and it writes the `archimate-beta` text, with custom layout for the positions. It works on phones too.
- The agent skill explains how to read and edit the `positions` block: skip it when reading, keep it in step when renaming or removing elements, and leave line routing to the engine.

## 0.1.1

### Project

- The repository moved to the [Archimaid organisation](https://github.com/Archimaid/archimaid), and the npm homepage now links to [archimaid.org](https://archimaid.org).
- Releases are published from GitHub Actions through npm trusted publishing, with a provenance statement.

## 0.1.0

First release.

### Language

- The `archimate-beta` diagram type with all 60 ArchiMate 3.2 element types and 11 relationship types.
- Long-form relationships with IDs, a shorthand connector syntax, and standalone or attached notes.
- Nesting through element blocks or `nest`, backed by a relationship when one supports it and visual otherwise.
- `click` links elements to a URL with an optional tooltip and target. Hovering an element shows its description.
- `title`, `accTitle`, `accDescr` and `accDescr { … }` metadata, and a leading YAML frontmatter block.
- `parseArchiMate` and `validateArchiMate` in `archimaid/language`, which report every error and warning with source ranges and suggest the closest valid keyword for a misspelt type.

### Rendering

- Architecture, framework and graph layouts. Relationships of the same type at one element share an anchor and a trunk, wide rows wrap, and long names and labels wrap.
- Mermaid theme support, including `themeVariables` with `theme: 'base'`, and a `background` option for a transparent canvas.
- Accessible names for elements, notes and relationships.
- A prebuilt ES module bundle for pages without a bundler, exported as `archimaid/bundle`. ELK loads on demand for `layout graph` only.

### Command line

- `archimaid validate` for files, directories, standard input and Markdown code blocks, with text, JSON and GitHub Actions output.
- `archimaid render` to SVG through Playwright, with `--theme` and `--background`.

### Documentation

- A [type reference](docs/reference.md) generated from the catalogue, and an agent skill with the element table.
