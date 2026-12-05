---
name: archimaid
description: Author, validate, query, and render ArchiMate 3.2 diagrams and shared architecture repositories with Archimaid. Use for .mmd models/views and archimaid.json repositories with typed properties, relationships, nesting, and notes.
---

# Archimaid

Start the source with `archimate-beta`. Put one declaration on each line. Use the exact type keys exported by `archimaid/language` in `elementTypes` and `relationshipTypes`. Give elements, relationships, and notes unique IDs. IDs start with a letter or underscore and can contain letters, digits, underscores, and hyphens. Quote display names, descriptions, labels, and note text with JSON-compatible double quotes. Names, labels, and note text must not be empty. Use `\n` for a line break. Long names and labels wrap automatically. Use `accDescr { … }` for a multi-line accessible description. A leading YAML frontmatter block between `---` lines is allowed.

```text
archimate-beta
  direction LR
  accTitle: Order management
  accDescr: The order management suite contains a billing component.

  element applicationComponent suite "Order management suite" {
    element applicationComponent billing "Billing"
  }
  description billing "Handles invoicing."
  click billing href "https://wiki.example.com/billing" "Open the billing runbook"

  suite *-- billing
  note review "Confirm retry behaviour" on suite
```

Repository features below require Archimaid 0.3.0 or later. All three source headers remain experimental during 0.x releases.

## Shared model sources (experimental)

For shared semantic models, start each source with `archimate-model-beta` and use `validateArchiMateModel([{ file, source, lineOffset? }, ...])` from `archimaid/language`. Resolve all model sources together. Elements, descriptions, links, typed properties and relationships may refer across files. The API returns elements and relationships without diagram presentation, and file-aware diagnostics with `related` locations for duplicate IDs. It retains original declaration spans for elements, relationships, descriptions and links; `sources.properties` maps target ID then property key to statement/target/key/value spans. Use explicit relationship IDs for durable identity; generated shorthand collision suffixes may change with source order.

Do not put layout, direction, metadata, notes, nesting, positions or element blocks in model sources; they produce `INVALID_MODEL_STATEMENT`. Model headers are for the shared-model API, not Mermaid or the existing single-diagram CLI. Repository manifests and commands are available through the Node adapter and CLI; typed properties and query views are available as described below. Existing self-contained diagrams still use `archimate-beta`.

## Curated views (experimental)

Use `resolveArchiMateView(validatedSemanticModel, { file, source, lineOffset? })` from `archimaid/language` with an `archimate-view-beta` source. Get the semantic model from `validateArchiMateModel` first. `include crm, sales` selects canonical elements; repeated includes are idempotent. Relationships between included endpoints appear automatically; `exclude relationshipId` hides a visible one. Unknown/non-visible exclusions and repeated exclusions fail validation. Use top-level `include query "<expression>"` for dynamic element selection.

`include suite { … }` nests child includes, using the existing relationship inference and nesting rules; use `nest crm in suite via contains_crm` to choose an explicit meaning when necessary. Include blocks accept include, note and nest statements. Views own notes, layout, direction, accessibility metadata, nesting and positions. They cannot redefine elements, relationships, descriptions or links (`INVALID_VIEW_STATEMENT`). Missing selection references produce `INVALID_VIEW_REFERENCE`. Notes must not reuse any canonical ID and may anchor only on selected elements. The resolver returns the existing diagram model without changing shared definitions, plus file-aware diagnostics and include/exclude and presentation source maps. Dynamic selector spans are available in `sources.queries`.

Model and view headers are resolved with `archimaid repository validate <root|manifest>` and `archimaid repository compile <root|manifest> <view-relative-path> <output.mmd|->`. Mermaid renders the compiled self-contained diagram. Keep ordinary single-file diagrams on `archimate-beta`.

## Local repositories

Use manifest version 1 in `archimaid.json`: `{ "version": 1, "model": ["model"], "views": ["views"] }`. Model/view arrays accept explicit relative files and directories; these folder names are the defaults, not required structure. No globs, parent paths or absolute paths. Discovery recursively loads `.mmd`/`.mermaid`, sorts deterministically, deduplicates overlaps and rejects conflicting roles. Hidden entries, node_modules and discovered symlinks are skipped; explicit symlinks and paths escaping the root fail. Set `views: []` for a model-only repository.

Use `loadArchiMateRepository` from `archimaid/repository` only in Node. Browser hosts use `archimaid/language`. All views must validate before compilation succeeds. Compile output `-` contains only source on stdout; diagnostics go to stderr in every format. Other output files are written atomically, and compilation refuses to overwrite canonical inputs. `serializeArchiMate` preserves a validated diagram model as standalone source, including its explicit IDs and presentation. See the [workflow](../../docs/repository-workflow.md) for the manifest, APIs and CI.

## Repository intelligence

Add `property <elementOrRelationshipId> <key> <value>` to model sources or standalone diagrams. Values are JSON-compatible quoted strings, finite numbers or boolean literals. False, zero and empty strings are present values; duplicate keys, unknown targets and nonfinite numbers are errors. Metadata targets canonical elements or relationships, never notes. Views cannot declare properties; they reuse canonical metadata.

