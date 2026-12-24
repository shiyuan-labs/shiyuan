# Shiyuan administration

Separately built React 19 + TypeScript + Vite + Ant Design + TanStack Query
application for Shiyuan Community. It contains catalog, content, orders,
refunds, payment channels, member/coupon operations, finance reconciliation,
audit/risk, and access-control workflows. Growth analytics, AI content
generation, UTM/alliance management, and settlement features belong to the
separate Pro overlay and are not part of this application.

## Development

```bash
cd admin
npm ci --legacy-peer-deps
npm run dev
```

The default development port is `5174`. Configure the API proxy with
`VITE_API_PROXY` when the backend is not at the default local address. The
application has its own login page; access tokens and menu permissions are
issued by the backend and checked by route and action guards. Do not put
authorization decisions only in the UI.

## Verification

```bash
npm run test:run
npm run build
npm audit --omit=dev --audit-level=high
```

Playwright end-to-end tests are available through `npm run e2e` when a test
API and browser are configured. Unit tests and production builds are the
checks run by the public CI workflow.

## Conventions

- Keep API types in `src/api/types.ts` and transport behavior in
  `src/api/client.ts`; do not import storefront components from `frontend/`.
- Keep menu, route, action permission, and breadcrumb labels consistent.
- Do not add analytics, AI generation, UTM attribution, advertising, or other
  Pro-only implementation here; the public Community edition has no Pro gates.
- Sensitive administration operations must include explicit backend
  authorization and audit records. Never put real credentials in fixture data.

See the repository [README](../README.md), [CONTRIBUTING](../CONTRIBUTING.md),
and [edition boundary](../docs/governance/EDITIONS.md).
