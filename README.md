# SCS-V3 · Rev3-008 — selective extraction
This main branch contains only the first extracted module: existing-account sign-in. It is not yet a working tournament or scoreboard. The previous full V2 baseline is preserved on v2-baseline-007, and the earlier prototype on prototype-0.0.6.

## Included
- Two dedicated entry pages and a two-link launcher.
- V2 authOverlay/authWelcome/authLogin structure and auth-specific CSS rules, with only referenced theme variables and controls.
- V2 Google/LINE handoff, existing user-ID/password login, session restore and logout using the existing Worker V2 contract. The previously tested small V3 adapter is reused with unused club-selection functions removed.
- Exact V2 icon/brand assets for the two PWAs. Light/dark themes and isolated V3 browser session/cache keys.

No Practice Manager, legacy tournament functions, unrelated HTML or unneeded CSS files have been included. Account creation, password recovery, club selection and the next workspace modules remain to be extracted. No server database or Worker changes. A V3 login can replace the same account's V2 workspace session; use a suitable test account. Live OAuth and browser tests are pending.