Manifest `properties` is an optional key-to-rule object: `{ "owner": { "type": "string", "required": true, "appliesTo": ["applicationComponent"] } }`. Rule types are string/number/boolean; optional enum is typed and nonempty. Without appliesTo a rule covers all concepts. Undeclared keys and out-of-scope types remain allowed.

Dynamic views use `include query "type = applicationComponent and property.critical = true"`. Query fields are id/name/type/layer/kind/property.key; operators =, !=, >, >=, <, <=, contains; and/or and parentheses are supported. Missing fields never match. Text search ignores case; contains is case-sensitive. Queries are parsed safely with limits of 16,384 characters, 256 comparisons and 64 nested parentheses. Rebuild views and indexes after canonical updates.

CLI commands: repository search/query/dependencies/impact. Search accepts kind/text/type/layer filters; query accepts an expression and optional kind. Traversal accepts direction, nonnegative depth and repeated relationship-type filters. Dependencies default to outgoing direction; impact defaults to both. Omitted depth is unbounded; depth 0 selects only the root. APIs exported by archimaid/language are createArchiMateIndex, searchArchiMate, queryArchiMate, traverseArchiMate and impactArchiMate. Impact reports current declared reachability and affected view IDs, not inferred causal business effects. Use explicit depth/type filters to keep analyses focused. See the [reference](../../docs/repository-workflow.md).

## Layout

- Omit `layout` and `direction` to use architecture layout by default, or select it explicitly with `layout architecture`. Occupied rows follow Strategy, Business, Application, Technology (including Physical), and Implementation & Migration. Relationships guide the placement of connected elements within and across layers. Motivation sits at the top, near the chains it connects to.
- Use `layout framework` for the same layer order with fixed Passive Structure, Behavior, and Active Structure columns from left to right and Motivation on the far right. Only occupied rows and columns take up space.
- Architecture and framework layouts preserve nesting. A parent with its own layer determines its container's placement. Groups without their own layer that contain elements from multiple layers are placed separately.
- Use `layout graph` for relationship-driven placement. Graph layout accepts `direction TB`, `BT`, `LR`, or `RL` and defaults to `TB`. A `direction` declaration on its own selects graph layout. An explicit `layout` declaration takes precedence.
- `layout custom` pins elements with a `positions { … }` block at the end of the diagram: `id at x y [size WxH]` in 20-pixel grid units, nested elements relative to their parent, and `source connector target from T to B` or `relationshipId from T to B` to choose relationship sides. Unpositioned elements fall back to architecture layout; top-level elements warn while nested elements do not.
- When reading a diagram, skip the `positions` block; it holds layout only. When adding an element, a position is optional. When removing or renaming an element, also remove or rename its lines in `positions`. Do not add anchors to fix a rendering; leave routing to the engine.

## Element types

Use these keys after `element`. Descriptions and relationship connectors are in the [type reference](../../docs/reference.md).

<!-- element-types:start -->
| Key | Name | Layer |
| --- | --- | --- |
| `stakeholder` | Stakeholder | Motivation |
| `driver` | Driver | Motivation |
| `assessment` | Assessment | Motivation |
| `goal` | Goal | Motivation |
| `outcome` | Outcome | Motivation |
| `principle` | Principle | Motivation |
| `requirement` | Requirement | Motivation |
| `constraint` | Constraint | Motivation |
| `meaning` | Meaning | Motivation |
| `value` | Value | Motivation |
| `resource` | Resource | Strategy |
| `capability` | Capability | Strategy |
| `valueStream` | Value Stream | Strategy |
| `courseOfAction` | Course of Action | Strategy |
| `businessActor` | Business Actor | Business |
| `businessRole` | Business Role | Business |
| `businessCollaboration` | Business Collaboration | Business |
| `businessInterface` | Business Interface | Business |
| `businessProcess` | Business Process | Business |
| `businessFunction` | Business Function | Business |
| `businessInteraction` | Business Interaction | Business |
| `businessEvent` | Business Event | Business |
| `businessService` | Business Service | Business |
| `businessObject` | Business Object | Business |
| `contract` | Contract | Business |
| `representation` | Representation | Business |
| `product` | Product | Business |
| `applicationComponent` | Application Component | Application |
| `applicationCollaboration` | Application Collaboration | Application |
| `applicationInterface` | Application Interface | Application |
| `applicationFunction` | Application Function | Application |
| `applicationInteraction` | Application Interaction | Application |
| `applicationProcess` | Application Process | Application |
| `applicationEvent` | Application Event | Application |
| `applicationService` | Application Service | Application |
| `dataObject` | Data Object | Application |
| `node` | Node | Technology |
| `device` | Device | Technology |
| `systemSoftware` | System Software | Technology |
| `technologyCollaboration` | Technology Collaboration | Technology |
| `technologyInterface` | Technology Interface | Technology |
| `path` | Path | Technology |
| `communicationNetwork` | Communication Network | Technology |
| `technologyFunction` | Technology Function | Technology |
| `technologyProcess` | Technology Process | Technology |
| `technologyInteraction` | Technology Interaction | Technology |
| `technologyEvent` | Technology Event | Technology |
| `technologyService` | Technology Service | Technology |
| `artifact` | Artifact | Technology |
| `equipment` | Equipment | Physical |
| `facility` | Facility | Physical |
| `distributionNetwork` | Distribution Network | Physical |
| `material` | Material | Physical |
| `workPackage` | Work Package | Implementation & Migration |
| `deliverable` | Deliverable | Implementation & Migration |
| `implementationEvent` | Implementation Event | Implementation & Migration |
| `plateau` | Plateau | Implementation & Migration |
| `gap` | Gap | Implementation & Migration |
| `grouping` | Grouping | Composite |
| `location` | Location | Composite |
<!-- element-types:end -->

