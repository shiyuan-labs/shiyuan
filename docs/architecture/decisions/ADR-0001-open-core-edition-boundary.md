---
title: ADR-0001 开源核心与闭源 Pro 的版本边界
doc_type: adr
status: accepted
owner: architecture
last_verified: 2026-12-24
---

# ADR-0001: Open-core edition boundary

## Context

Shiyuan began as a private, single-maintainer digital-resource storefront with
a broad feature set: commerce and delivery, membership and retention,
content/community, operations, SEO, analytics, and AI-assisted content
production. Publishing the whole private repository under a permissive
license would make it impossible to preserve an exclusive paid layer later.
Copying the application into two forks would create permanent drift and make
security updates unreliable.

The project needs early adoption more than a large paid feature list, but it
also needs a credible free edition that can run a real single-store business.

## Decision

1. Community Edition is licensed under **Apache License 2.0**. Contributions
   use Developer Certificate of Origin sign-off. The project does not require
   a CLA at bootstrap.
2. The single-store commerce and retention core stays in Community:
   resources/bundles, orders and payment, wallet/recharge, refunds, delivery,
   membership, coupons, check-in/levels, group-buy, basic content and
   community, basic administration and audit.
3. Shiyuan Pro is a separately licensed, closed-source **additive overlay**.
   Its initial focus is growth operations: AI content factory, traffic and
   SEO operations, repurchase analytics, growth experiments, UTM, alliance
   and ad operations. Team/scale and commercial support may follow.
4. Pro does not expose code hidden behind a boolean switch in a public
   binary. If a public core change is needed to support Pro, a generic
   extension point or contract is contributed to the public repository first.
5. The boundary promises in
   [EDITIONS.md](../../governance/EDITIONS.md) are part of the product
   contract: no clawback, no security/reliability paywall, no hidden Pro
   implementation in Community, and no core dependency on a license service.
6. In particular, core fixes for authentication, authorization, ledger
   integrity, duplicate charging, overselling, data migration, backup and
   restore stay free.

## Consequences

### Positive

- The free product can be useful and competitive without being a demo.
- A paid layer can be built without duplicating or forking core code.
- Community source contains no disabled commercial implementation, reducing
  leak and trust risks.
- Apache-2.0 plus DCO lowers friction for individual and company adoption.

### Negative and trade-offs

- The distinction between Community and Pro is narrower than a fully
  feature-gated free tier; more value must be delivered through future Pro
  modules, team operations, and support.
- Before any source is made public, Pro-owned implementation must be
  extracted from the private baseline. Publishing first under Apache-2.0 and
  trying to close it later would be irrevocable and is prohibited.
- The Community repository will be maintained with commercial sustainability
  in mind, but a free community edition cannot be treated as an unmaintained
  lead magnet.

## Status of implementation

Accepted on 2026-12-24. The Community source boundary has since been extracted
and prepared for the initial source import. Branding, release-gate evidence,
and the Pro overlay remain tracked by the roadmap; acceptance of this ADR is
not evidence that those later steps or production readiness are complete.
