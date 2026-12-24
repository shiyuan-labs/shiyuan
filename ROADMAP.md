# Shiyuan roadmap

This roadmap records outcomes, constraints, and exit criteria. It is not a
progress log, a dated release promise, or a substitute for issues and pull
requests. Work is tracked in GitHub Milestones and Issues; history remains in
Git.

## Product guardrails

1. The Community Edition must be able to run a real single-store digital
   resource business without artificial feature gates.
2. Security fixes, data portability, backup/restore, and basic reliability are
   never reserved for a paid edition.
3. Existing Community capabilities are not later taken back into Pro. A Pro
   capability may move to Community, never the reverse.
4. Pro is an additive, proprietary layer. It is not a hidden flag inside the
   Community codebase.
5. Public claims must match observed evidence. Pre-release software is labelled
   as such.

## M0 — Governance bootstrap

**State:** complete.

**Deliverables**

- Apache-2.0 license, NOTICE, and brand policy.
- Edition boundary and repository-synchronization decisions recorded as ADRs.
- README, roadmap, contribution, support, security, conduct, and governance
  documents.
- Issue and pull-request templates suitable for a public repository.

**Exit criteria**

- The governance baseline was published before any source import and clearly
  stated that no runnable release existed at bootstrap.
- No legacy internal documentation, secrets, or private source is included.
- The initial commit is signed off and pushed to `main`.

## M1 — Community source boundary

**Goal:** prepare a clean, self-contained Community source snapshot from the
private baseline.

**State:** current milestone. The reviewed snapshot is on the import pull
request; CI observation and the remaining exit checks still apply.

**Work**

1. Build a capability-based ownership map for backend endpoints, services,
   entities and migrations, admin pages, user-facing modules, permissions,
   configuration, tests, and documentation.
2. Keep the single-store commerce and retention core in Community:
   resources and bundles, orders, Yipay integration, refunds, recharge and
   wallet, delivery/entitlements, membership, coupons, check-in and levels,
   group-buy, basic articles/notices/Q&A/reviews, administration, and audit.
3. Extract the Pro growth-operations vertical:
   AI content factory and content calendar; traffic, GeoIP, prerender and
   search-push analysis; repurchase analytics; growth experiments, UTM,
   alliance and ad-management capabilities.
4. Split mixed files or services by capability. Do not copy Pro code into the
   public repository and hide it behind a flag.
5. Give Community a clean initial database migration baseline. Pro entities,
   tables, permissions, configuration, and UI must not remain as dead code in
   the public tree.
6. Apply the Shiyuan technical identity consistently: namespaces, solutions,
   project names, package names, container names, and documented environment
   keys. This is a separate mechanical change with tests, not mixed with
   feature work.
7. Run secret scanning, dependency-license checks, and asset-rights checks.
   Do not copy the legacy internal documentation tree. Publish a small,
   operator-focused documentation set instead.
8. Import the reviewed snapshot as a new initial history. Do not push the
   legacy private history.

**Exit criteria**

- Public Community build contains no Pro implementation, tables, routes, or
  feature flags.
- Backend tests pass in the authoritative Linux CI environment; frontend and
  admin tests, lint, and production builds pass.
- Fresh PostgreSQL and supported local-database startup paths both work.
- License and provenance review is complete; no secret or unlicensed asset is
  present.

## M2 — Public quality baseline

**Goal:** make the public repository safe to try and reasonable to contribute
to.

**Work**

- Required pull-request checks for backend tests and package audit, frontend
  test/lint/build, and admin test/build.
- Resolve the known Windows-environment test failures rather than deleting
  valid assertions.
- Keep E2E runnable in CI or an explicitly documented scheduled lane; record
  the first full run before the first release.
- Enable dependency updates, secret scanning, private vulnerability
  reporting, branch protection, and the minimal issue label set.
- Public CI must never have read access to the private Pro repository.

**Exit criteria**

- A new pull request cannot merge to `main` while required checks fail.
- The test matrix and commands are documented without volatile pass counts.
- No public workflow references a private registry, secret, or repository.

