---
title: "Give your coding agent architecture context"
description: "Install the Archimaid repository skill, then let a coding agent answer architecture questions and propose changes that cite elements and files."
category: "How-to"
tags:
  - archimaid
  - ai
  - agents
  - repository
draft: false
date: 2026-12-06
cover:
  - type: businessProcess
    label: "Onboard customer"
  - type: applicationComponent
    label: "Billing"
  - type: requirement
    label: "Cite elements and files"
---

# Give your coding agent architecture context

*Install the Archimaid repository skill, then let a coding agent answer architecture questions and propose changes that cite elements and files.*

A coding assistant can read your functions and tests. It cannot see which business process an application supports, who owns it, or which diagrams show it. An Archimaid repository keeps that knowledge in plain text, and the `archimaid-repository` skill teaches an assistant how to use it.

This guide walks through one session: asking a question the model can answer, asking for a change, and reviewing what comes back. Every command and output below comes from a real run of Archimaid 0.3.1. The assistant's own wording will differ from session to session.

You need Node.js 22.12 or later, an architecture repository with an `archimaid.json`, and Archimaid 0.3.0 or later installed in that repository.

## The repository the assistant works from

The example repository has a manifest, two model files and two views. The manifest's property schema requires every application component to have an owner, and limits lifecycle to three values.

```json title="archimaid.json"
{
  "version": 1,
  "model": ["model"],
  "views": ["views"],
  "properties": {
    "owner": { "type": "string", "required": true, "appliesTo": ["applicationComponent"] },
    "lifecycle": { "type": "string", "enum": ["active", "retiring", "retired"], "appliesTo": ["applicationComponent"] }
  }
}
```

The application model defines each application once, with its properties:

```archimaid title="model/application.mmd"
archimate-model-beta
  element applicationComponent crm "CRM"
  property crm owner "Commercial IT"
  property crm lifecycle "active"
  property crm domain "Customer Management"
  element applicationComponent portal "Customer portal"
  property portal owner "Digital channels"
  property portal lifecycle "active"
  property portal domain "Customer Management"
  crm -.=> portal
```

The full file also declares `relationship serving supports crm -> onboard`, which links the CRM to the onboarding process in `model/business.mmd`. One view lists everything in the Customer Management domain through a query. The other is a curated view of customer onboarding.

## 1. Give the assistant the skills

In Claude Code, install the Archimaid plugin. It contains both skills and two commands:

```text
/plugin marketplace add Archimaid/claude-plugin
/plugin install archimaid@archimaid
```

Other agents read the same skills from the npm package. Copy `archimaid-syntax/` and `archimaid-repository/` from `node_modules/archimaid/skills/` into the agent's skills directory, such as `.cursor/skills/`, and keep them side by side. The repository skill tells the agent to read the syntax skill before it edits a model or view.

## 2. Ask a question the model can answer

Start with a question rather than a change:

> Which applications support customer onboarding, and who owns them?

The skill tells the assistant to search before it reasons, so it looks up the process and follows the relationships that point at it:

```sh title="terminal"
npx archimaid repository search . --text onboard --kind element --format json
npx archimaid repository dependencies . onboard --direction incoming --depth 1 --format json
```

The second command returns the declared paths into `onboard`. Trimmed to the part that matters:

```json title="dependencies output, trimmed"
{
  "elementId": "crm",
  "elementIds": ["onboard", "crm"],
  "relationshipIds": ["supports"]
}
```

A good answer names the CRM, gives its owner from the property in `model/application.mmd`, and cites the `supports` relationship as its evidence. Because every claim points at an ID and a file, you can check it in seconds.

## 3. Ask for a change

Now ask for something that changes the model:

> Add the new Billing application. It invoices customers during onboarding and reads customer records from the CRM.

The skill gives the assistant three rules for this. Reuse existing IDs instead of declaring a second CRM. Give relationships explicit IDs, so views can refer to them safely. And run validation before proposing anything.

In this run, the first draft forgot the owner. Validation caught it:

```text title="terminal"
$ npx archimaid repository validate .
model/application.mmd:12:32: Property "owner" is required on "billing".
```

The command exits with status 1, so the assistant fixes the file and validates again until it passes. The change it proposes:

```diff title="model/application.mmd"
   crm -.=> portal
+  element applicationComponent billing "Billing"
+  property billing owner "Finance IT"
+  property billing lifecycle "active"
+  property billing domain "Customer Management"
+  relationship serving invoices billing -> onboard
+  relationship flow customerRecords crm -> billing
```

It reused `crm` and `onboard` rather than inventing new elements. The owner, Finance IT, is something the assistant could not know. Treat a value like that as a question to confirm, not a fact.

## 4. Check what the change touches

Validation proves the model is consistent. It does not tell you who will notice the change. Impact analysis does:

```sh title="terminal"
npx archimaid repository impact . billing --direction both --depth 1 --format json
```

```json title="impact output, trimmed"
"viewIds": [
  "views/customer-apps.mmd",
  "views/onboarding.mmd"
]
```

Both views are affected. The onboarding view shows the process that Billing now serves. The Customer Management view gains Billing automatically, because its query selects every application in that domain. The skill asks the assistant to compare view membership before and after a change for exactly this reason: a property can move an element into a view that no relationship points to.

## 5. Review it like any other change

The assistant opens a pull request, if you allow it to. The skill asks for a description that states the intent, the IDs and views affected, the validation that ran, and anything it was unsure about. Here that is the owner value.

From there, it is an ordinary review. CI runs `archimaid repository validate . --format github` and annotates the exact line if something breaks. CODEOWNERS can request the architects who own the domain. They judge whether Billing should depend on the CRM at all, and that judgement stays with them.

## What the assistant cannot know

The model is only as good as what has been recorded. Dependency and impact analysis follow declared relationships, so a dependency nobody wrote down will not appear in any answer. Treat the results as evidence to investigate, not proof of every consequence.

The skills also stop at what Archimaid supports today. Read-only MCP tools, semantic diffs and policy checks are on the [roadmap](https://github.com/Archimaid/archimaid/blob/main/docs/enterprise-repository-roadmap.md), not in the package. Until then, plain files, the CLI and its JSON output are enough for any agent that can read files and run commands.
