---
title: "Architecture that can keep up"
description: "How Archimaid connects enterprise architecture, software delivery and AI, with one shared model that lives in Git and is checked in CI."
category: "Perspective"
tags:
  - archimaid
  - enterprise-architecture
  - software-delivery
  - ai
draft: false
date: 2026-12-06
cover:
  - type: businessProcess
    label: "Customer onboarding"
  - type: applicationComponent
    label: "CRM"
  - type: goal
    label: "Shared context for AI"
---

# Architecture that can keep up

*How Archimaid connects enterprise architecture, software delivery and AI, with one shared model that lives in Git and is checked in CI.*

AI adoption makes an old enterprise architecture problem harder to ignore: organisations need a reliable account of how their business, applications, data and technology fit together.

An AI assistant working on a codebase can inspect functions, interfaces and tests. Understanding the enterprise requires additional context: which business capability an application supports, who owns it, which processes depend on it, and whether it is intended to remain in service.

Enterprise architecture can provide that context. Its usefulness depends on how easily people and machines can access, maintain and challenge it as the organisation changes.

Archimaid’s opportunity is to make that knowledge part of everyday delivery: a shared architecture model expressed in plain text, managed through Git, validated through CI/CD, and accessible to both humans and AI.

> Diagrams become one way of presenting that model. The architectural knowledge underneath them becomes the lasting asset.

## From diagrams to a shared enterprise model

Consider a customer management application that appears in an application landscape, an onboarding process view and a technology dependency diagram.

When each diagram contains its own representation of the application, every change creates coordination work. A rename, ownership change or retirement decision must be reflected wherever that application appears.

Archimaid’s repository model gives the application a canonical definition and a stable identity. Views reference that definition and select the context relevant to their audience. Presentation remains separate from the underlying elements and relationships.

```archimaid title="model/application.mmd"
archimate-model-beta
  element applicationComponent crm "CRM"
  property crm owner "Commercial IT"
  property crm lifecycle "active"
  property crm domain "Customer Management"
```

This allows an organisation to maintain one model while producing multiple perspectives. Curated views explain a particular architectural story. Dynamic views select elements through queries, such as active applications within a business domain.

Typed properties add information such as ownership, lifecycle, criticality and domain. Search and dependency analysis make that information useful beyond the diagram itself.

Together, these capabilities move architecture towards a repository that can be inspected, queried and maintained systematically.

## Git changes how architecture participates in delivery

Putting an architecture export into Git provides version history. A repository designed around readable text can support a much deeper workflow.

A team can propose a model change on a branch, explain its purpose in a pull request, run validation, request review and merge an accepted revision. Existing repository controls can assign reviewers and protect authoritative branches.

Archimaid supplies the language, model and validation capabilities that make those changes meaningful. Git and the surrounding delivery platform supply collaboration and change control.

Architecture can therefore follow the same delivery rhythm as the systems it describes.

A project introducing a new application service can update the relevant architecture alongside its implementation work. Reviewers can examine the proposed relationships and ownership while those decisions are still being made. Generated views can then reflect the accepted model.

The architecture repository may remain separate from application repositories. What matters is an explicit connection between the changes, their reviews and their delivery.

This also gives architecture maintenance a clearer place in the process. Updating the model becomes part of completing a change, with responsibility assigned to the people closest to it.

## CI/CD makes architectural knowledge testable

Archimaid already supports repository validation, machine-readable diagnostics and GitHub annotations. Its checks can identify issues such as duplicate identities, unresolved references, invalid properties and broken view selections.

An organisation can, for example, require application components to carry an owner and a lifecycle value through a property schema. A change that omits that information can fail validation before it reaches the accepted model.

These checks establish useful minimum standards for the repository. Architectural judgement still belongs to the people reviewing the change: a structurally valid relationship can describe a poor design, and a complete ownership field can contain outdated information.

> **Automation and judgement**
> Automation handles repeatable integrity checks. Architects and domain experts still assess meaning, tradeoffs and organisational consequences. The value comes from combining the two.

