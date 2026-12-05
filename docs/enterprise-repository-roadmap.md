# Archimaid: Enterprise Architecture as Code

Status: phases 01 and 02 are implemented and validated in the source checkout. Together they define the proposed scope of Archimaid 1.0; repository capabilities are included in the 0.3.0 release. Phases 03–05 remain deferred.

## Scope and architectural decisions

Archimaid provides the language and underlying model, repository and view capabilities. Studio is an interface that uses them. These responsibilities are logical modules within the current TypeScript package; separate packages or services require a demonstrated need.

This roadmap records the design, acceptance criteria, implementation evidence and deferred capabilities. The [repository workflow](repository-workflow.md) is the authoring, API and CLI reference. Implemented sources use versioned beta headers; proposed future features are identified explicitly below.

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
| Archimaid Designer | Visual modelling and repository editing | Repository editing interface in Studio; deferred beyond 1.0 |
| Archimaid Portal | Browsing the enterprise architecture | Repository browsing interface in Studio; deferred beyond 1.0 |

Keep semantic code browser-independent and filesystem-free. Put local file discovery/loading in a host adapter; the CLI and Studio use the same resolution and view-projection APIs. Preserve source origins for diagnostics and future precise editing. Resolve a view into the existing diagram model before rendering; a Mermaid text block cannot independently read other repository files.

Use an in-memory graph with indexes by ID, relationship endpoint, property and view membership. A future SQLite or graph index is optional and rebuildable from Git. Do not introduce a database as the source of truth.

## Repository organization

An organization creates its own architecture Git repository, separate from the Archimaid software checkout. Organize files by layer, business domain, product or ownership. Prefer groups of related declarations over one file per element. Folder names are conventions rather than mandatory structure.

