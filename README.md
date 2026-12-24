# 拾源 Shiyuan

**数字资源独立站的交易、会员与内容运营系统**

Open-source digital resource commerce and membership operations platform.

> **Project status: Pre-alpha.** The Community source snapshot is now in this
> repository, but there is no tagged release, supported production deployment,
> or commercial support offering yet. Evaluate it in a disposable environment
> and keep your own backups.

## What Shiyuan is

Shiyuan is a self-hosted platform for a single operator who sells digital
resources:

- resource catalog, categories, search, favorites, bundles, and checkout;
- Yipay integration, wallet recharge, coupons, refunds, and reconciliation;
- delivery entitlements with expiry, open-count limits, grace period, and reissue;
- membership plans, renewal/upgrade/downgrade, check-in coins, levels, and group-buy;
- articles, notices, topics, Q&A, comments/moderation, and support tickets;
- a separately built administration application; and
- an optional proprietary growth-operations overlay, kept outside this repository.

It is a focused independent-store product, not a multi-vendor marketplace.

## Editions

| Edition | License | Scope |
| --- | --- | --- |
| **Shiyuan Community Edition** | Apache License 2.0 | Self-hosted storefront, transactions, delivery, membership, retention, content, and administration |
| **Shiyuan Pro / Sponsor Edition** | Commercial license, separate private repository | Optional growth automation, team/scale capabilities, and commercial support |

The public commitment is documented in
[docs/governance/EDITIONS.md](docs/governance/EDITIONS.md). Community builds
do not require a license server or contain disabled Pro implementations.

## Repository layout

| Path | Purpose |
| --- | --- |
| `backend/Shiyuan.Api/` | ASP.NET Core 10 Minimal API and domain services |
| `backend/tests/Shiyuan.Api.Tests/` | xUnit tests and isolated API fixtures |
| `frontend/` | React 19 + TypeScript storefront (Vite) |
| `admin/` | Separately built React administration application |
| `deploy/` | Example HTTPS/stack Compose files and secret-file instructions |
| `docs/` | Governance, architecture decisions, and contribution policies |

SQLite is the zero-configuration local database. PostgreSQL is the production
source of truth and has one clean Community initial migration. The legacy
internal Git history and internal documentation were not imported.

## Local verification

Prerequisites: .NET SDK selected by [`global.json`](global.json), Node.js 24,
and npm. No production credentials are needed for unit tests.

```bash
# Backend: build and run the full isolated test suite
dotnet build backend/Shiyuan.sln
dotnet test backend/tests/Shiyuan.Api.Tests/Shiyuan.Api.Tests.csproj

# Storefront
cd frontend
npm ci
npm run test:run
npm run build

# Administration
cd ../admin
npm ci --legacy-peer-deps
npm run test:run
npm run build
```

To start a local backend, run `dotnet run --project backend/Shiyuan.Api` and
then start the storefront with `npm run dev` in `frontend/`. Development-only
seeding can create demo accounts; never use those credentials on an internet
reachable deployment. Override seed values through environment variables or
the documented configuration and set `Seed__DemoAccounts=false`.

## Configuration and deployment

- Start from the checked-in `*.example` environment files. Never commit `.env`
  files, `deploy/secrets/` values, private keys, mail credentials, payment
  secrets, or customer data.
- `.env.https.example` and `deploy/compose.https.yml` show the file-secret
  deployment pattern. [`deploy/secrets/README.md`](deploy/secrets/README.md)
  explains the files and required ownership permissions.
- `deploy/compose.stack.yml` is an evaluation/development stack with PostgreSQL,
  Redis, and MinIO. Read the file before running it; replace every example value.
- Backend configuration maps ASP.NET settings to environment variables, for
  example `ConnectionStrings__DefaultConnection`, `Jwt__KeysJson`, and
  `Public__BaseUrl`. Production requires an explicit seed administrator
  password, and the JWT development fallback is rejected outside
  Development/Testing.
- Payment callbacks, email credentials, and backup keys must be supplied by the
  operator. A local mock/test path is not evidence that online payment is ready.

## Contributing and security

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Commits
require a Developer Certificate of Origin sign-off. Report vulnerabilities
privately as described in [SECURITY.md](SECURITY.md); do not include real
customer data or production secrets in issues or tests.

- [Roadmap](ROADMAP.md)
- [Edition boundary](docs/governance/EDITIONS.md)
- [ADR-0001: Open-core edition boundary](docs/architecture/decisions/ADR-0001-open-core-edition-boundary.md)
- [ADR-0002: Repository split and synchronization](docs/architecture/decisions/ADR-0002-independent-repositories-and-sync.md)
- [Governance](GOVERNANCE.md)
- [Support](SUPPORT.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Trademark and brand policy](TRADEMARK.md)
- [Artwork provenance](frontend/ARTWORK.md)
- [Changelog](CHANGELOG.md)

## License

Unless otherwise stated, the contents of this repository are licensed under
the Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE). The license
does not grant rights to project names or logos; see
[TRADEMARK.md](TRADEMARK.md). Third-party packages remain under their own
licenses; generated demo artwork is original project content and is documented
in [frontend/ARTWORK.md](frontend/ARTWORK.md).
