# 拾源 Shiyuan

**数字资源独立站的交易、会员与增长运营系统**  
Open-source digital resource commerce and membership operations platform.

> **Project status: Pre-alpha.** This repository currently contains only
> project governance, licensing, and planning documents. The Community source
> snapshot is being prepared for a clean initial import. There is no runnable
> application, official release artifact, or production support yet.

## What Shiyuan is

Shiyuan is being prepared as a self-hosted platform for an operator who sells
digital resources and wants to run the business beyond one-off checkout:

- resource catalog, bundles, checkout, payment, refunds, and wallet flows;
- entitlement delivery with expiry, open-count, and reissue rules;
- membership discounts, coupons, check-in coins, levels, and group-buy;
- articles, notices, reviews, Q&A, moderation, and support tickets;
- a separately built administration application; and
- a planned proprietary growth-operations suite layered on the public core.

Shiyuan is a focused digital-resource independent-store product, not a
multi-vendor marketplace or a generic physical-goods mall.

## Editions

| Edition | License | Scope |
| --- | --- | --- |
| **Shiyuan Community Edition** | Apache License 2.0 | The self-hosted core: storefront, transactions, delivery, membership, retention, content, and basic administration |
| **Shiyuan Pro / Sponsor Edition** | Commercial license, separate private repository | Planned growth automation, team/scale capabilities, and commercial support |

The edition boundary and the promises that constrain it are defined in
[EDITIONS.md](docs/governance/EDITIONS.md). It is a product decision, not a
claim that every listed capability is available today.

## Repository status

This public repository is the canonical upstream for the Community Edition.
The legacy private repository is retained as an archive and is not the source
of truth for this project.

- Current milestone: **M0 — governance bootstrap**
- Source code in this repository: **not imported yet**
- Public release: **none**
- Production readiness: **not yet claimed**

The staged plan and exit criteria are in [ROADMAP.md](ROADMAP.md).

## Documentation

- [Roadmap](ROADMAP.md)
- [Edition boundary](docs/governance/EDITIONS.md)
- [ADR-0001: Open-core edition boundary](docs/architecture/decisions/ADR-0001-open-core-edition-boundary.md)
- [ADR-0002: Repository split and synchronization](docs/architecture/decisions/ADR-0002-independent-repositories-and-sync.md)
- [Contributing](CONTRIBUTING.md)
- [Governance](GOVERNANCE.md)
- [Support](SUPPORT.md)
- [Security policy](SECURITY.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Trademark and brand policy](TRADEMARK.md)
- [Changelog](CHANGELOG.md)

## Contributing

Contributions to the Community Edition are welcome once the first source
snapshot is available. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before
opening a pull request. Commits must carry a Developer Certificate of Origin
sign-off.

Do not report security vulnerabilities in a public issue. Follow
[SECURITY.md](SECURITY.md).

## License

Unless otherwise stated, the contents of this repository are licensed under
the Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE). The
license does not grant rights to project names or logos; see
[TRADEMARK.md](TRADEMARK.md).
