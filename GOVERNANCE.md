# Governance

Shiyuan is in its bootstrap stage. This document describes how decisions are
made now, not a claim of foundation-level neutrality or a mature multi-vendor
governance structure.

## Bootstrap phase

- The project maintainers who control the GitHub organization and release
  signing are the final decision-makers for code, security response, brand,
  roadmap, and edition scope.
- Decisions are made in public issues, pull requests, discussions, and ADRs
  whenever they are not security-sensitive or legally restricted.
- Internal discussions may precede a decision, but durable product and
  architecture changes are documented publicly with the reasoning.
- The project has no obligation to accept every contribution or implement
  every feature request.

## Edition boundary and commercial activities

- The boundary and promises in
  [EDITIONS.md](docs/governance/EDITIONS.md) are a public commitment.
- Changes require an accepted public ADR or RFC and an explicit explanation.
  A commercial decision alone does not silently override the promises.
- The private Pro repository, customer data, license keys, and private issue
  tracker are separate from the public community.
- Contributions accepted in the public repository remain under their stated
  license. Maintainers must not copy a public contribution into a closed
  distribution without clear permission from its contributor.
- Revenue, pricing, and support obligations will be documented separately
  before paid offerings open. Sponsorship does not buy a change that breaks
  the Community boundary or security.

## Decision process

1. Small fixes are decided through normal issue and pull-request review.
2. Significant behavior or API changes require a public issue/RFC describing
   the problem, non-goals, compatibility, tests, and migration impact.
3. Material or hard-to-reverse architecture decisions require an ADR under
   `docs/architecture/decisions/`.
4. If consensus is unclear, maintainers make and document the decision.
   Participants may disagree publicly without being excluded for doing so.
5. Security decisions may be resolved privately until coordinated disclosure
   is safe; the resulting behavior should be documented afterward.

## Maintainers

Maintainer access is granted based on sustained contribution, sound technical
judgment, respect for the community and edition promises, and willingness to
review and handle security reports responsibly. Maintainers may be removed for
inactivity, prolonged failure to meet responsibilities, or abuse.

During bootstrap, the goal is to add independent maintainers once there are
consistent external contributors—not to appoint inactive names for optics.

## Conflicts of interest and integrity

- Maintainers should disclose commercial interests when they affect a
  decision.
- Payment, order integrity, authentication, and release signing follow
  review by more than one maintainer once that capacity exists.
- No contributor should be asked to send secrets, private keys, or personal
  credentials through public issues or untrusted channels.

Questions about governance: `support@srcsvip.com`.
