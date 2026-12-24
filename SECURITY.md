# Security policy

## Supported versions

Shiyuan has no public release yet. Development snapshots and preview releases
are provided for evaluation only and are not supported for production use
unless a release notice explicitly says otherwise.

Security fixes for a released Community version will be published in a new
patch release and documented in the changelog and, where appropriate, a
GitHub Security Advisory.

## Reporting a vulnerability

Do not open a public issue, discussion, or pull request for a suspected
vulnerability.

Preferred channels:

1. Use GitHub's private vulnerability reporting for
   `shiyuan-labs/shiyuan` when it is enabled.
2. Otherwise email `support@srcsvip.com` with the subject
   `[SECURITY] Shiyuan`.

Please include the affected version/commit, a concise description, impact,
prerequisites, and a minimal reproduction if available. Do not include real
user data, production secrets, or third-party credentials. Never test against
systems or accounts you do not own or have explicit permission to test.

## What to expect

- We aim to acknowledge a report within two business days.
- We will assess scope and severity and may ask for clarification or a
  private proof of concept.
- Remediation time depends on severity and complexity; this policy is not a
  contractual service-level agreement.
- We will coordinate disclosure with the reporter and credit the report
  unless anonymity is requested.
- We do not currently operate a paid bug-bounty program.

## Scope

This policy covers the Shiyuan Community source and official release
artifacts. Issues caused only by an operator's custom configuration,
third-party modifications, or infrastructure outside the project should be
reported to that provider. If a deployment defect could affect other users,
report it privately anyway so it can be assessed.

## Related

- [Contributing](CONTRIBUTING.md)
- [Support](SUPPORT.md)
