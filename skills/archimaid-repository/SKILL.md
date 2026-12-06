---
name: archimaid-repository
description: Maintain an Archimaid architecture repository with archimaid.json, canonical model sources and reusable views. Use for finding and reusing concepts, repository structure, lifecycle metadata, change impact, integrity checks and Git collaboration.
---

# Archimaid repository

Manage the canonical architecture across files and views. Before creating or changing model or view content, explicitly read the sibling [archimaid-syntax skill](../archimaid-syntax/SKILL.md) and follow its language, modelling and validation rules. Skill dependencies are not loaded automatically. For a standalone diagram or a syntax explanation, use that skill directly.

This guidance targets Archimaid 0.3.2. Repository features were introduced in 0.3.0. Model and view headers remain experimental during 0.x releases. Read the [repository workflow](../../docs/repository-workflow.md) for the full manifest, API, query and CI reference; the [shared-model example](../../examples/shared-model/archimaid.json) is executable sample input.

## Discover the existing structure

Find `archimaid.json` and read local conventions before choosing paths. Distinguish an architecture repository from the Archimaid engine's source checkout. Keep existing domain boundaries and naming conventions; do not impose a new directory layout on an established model.

Use manifest version 1 in `archimaid.json`: `{ "version": 1, "model": ["model"], "views": ["views"] }`. Model/view arrays accept explicit relative files and directories; these folder names are the defaults, not required structure. No globs, parent paths or absolute paths. Discovery recursively loads `.mmd`/`.mermaid`, sorts deterministically, deduplicates overlaps and rejects conflicting roles. Hidden entries, node_modules and discovered symlinks are skipped; explicit symlinks and paths escaping the root fail. Set `views: []` for a model-only repository.

Use `loadArchiMateRepository` from `archimaid/repository` only in Node. Browser hosts use `archimaid/language`. All views must validate before compilation succeeds. Compile output `-` contains only source on stdout; diagnostics go to stderr in every format. Other output files are written atomically, and compilation refuses to overwrite canonical inputs. `serializeArchiMate` preserves a validated diagram model as standalone source, including its explicit IDs and presentation. See the [workflow](../../docs/repository-workflow.md) for the manifest, APIs and CI.

A simple starting layout is `archimaid.json`, `model/` for canonical sources and `views/` for projections. For a new repository, `archimaid init [directory]` writes this layout with one model folder per layer, an overview view, `AGENTS.md`, a pinned `package.json` and a CI workflow; it never overwrites files and refuses a directory that already has `archimaid.json`. Do not run it in an established repository. Split model files by meaningful domain or ownership when useful. All selected model files resolve together, so cross-domain relationships can reference existing IDs without imports or copied declarations. There is one shared identity namespace for canonical elements and relationships.

## Find and reuse canonical concepts

Search before adding an element. Inspect its ID, type, description, properties and relationships to establish whether it represents the same real concept; a matching name alone does not establish identity. Reuse an existing ID across views. Add a new canonical definition only when it represents a distinct concept; do not copy it into another domain file or view to change its presentation.

With the installed CLI, run these against the manifest root (replace `.` when needed):

```sh
archimaid repository validate .
archimaid repository search . --text CRM --kind element --format json
archimaid repository query . 'type = applicationComponent and property.critical = true' --format json
archimaid repository dependencies . crm --direction outgoing --depth 2 --format json
archimaid repository impact . crm --direction both --depth 2 --format json
```

In the built engine checkout, use `node dist/cli.js` instead of `archimaid`. Use the dependency version and lockfile already selected by the architecture repository. The CLI requires Node.js 22.12 or later; install/build the engine only when working in its software checkout.

CLI commands: repository search/query/dependencies/impact. Search accepts kind/text/type/layer filters; query accepts an expression and optional kind. Traversal accepts direction, nonnegative depth and repeated relationship-type filters. Dependencies default to outgoing direction; impact defaults to both. Omitted depth is unbounded; depth 0 selects only the root. APIs exported by archimaid/language are createArchiMateIndex, searchArchiMate, queryArchiMate, traverseArchiMate and impactArchiMate. Impact reports current declared reachability and affected view IDs, not inferred causal business effects. Use explicit depth/type filters to keep analyses focused. See the [reference](../../docs/repository-workflow.md).

An index is a derived snapshot, not an authoritative database. Rebuild indexes and resolve all views after canonical changes. Traversal finds declared paths only; omitted relationships cannot be inferred. Current impact results cannot predict every view newly selected by a changed property or query, so compare view membership before and after the edit as well as inspecting reported impact.