```text
enterprise-architecture/
  archimaid.json                 # Versioned manifest/root marker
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

The local repository contract uses a versioned `archimaid.json` and standalone `.mmd`/`.mermaid` sources. Manifest version 1 selects explicit relative files and directories, with model/views folders as defaults; it does not support glob patterns or Markdown model/view extraction. Sources are loaded in deterministic lexical order and overlapping paths are deduplicated. Configuration and filesystem failures are structured diagnostics. See [the repository workflow](repository-workflow.md) for the full schema, Node API and CLI. Cross-repository imports remain deferred.

## Shared semantic model

Model sources declare canonical elements, descriptions, links and relationships. Relationship endpoints may refer forward or into another model file. Resolve all sources together before checking referential integrity; validating each file as a closed world and merging afterward is incorrect.

A canonical model source:

```text
archimate-model-beta
element applicationComponent crm "Customer Relationship Management"
element applicationComponent erp "Enterprise Resource Planning"
description crm "Manages customer information and interactions."
```

A business model source declares the process:

```text
archimate-model-beta
element businessProcess sales "Sales"
```

A relationship source connects those canonical IDs:

```text
archimate-model-beta
relationship serving crm_supports_sales crm -> sales
```

Use one namespace within a repository initially. Duplicate IDs must fail with both declaration locations available. Labels may change and declarations may move without changing explicit IDs. Keep semantic direction independent of SVG marker placement. Prefer explicit relationship IDs whenever references or long-lived identity matter; existing shorthand-generated collision suffixes do not promise stable identity under reordering.

Model documents exclude direction, layout, nesting, positions, notes and diagram metadata. Those belong to views. Existing `archimate-beta` diagrams remain self-contained and keep their current behavior.

## Views

Curated views explicitly select shared IDs and hold titles, accessibility metadata, notes, nesting and layout. Resolving a view yields the current renderer's model shape. Model changes appear consistently in every referencing view; presentation changes do not mutate semantic definitions.

Curated views use experimental beta syntax: include elements explicitly, show canonical relationships between selected endpoints automatically, and use `exclude relationshipId` for explicit exclusions. Repeated includes are idempotent; repeated or non-visible exclusions are errors. These rules are documented and tested before any syntax freeze. Missing IDs, excluded relationships, endpoint visibility and nesting have source-aware diagnostics.

Dynamic views use `include query "<expression>"` to select elements by type, name, layer or typed property, for example all application components in the Customer Management domain. Relationships between selected endpoints are included automatically. Dependency analysis separately finds ERP neighbours to a specified depth; traversal is not a view selector. Curated views preserve an architect's narrative and predictable membership; dynamic views keep landscapes and inventories current. Both coexist. Define traversal direction, depth, relationship filters and deterministic ordering; do not imply that every traversed relationship proves a business impact.

## Properties and repository intelligence

Organizations need owner, lifecycle, criticality, vendor, domain and application identifiers to build application portfolios, technology inventories and lifecycle reports. The implemented property syntax is `property <id> <key> <string|number|boolean>` on canonical elements or relationships. Optional manifest schemas validate type, required keys, typed enums and concept scopes. Properties retain original declaration/key/value spans and survive view projection and compilation.

Schemas define data types, required keys, allowed values and useful constraints. Reject invalid values with source locations. Index elements, relationships, incoming/outgoing dependencies, properties and view membership. Expose search/filtering and query APIs shared by CLI and Studio. Dependency and impact analysis should return paths, affected elements and affected views with explicit scope and limitations. Results are derived from the model's declared relationships.

The 1.0 skill scope separates [archimaid-syntax](../skills/archimaid-syntax/SKILL.md) for language/modelling from [archimaid-repository](../skills/archimaid-repository/SKILL.md) for reuse, lifecycle conventions, integrity and Git workflows. Both ship with 0.3.0; the repository skill explicitly consults syntax before model/view edits. These instructions do not implement deferred governance automation.

## Git-native collaboration and governance

The desired workflow is: issue → architecture branch → model/view edits → PR → validation → architect review → merge → generated outputs. Use GitHub's review, protected branches, status checks and `CODEOWNERS` instead of building another approval system. Domain ownership can follow `/model/business/`, `/model/application/`, `/model/technology/` and `/model/strategy/`. Later semantic review tooling can identify cross-domain owners affected even when their files did not change.

Phase 03 adds semantic diffs: added/removed elements and relationships, renamed labels, changed lifecycle/properties, affected views and dependency paths. Before/after diagrams can highlight changes for reviewers who do not read the DSL. An illustrative CRM replacement adds a customer data platform, changes legacy CRM from active to retiring, and reports affected processes, dependencies and views.

Architecture policies can require application owners and lifecycle values, or warn when critical applications lack modelled hosting. Policies need rule IDs, target types/filters, severity and actionable diagnostics. A reusable policy collection could support continuous governance. Policy execution and PR automation are deferred; ordinary repository integrity checks and machine-readable CI diagnostics are phase 01.

Keep three concerns distinct: repository integrity, organizational policy, and full ArchiMate relationship type-pair conformance. The validator does not currently enforce Appendix B type pairs. Automatic type-pair checks are under development, and their release depends on permission from The Open Group to distribute the relationship lookup. Structural validation does not establish full specification conformance. Track these checks separately from the repository integrity gates.

## Deferred interfaces and enterprise capabilities

**Phase 04 — Portal and Designer.** Extend Studio rather than immediately rebuilding a traditional EA suite. Start with a generated static portal: catalogue browsing, full-text search, element detail pages, relationship navigation, architecture views, impact analysis and governance reports. An element page shows supporting processes, technology dependencies and view membership. Graphical edits should produce validated text changes for human review through Git commits or PRs. `build`/`serve` are illustrative commands until implemented. Access should not require stakeholders to learn Git or the DSL.

**Phase 05 — Architecture states.** Represent baseline, transition and target architectures explicitly, potentially using plateau/scenario membership and validity metadata. Git history answers when and by whom the model changed; architecture states answer when a design is valid and which scenario it represents. Multiple approved states may coexist in one revision. Enable gap analysis, transformation roadmaps and migration planning without using branches as the primary state model.

**Phase 05 — Federation and integration.** Support decentralized ownership across repositories only after local repository semantics are stable. Imports need namespaces, version-pinned revisions, reproducibility, identity resolution and access handling. For example, finance, customer and technology repositories might supply separately versioned packages with qualified references such as `finance.erp`. Model exchange/import/export should reuse semantic identities and properties; avoid premature service or package splits.

**Phase 05 — AI and MCP.** Agents may discover architecture from code/infrastructure, find duplicated capabilities or redundant applications, generate stakeholder views, check implementation alignment, keep documentation current, propose improvements and answer model questions. Candidate tools include `search_elements`, `get_element`, `get_relationships`, `get_dependencies`, `get_affected_views`, `query_model`, `validate_model_change`, `create_view` and `compare_architecture_versions`. Begin with read-only access and validated proposals; humans approve authoritative changes. Text-first models, Git review and an open engine are the central differentiators.

## Release roadmap and acceptance gates

### 00 — Durable design documentation

- [x] Document the vision, module responsibilities, release scope and deferred work.
- [x] Distinguish implemented behavior from future proposals and link to reproducible validation evidence.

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

Phase 01 is the prerequisite for phase 02. Its complete acceptance gate covers model assembly, views, file loading, CLI workflows and compatibility.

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

The definition of done is that an architecture team can:

- Create an enterprise architecture repository in GitHub.
- Define ArchiMate elements and relationships once.
- Organise models across multiple files and domains.
- Create both curated and dynamic architecture views.
- Maintain custom properties and architecture catalogues.
- Search the model and analyse dependencies.
- Validate changes automatically through CI.
- Collaborate using standard Git workflows.
- Continue using existing standalone Archimaid diagrams.

Architecture catalogues are currently query results over typed model properties; a browsing portal is deferred. GitHub hosting and collaboration use normal Git workflows, with no Archimaid server requirement.

Before release, confirm both acceptance gates, document the supported syntax and stability guarantees, select the version and update the changelog, and verify installation, CI examples and distribution artifacts. Completed implementation gates do not constitute a release. Release tags and package publication require explicit maintainer approval.

### Later phases — explicitly excluded from 1.0

| Phase | Deferred scope |
| --- | --- |
| 03 — Git-native governance | Semantic diffs, architecture policies, PR reports/automation and semantic ownership |
| 04 — Portal and Designer | Stakeholder portal, repository browsing and graphical editing interfaces in Studio |
| 05 — Enterprise capabilities | Federation, architecture states/scenarios, integrations/model exchange, AI/MCP tooling and optional persistent indexes |

## Implementation and validation evidence

Phase 01 provides the shared-model foundation; phase 02 adds repository intelligence on that foundation. Version 0.3.0 delivers these capabilities ahead of the first major release. All beta headers remain experimental until the release contract is agreed.

| Capability | Implementation | Validation |
| --- | --- | --- |
| Shared semantic model and source locations | [Document parsing](../src/archimate/document.ts), [semantic types](../src/archimate/model.ts), [model assembly](../src/repository/model.ts) | [Shared-model tests](../test/language.test.mjs) cover cross-file and forward references, duplicate origins, stable explicit IDs, invalid model statements and original source locations. |
| Curated views | [View resolver](../src/views/resolve.ts) projects selected canonical entities into the existing diagram model without mutating them. | [View tests](../test/views.test.mjs) cover reuse, canonical renames/deletions, exclusions, nesting, notes, positions and source spans; [browser tests](../test/browser/views.test.mjs) render resolved views. |
| Repository loading and compilation | [Node loader](../src/repository/load.ts), [serializer](../src/archimate/serialize.ts) and [CLI](../src/cli.ts) provide deterministic manifest loading, whole-repository validation and self-contained view output. | [Repository and CLI tests](../test/repository.test.mjs) cover configuration, output formats, deterministic serialization and input protection; [browser tests](../test/browser/repository.test.mjs) compile and render the example repository. |
| Typed properties and schemas | Model assembly preserves string, finite-number and boolean properties; [schema validation](../src/archimate/propertySchema.ts) checks optional manifest rules. | [Property tests](../test/properties.test.mjs) and [schema tests](../test/property-schema.test.mjs) cover types, required values, typed enums, scopes, duplicate keys and source-aware diagnostics. |
| Indexes, search, queries, dependencies and impact | [Repository intelligence](../src/repository/intelligence.ts) supplies browser-safe derived indexes, bounded queries and deterministic breadth-first traversal. | [Intelligence tests](../test/intelligence.test.mjs) cover safe query parsing, ordering, cycles, self-loops, parallel edges, depth/direction/type controls and representative workloads. |
| Dynamic views and CLI integration | Query includes share the index/query engine with repository search, query, dependencies and impact commands. | [Integration tests](../test/repository-intelligence.test.mjs) cover rebuilt membership after model changes, typed CLI results and invalid queries; [browser tests](../test/browser/repository.test.mjs) compile and render a query view. |
| Standalone compatibility and distribution | Existing parsing, Mermaid registration, validation and rendering remain supported alongside the new entry points. | [Language tests](../test/language.test.mjs), [documentation examples](../test/docs.test.mjs), [bundle tests](../test/bundle.test.mjs) and [browser tests](../test/browser/) cover the existing authoring and rendering paths. |

The [multi-domain example](../examples/shared-model/) contains canonical business, application and technology sources, explicit relationships, typed properties, a schema, three curated views and one dynamic view. The [workflow reference](repository-workflow.md) documents manifest version 1, query syntax, Node/browser boundaries, failure behavior and a GitHub Actions validation example.

Run the checks from the software checkout:

```sh
npm ci
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:browser
npm pack --dry-run
```

Validate and compile an example view after building:

```sh
node dist/cli.js repository validate examples/shared-model --format github
node dist/cli.js repository compile examples/shared-model views/sales-landscape.mmd /tmp/sales.mmd
node dist/cli.js validate /tmp/sales.mmd
node dist/cli.js render /tmp/sales.mmd /tmp/sales.svg
```

## Supported limits and release preparation

- Explicit IDs are stable across renames and file moves; shorthand collision suffixes may change when declarations are reordered.
- Manifest version 1 uses local relative files/directories, with deterministic loading and no glob patterns, cross-repository imports or Markdown model/view extraction.
- Indexes are derived data. Rebuild after model or view changes to refresh query membership and affected-view results.
- Queries do not execute code. Limits are 16,384 characters, 256 comparisons and 64 nested parentheses.
- Dependency and impact analysis follows declared relationships and current view membership. It returns one shortest path per reached element and does not infer causal business effects or undisclosed architecture.
- The representative regression workload indexes 5,000 elements and 4,999 relationships, filters a typed domain query and traverses a branching graph within a five-second smoke threshold. This is a regression check, not a guarantee for every topology; complete path output grows with path lengths.
- Mermaid renders resolved diagrams. Compile repository views to self-contained `archimate-beta` sources or supply resolved models through a host integration.
- Full Appendix B type-pair conformance, junctions, relationship-to-relationship endpoints, alternative figures and model exchange remain outside the implemented repository scope.

Phases 01 and 02 satisfy the implementation scope proposed for 1.0. Syntax/stability decisions, release documentation and artifact verification remain release preparation work. Phases 03–05 remain deferred.
