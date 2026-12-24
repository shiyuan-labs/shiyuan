---
title: ADR-0002 双仓库单向同步与扩展边界
doc_type: adr
status: accepted
owner: architecture
last_verified: 2026-12-24
---

# ADR-0002: Repository split and synchronization

## Context

Shiyuan will maintain a public Community repository and a private Pro
repository. Maintaining two complete copies would duplicate bug fixes,
require unsafe merges, and increase the chance of leaking proprietary code or
losing license clarity.

## Decision

### Repository roles

- **`shiyuan-labs/shiyuan`** is the canonical upstream for all Community
  source, documentation, and public releases.
- **`shiyuan-labs/shiyuan-pro`** is a private overlay containing only Pro
  modules, Pro packaging/composition, license handling, private tests, and
  private documentation. It is not a fork of the full application.
- The legacy private repository remains an archive and is not pulled into
  either new repository with its history.

### Dependency direction

- Public core never references Pro code, packages, database objects, or
  license checks.
- Pro depends on an immutable Community release. The initial mechanism may be
  a read-only pinned submodule or release tag; as package boundaries mature,
  immutable containers and package feeds may be used instead.
- A Pro change that needs new core behavior starts with a public issue/RFC.
  The generic contract or extension seam is merged and released in Community
  first. Pro then consumes that release.
- Pro never edits files owned by the upstream checkout, and CI must fail if
  the pinned upstream is dirty.

### Extension seams

The first Pro modules may only require a small set of seams:

- backend module registration and composition root;
- application-service contracts and domain/outbox events;
- independent database schema and migrations;
- frontend/admin route and menu extension slots; and
- a license service implemented only in Pro.

Shared database tables are not an extension contract. Pro uses its own tables
and migrations and accesses core data through public application contracts or
events, not through direct writes to core entities.

### Synchronization and releases

1. Changes and fixes to shared behavior land in Community first, are tested,
   and ship under a semantic tag such as `vX.Y.Z`.
2. Pro has a pinned upstream version. An automated pull request updates the
   pin after a Community release.
3. Pro CI builds against that exact pin and runs contract, integration,
   migration, and end-to-end tests. It may also run a non-blocking nightly
   compatibility build against Community `main`.
4. Pro releases use a distinct tag such as `pro-vX.Y.Z` and record the pinned
   Community version.
5. There is no routine cherry-pick or copy from Pro back into Community.
   Public core fixes are authored and reviewed publicly.
6. Security fixes follow a private advisory process where needed. The core
   fix is released publicly as soon as users can be protected; Pro consumes
   the same fix rather than carrying a private fork indefinitely.

### Licensing and contributions

- Community contributions remain under Apache-2.0 with DCO sign-off. They do
  not automatically flow into the proprietary Pro repository.
- If a contributor wishes to permit use of a contribution in Pro, that
  requires an explicit separate agreement; it is never assumed from a normal
  public pull request.
- Pro license verification lives only in Pro. Core startup, storefront,
  checkout, payment, delivery, refunds, and existing entitlements do not
  depend on the license service.

### Access and secrets

- Public CI has no access to private repositories, registries, or signing
  keys.
- Private CI consumes only intentionally published Community artifacts with
  read-only credentials.
- Release signing and license-issuer keys remain in protected private
  environments or offline storage.

## Consequences

- A Pro-relevant core improvement takes one extra release step (public core
  first, then pin bump). This is accepted in exchange for a single source of
  truth and auditable updates.
- During bootstrap, the public repository will be useful before Pro has a
  buildable product. The private Pro repository remains intentionally minimal
  until the Community core and extension seams exist.
- If automatic synchronization is unavailable, releases are delayed rather
  than reverting to manual code copies.

## Status of implementation

Accepted on 2026-12-24. This document fixes the repository model; tooling for
pin automation, contract packaging, and private releases will be added in
the milestones described in [ROADMAP.md](../../../ROADMAP.md).
