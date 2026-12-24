# Edition boundary

This document defines the intended boundary between **Shiyuan Community
Edition** and **Shiyuan Pro / Sponsor Edition**. It governs future source
imports and releases; the public repository currently contains governance
documents only. Listing a capability here describes a product boundary, not
an implemented feature.

## Edition definitions

| | Community Edition | Shiyuan Pro / Sponsor Edition |
| --- | --- | --- |
| Repository | `shiyuan-labs/shiyuan` — public, canonical upstream | `shiyuan-labs/shiyuan-pro` — private additive overlay |
| License | Apache License 2.0 | Separate commercial license |
| Purpose | Complete self-hosted operation of one digital-resource store | Additional automation, team/scale capability, and commercial support |
| Contribution | Public contributions under DCO | Not a public-contribution repository |

## Capability boundary

### Community Edition

The following capabilities are intended to form the free core and must remain
usable without a Pro license:

- resource listings, categories, search, favorites, detail pages and bundles;
- checkout, order lifecycle, Yipay integration, wallet and recharge, coupons,
  refunds and the related accounting invariants;
- delivery entitlements, open limits, expiry, grace periods and reissue;
- membership plans and pricing, renewal/upgrade/downgrade handling, check-in
  coins, levels, group-buy and related retention flows;
- articles, notices, legal pages, basic Q&A, reviews, comments, moderation
  and support tickets;
- a separately built administration application, basic role-based access,
  audit records and operational reports needed to run the store;
- basic catalog SEO, self-hosting, configuration, migrations, backups, health
  checks and upgrade paths.

### Shiyuan Pro / Sponsor Edition

Pro is intended to be an additive paid layer for operators who need more
automation, team control, or commercial assurance. Planned scope:

- **Growth operations:** AI content factory and content calendar; traffic,
  GeoIP and search-push analysis; prerender operations; repurchase analytics;
  growth experiments, UTM attribution, alliance and ad-management workflows.
- **Team and scale management:** organizations/multi-site operation, finer
  action-level policies, approval workflows, and audit export.
- **Commercial services:** supported payment routing/reconciliation where it
  is an additive Pro capability, priority support, service-level commitments,
  a private roadmap, and permitted white-label use.

This boundary keeps the single-store retention features in Community. That
supports adoption against established open-source stores and avoids difficult
extraction from the order/account core. Pro starts with capabilities that can
be separated from that core.

## Promises

1. **No feature clawback.** A capability shipped in Community is not later
   moved behind a Pro license.
2. **No reliability paywall.** Security fixes, critical bug fixes, backup and
   restore, data portability, migrations required to keep existing Community
   data usable, and fixes for overselling, payment duplication, ledger
   integrity, authentication, and access-control defects are available in
   Community.
3. **No hidden code.** Community artifacts do not contain disabled Pro
   implementations or checks of a Pro license.
4. **Core stays independent.** Community must install, start, sell, deliver,
   and refund without contacting a license server or installing Pro packages.
5. **License failure is non-destructive.** A missing, expired, or invalid Pro
   license disables only Pro capabilities; it must not delete data, stop an
   order, revoke a paid user's existing entitlement, or corrupt settlement.
6. **Data belongs to the operator.** Pro features must not hold Community
   data hostage. Disabling Pro leaves core records readable and usable.

## License keys and commercial use

- Pro licensing is expected to use an offline-verifiable signed license with
  explicit licensee, capabilities, validity, and any site limit.
- Telemetry or mandatory phone-home activation is not required for core
  operation. Any future online validation must have a documented grace
  behavior and fail open for Community operations.
- Development, evaluation, and staging use are intended to be permitted
  without counting as paid production installations; final terms belong in
  the commercial license.
- Pricing, refund terms, support levels, and evaluation periods are not fixed
  by this document and must be published before Pro sales open.

## Change control

- Pro cannot import a Community capability and remove it from the public
  repository.
- A capability may move from Pro to Community by explicit maintainer
  announcement and a docs update.
- Any change to these promises requires an accepted public ADR or RFC. Silent
  boundary changes are not permitted.

## Related decisions

- [ADR-0001: Open-core edition boundary](../architecture/decisions/ADR-0001-open-core-edition-boundary.md)
- [ADR-0002: Repository split and synchronization](../architecture/decisions/ADR-0002-independent-repositories-and-sync.md)
