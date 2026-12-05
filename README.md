# Archimaid

**Mermaid diagrams for ArchiMate® 3.2.** Enterprise architecture diagrams as code.

[![npm version](https://img.shields.io/npm/v/archimaid)](https://www.npmjs.com/package/archimaid)
[![MIT license](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Node.js 22.12 or later](https://img.shields.io/badge/Node.js-%E2%89%A522.12-339933)](https://nodejs.org/)
[![Mermaid 12.3+ within 12.x](https://img.shields.io/badge/Mermaid-12.3%2B%20within%2012.x-ff3670)](https://github.com/mermaid-js/mermaid/releases/tag/mermaid%4012.3.0)
[![ArchiMate 3.2](https://img.shields.io/badge/ArchiMate-3.2-6d44ae)](https://publications.opengroup.org/standards/archimate/c226)

Archimaid lets you write ArchiMate® 3.2 diagrams in plain text, validate their structure in CI, and render them as SVG. This independent Mermaid plugin includes 60 element types, 11 relationship types, nesting, notes, and element links. The `archimate-beta` syntax is experimental. Version 0.3.0 adds shared enterprise models, curated and dynamic views, typed properties, and repository queries. All three source headers remain experimental during the 0.x releases.

**Try it without installing anything in [Archimaid Designer](https://try.archimaid.org)**, a drag-and-drop editor in the browser that writes the text for you.

**Automatic relationship checks against ArchiMate 3.2 Appendix B are under development.** Their release depends on permission from The Open Group to distribute the relationship lookup.

![Application components and services supporting an order fulfilment process](examples/order-management.svg)

[Quick start](#quick-start) · [Examples](#examples) · [Host integration](#host-integration) · [Language API](#language-api) · [Shared models](#shared-models-experimental) · [Repository workflow](#local-architecture-repositories) · [Repository intelligence](#repository-intelligence) · [Coverage](#coverage) · [Development](#development) · [Support](#support) · [Sources](#sources)

## Quick start

Use Node.js 22.12 or later and Mermaid 12.3 or a later 12.x release.

```sh
npm install archimaid mermaid
npx archimaid validate docs/
```

`archimaid validate` accepts files, directories and `-` for standard input. It checks `.mmd` files and the `archimate-beta` diagrams in fenced `mermaid` code blocks of Markdown files, and reports Markdown line numbers. In a directory it skips Mermaid files of other diagram types. It prints every problem as `file:line:column: message`, suggests the closest valid keyword for a misspelt type, and prefixes warnings, such as a repeated shorthand relationship, with `warning:`. It exits with status 1 if there is any error, and with status 0 if there are only warnings. Use `--format json` for machine-readable output, or `--format github` for annotations in a GitHub Actions log.

To render a standalone SVG, install Playwright and its Chromium browser.

```sh
npm install --save-dev playwright
npx playwright install chromium
npx archimaid render diagram.mmd diagram.svg
```

`archimaid render` accepts `--theme default|base|dark|forest|neutral` and `--background theme|transparent`. Run `npx archimaid --help` for all options.

## Examples

A diagram starts with `archimate-beta`. Give each element a stable ID, then connect elements by their IDs.

```text
archimate-beta
  direction LR
  accTitle: Order fulfilment responsibilities
  accDescr: A fulfilment clerk is assigned to the fulfil order process.

  element businessRole clerk "Fulfilment clerk"
  element businessProcess fulfil "Fulfil order"
  clerk @==> fulfil
```

Add element details with `description elementId "Text"`.

### Relationships

Write `source <connector> target` to declare a relationship. Add `: "Text"` for a visible label. The left endpoint is always the model source, so `manage <.. order` means *manage reads order*. The connector mirrors the rendered markers.

| Relationship | Connector | Long form equivalent |
| --- | --- | --- |
| Composition | `a *-- b` | `relationship composition id a -> b` |
| Aggregation | `a o-- b` | `relationship aggregation id a -> b` |
| Assignment | `a @==> b` | `relationship assignment id a -> b` |
| Realization | `a ..\|> b` | `relationship realization id a -> b` |
| Serving | `a --> b` | `relationship serving id a -> b` |
| Access | `a .. b` | `relationship access id a -> b` |
| Access, read | `a <.. b` | `... a -> b access read` |
| Access, write | `a ..> b` | `... a -> b access write` |
| Access, read/write | `a <..> b` | `... a -> b access readWrite` |
| Influence | `a -.-> b` | `relationship influence id a -> b` |
| Association | `a --- b` | `relationship association id a -> b` |
| Association, directed | `a --/ b` | `... a -> b directed` |
| Triggering | `a ==> b` | `relationship triggering id a -> b` |
| Flow | `a -.=> b` | `relationship flow id a -> b` |
| Specialization | `a --\|> b` | `relationship specialization id a -> b` |

`..` is a dotted line and `-.` a dashed one. `>` is an open arrowhead, `=>` a filled one, `|>` a hollow triangle, and `/` the single barb of a directed Association. Shorthand relationships receive generated IDs of the form `source__type__target`. Use the long form, `relationship <type> <id> <source> -> <target>`, when you want to choose the ID, for example to name the relationship in `nest child in parent via id`. In the long form, a visible label is written as `label "Text"` after the endpoints and options.

| Example | What it shows | Files |
| --- | --- | --- |
| Order fulfilment | A Business Role assigned to a Business Process | [Source](examples/order-fulfilment.mmd) |
| Order management | Assignment, Realization, Serving, and read Access | [Source](examples/order-management.mmd) · [SVG](examples/order-management.svg) |
| Cross-layer relationships | Architecture layout with Business, Application, and Technology rows and nested claims processing | [Source](examples/cross-layer-relationships.mmd) · [SVG](examples/cross-layer-relationships.svg) |
| Nested components | Composition shown as containment, edges crossing the boundary, and notes | [Source](examples/nested-components.mmd) · [SVG](examples/nested-components.svg) |
| Custom layout | Pinned positions, a nested element and a relationship anchored to chosen sides | [Source](examples/custom-layout.mmd) · [SVG](examples/custom-layout.svg) |
| Notation sheet | The element catalogue and examples of every relationship, including Access and Association variants | [SVG](examples/element-preview.svg) |

### Choose a layout

Architecture layout is the default when you omit both `layout` and `direction`. Use `layout architecture` to select it explicitly. It orders occupied layers from top to bottom as Strategy, Business, Application, Technology (including Physical), and Implementation & Migration. Relationships guide the placement of connected elements within and across layers. Motivation sits at the top, near the chains it connects to.

Use `layout framework` to arrange the same layers in fixed aspect columns. Passive Structure, Behavior, and Active Structure run from left to right, with Motivation on the far right. Only occupied rows and columns take up space.

In architecture and framework layout, relationships of the same type that leave or arrive at the same element share one anchor and run as one line until they branch to their other ends. Access relationships bundle only with the same access mode, and directed Associations only with directed ones. A bundle splits by direction: elements directly above or below get a straight line from that side, and the rest share a trunk from the left or right side. Each relationship type gets its own anchor, and anchors are ordered so that trunks nest without crossing. Branch points are plain line joins, not ArchiMate junctions. Self-relationships and relationships of notes are never bundled.

Architecture and framework layouts preserve nesting. A parent with its own layer determines the placement of its container. Groups without their own layer that contain elements from multiple layers are placed separately.

Use `layout graph` for a relationship-driven layout. Graph layout accepts `direction TB`, `BT`, `LR`, or `RL`, and defaults to `TB`. A `direction` declaration on its own selects graph layout. An explicit `layout` declaration takes precedence.

### Pin elements with custom layout

Use `layout custom` to place elements yourself, for example to follow your own modelling conventions. Describe the layout in one `positions` block, conventionally at the end of the diagram, so readers and AI agents can skip it. Archimaid still routes every relationship.

```text
archimate-beta
  layout custom

  element businessRole clerk "Fulfilment clerk"
  element businessProcess fulfil "Fulfil order"
  element applicationService orders "Order service"
  element applicationComponent oms "Order management" {
    element applicationComponent billing "Billing"
  }
  clerk @==> fulfil
  orders --> fulfil
  oms ..|> orders

  positions {
    clerk at 0 0
    fulfil at 10 0 size 9x3
    orders at 10 8
    oms at 8 14
    billing at 1 0
    orders --> fulfil from T to B
  }
```

- `id at x y` pins an element or a standalone note. Coordinates are whole grid units of 20 pixels from the top-left corner of the diagram to the top-left corner of the element. A nested element is positioned relative to the content area of its parent, so moving a parent moves its children.
- `size 9x3` sets a minimum width and height in grid units. Without it, an element gets its measured size rounded up to whole grid units; the smallest element is `7x3`. Elements never clip their names, and a parent always grows to enclose its children.
- `source connector target from T to B`, or `relationshipId from T to B`, chooses the side where a relationship leaves its source and enters its target: `T`, `R`, `B` or `L`. Either side may be left out. An anchored relationship is not bundled with others.
- Elements without a position are placed by architecture layout, below the positioned elements or inside their positioned parent, and the validator warns about each one. Without a `positions` block, custom layout places the whole diagram like architecture layout.
- A position or anchor that refers to an undeclared ID is ignored with a warning, so deleting an element never breaks the diagram. Keep elements that are not nested at least 2 grid units apart; the validator warns when they are closer.
- Other layouts ignore the `positions` block but still check it, so switching between `layout custom` and an automatic layout is a one-line change. Positions are an Archimaid extension and not part of Mermaid.

### Nest elements and add notes

Declare elements inside an element's block to draw them inside it. Blocks can be nested.

```text
archimate-beta
  element applicationComponent suite "Order management suite" {
    element applicationComponent billing "Billing"
    element applicationComponent orders "Orders"
  }
  suite *-- billing

  note review "Confirm retry behaviour" on suite
```

Nesting does not need a relationship. When exactly one relationship between parent and child supports nesting, as `suite *-- billing` does here, the enclosure represents that relationship and its line is not drawn. Without such a relationship, as for `orders`, the nesting only groups the child visually. With several, name the intended one: declare the child outside the block and write `nest child in parent via relationshipId`. `nest child in parent` without `via` works like a block.

Nesting supports Composition, Aggregation, Assignment, Realization, and Access from parent to child. For Specialization, the child specializes its parent. Each child has one visual parent, and nesting must not form a cycle. The renderer still draws the line of a nesting relationship that carries a label or an explicit read/write mode. A block holds elements, descriptions, relationships, notes, `nest` and `click` declarations; diagram settings such as `direction` stay at the top level. [ArchiMate 3.2 specification, §§3.8, 5.1, 5.2.2, and 5.4.1](https://publications.opengroup.org/standards/archimate/c226)

Use `note id "Text"` for a standalone note or `note id "Text" on elementId` to attach it to an element's top edge (its bottom edge in `direction BT`, so relationships leaving upward stay clear of it). Notes are diagram annotations and can be endpoints of the supported relationship types. Use `\n` for a line break.

### Links and tooltips

Hovering an element shows its type and name, followed by its `description`. Use `click` to link an element to a page, with an optional tooltip that replaces the description and an optional target.

```text
archimate-beta
  element applicationComponent billing "Billing"
  description billing "Handles invoicing."
  click billing href "https://wiki.example.com/billing" "Open the billing runbook" _blank
```

The link accepts `http`, `https` and `mailto` URLs, and relative URLs. The target is one of `_blank`, `_self`, `_parent` or `_top`. Mermaid removes the target unless `securityLevel` is `'loose'`, so with the default `'strict'` level the link opens in the same tab. Links only work where the SVG is shown inline or opened directly; GitHub Markdown and `<img>` tags do not follow them.

## Host integration

Add a `<div id="diagram"></div>` to your page and run this module through your JavaScript bundler.

```js
import mermaid from 'mermaid';
import { archimate } from 'archimaid';

mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
await mermaid.registerExternalDiagrams([archimate]);

const source = `archimate-beta
  direction LR
  element businessRole clerk "Fulfilment clerk"
  element businessProcess fulfil "Fulfil order"
  relationship assignment clerk_to_fulfil clerk -> fulfil`;

const { svg } = await mermaid.render('order-fulfilment', source);
document.querySelector('#diagram').innerHTML = svg;
```

Without a bundler, load Mermaid's and this package's prebuilt ES modules, for example from a CDN.

```html
<pre class="mermaid">
archimate-beta
  element businessRole clerk "Fulfilment clerk"
  element businessProcess fulfil "Fulfil order"
  clerk @==> fulfil
</pre>
<script type="module">
  import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@12/dist/mermaid.esm.min.mjs';
  import { archimate } from 'https://cdn.jsdelivr.net/npm/archimaid@0/dist/bundle/archimaid.esm.min.mjs';

  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
  await mermaid.registerExternalDiagrams([archimate]);
  await mermaid.run();
</script>
```

The bundle is also exported as `archimaid/bundle`. It includes the parser and renderer, and loads ELK from a separate file only when a `layout graph` diagram is rendered.

Live rendering requires a host that registers the external diagram. For GitHub Markdown, commit the `.mmd` source alongside its exported SVG and link to the SVG with `![Diagram title](order-fulfilment.svg)`. This keeps the model reviewable in Git and the image visible to readers. [Mermaid external diagram API](https://mermaid.js.org/config/setup/mermaid/interfaces/Mermaid.html#registerexternaldiagrams)

The standalone validator skips a leading YAML frontmatter block that starts and ends with a `---` line, and it reports line numbers for the whole file. It does not read the frontmatter's content, so use the DSL's `title:`, `accTitle:`, and `accDescr:` declarations for metadata the validator should check. Use `accDescr { … }` for a description that spans several lines, and do not combine it with `accDescr:`. A `%%` that follows a space ends a `title:`, `accTitle:` or `accDescr:` value as a comment. To keep it, or to use escapes such as `\u0025`, write the whole value as one double-quoted string, for example `title: "Load %% budget"`. To show a Mermaid directive as literal text in a quoted label, escape its percent signs as `\u0025`.

### Theme, palette, and viewport

The ArchiMate palette controls element colours and is selected independently of the Mermaid theme. Modern is the default and currently available palette. Classic and New are planned as separate palettes.

Light and dark diagrams share the same element fills. Dark mode draws relationship lines and markers in white. Set `theme: 'dark'` when initializing Mermaid, or set `config.theme` in Mermaid YAML frontmatter for an individual diagram.

```text
---
config:
  theme: dark
---
archimate-beta
  element applicationComponent billing "Billing"
```

With `theme: 'base'`, the diagram reads `background`, `lineColor`, `textColor`, `fontFamily` and `fontSize` from `themeVariables`, so its canvas, font and font size follow Mermaid's base theme instead of the ArchiMate presets. The background may be any CSS colour, including named colours and colours with an alpha channel. Dark mode follows `themeVariables.darkMode`, or the brightness of `background` when `darkMode` is not set. A transparent, partly transparent or unrecognised background keeps the ArchiMate light or dark preset for both the canvas and the lines and text. Line and text colours that would be unreadable on the background are replaced by the preset colours. `fontFamily` accepts family names made of letters, digits, spaces, hyphens and underscores, separated by commas and optionally quoted. `fontSize` is limited to 8–32 pixels. Other themes use the ArchiMate light or dark presets.

The `archimate` export uses the Modern palette and 24 pixels of outer diagram padding. It fits narrow containers up to the SVG's natural width. To set palette and viewport options, register an instance from `createArchiMatePlugin`.

```js
import mermaid from 'mermaid';
import { createArchiMatePlugin } from 'archimaid';

mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'dark' });
await mermaid.registerExternalDiagrams([
  createArchiMatePlugin({ palette: 'modern', diagramPadding: 32, useMaxWidth: true }),
]);
```

`diagramPadding` accepts any finite, nonnegative number. `useMaxWidth` defaults to `true`. Set it to `false` to render the SVG at its natural size.

`maxRowWidth` sets the widest row, in pixels, that architecture layout places before wrapping a row onto a second line in the same layer. It accepts any number greater than 0 and defaults to 1200. Set it to `Infinity` to turn wrapping off.

`background` is `'theme'` (default), which paints the diagram canvas in the theme background, or `'transparent'`, which omits the canvas so the host page shows through. Relationship labels and hollow markers keep the theme background in both cases.

Element names wrap at about 200 pixels and relationship labels at about 180 pixels. ELK, which lays out `layout graph` diagrams, loads on demand the first time one is rendered.

## Language API

Use the language entry point to validate or inspect a diagram in Node.js without a browser.

```js
import { readFile } from 'node:fs/promises';
import { parseArchiMate } from 'archimaid/language';

const source = await readFile('diagram.mmd', 'utf8');
const model = parseArchiMate(source);
console.log(model.elements);
```

Validation errors throw `ArchiMateError` with a code, line, and column. `parseArchiMate` stops at the first error.

For editors and linters, `validateArchiMate(source, options)` returns `{ model, sources, diagnostics }`. It reports every semantic error, and warnings such as `DUPLICATE_RELATIONSHIP`, each with `code`, `severity`, `message`, `line`, `column`, `endLine` and `endColumn`. Lines and columns are 1-based and `endColumn` is exclusive. `model` and `sources` are present only when there are no errors.

`sources` tells an editor where each part of the model is written, so it can change the text without searching it. Its `elements`, `relationships`, `notes`, `positions` and `anchors` maps are keyed by ID; shorthand relationships use their generated IDs, positions their element or note ID, and anchors their relationship ID. Each entry has a `statement` span and spans for its parts, such as an element's `name` or a relationship's `source`, `target` and `label`. A span has the same line and column fields plus `offset` and `endOffset`, 0-based and exclusive, so `source.slice(span.offset, span.endOffset)` is its text, even after a byte order mark or frontmatter.

```js
const { sources } = validateArchiMate(source);
const name = sources.elements.get('crm').name;
const renamed = source.slice(0, name.offset) + '"Customer data platform"' + source.slice(name.endOffset);
```

`gridUnit` (20 pixels) and `layoutPadding` (24 pixels) describe the grid that custom layout positions refer to. A nested element's grid starts `layoutPadding` inside its container's left edge and below its header; each rendered element's SVG group carries that header height in `data-archimate-header-height`.

Standalone `sources.properties`, when present, maps target ID to property key and then to `statement`, `target`, `key` and `value` spans.

The same entry point exports `elementTypes`, `relationshipTypes` and `relationshipNames` for tooling that needs the catalogue. [Type reference](docs/reference.md)

### Shared models (experimental)

`validateArchiMateModel(inputs)` from `archimaid/language` assembles canonical model sources without loading files. These repository APIs are included in version 0.3.0. Each input supplies `{ file, source, lineOffset? }`. Sources start with `archimate-model-beta` and together form one namespace. They allow elements, descriptions, links, typed properties and both relationship notations. Endpoints, descriptions and links may reference declarations in another source, in either order. Presentation, notes, nesting and element blocks are rejected with `INVALID_MODEL_STATEMENT`.

```js
import { validateArchiMateModel } from 'archimaid/language';

const result = validateArchiMateModel([
  {
    file: 'application.mmd',
    source: 'archimate-model-beta\nelement applicationComponent crm "CRM"',
  },
  {
    file: 'business.mmd',
    source: 'archimate-model-beta\nelement businessProcess sales "Sales"',
  },
  {
    file: 'relationships.mmd',
    source: 'archimate-model-beta\nrelationship serving supports_sales crm -> sales',
  },
]);
console.log(result.model?.elements);
console.log(result.diagnostics);
```

The result has `{ model, sources, diagnostics }`. `model` is an `ArchiMateSemanticModel`: elements and relationships without diagram settings. It and `sources` are omitted on errors. Each diagnostic adds `file` to the usual range fields; duplicate IDs and repeated shorthand relationships also have `related` spans pointing to the first declaration. Diagnostics and model arrays retain input order, with diagnostics sorted by position within each input. A malformed source suppresses graph resolution to avoid misleading missing-reference errors; each malformed input still reports its own primary error. An empty input list yields an empty model.

`sources.elements`, `.relationships`, `.descriptions` and `.links` map IDs to whole declaration spans, each with `file`, line/column ranges and original UTF-16 offsets. Descriptions and links can originate in different files from their element. `sources.properties` maps each concept ID to a map of property keys and their declaration, key and value spans. `lineOffset` affects reported lines, not offsets into the supplied text. BOM, frontmatter and CRLF remain accounted for.

Use explicit relationship IDs for durable repository references. Shorthand IDs preserve existing collision-suffix behavior and can change when declarations are reordered. Existing `archimate-beta` diagrams, `parseArchiMate`, `validateArchiMate`, Mermaid rendering and CLI commands retain their single-diagram behavior. The repository CLI loads these model sources through a versioned manifest; typed properties, queries and impact analysis are available through the repository intelligence APIs and commands below. See the [enterprise repository roadmap](https://github.com/Archimaid/archimaid/blob/main/docs/enterprise-repository-roadmap.md) for the proposed 1.0 scope and deferred work.

### Curated views (experimental)

`resolveArchiMateView(model, input)` projects an already validated `ArchiMateSemanticModel` into a diagram without changing the canonical data. Obtain that semantic model from `validateArchiMateModel`. The input supplies `{ file, source, lineOffset? }`, with an `archimate-view-beta` header:

```text
archimate-view-beta
  title: Sales application landscape
  include crm, sales
  note review "Confirm customer ownership." on crm
  layout architecture
```

```js
import { resolveArchiMateView, validateArchiMateModel } from 'archimaid/language';

const shared = validateArchiMateModel(modelSources);
if (shared.model) {
  const view = resolveArchiMateView(shared.model, {
    file: 'views/sales.mmd',
    source: 'archimate-view-beta\ninclude crm, sales',
  });
  console.log(view.model, view.diagnostics);
}
```

`include a, b` selects canonical elements. Repeated includes are idempotent and preserve first-inclusion order. All canonical relationships whose endpoints are selected appear in model order. `exclude relationshipId` hides a visible relationship; unknown, non-visible or repeated exclusions are errors. These are the current experimental beta selection rules. Query selectors use `include query "<expression>"` as described below.

Use `include parent { … }` to nest selected children, with one parent ID before the brace:

```text
archimate-view-beta
  include suite {
    include crm, erp
  }
```

Include blocks accept child includes, notes and `nest` declarations. They use the existing nesting rules: one unambiguous supporting relationship gives the enclosure semantic meaning; without one it groups visually. Use top-level `include suite, crm` plus `nest crm in suite via contains_crm` to choose among several relationships. Excluded relationships cannot supply nesting meaning. Cycles, self-nesting and multiple parents are errors.

Views allow existing titles, accessibility metadata, direction, layout, notes, `nest` and `positions`. Notes may refer only to selected elements, and their IDs cannot shadow any canonical element or relationship, even if omitted or excluded. Declare elements, relationships, descriptions and links in model sources; they produce `INVALID_VIEW_STATEMENT` in a view. Invalid selection references produce `INVALID_VIEW_REFERENCE`. Existing position warnings retain their behavior and point to view statements; unknown position targets are warnings rather than selection errors.

The result has `{ model, sources, diagnostics }`. `model` is the existing renderable `ArchiMateModel`, with a new container and arrays that share readonly canonical entities. It and `sources` are omitted on errors. Diagnostics include the view's `file` and original ranges. `sources.includes` and `.excludes` map IDs to their first reference spans with `file` and UTF-16 offsets; `.notes`, `.positions`, `.anchors` and optional `.positionsBlock` retain their existing detailed source-map shapes. `.queries` records dynamic selector spans. Offsets refer to the supplied source, including BOM, frontmatter and CRLF; `lineOffset` affects reported lines only.

See the three curated views and one dynamic view under `examples/shared-model/views/`. Repository discovery and CLI compilation are available through the repository commands below. Mermaid still does not directly load unresolved view sources. The resolver is browser-independent; Studio and other hosts can use the same API. A Mermaid host still requires a self-contained diagram or an integration that passes the resolved model to the renderer.

### Local architecture repositories

A versioned `archimaid.json` selects canonical model files and curated or dynamic views. The Node-only adapter is exported as `loadArchiMateRepository` from `archimaid/repository`; browser hosts keep using the text-based APIs from `archimaid/language`. `serializeArchiMate` turns a validated diagram model into deterministic self-contained source.

```sh
node dist/cli.js repository validate examples/shared-model --format github
node dist/cli.js repository compile examples/shared-model views/sales-landscape.mmd /tmp/sales.mmd
node dist/cli.js render /tmp/sales.mmd /tmp/sales.svg
```

The examples above run from a built source checkout. With Archimaid 0.3.0 installed, use `npx archimaid repository ...` against your architecture repository. Repository validation and compilation support text, JSON and GitHub output and preserve original source locations. Compilation checks the whole repository, protects canonical inputs and replaces generated output only after successful writing. See the [repository workflow](docs/repository-workflow.md) for manifest version 1, the API, failure behavior and CI commands. Existing `validate` and `render` commands keep their single-diagram behavior.

### Repository intelligence

Canonical elements and relationships accept typed metadata with `property <id> <key> <string|number|boolean>`. An optional manifest `properties` schema checks types, required keys, typed enums and concept scopes, with diagnostics at the original declarations/values. Metadata remains separate from view presentation.

Properties also work in standalone diagrams:

```text
archimate-beta
  element applicationComponent crm "CRM"
  property crm owner "Commercial IT"
  property crm annualCost 25000
  property crm critical true
```

The language entry exports `readPropertySchema` and `validatePropertySchema` for schemas, plus `createArchiMateIndex`, `searchArchiMate`, `queryArchiMate`, `traverseArchiMate`, `impactArchiMate` and `ArchiMateQueryError` for browser-safe intelligence. Related semantic, source, schema and result types are exported alongside these functions. Invalid model/view statements and selections report `INVALID_MODEL_STATEMENT`, `INVALID_VIEW_STATEMENT` or `INVALID_VIEW_REFERENCE`; property validation reports `INVALID_PROPERTY`, `DUPLICATE_PROPERTY`, `MISSING_PROPERTY` or `INVALID_PROPERTY_SCHEMA`; malformed queries report `INVALID_QUERY`.

```sh
node dist/cli.js repository search examples/shared-model --text CRM --format json
node dist/cli.js repository query examples/shared-model 'type = applicationComponent and property.critical = true' --format json
node dist/cli.js repository dependencies examples/shared-model hosting --direction outgoing --depth 2 --format json
node dist/cli.js repository impact examples/shared-model crm --depth 2 --format json
```

Dynamic views combine `include query "type = applicationComponent and property.critical = true"` with curated includes and the existing relationship selection rules. The same browser-safe index/query/traversal APIs serve CLI and Studio hosts. Dependency and impact results report declared paths with explicit direction/depth/type controls; impact results also identify affected views. See the [repository reference](docs/repository-workflow.md) for schema rules, the safe query grammar, API details, limitations and the representative 5,000-element test workload. These capabilities are included in version 0.3.0.

## Coverage

The renderer supports the default figures for all 60 concrete elements and all 11 relationship types in the bundled catalogue. The [type reference](docs/reference.md) lists every element and relationship key with its name, layer and shorthand connector. Access accepts `access read`, `access write`, `access readWrite`, or `access unspecified`. Use `directed` for a directed Association. [Notation preview](examples/element-preview.svg)

The validator checks syntax, declared endpoints, supported element and relationship types, relationship options, and nesting. Check the specification to verify which element types a relationship can connect. [ArchiMate 3.2 specification, Appendix B](https://publications.opengroup.org/standards/archimate/c226)

Junctions, relationship-to-relationship endpoints, alternative element figures, viewpoint tooling, and model exchange are outside the current scope.

## Development

```sh
npm ci
npm run lint
npm test
npx playwright install chromium
npm run test:browser
npm pack --dry-run
```

To try an unpublished version in another project, build an archive with `npm pack` in the checkout. In the consuming project, install that archive using the filename printed by `npm pack`; replace `/path/to/package.tgz` below with its actual path.

```sh
npm install mermaid /path/to/package.tgz
```

Use `npm run typecheck` to check TypeScript without emitting files and `npm run render:preview` to regenerate the notation sheet. After changing the catalogue, run `npm run reference` to regenerate the type reference; a test fails while it is stale. The browser tests exercise the plugin through a real Mermaid host.

See [CONTRIBUTING.md](CONTRIBUTING.md) for checks, conventions and how to add an element type. Report security issues as described in [SECURITY.md](SECURITY.md). [Foundation](FOUNDATION.md) describes the design.

### Agent skills

Two complementary skills are included in the repository and npm package. The former `skills/archimaid/SKILL.md` entry is replaced by the two paths below. Keep both skill directories beside one another, and preserve the package's `docs/` and `examples/` paths for their relative reference links.

| Skill | Use it for |
| --- | --- |
| [archimaid-syntax](skills/archimaid-syntax/SKILL.md) | Language, ArchiMate modelling, validation, layout and standalone diagrams; shared model and view syntax |
| [archimaid-repository](skills/archimaid-repository/SKILL.md) | Repository structure, canonical reuse, lifecycle metadata, integrity, impact analysis and Git workflows |

The syntax skill works independently of repository structure and Git. The repository skill explicitly instructs agents to read the syntax skill before model or view changes; dependencies are not loaded automatically. Both skills support the implemented 0.3.0 features and belong to the planned 1.0 scope. Lifecycle conventions use typed properties; governance automation remains deferred.

## Support

Archimaid is free and built in the maintainer's own time. If it saves you time, [star the repository](https://github.com/Archimaid/archimaid) so other architects can find it, or [sponsor the project on GitHub](https://github.com/sponsors/Archimaid). One-time sponsorships are welcome.

## Sources

- The Open Group's ArchiMate 3.2 specification defines the element and relationship types. [Specification C226](https://publications.opengroup.org/standards/archimate/c226)
- The Open Group's reference cards illustrate element figures and relationship notation. [Reference cards N221](https://www.opengroup.org/sites/default/files/docs/downloads/n221p.pdf)
- Mermaid provides the external diagram API, and ELK provides the graph layout. [Mermaid diagram guide](https://mermaid.js.org/community/new-diagram.html) · [ELK](https://eclipse.dev/elk/)

The plugin code is licensed under the [MIT License](LICENSE). Bundled dependencies retain their own licences; see [third-party notices](THIRD_PARTY_NOTICES.md) for licence texts, attribution and source locations. The maintainer uses the ArchiMate® 3.2 Specification under an [ArchiMate Specification Non-Commercial License](https://www.opengroup.org/archimate-licensed-downloads) from The Open Group. That licence covers the maintainer only and does not extend to users or contributors. Archimaid is an independent project and is not affiliated with or endorsed by The Open Group. ArchiMate is a registered trademark of The Open Group in the United States and other countries.