## M3 — First Community release

**Goal:** publish a credible pre-release that a new operator can evaluate
without guessing.

**Deliverables**

- A clean-checkout, one-command demo path with reset, seed data, documented
  demo accounts, and an explicitly local-only mock payment flow.
- Safety controls that prevent demo accounts, revealed verification codes,
  static second factors, or mock payment from being enabled in production.
- Bilingual Chinese/English README entry points, installation, configuration,
  upgrade, backup/restore, troubleshooting, and FAQ documentation.
- Screenshots and a short demo recording generated from the sanitized demo
  dataset, not from a private production site.
- First tagged pre-release such as `v0.1.0-preview.1`; `v0.1.0` is published
  only after the exit criteria below are met.

**Exit criteria**

- On a supported clean host, a new user can reach a completed test order in
  ten minutes by following the quick start.
- Documented production configuration remains separate from demo defaults.
- Backup and restore have been exercised on the release artifacts.
- No unsupported claim of production readiness, scale, or security
  certification is made.

## M4 — Pro overlay pilot

**State:** not started. This work begins only after Community `v0.1.0` is
stable and has real external use.

**Goal:** prove that an additive proprietary edition can be built and updated
without forking or duplicating the Community core.

**Work**

- Create the private overlay with growth-operations modules only, pinned to an
  immutable Community release.
- Implement only the extension seams required by those modules: module
  composition, application contracts/events, independent migrations, and
  frontend/admin route and menu slots.
- Add an offline, signed license check only in Pro. Core checkout, payment,
  order, delivery, and existing user data must not depend on the license
  service.
- Add contract and integration tests that assemble the supported
  Community/Pro version pairs.
- Pilot with design partners before opening a general commercial offering.

**Entry gate**

- At least three independently verifiable external production sites use the
  Community release, with no open blocking deployment or payment defect.
- The Pro overlay builds from a pinned Community release without modifying
  files owned by the public repository.

**Exit criteria**

- One flagship paid capability set is usable end to end, documented, and
  licensed.
- Updating the pinned Community release is an automated, reviewed pull
  request, not a manual merge of core code.
- A failed or expired license never corrupts data or blocks Community
  storefront operation.

## M5 — Sustainable community and ecosystem

**Goal:** reduce single-maintainer risk and grow an ecosystem without diluting
the core product.

**Work**

- Stable monthly minor releases and out-of-band security patches.
- Clear issue triage, first-response targets, review expectations, and a
  published compatibility policy.
- Invite maintainers based on sustained contribution, judgment, and adherence
  to the edition promises.
- Add migration/import tools for established digital-goods stores, beginning
  with data exports that can be legally and reliably supported.
- Add extension examples only after real integrators need them.
- Consider a second Pro capability set or managed service only after retention
  and customer evidence justify it.

**Indicators to review**

- time from reading the README to completing a first order in the demo;
- issues caused by deployment/setup friction;
- active external production sites;
- external contributors and reviewers;
- open security or data-integrity defects; and
- Pro renewals and support load, not stars alone.

Star counts are observations, not an objective by themselves.

## Release and compatibility policy

- Community releases use semantic versions and annotated tags:
  `vMAJOR.MINOR.PATCH`.
- Pre-releases use `-preview.N` or `-rc.N`.
- Pro releases use `pro-vMAJOR.MINOR.PATCH` and record the exact Community
  version they pin.
- No release alters a published tag or moves a production deployment to an
  unreviewed branch.
- Extension contracts follow semantic versioning once a public extension API
  is announced. Breaking changes require a major release and a documented
  migration window.
- Supported Pro/Community combinations are exact pins unless a compatibility
  range is explicitly tested and published.

## Review and change control

- The boundary in [EDITIONS.md](docs/governance/EDITIONS.md) is changed only
  through a public ADR or RFC; a change cannot remove an existing Community
  capability.
- Material architecture decisions are recorded under
  `docs/architecture/decisions/`.
- Security coordination may remain private until a fix is available, then is
  documented through the normal public process.
