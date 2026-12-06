---
title: "Validate your architecture in GitHub Actions"
description: "Add a GitHub Actions check that validates your architecture model on every pull request and catches broken references and missing owners."
category: "How-to"
tags:
  - archimaid
  - github-actions
  - validation
draft: false
date: 2026-12-06
cover:
  - type: requirement
    label: "Every app has an owner"
  - type: applicationComponent
    label: "Billing"
  - type: systemSoftware
    label: "GitHub Actions"
---

# Validate your architecture in GitHub Actions

*Add a GitHub Actions check that validates your architecture model on every pull request and catches broken references and missing owners.*

An architecture change can look reasonable in a diagram and still leave the repository inconsistent. An application is removed while a view still references it. A new component arrives without an owner. Two model files accidentally declare the same ID.

These are useful things to catch during a pull request, while the change and its context are still in front of the team.

Archimaid’s repository validator checks the shared model and its views together. Run it in GitHub Actions, and architecture changes can receive the same immediate feedback as source code.

## Start with a repository that validates locally

This example uses Archimaid 0.3.2 and Node.js 22.12 or later. From a repository with an npm package manifest, install the dependencies:

```sh
npm install --save-dev --save-exact archimaid@0.3.2 mermaid@12.3.0
```

Commit both `package.json` and `package-lock.json`. The workflow will use `npm ci` to install the locked dependencies.

Organize your architecture sources like this:

```text
archimaid.json
model/
  applications.mmd
views/
  applications.mmd
```

The root manifest identifies the model and view directories. It can also declare metadata requirements:

```json
{
  "version": 1,
  "model": ["model"],
  "views": ["views"],
  "properties": {
    "owner": {
      "type": "string",
      "required": true,
      "appliesTo": ["applicationComponent"]
    }
  }
}
```

Here, every application component must have an `owner` property.

Create `model/applications.mmd`:

```text
archimate-model-beta
  element applicationComponent crm "Customer Relationship Management"
  property crm owner "Commercial IT"
```

Then create `views/applications.mmd`:

```text
archimate-view-beta
  title: Application landscape
  include crm
```

Run the check locally:

```sh
npx --no-install archimaid repository validate .
```

Archimaid loads the selected model sources together, resolves references and validates every view. You do not need to render an image to run these checks.

## Add the GitHub Actions workflow

Create `.github/workflows/architecture.yml`:

```yaml
name: Architecture

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  validate:
    name: Validate architecture
    runs-on: ubuntu-latest

    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1

      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version: '22'
          cache: npm

      - name: Install dependencies
        run: npm ci

      - name: Validate model and views
        run: npx --no-install archimaid repository validate . --format github
```

The final command uses GitHub’s annotation format. Diagnostics include source locations, so an invalid declaration or reference can be reported against the relevant file.

Validation errors produce a nonzero exit status, which fails the job.

## Prove that the check catches a mistake

A useful check should demonstrate failure as well as success.

First, temporarily remove the ownership declaration:

```text
property crm owner "Commercial IT"
```

Run the validator again. It reports that `owner` is required on `crm`, pointing to the application’s declaration.

Restore the property, then change the view to reference an unknown ID:

```text
archimate-view-beta
  title: Application landscape
  include missing_application
```

Validation now reports an invalid view reference. Restore `include crm` before committing.

These exercises test two different kinds of consistency: a metadata rule declared by your team and a reference that must resolve against the shared model.

The owner rule checks that a string property is present. An empty string still counts as a value, so this rule alone does not establish that ownership is meaningful.

## Make the result part of merge policy

Running a workflow gives reviewers feedback. To require a passing result before merge, configure the validation job as a required status check in the target branch’s protection settings. GitHub documents how [required status checks control merging](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches#require-status-checks-before-merging).

Keep the automated check focused on rules the repository can evaluate reliably: valid syntax, resolvable references, unique identities and declared property requirements.

Reviewers still need to decide whether the architecture reflects reality, whether a proposed dependency makes sense and whether the views explain the change clearly. Archimaid’s structural validation does not establish full ArchiMate relationship type-pair conformance.

The check removes avoidable inconsistencies from that conversation. A reviewer can spend more time assessing the proposed architecture once the repository’s basic integrity has been checked.
