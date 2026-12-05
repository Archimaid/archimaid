# Archimaid: Enterprise Architecture as Code

Status: design and implementation roadmap. Phases 01 and 02 define the first major release, Archimaid 1.0. No release tag or publication is authorized by this document.

Saved: 2026-12-05.

## Provenance and decisions

This document preserves the major ideas recovered from [Archimaid Repository Ideation](chatgpt-conversation://6b1466f1-e198-83ed-96fc-eac37967b9cb), incorporates the user's release decision, and adds explicit acceptance criteria and an incremental implementation plan. It is a design synthesis, not a verbatim transcript. The conversation reader supplied the original discussion through section 12 and the roadmap; the original section 13 and the end of the original release checklist were truncated. Unavailable wording is not reconstructed as a quotation.

The existing `docs/proposal-model-and-views.md` is an earlier, untracked proposal and must remain intact. It assigns repository management to Studio. The user's clarification for this work supersedes that ownership boundary: **Archimaid provides the language and underlying model/repository/view capabilities; Studio is an interface that uses them.** Responsibilities are logical modules within the current TypeScript package initially. Separate packages or services require a demonstrated need.

Examples below describe proposed behavior unless explicitly identified as implemented. Beta headers and the existing DSL should be preferred while syntax is being established. The original conversation's unversioned `.archi`/`.view` examples illustrate intent, not an already supported format. The existing model/view proposal supplies useful beta-syntax detail, but its open choices are not silently treated as settled.

## Vision and principles

Evolve from diagrams as code to a Git-native enterprise architecture repository. Architects define the enterprise once and reuse those definitions in many views. Renaming CRM changes its displayed name everywhere; retiring ERP allows the repository to identify dependencies, business processes and views that need review.

1. **Model once, view many.** Each element and relationship has one authoritative semantic definition and a stable identity independent of its label and file location.
2. **Git is the repository.** Plain-text files remain the source of truth; no proprietary database or mandatory server.
3. **Architecture as code.** Models, views and configuration are readable, editable, versionable and reviewable.
4. **Automated validation and governance.** Integrity checks support CI initially; organizational policies and richer PR integration follow later.
5. **Human and AI use the same model.** Structured APIs and diagnostics support architects, developers, editors and agents without a second representation becoming authoritative.

The enterprise model is separate from diagrams, layout and Mermaid. Mermaid remains a rendering target. A view owns selection and presentation, not copies of model elements or relationships.

## Logical architecture

| Module | Responsibility | Delivery |
| --- | --- | --- |
| Archimaid Language | DSL, parser, source locations and diagnostics | Extend during 01; typed properties/query syntax during 02 |
| Archimaid Model | Semantic elements, relationships, identity and properties | Shared semantic graph in 01; typed metadata in 02 |
| Archimaid Repository | Source loading, cross-file resolution and indexes | Local repository assembly in 01; richer indexes in 02 |
| Archimaid Views | View definitions and projections of the shared model | Curated views in 01; dynamic views in 02 |
| Archimaid Renderer | Existing Mermaid/SVG rendering | Reuse existing renderer through resolved diagram models |
| Archimaid CLI | Validation, compilation/builds, queries and automation | Repository validation/builds in 01; queries and analysis in 02 |
| Archimaid Designer | Visual modelling and repository editing | Studio interface; deferred beyond 1.0 |
| Archimaid Portal | Browsing the enterprise architecture | Studio interface; deferred beyond 1.0 |

Keep semantic code browser-independent and filesystem-free. Put local file discovery/loading in a host adapter; the CLI and Studio use the same resolution and view-projection APIs. Preserve source origins for diagnostics and future precise editing. Resolve a view into the existing diagram model before rendering; a Mermaid text block cannot independently read other repository files.

Use an in-memory graph with indexes by ID, relationship endpoint, property and view membership. A future SQLite or graph index is optional and rebuildable from Git. Do not introduce a database as the source of truth.

## Repository organization

An organization creates its own architecture Git repository, separate from the Archimaid software checkout. Organize files by layer, business domain, product or ownership. Prefer groups of related declarations over one file per element. Folder names are conventions rather than mandatory structure.

```text
enterprise-architecture/
  archimaid.json                 # Proposed manifest/root marker
  model/
    strategy/capabilities.mmd
    business/processes.mmd
    application/applications.mmd
    technology/infrastructure.mmd
    relationships/application.mmd
  views/
    strategic/capability-map.mmd
    application/application-landscape.mmd
    solution/order-management.mmd
  viewpoints/                    # Future viewpoint tooling
  policies/                      # Phase 03
  decisions/
  docs/
  .github/CODEOWNERS
  .github/workflows/architecture.yml
```

The original ideation used `archimaid.yaml`, `.archi` model files and `.view` files. The implemented local contract uses a versioned `archimaid.json` and standalone `.mmd`/`.mermaid` sources. Manifest version 1 selects explicit relative files and directories, with model/views folders as defaults; it does not support glob patterns or Markdown model/view extraction. Sources are loaded in deterministic lexical order and overlapping paths are deduplicated. Configuration and filesystem failures are structured diagnostics. See [the repository workflow](repository-workflow.md) for the full schema, Node API and CLI. Cross-repository imports remain deferred.

## Shared semantic model

Model sources declare canonical elements, descriptions, links and relationships. Relationship endpoints may refer forward or into another model file. Resolve all sources together before checking referential integrity; validating each file as a closed world and merging afterward is incorrect.

Illustrative beta model source:

```text
archimate-model-beta
element applicationComponent crm "Customer Relationship Management"
element applicationComponent erp "Enterprise Resource Planning"
description crm "Manages customer information and interactions."
```

Another source can declare `sales` and a third can declare:

```text
archimate-model-beta
relationship serving crm_supports_sales crm -> sales
```

Use one namespace within a repository initially. Duplicate IDs must fail with both declaration locations available. Labels may change and declarations may move without changing explicit IDs. Keep semantic direction independent of SVG marker placement. Prefer explicit relationship IDs whenever references or long-lived identity matter; existing shorthand-generated collision suffixes do not promise stable identity under reordering.

Model documents exclude direction, layout, nesting, positions, notes and diagram metadata. Those belong to views. Existing `archimate-beta` diagrams remain self-contained and keep their current behavior.

## Views

Curated views explicitly select shared IDs and hold titles, accessibility metadata, notes, nesting and layout. Resolving a view yields the current renderer's model shape. Model changes appear consistently in every referencing view; presentation changes do not mutate semantic definitions.

The original ideation explicitly selected relationships. The existing proposal instead includes relationships whose endpoints are selected and offers `exclude relationshipId`. The curated-view increment implements the latter as experimental beta syntax: include elements explicitly, show canonical relationships between selected endpoints automatically, and allow explicit exclusions. Repeated includes are idempotent; repeated or non-visible exclusions are errors. These rules are documented and tested before any syntax freeze. Missing IDs, excluded relationships, endpoint visibility and nesting have source-aware diagnostics.

Dynamic views arrive in phase 02. Examples include all application components in the Customer Management domain, relationships between selected elements, and ERP neighbours to depth two. Curated views preserve an architect's narrative and predictable membership; dynamic views keep landscapes and inventories current. Both coexist. Define traversal direction, depth, relationship filters and deterministic ordering; do not imply that every traversed relationship proves a business impact.

## Properties and repository intelligence

Organizations need owner, lifecycle, criticality, vendor, domain and application identifiers to build application portfolios, technology inventories and lifecycle reports. The original ideation used property blocks; the implemented phase 02 syntax is `property <id> <key> <string|number|boolean>` on canonical elements or relationships. Optional manifest schemas validate type, required keys, typed enums and concept scopes. Properties retain original declaration/key/value spans and survive view projection and compilation.

Schemas define data types, required keys, allowed values and useful constraints. Reject invalid values with source locations. Index elements, relationships, incoming/outgoing dependencies, properties and view membership. Expose search/filtering and query APIs shared by CLI and Studio. Dependency and impact analysis should return paths, affected elements and affected views with explicit scope and limitations. Results are derived from the model's declared relationships.

## Git-native collaboration and governance

The desired workflow is: issue → architecture branch → model/view edits → PR → validation → architect review → merge → generated outputs. Use GitHub's review, protected branches, status checks and `CODEOWNERS` instead of building another approval system. Domain ownership can follow `/model/business/`, `/model/application/`, `/model/technology/` and `/model/strategy/`. Later semantic review tooling can identify cross-domain owners affected even when their files did not change.

Phase 03 adds semantic diffs: added/removed elements and relationships, renamed labels, changed lifecycle/properties, affected views and dependency paths. Before/after diagrams can highlight changes for reviewers who do not read the DSL. An illustrative CRM replacement adds a customer data platform, changes legacy CRM from active to retiring, and reports affected processes, dependencies and views.

Architecture policies can require application owners and lifecycle values, or warn when critical applications lack modelled hosting. Policies need rule IDs, target types/filters, severity and actionable diagnostics. A reusable policy collection could support continuous governance. Policy execution and PR automation are deferred; ordinary repository integrity checks and machine-readable CI diagnostics are phase 01.

Keep three concerns distinct: repository integrity, organizational policy, and full ArchiMate relationship type-pair conformance. The checkout does not currently enforce Appendix B type pairs. The earlier proposal makes that a Studio launch prerequisite, with a pluggable-rule fallback if distributing the lookup needs permission. Track the dependency separately; do not claim structural validation establishes full specification conformance or distribute unapproved reference data.

## Deferred interfaces and enterprise capabilities

**Phase 04 — Portal and Designer.** Extend Studio rather than immediately rebuilding a traditional EA suite. Start with a generated static portal: catalogue browsing, full-text search, element detail pages, relationship navigation, architecture views, impact analysis and governance reports. An element page shows supporting processes, technology dependencies and view membership. Graphical edits should produce validated text changes for human review through Git commits or PRs. `build`/`serve` are illustrative commands until implemented. Access should not require stakeholders to learn Git or the DSL.

**Phase 05 — Architecture states.** Represent baseline, transition and target architectures explicitly, potentially using plateau/scenario membership and validity metadata. Git history answers when and by whom the model changed; architecture states answer when a design is valid and which scenario it represents. Multiple approved states may coexist in one revision. Enable gap analysis, transformation roadmaps and migration planning without using branches as the primary state model.

**Phase 05 — Federation and integration.** Support decentralized ownership across repositories only after local repository semantics are stable. Imports need namespaces, version-pinned revisions, reproducibility, identity resolution and access handling. For example, finance, customer and technology repositories might supply separately versioned packages with qualified references such as `finance.erp`. Model exchange/import/export should reuse semantic identities and properties; avoid premature service or package splits.

**Phase 05 — AI and MCP.** Agents may discover architecture from code/infrastructure, find duplicated capabilities or redundant applications, generate stakeholder views, check implementation alignment, keep documentation current, propose improvements and answer model questions. Candidate tools include `search_elements`, `get_element`, `get_relationships`, `get_dependencies`, `get_affected_views`, `query_model`, `validate_model_change`, `create_view` and `compare_architecture_versions`. Begin with read-only access and validated proposals; humans approve authoritative changes. Text-first models, Git review and an open engine are the central differentiators.

## Release roadmap and acceptance gates

### 00 — Durable design documentation

- [x] Save the recovered ideas, ownership clarification, module responsibilities, release scope and deferred work.
- [x] Distinguish proposals from implemented behavior and record provenance limitations.

### 01 — Shared model foundation — REQUIRED FOR 1.0

Deliver the repository manifest, shared elements and relationships, cross-file resolution, stable identity, reusable curated views, repository validation and backward compatibility.

Acceptance criteria:

- [x] A documented, versioned manifest discovers configured local model/view sources deterministically and reports invalid configuration or unreadable inputs.
- [x] Declarations across at least three domain/layer files form one semantic graph; relationships, descriptions and links resolve regardless of source order.
- [x] Duplicate element/relationship IDs and unresolved references fail validation with original file, line and column; duplicate origins are both available.
- [x] Explicit IDs survive label changes and moves between files. Generated identity limitations are documented and tested.
- [x] Model semantics are separated from presentation; model documents reject view-only statements.
- [x] At least two curated views reuse a canonical element and relationship. Renaming the canonical element updates both; deleting a referenced concept produces actionable diagnostics.
- [x] View selection, relationship inclusion/exclusion, notes, nesting and layout have documented rules and resolve to the existing renderer model without mutating the shared graph.
- [x] CLI repository validation and view compilation/build work in text, JSON and GitHub-friendly CI workflows with reliable exit codes.
- [x] Existing single-file diagrams, public parsing/validation APIs, Mermaid registration and CLI behavior remain compatible.
- [x] New APIs retain original source spans, including BOM, frontmatter, CRLF and host line offsets, for diagnostics and future editing.
- [x] Unit, CLI, package build/type/lint and appropriate browser integration checks pass; examples document repository authoring and validation.

Phase 02 must not begin until every phase 01 acceptance criterion is checked with evidence. A passing first increment is not completion of phase 01.

### 02 — Repository intelligence — REQUIRED FOR 1.0

Deliver typed custom properties, indexing, search/filtering, query-based views, dependency analysis and impact analysis.

Acceptance criteria:

- [x] Element and relationship property schemas validate required keys, allowed values and supported types; duplicates and invalid values have source-aware diagnostics.
- [x] A rebuildable index supports ID, type/layer, label/text, property, endpoint and view-membership lookup without becoming a source of truth.
- [x] Search/filter/query APIs and CLI return documented, deterministic results; malformed queries fail clearly without executing arbitrary code.
- [x] Dynamic views select by type and property and can include relationships between selected endpoints. Model changes update membership on rebuilding.
- [x] Dependency traversal supports explicit direction/depth/type filters and terminates correctly for cycles, self-loops and disconnected graphs.
- [x] Impact results identify relevant paths and affected curated/dynamic views, documenting inferred reachability and modelling limitations.
- [x] Tests cover positive and negative schema/query cases, ordering, cycles and updates; documented representative repository workloads establish performance expectations.
- [x] Phase 01 and legacy compatibility checks continue to pass.

### Archimaid 1.0 — first major release

An architecture team can create a GitHub architecture repository, define concepts once, organize them across domains/files, create curated and dynamic views, maintain typed metadata, search the model, analyze dependencies/impact, and validate changes in CI using stable documented APIs. Phase 01 plus phase 02 is the complete scope; phases 03–05 are not prerequisites.

Before a release proposal: complete both gates, document supported syntax and stability guarantees, known limitations and installation/CI examples; verify distribution artifacts. **Tagging, publishing packages or announcing a release requires explicit user approval at that time.**

### Later phases — explicitly excluded from 1.0

| Phase | Deferred scope |
| --- | --- |
| 03 — Git-native governance | Semantic diffs, architecture policies, PR reports/automation and semantic ownership |
| 04 — Portal and Designer | Stakeholder portal, repository browsing and graphical editing interfaces in Studio |
| 05 — Enterprise capabilities | Federation, architecture states/scenarios, integrations/model exchange, AI/MCP tooling and optional persistent indexes |

## Incremental implementation sequence

1. Establish the baseline and preserve unrelated local changes.
2. Add model-source parsing and a pure shared-model assembly API with file-aware diagnostics. Reuse existing semantic validation; keep the single-diagram API closed-world. Validate forward references, duplicates, unknown targets, model-only restrictions and source spans.
3. Add curated view parsing/projection and validate reusable selections against that shared graph.
4. Add the manifest, deterministic local file adapter and CLI repository validation/compilation; retain independent legacy commands.
5. Exercise a small multi-domain repository through CLI and renderer, finish documentation and check the full phase 01 gate.
6. Only then implement phase 02 in similarly validated increments.

Current implementation evidence and remaining work are tracked in the task's implementation notes. No acceptance criterion is satisfied merely because it appears in this roadmap.

## Implementation status — 2026-12-05

The first phase 01 increment is implemented and validated. It is not completion of phase 01.

| Responsibility | Current code |
| --- | --- |
| Language | Existing lexer/grammar plus `src/archimate/document.ts` parse diagram and model sources while retaining original locations |
| Model | `ArchiMateSemanticModel` in `src/archimate/model.ts` contains canonical elements and relationships without presentation |
| Repository | `src/repository/model.ts` provides pure model assembly; `src/repository/load.ts` and the Node-only `archimaid/repository` entry provide manifest loading and whole-repository validation |
| Views | `src/views/resolve.ts` provides pure `resolveArchiMateView(model, input)` projection of beta view sources into the existing diagram model |
| Renderer and CLI | Existing diagram commands/rendering remain compatible; explicit repository validate/compile commands produce self-contained diagrams through the pure serializer |
| Designer and Portal | Deferred Studio interfaces using the same engine APIs |

Implemented: `archimate-model-beta` sources, cross-file elements/relationships/descriptions/links, duplicate-ID related locations, file-aware diagnostics, original whole-declaration spans, explicit-ID stability across renames/moves and rejection of presentation statements in model sources. Shorthand is accepted with its existing generated-ID limitations. The API takes source text and does not discover or read files.

Validation evidence: baseline 68 tests; after this increment 77 tests and 36 browser tests pass with no skips or failures. Lint, typecheck, package build, browser bundling of the language API, package-content dry run and the three-file example pass. The example contains two elements and one cross-file relationship. The foundation was committed locally as `6557e73` at the user's request. No version bump, push, tag or publication was performed.

### Curated-view increment — 2026-12-05

Implemented `archimate-view-beta` with comma-separated include lists, include-block nesting, automatic visible relationships, explicit exclusions and existing presentation declarations. `resolveArchiMateView` accepts a validated semantic model plus one source, returns the existing renderable model with source maps and file-aware diagnostics, and does not mutate canonical definitions. View notes cannot shadow any canonical identity, even when that entity is omitted or excluded. Include/exclude reference spans retain original offsets; notes, positions and anchors retain their detailed source-map shapes.

Sixteen focused view tests cover shared reuse and renames, deleted references, exclusions, nesting ambiguity/cycles, note identity and anchor rules, positions, diagnostics, source ranges, frozen inputs, browser bundling and the two reusable examples. A Chromium integration test resolves two views and feeds them to the unchanged renderer. Cyclic nesting is rejected before position traversal, including under custom layout.

Validation evidence after the view increment: all 93 unit/language/CLI/layout tests and all 37 browser tests pass with no skips or failures. Lint and typecheck pass. The browser test proves the resolver works in a browser and its returned models render correctly without modifying shared data. Package dry-run verification includes the view module and declarations. The view increment was committed locally as `66c8bf4` at the user's request.

### Repository workflow increment — 2026-12-05

Implemented manifest version 1 in `archimaid.json`, deterministic relative file/directory loading, root-aware source diagnostics, cross-role conflict checks and deduplication through the Node-only `archimaid/repository` API. Models resolve before views; every view must validate before a repository is returned as valid. Browser consumers continue to use `archimaid/language` without filesystem dependencies.

Added explicit commands:

```text
archimaid repository validate [--format text|json|github] <directory|manifest>
archimaid repository compile [--format text|json|github] <directory|manifest> <view-relative-path> <output.mmd|->
```

Compilation serializes a validated resolved view to deterministic self-contained `archimate-beta` text. It preserves all existing semantic/presentation fields and stable explicit relationship IDs. It protects authoritative inputs, checks the entire repository before writing, and uses temporary-sibling replacement for generated output. Source-to-stdout sends all diagnostic reports to stderr. Existing diagram validation/rendering remain unchanged.

The included example now spans business, application and technology sources, has three curated views, and carries its own manifest. [The workflow guide](repository-workflow.md) documents schema/path rules, Node/browser boundaries, CI commands, error behavior, artifact generation and the absence of a published release containing this work.

Validation evidence: all 107 unit/language/CLI/layout tests and all 38 browser tests pass with no skips or failures. Lint, typecheck, package build and package dry-run verification pass. New tests cover invalid/missing manifests and sources, file-role conflicts, path overlap and symlink handling, original diagnostics in all output formats, complete serializer round trips, stdout purity, output/source preservation and deterministic compilation. A browser test compiles a technology view from the actual multi-domain repository example, validates the compiled source through the legacy command and renders its SVG through the unchanged CLI renderer. The package dry run includes the Node entry point, serializer, workflow guide and complete example.

## Phase 01 acceptance gate

**Phase 01 is complete and validated as of 2026-12-05.** Every phase 01 acceptance criterion above has corresponding implementation and test/documentation evidence. This is completion of the shared-model foundation, not a 1.0 release. Version 0.2.2 remains unchanged and this implementation has not been published.

Phase 01 was committed, pushed and merged through [PR #30](https://github.com/Archimaid/archimaid/pull/30) after all GitHub checks passed on Node 22 and 26. The merge commit is `b0eea8b96e773afe7c733ca410d0f7ad8262e765`. Migration guidance was removed at the user's request; repository authoring/API/CI reference material remains.

The foundation, curated views and repository workflow are included in the phase 01 merge. No release tag or package publication occurred. A release still requires explicit approval.


## Phase 02 implementation and acceptance gate — 2026-12-05

**Phase 02 is implemented and validated.** All phase 02 acceptance criteria above are satisfied by the following code, tests and reference documentation. Phase 02 is tracked on `repository-intelligence` for pull-request review, separately from the merged phase 01 PR.

| Capability | Implementation and evidence |
| --- | --- |
| Typed properties | `property` statements preserve string/finite-number/boolean values on elements and relationships. Cross-file/generated relationship targets, duplicate keys, unknown targets, prototype-named keys, false/zero/empty values and exact numeric round trips are tested. Renderer behavior is unchanged. |
| Schemas | `propertySchema.ts` validates optional manifest rules and checks required keys, type, typed enum and appliesTo scopes. Missing values point to canonical declarations; invalid values and duplicates point to their original source tokens, with related origins where applicable. |
| Index and search | `intelligence.ts` builds derived identity/type/layer/typed-property/endpoint/view-membership maps. Search covers names/descriptions, labels and metadata with deterministic results. Browser consumers share these APIs through `archimaid/language`; Node repositories expose the rebuilt `index`. |
| Safe queries and dynamic views | The bounded comparison grammar supports typed fields/operators and and/or/parentheses without evaluating code. `include query "<expression>"` selects canonical elements alongside curated includes. Membership and affected-view indexes rebuild after canonical updates. |
| Dependencies and impact | Deterministic breadth-first traversal supports incoming/outgoing/both direction, depth and relationship-type filters. Results include one shortest declared path per reached element and affected curated/dynamic view IDs. Cycles, self-loops, parallel edges, disconnected graphs and invalid controls are tested. |
| CLI | Explicit repository search/query/dependencies/impact commands share the same engine and return typed deterministic results and clear diagnostics. Existing validate/compile/render commands and single-diagram APIs remain compatible. |

Validation evidence: **144 unit/language/CLI/layout tests and 39 browser tests pass**, with no failures or skips. Lint, compiler typecheck, package build and package dry run pass. Browser coverage includes compiling and rendering a typed-property query view through the existing renderer. The complete examples, property schema and dynamic view ship in the package dry run. The two delegated components and property-pipeline tests were reviewed against their contracts and verified in the integrated suite.

The representative regression workload builds an index for 5,000 elements and 4,999 serving relationships in a branching graph, filters a typed domain query and traverses the full graph within a five-second smoke threshold. The integrated run completed that test in approximately 70 ms. This is a representative regression check, not a guarantee for every topology; complete path output grows with path lengths. Query limits are 16,384 characters, 256 comparisons and 64 nested parentheses. See [the reference](repository-workflow.md) for all syntax, controls and documented limitations.

Impact analysis reports reachability through declared relationships and membership in the current indexed views. It does not infer causal business effects or undisclosed architecture. Rebuild after model/view changes to refresh dynamic membership. Full ArchiMate Appendix B type-pair conformance remains a separate concern.

Phases 01 and 02 now meet the implementation scope proposed for the first major release. Release preparation/version selection and explicit approval are still required before tagging or publishing. Version 0.2.2 remains unchanged; no release was tagged or published. Phases 03–05 remain deferred.
