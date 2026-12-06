# Shared architecture repositories

Archimaid separates canonical model definitions from curated and dynamic views. Model and view semantics are browser-independent; the Node-only repository adapter loads local files. Studio can use the same semantics through its interface.

These features are included in Archimaid 0.3.2. Model and view headers remain experimental during 0.x releases. Install Archimaid in your architecture repository and commit its package manifest and lockfile alongside the model:

```sh
npm install --save-dev --save-exact archimaid@0.3.2 mermaid@^12.3.0
npx --no-install archimaid repository validate . --format github
```

During engine development, build the Archimaid software checkout with `npm ci` and `npm run build`, then invoke `node dist/cli.js` from that checkout or use its absolute path from another repository. No server or database is required.

For agent-assisted work, use [archimaid-repository](../skills/archimaid-repository/SKILL.md) for structure, reuse and change workflows, and [archimaid-syntax](../skills/archimaid-syntax/SKILL.md) for model and view edits. The repository skill explicitly builds on the syntax skill.

## Start a repository

```sh
npx archimaid init my-architecture
```

`init` creates the directory when needed and writes a repository that validates as is:

| Path | Contents |
| --- | --- |
| `archimaid.json` | Manifest version 1 selecting `model` and `views` |
| `model/<layer>/<layer>.mmd` | One file for each of `strategy`, `business`, `application`, `technology`, `motivation` and `implementation`, with a small example |
| `views/overview.mmd` | A view of the example elements |
| `README.md` | What the repository is, with an npm version badge for Archimaid |
| `AGENTS.md` | Layout and checks for coding agents, pointing at the skills in `node_modules/archimaid/skills/` |
| `package.json` | Pins the Archimaid version that ran `init`, with a `validate` script |
| `.gitignore` | Ignores `node_modules/` |
| `.github/workflows/architecture.yml` | The workflow from [Continuous integration](#continuous-integration); `--no-ci` leaves it out |

The layer folders and keeping each relationship in the file of its source element are conventions; validation does not check them, and any layout the manifest selects works. Physical elements go in `technology`. `init` refuses a directory that already has `archimaid.json`, never overwrites a file, and lists the files it kept. When a `package.json` already exists it prints the install command instead. It does not run `git init` or `npm install`.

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

The repository adapter is Node-only. Its result has optional `repository`, optional canonical `root`, the sources whose checks ran in `files`, and `diagnostics`. A successful repository includes its canonical root/manifest path, normalized manifest, semantic model/source map, and resolved views keyed by portable repository-relative path. Semantic diagnostic filenames and source spans use those relative paths; the CLI reports them relative to the current working directory, like `archimaid validate`, so GitHub annotations resolve when it runs from the workspace root.

For browser hosts, import `validateArchiMateModel`, `resolveArchiMateView` and `serializeArchiMate` from `archimaid/language` and supply text directly. `serializeArchiMate` expects a validated diagram model, preserves its array order and does not mutate canonical objects. Quoted text, empty descriptions/tooltips, access modes, directed associations, layout defaults and source strings containing literal percent signs round-trip through the parser. The existing Mermaid renderer consumes either a resolved model through a host integration or a compiled standalone diagram; unresolved view text cannot discover its repository inside Mermaid.

## Continuous integration

For an architecture repository with the dependency and lockfile committed, a minimal GitHub Actions workflow is:

```yaml
name: Architecture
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
```

Pin the Archimaid dependency and commit the lockfile for reproducible checks. Add `archimaid repository compile` when CI also needs self-contained diagram artifacts; SVG rendering additionally requires Playwright and Chromium. Model/view changes use normal branches, pull requests and reviews.

## Typed properties and schemas

Elements and relationships can carry string, finite number or boolean values. Properties may be declared before their target or in another model file:

```text
archimate-model-beta
  element applicationComponent crm "CRM"
  property crm owner "Commercial IT"
  property crm annualCost 25000
  property crm critical true
  relationship serving supports crm -> sales
  property supports critical true
```

Property keys are identifiers. Duplicate keys on the same target are errors. Notes are view annotations and cannot own canonical properties. Quoted strings use the existing JSON-compatible text syntax; numbers use JavaScript's finite-number precision. Use strings for identifiers or exact values that must not undergo numeric rounding. False, zero and empty strings are present values, not missing metadata. Properties survive view projection and standalone compilation; the renderer keeps using its existing visual notation.

An optional `properties` object in manifest version 1 defines rules by key:

```json
{
  "version": 1,
  "properties": {
    "owner": { "type": "string", "required": true, "appliesTo": ["applicationComponent"] },
    "lifecycle": { "type": "string", "enum": ["active", "retiring", "retired"], "appliesTo": ["applicationComponent"] },
    "annualCost": { "type": "number", "appliesTo": ["applicationComponent"] },
    "critical": { "type": "boolean" }
  }
}
```

Supported rule fields are `type`, optional `required`, optional nonempty typed `enum`, and optional `appliesTo` containing catalogue element/relationship type names. Without a scope, a rule applies to every element and relationship; an empty scope applies to none. Undeclared keys and concepts outside a rule's scope remain allowed. Invalid schema fields/types/enums/scopes fail manifest validation. Required values are checked at the canonical declaration; invalid values point to the property's value; duplicate keys retain both source locations in repository diagnostics.

Browser hosts can validate unknown configuration with `readPropertySchema` and pass the resulting rules to `validateArchiMateModel(sources, { properties: schema })`. `validatePropertySchema` also checks an existing validated semantic model. The semantic objects expose readonly `properties` only when metadata is declared. Standalone source maps expose an optional nested `properties` map; shared-model source maps expose the map keyed by target ID then property key, with original statement, target, key and value spans.

## Search and dynamic views

```sh
node dist/cli.js repository search examples/shared-model --text CRM --layer application --format json
node dist/cli.js repository query examples/shared-model 'type = applicationComponent and property.critical = true' --format json
node dist/cli.js repository query examples/shared-model 'kind = relationship and property.critical = true' --format json
```

Search supports `--kind element|relationship|all`, `--text`, `--type` and `--layer`. Text search ignores case and searches identity, type, names/descriptions or relationship labels and property values. Filters combine; API callers can also supply exact typed property filters to `searchArchiMate`. Query accepts `--kind` to narrow the concepts searched. Results are ordered by stable ID, contain canonical typed values, and are deterministic for the same model. JSON output wraps data in `results` with `diagnostics` alongside it.

The query language supports fields `id`, `name`, `type`, `layer`, `kind` and `property.<key>`. Operators are `=`, `!=`, `>`, `>=`, `<`, `<=` and `contains`. Use scalar literals, quoted strings with single or double quotes, or unquoted identifiers. Combine comparisons with lowercase `and`/`or` and parentheses; `and` binds more tightly. Equality preserves scalar types, ordered comparisons require numbers, and `contains` requires strings and is case-sensitive. Missing fields never match, including `!=`. No code, functions or regular expressions are executed. Queries are bounded to 16,384 characters, 256 comparisons and 64 nested parentheses. Malformed queries report their position.

A dynamic view uses a quoted query at the top level:

```text
archimate-view-beta
  title: Customer Management applications
  include query "type = applicationComponent and property.domain = 'Customer Management'"
  include sales
  layout auto
```

Queries in views select elements; canonical relationships between the selected endpoints follow the existing inclusion/exclusion rules. Curated includes can coexist with queries and remain idempotent. Query membership is recalculated when the repository is loaded or the view is resolved, so new/updated canonical properties appear on rebuilding. Invalid queries fail repository validation and block compilation. Query source spans are available in `sources.queries`; an element selected by a query points to that query text in the include map. A canonical element literally named `query` still works with `include query` on its own line.

`createArchiMateIndex(model, views)` builds a derived snapshot with identity, type, layer, typed-property, endpoint and view-membership maps. The Node repository exposes this snapshot as `repository.index`. Browser/Node hosts can use `createArchiMateIndex`, `searchArchiMate` and `queryArchiMate` from `archimaid/language`. Rebuild after model/view changes; indexes never replace the source files or become an authoritative database.

## Dependencies and impact

```sh
node dist/cli.js repository dependencies examples/shared-model hosting --direction outgoing --depth 2 --relationship-type serving --format json
node dist/cli.js repository impact examples/shared-model crm --direction both --depth 2 --format json
```

`dependencies` defaults to outgoing traversal; `impact` defaults to both directions. Omit depth to follow all reachable concepts, or use a nonnegative `--depth` (`0` selects only the root). Repeat `--relationship-type` to restrict the relationship types traversed. Unknown roots, invalid controls and unknown relationship types fail clearly. Cycles, parallel edges, self-loops and disconnected models are handled deterministically.

The shared APIs are `traverseArchiMate(index, rootId, options)` and `impactArchiMate(index, rootId, options)`. Results contain `elementIds`, `relationshipIds` and one deterministic shortest path per reached element in `paths`. Paths list walk order; incoming traversal can walk opposite the declared relationship direction, whose canonical endpoints remain unchanged. Impact results add sorted `viewIds` for curated or dynamic views containing reached elements or relationships.

These are paths through declared model relationships, not proof of causal business impact or full ArchiMate inference. Omitted relationships cannot be discovered by traversal. A changed property may alter dynamic membership after rebuilding; impact reports describe the current indexed snapshot rather than predicting every hypothetical future query result.

The test workload contains 5,000 application elements and 4,999 serving relationships in a branching graph, with typed metadata. Building the index, filtering a domain query and traversing the complete graph must finish within a generous five-second smoke threshold. This establishes a representative regression check, not a capacity guarantee for every topology. Returning complete paths can require more output for long chains; use depth/type filters for focused analyses.

## Scope

This completes the phase 01 foundation: shared sources, curated views, local repository loading, validation and compilation. Phase 02 adds typed custom properties, derived indexes, search/queries, dynamic views and dependency/impact analysis as described above. Governance automation, semantic diffs, Studio interfaces, federation and architecture states remain later phases. Structural validation does not claim full ArchiMate Appendix B relationship type-pair conformance.