## Properties and lifecycle conventions

Manifest `properties` is an optional key-to-rule object: `{ "owner": { "type": "string", "required": true, "appliesTo": ["applicationComponent"] } }`. Rule types are string/number/boolean; optional enum is typed and nonempty. Without appliesTo a rule covers all concepts. Undeclared keys and out-of-scope types remain allowed.

Use the syntax skill for property statements and query expressions. Lifecycle is a user-defined property convention, not a built-in state machine. For example, an agreed schema can constrain an application component's lifecycle to `active`, `retiring` or `retired`; use existing vocabulary or agree one for the requested work. A retired concept stays in the model and may remain in views unless their selectors explicitly filter it out. Archimaid does not automatically transition, archive or remove it.

Schemas can enforce scalar types, required keys, typed enums and concept scopes. They do not execute organizational policy, infer ownership, or enforce lifecycle transitions. Describe such policies as human/CI conventions unless separately implemented by the user's tooling.

## Change identity and remove concepts carefully

- Before changing a concept, inspect its declaration, incoming/outgoing relationships, properties and curated/dynamic view membership. Run a focused impact analysis and search all selected source files for its ID, including query strings and explicit relationship references.
- Preserve stable element and explicit relationship IDs for display-name changes and file moves. Generated shorthand relationship IDs depend on endpoints and may gain collision suffixes as sources change; use explicit IDs for relationships referenced by views, nesting or positions.
- For an intentional ID change, update its canonical declaration, relationship endpoints, descriptions, links, properties, view includes/exclusions, nesting, note anchors, positions, relationship anchors and any ID-based queries that refer to it. Inspect the syntax source maps when editing programmatically. There is no automatic rename/refactor command.
- Before deletion, decide whether retirement metadata better expresses the requested change. For an authorized deletion, remove or revise dependent declarations and presentation references, then reload the entire repository. Removing only the element line leaves dangling references; deleting a relationship can also change inferred nesting or visible view edges.
- Keep canonical sources authoritative. Views select elements and automatically include relationships between selected endpoints; exclusions and dynamic queries can change the result. Inspect rebuilt views for unintended changes even when validation succeeds.

## Validate integrity and rebuild outputs

Run `archimaid repository validate <root|manifest>` after edits. It resolves all model files and every selected view together, including property-schema checks. Fix diagnostics at their original source locations; related locations identify duplicate declarations. Errors exit with status 1, invalid usage with 2, and success including warnings with 0. Review warnings instead of treating status 0 as evidence of complete modelling correctness. Structural validation does not establish full ArchiMate Appendix B type-pair conformance; follow the syntax skill's modelling checks.

Compile changed views only after the whole repository validates:

```sh
archimaid repository compile . views/sales.mmd /tmp/sales.mmd
archimaid validate /tmp/sales.mmd
archimaid render /tmp/sales.mmd /tmp/sales.svg
```

Replace the view path with one selected by the manifest, not its display title. The output parent directory must exist. Compiled `.mmd` files and rendered SVGs are derivatives: edit canonical sources and view definitions, then regenerate artifacts according to local conventions. Rendering additionally requires Playwright/Chromium; validation and compilation do not.

## Git collaboration

Inspect the current branch and working tree before changing files. Preserve unrelated work and use the user's requested branch or normal repository branch conventions. Keep related model, view, manifest/schema and generated-artifact changes in one reviewable change. Review diffs for unintended identity churn, duplicate concepts, changed dynamic membership and removed relationships; validate the full repository before committing.

Use the architecture repository's pinned dependency and lockfile in CI. The workflow reference shows `archimaid repository validate . --format github` for annotations; JSON is available for other integrations. Git branches, commits and pull requests are ordinary Git/hosting operations, not Archimaid commands. Commit, push, open/update a PR or merge only within the user's authorization. A PR should explain the architecture intent, affected IDs/views, validation performed and any modelling uncertainty. Resolve conflicts in canonical sources, then rebuild derivatives and validate again.

## Supported boundary

Shared models, curated/dynamic views, typed property schemas, queries and dependency/impact analysis are implemented. Automatic semantic diffs, governance policy execution, PR automation, architecture states, federation and Studio repository interfaces remain deferred. Do not invent `repository rename`, `delete`, `build` or `serve` commands, or describe proposed features as available.