Richer policy execution, semantic change reports and dedicated pull request automation remain further steps in Archimaid’s roadmap. The existing foundation already allows architecture validation to participate in a delivery pipeline.

## AI needs enterprise context it can inspect

Plain text makes architecture accessible to AI tooling. Explicit identities, typed properties and defined relationships make that access more useful.

An assistant could use the model to find the owner of an application, identify its declared dependencies or assemble context for a proposed change. Its answer could point to specific elements, relationships and source files, making the reasoning easier for a human to check.

The same foundation can support AI contributions. An assistant can propose a text change, run the available validation commands and present the result for review.

This is a practical route towards AI participation in architecture maintenance. Dedicated agent integrations and MCP tooling can extend it, while the repository remains usable through ordinary files, APIs and command-line tools.

The quality of that participation will depend on the quality of the model. A relationship graph cannot reveal dependencies nobody has recorded. Archimaid’s impact analysis follows declared relationships and identifies affected views; those paths provide evidence for investigation, rather than proof of every business consequence.

Keeping that distinction visible is essential to producing useful AI assistance.

## Architecture also helps organisations adopt AI

There is a second connection: enterprise architecture can help organisations understand where AI belongs.

Suppose a company wants to introduce an AI assistant into customer onboarding. The implementation team needs to understand the process being changed, the applications involved, the information being accessed, the accountable owners and the services that depend on the outcome.

A maintained architecture model can connect those concerns. It can help teams find existing capabilities, identify integration points and involve the right stakeholders before decisions become expensive to reverse.

This aligns with the emphasis in NIST’s AI Risk Management Framework on understanding deployment context, maintaining inventories and documenting responsibilities. Its supporting playbook also recommends documenting upstream data and AI dependencies. Architecture can contribute part of that evidence.

Archimaid can provide a connected account of the enterprise around an AI system. Organisations will still need evaluations, operational monitoring, access controls and other evidence appropriate to the system.

Its contribution is to make the surrounding context easier to maintain and examine.

## Making enterprise architecture easier to adopt

This approach could also lower the effort required to participate in enterprise architecture.

Developers can use familiar editors and review workflows. Domain teams can maintain the parts of the model they understand. Architects can concentrate on consistency across domains, strategic direction and the consequences of proposed changes.

Business stakeholders still need accessible views and interfaces. A text-based source of truth can support those interfaces without requiring every contributor to work directly in Git. Archimaid’s planned repository browsing and editing interfaces matter because participation must extend beyond software teams.

The central adoption question becomes whether architecture helps people make a decision during their work. A model that supplies relevant context during design and review has a stronger reason to stay current.

## How necessary is this?

Organisations can run AI pilots without a Git-native architecture repository. Git is also one possible foundation among several.

The stronger argument concerns sustained AI adoption across interconnected business systems. As more teams and agents propose changes, organisations need current, attributable and machine-accessible knowledge of the environment those changes will affect.

Archimaid offers a concrete way to build that foundation using tools and practices already familiar to software delivery teams.

Its disruptive potential lies in bringing enterprise architecture into the continuous development lifecycle: architecture that changes through reviewed contributions, produces useful outputs automatically and supplies shared context wherever decisions are made.

That is a compelling role for enterprise architecture in an organisation where both people and AI increasingly participate in change.

## References

1. National Institute of Standards and Technology, [Artificial Intelligence Risk Management Framework (AI RMF 1.0)](https://www.nist.gov/publications/artificial-intelligence-risk-management-framework-ai-rmf-10)
2. National Institute of Standards and Technology, [AI RMF Playbook: Map](https://airc.nist.gov/airmf-resources/playbook/map/)
3. Archimaid docs, [Repository workflow](https://github.com/Archimaid/archimaid/blob/main/docs/repository-workflow.md)
4. Archimaid docs, [Enterprise repository roadmap](https://github.com/Archimaid/archimaid/blob/main/docs/enterprise-repository-roadmap.md)
