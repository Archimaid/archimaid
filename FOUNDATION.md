# Archimaid architecture

Archimaid provides a plain-text ArchiMate 3.2 language, semantic model, repository engine, view resolver and Mermaid renderer in one TypeScript package. Architects can author standalone diagrams or define shared elements and relationships once and reuse them across views. Models, views and configuration remain ordinary files that teams review in Git and validate in CI.

The [README](README.md) describes the current APIs and commands. The package version is 0.2.2; shared repository and intelligence capabilities in this checkout are unreleased. The [enterprise repository roadmap](https://github.com/Archimaid/archimaid/blob/main/docs/enterprise-repository-roadmap.md) defines phases 01 and 02 as the proposed scope of 1.0 and identifies later work. Beta source headers remain experimental.

## Sources

| Decision | Reference |
| --- | --- |
| Element taxonomy and relationship semantics | The [ArchiMate® 3.2 Specification (C226)](https://publications.opengroup.org/standards/archimate/c226), Chapters 3–12 |
| Default and alternative figures, line patterns and endpoint markers | Appendix A of the 3.2 specification and the relevant concept definitions, with the [ArchiMate® 3.2 Reference Cards (N221)](https://www.opengroup.org/sites/default/files/docs/downloads/n221p.pdf) as the visual checklist |
| Catalogue reference fills | The [ArchiMate Standard 3.2 palette](https://www.archimatetool.com/downloads/colour-schemes/ArchiMate%20Standard%20-%203.2.prefs), keyed by element type |

Catalogue entries cite source sections and use original descriptions and examples. The renderer defines its own layer fills, outlines and text colours. Section 3.9 of the 3.2 specification leaves colour to the modeller; validation uses concept types and properties independently of the palette.

## Module boundaries

| Module | Responsibility |
| --- | --- |
| Archimaid Language | DSL, parser, source locations and diagnostics |
| Archimaid Model | Semantic elements, relationships, stable identity and typed properties |
| Archimaid Repository | File loading, cross-file resolution and derived indexes |
| Archimaid Views | Curated and query-based selection plus presentation of canonical entities |
| Archimaid Renderer | Existing Mermaid integration, layout and SVG output |
| Archimaid CLI | Standalone and repository validation, view compilation, search, queries and dependency/impact analysis |
| Archimaid Designer | Visual modelling and repository editing through a Studio interface; repository editing is deferred |
| Archimaid Portal | Stakeholder browsing through a Studio interface; deferred |

Studio consumes Archimaid's engine; it does not own the model or repository semantics. These are logical modules within one package. Separate packages or services require a concrete dependency or distribution need.

`archimaid/language` exposes browser-safe text parsing, validation, view projection, serialization and intelligence APIs without reading files. `archimaid/repository` adds the Node-only manifest and filesystem adapter. The CLI uses these same capabilities. The root `archimaid` entry and `archimaid/bundle` provide Mermaid integration.

## Source layout

```text
src/
  index.ts              # Public Mermaid plugin entry
  language.ts           # Browser-safe language, model, view and intelligence APIs
  repository.ts         # Node-only repository entry
  cli.ts                # archimaid command dispatch
  cli/                  # Source discovery, diagnostics and rendering helpers
  archimate/
    catalogue.ts        # 3.2 element and relationship types and notation
    model.ts            # Canonical semantic types and renderable diagram types
    document.ts         # Diagram/model source parsing with original locations
    lexer.ts            # Tokens, including shorthand connectors
    grammar.ts          # Chevrotain grammar
    frontmatter.ts      # Leading YAML block and byte order mark
    parser.ts           # parseArchiMate, the throwing diagram entry point
    validate.ts         # Model construction and standalone semantic checks
    propertySchema.ts   # Typed manifest property rules and validation
    serialize.ts        # Resolved diagrams to self-contained source
    sources.ts          # Source-map types
    nesting.ts          # Nesting rules
    diagnostics.ts      # Diagnostic codes, severities and ranges
  repository/
    model.ts            # Pure cross-file semantic model assembly
    load.ts             # Manifest and deterministic local file loading
    intelligence.ts     # Derived indexes, queries and dependency/impact analysis
  views/
    resolve.ts          # Curated/dynamic view projection and view source maps
  mermaid/
    archimateDetector.ts
    archimateDiagram.ts # Parser, database, renderer and styles registration
    archimateRenderer.ts # Pipeline over the render phases
    render/             # Measurement, graph, layout, routing, labels and drawing
    architectureLayout.ts
    relationshipPlacement.ts
    orthogonalRouter.ts
    routing/            # Anchors, bundle planning, congestion and path search
    styles.ts
examples/               # Standalone diagrams and a shared-model repository
test/                   # Language, model, repository, CLI, layout and browser tests
```

The Mermaid diagram database is defined inline in `archimateDiagram.ts`. Semantic resolution is independent of that mutable rendering state.

## Model and authoring

An element has an explicit ID, an ArchiMate type, a displayed name, optional description/link data and custom properties. A relationship has its own ID, source, target, type and supported options such as Access mode and directed Association. Custom property values are strings, finite numbers or booleans. Optional manifest schemas validate required keys, types, typed enums and concept scopes.

Keep semantic endpoints separate from SVG marker placement. For example, Access mode can change which end shows an arrow; the model still identifies the accessing concept and the accessed concept explicitly. Layout, graphical nesting, notes, positions and diagram metadata are presentation data rather than canonical model definitions.

A standalone source contains its own model and presentation:

```text
archimate-beta
  direction LR
  accTitle: Order fulfilment responsibilities

  element businessRole clerk "Fulfilment clerk"
  element businessProcess fulfil "Fulfil order"
  description fulfil "Pick, pack and dispatch a paid order."

  relationship assignment clerk_to_fulfil clerk -> fulfil
```

Shared sources start with `archimate-model-beta`. Assemble them together to resolve forward and cross-file references in one namespace before validating referential integrity. Duplicate IDs report both declaration origins. Explicit IDs survive label changes and moves between files; shorthand-generated collision suffixes may change under reordering.

View sources start with `archimate-view-beta`. Curated includes select canonical element IDs; query includes select matching elements through a bounded expression grammar. Canonical relationships between selected endpoints appear automatically, with explicit exclusions. Views own titles, accessibility metadata, notes, nesting and layout. Resolving a view creates the existing renderable diagram model without mutating canonical entities. Rebuild derived indexes and projections after source changes.

A version 1 `archimaid.json` selects local model/view files and directories. The Node adapter loads sources deterministically, validates the whole repository and retains file-aware diagnostics. See the [repository workflow](docs/repository-workflow.md) for syntax, schema rules, APIs and command examples.

## Validation and rendering

1. Parse sources and retain original file, line, column and UTF-16 offsets, including BOM, frontmatter and CRLF handling.
2. Resolve IDs and report duplicate declarations, unknown types, missing references and invalid typed properties/schema values.
3. Resolve view membership and check exclusions, notes and nesting. Enforce one parent per child and reject nesting cycles. Validate supported relationship options and presentation declarations.
4. Project the validated diagram into nodes, edges and labels. Lay out the graph, draw ArchiMate notation and apply theme, viewport and accessibility settings.

`archimaid validate` and `archimaid render` retain the standalone workflow. `archimaid repository validate` checks a whole repository; `archimaid repository compile` emits a self-contained diagram for one view. Repository search, query, dependencies and impact commands use the same intelligence APIs as other hosts. Text, JSON and GitHub annotation formats support local use and CI.

Automatic checks against ArchiMate 3.2 Appendix B type pairs are under development, and their release depends on permission from The Open Group to distribute the relationship lookup. Structural validation does not establish full relationship conformance. Junctions, relationship-to-relationship endpoints, alternative figures, viewpoint tooling and model exchange remain outside the current scope.

## Mermaid integration

The plugin registers through `mermaid.registerExternalDiagrams()` and supports Mermaid 12.3 or later within 12.x. The detector loads `archimate-beta` diagrams; the adapter owns the parser/database contract and SVG host integration. Database state resets between parses, including after failures.

The renderer uses architecture, framework, graph and custom layout modes. Graph layout loads ELK; the browser bundle keeps it in a separate lazy-loaded file. Rendering tests exercise repeated diagrams, invalid-input recovery, accessible metadata, nesting, source positions and routing through real Mermaid hosts.

Mermaid does not load repository files or resolve `archimate-view-beta` sources directly. Compile a view to `archimate-beta`, or supply a resolved model through a host integration. For GitHub Markdown, commit source alongside exported SVG so reviewers can inspect both the model and the image.

## Validation and future direction

The catalogue, standalone parser/validator, CLI, external Mermaid integration, shared model foundation, curated/dynamic views and repository intelligence are implemented. The [README development commands](README.md#development) cover lint, types, tests, browser integration and package checks. The repository roadmap links implementation and acceptance evidence for phases 01 and 02.

Possible Mermaid upstream inclusion remains separate future work. Bring the working package and examples to the [ArchiMate discussion](https://github.com/orgs/mermaid-js/discussions/4007) and agree on syntax, scope, theme defaults and renderer integration before preparing a contribution. The [Mermaid contribution guide](https://mermaid.js.org/community/new-diagram.html) describes its integration checklist.

Semantic diffs, architecture policies, PR automation, repository editing/browsing interfaces, architecture states, federation and model exchange remain deferred beyond the proposed 1.0 scope. Git remains the source of truth; any future persistent index must be rebuildable from the text model.

## Trademark

Archimaid is an independent project and is not affiliated with or endorsed by The Open Group. ArchiMate is a registered trademark of The Open Group in the United States and other countries.