## Model relationships and annotations

- Use `relationship <type> <id> <source> -> <target>`. The arrow in the source declares model direction. For Access, put the accessor first and choose `access read`, `access write`, `access readWrite`, or `access unspecified` after the target. Use `directed` after the target to draw a directed Association. Add `label "Text"` last.
- Or use the shorthand `<source> <connector> <target>` with an optional `: "Text"` label: `*--` composition, `o--` aggregation, `@==>` assignment, `..|>` realization, `-->` serving, `..` / `<..` / `..>` / `<..>` access (unspecified, read, write, readWrite), `-.->` influence, `---` / `--/` association (undirected, directed), `==>` triggering, `-.=>` flow, `--|>` specialization. The left endpoint is always the model source; `manage <.. order` means manage reads order. Shorthand relationships get generated IDs, so use the long form when a declaration must reference the ID. An ID that starts a statement is never read as the `o--` glyph, so write `o o-- b`, not `o--b`. Do not repeat an identical shorthand line; the validator warns about it.
- Nest elements by declaring them inside a block: `element <type> <id> "Name" {`, child declarations on their own lines, and `}` on its own line. Blocks can be nested and hold elements, descriptions, relationships, notes, `nest` and `click`, but not diagram settings. Nesting needs no relationship. When exactly one relationship between parent and child supports nesting, the enclosure represents it and its line is hidden; otherwise the nesting is visual only. Composition, aggregation, assignment, realization, and access point from parent to child. Specialization points from child to parent.
- `nest <child> in <parent>` is the line form of a block. Add `via <relationship-id>` when several relationships between the pair support nesting. Each child has at most one visual parent, and nesting must be acyclic.
- Use `click <element-id> href "<url>"` to link an element, optionally followed by a quoted tooltip and a target (`_blank`, `_self`, `_parent`, `_top`). URLs must be http, https, mailto or relative. Without a tooltip, hovering shows the element's `description`.
- Use `note <id> "Text"` for a standalone annotation or append `on <element-id>` to attach it above a declared element (below it in `direction BT`). Notes can be either endpoint of any supported relationship type. Keep architectural meaning in the ArchiMate elements and their relationships.
- The renderer uses the default notation for 60 element types and 11 relationship types. The current feature boundary covers direct endpoints, nested elements, and notes. Junctions, relationships used as endpoints, alternate notation, viewpoint tooling, and model exchange remain future work.

## Check and render

From the repository root, use Node.js 22.12 or later. If the checkout needs setup, run `npm ci` and `npm run build`. Validate with `node dist/cli.js validate diagram.mmd` or, with the package installed, `archimaid validate diagram.mmd`. Pass `-` as the input file to validate stdin. The validator prints every problem as `file:line:column: message` and prefixes warnings with `warning:`. It exits with status 1 if there is any error and 0 if there are only warnings. Fix reported errors against the model, then validate again. Programmatic callers can use `parseArchiMate(source)` from `archimaid/language`, or `validateArchiMate(source)` to get every error and warning at once.

Validation covers syntax, declared endpoints, supported element and relationship types, relationship options, and nesting. Verify that ArchiMate 3.2 permits each relationship between its source and target element types. Automatic checks against Appendix B are under development. See the [release status in the README](../../README.md).

For SVG rendering from the checkout, install Playwright Chromium with `npx playwright install chromium` if needed, then run `npm run render -- diagram.mmd diagram.svg`. Inspect layout and labels before sharing the SVG. For browser integration, use the Mermaid peer version in `package.json` and call `await mermaid.registerExternalDiagrams([archimate])` with `archimate` imported from `archimaid` before rendering. Use the exported SVG in Markdown hosts without custom diagram registration.

- [Order management](../../examples/order-management.mmd) models assignment, realization, serving, and read access.
- Cross-layer relationships shows architecture layout and nested claims processing. [Source](../../examples/cross-layer-relationships.mmd) · [SVG](../../examples/cross-layer-relationships.svg)
- [Nested components](../../examples/nested-components.mmd) shows composition, attached and standalone notes, and cross-boundary connections.
- [Notation preview](../../examples/element-preview.svg) shows the supported symbols and line styles.
