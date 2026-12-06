---
title: "Model once, view many"
description: "Turn three standalone ArchiMate diagrams into one shared model with curated and dynamic views, so every element is defined once."
category: "Guide"
tags:
  - archimaid
  - shared-model
  - views
draft: false
date: 2026-12-06
cover:
  - type: businessProcess
    label: "Onboard customer"
  - type: applicationComponent
    label: "CRM"
  - type: node
    label: "CRM hosting"
---

# Model once, view many

*Turn three standalone ArchiMate diagrams into one shared model with curated and dynamic views, so every element is defined once.*

A customer-onboarding diagram shows CRM supporting a business process. An application diagram explains how CRM provides customer records. A technology diagram shows which hosting service supports it.

Each diagram answers a useful question. Each also repeats part of the same architecture.

When CRM gets a new name, those repeated definitions become a maintenance task. Someone must find every occurrence, update the labels and check that the relationships still agree.

Archimaid lets the diagrams share their underlying definitions. You declare the architecture in model files, then select the concepts each view needs.

## Find the concepts your diagrams share

Consider a small customer-management architecture:

- CRM performs a customer-data management function.
- That function realizes a customer-record service.
- The service supports customer onboarding.
- An application-hosting service supports CRM.

The same application appears in several conversations, but its identity should remain consistent across them.

Create separate folders for definitions and views:

```text
architecture/
  archimaid.json
  model/
    customer-management.mmd
  views/
    onboarding.mmd
    applications.mmd
    hosting.mmd
```

The root manifest tells Archimaid where to load those sources:

```json
{
  "version": 1,
  "model": ["model"],
  "views": ["views"]
}
```

## Define the architecture once

In `model/customer-management.mmd`, declare the concepts and their relationships:

```text
archimate-model-beta
  element applicationComponent crm "Customer Relationship Management"
  element applicationFunction manage_customer_data "Manage customer data"
  element applicationService customer_records "Customer records"
  element businessProcess onboard_customer "Onboard customer"
  element technologyService app_hosting "Application hosting"

  property crm owner "Commercial IT"

  relationship assignment crm_manages crm -> manage_customer_data
  relationship realization records_realized manage_customer_data -> customer_records
  relationship serving records_support_onboarding customer_records -> onboard_customer
  relationship serving hosting_supports_crm app_hosting -> crm
```

Each element has a stable ID and a display name. Other declarations refer to the ID, so changing the display name does not require changing every reference.

Relationships also have explicit IDs. Those identities can remain stable when their labels or source locations change.

As the model grows, you can split definitions across model files. Archimaid resolves the selected sources together, allowing a relationship in one file to reference an element declared in another.

Choose file boundaries that help people maintain the architecture. A small repository might need only one model file; a larger one might organize definitions by domain.

## Give each view a question

The three views should help readers answer three distinct questions:

1. How does CRM support onboarding?
2. How does the application provide customer records?
3. Which hosting service supports CRM?

Create `views/onboarding.mmd`:

```text
archimate-view-beta
  title: Customer onboarding
  include crm, manage_customer_data
  include customer_records, onboard_customer
```

Create `views/applications.mmd`:

```text
archimate-view-beta
  title: Customer application services
  include crm, manage_customer_data, customer_records
```

Create `views/hosting.mmd`:

```text
archimate-view-beta
  title: CRM hosting
  include app_hosting, crm
```

These files select existing concepts by ID. They do not redeclare the applications or repeat their relationships.

Canonical relationships between selected endpoints are included by default. The hosting view therefore includes the serving relationship from `app_hosting` to `crm`. The onboarding view includes the chain connecting CRM to the onboarding process.

Each view presents a deliberate selection from the same model.

## Validate and compile

With Archimaid installed in the repository, validate the model and all its views:

```sh
npx --no-install archimaid repository validate .
```

Create an output directory, then compile a view:

```sh
mkdir -p output

npx --no-install archimaid repository compile . \
  views/onboarding.mmd output/onboarding.mmd
```

Compilation produces a self-contained `archimate-beta` diagram that can be rendered through Archimaid’s rendering workflow.

Repeat the compilation command for the application and hosting views, using their respective input and output filenames.

Keep making changes in `model/` and `views/`. Generated diagrams are build results; regenerate them after changing their sources.

These examples use Archimaid 0.3.1. The model and view headers remain experimental during Archimaid’s 0.x releases. Pin the package version and commit the lockfile so collaborators use the same implementation.

## Rename CRM once

Suppose the team renames CRM to “Customer Hub.” Change its canonical declaration:

```text
element applicationComponent crm "Customer Hub"
```

Keep the ID `crm`, then validate and rebuild the three views.

Every rebuilt view containing CRM now uses “Customer Hub.” Its ownership property and relationships still refer to the same canonical element. The view selections remain valid because they use its stable ID.

Removing an element deserves more care. Existing relationships and curated views may still reference its ID. Repository validation helps expose those references so the change can be reviewed as a whole.

## Let properties support recurring selections

Explicit includes work well when you want to curate a particular explanation. Some views instead need a selection that follows a recurring rule, such as active applications in a domain.

Archimaid supports query-based includes:

```text
archimate-view-beta
  title: Active customer applications
  include query "type = applicationComponent and property.domain = 'Customer Management' and property.lifecycle = 'active'"
```

For CRM to match, declare the corresponding properties in the model:

```text
property crm domain "Customer Management"
property crm lifecycle "active"
```

Query membership is recalculated when the repository is loaded or the view is resolved. Rebuilding the view incorporates the current selection. Explicit includes can sit alongside the query when readers need additional context.

## Keep the views intentional

A shared model reduces repeated definitions. It still takes judgment to produce a useful diagram.

Review each view against its question. Include enough context to explain the relationships, and check that the selection communicates what its audience needs.

Begin with three diagrams that already overlap. Give their shared concepts stable identities, define their relationships once, and use each view to explain a particular part of the architecture.
