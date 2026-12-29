# SCS-V3 — Rev3-007
Based on the approved SCS-V2 files at commit 86909c041edc11df003623f66007b654b7ce9a8f (Rev2-175). The V3 prototype through 0.0.6 is preserved on the prototype-0.0.6 branch.

## Application scope
- /tournaments/ : original V2 Tournament Manager HTML, CSS, and JavaScript.
- /scoreboard/ : original V2 Scoreboard HTML, CSS, and JavaScript.
- Root: two-workspace launcher only.
- No standalone Practice Manager, badminton, or pickleball entry pages. Both sports supported within the retained workspaces.
- No database migrations, Worker deployment, server changes, or new database.

## Baseline isolation
V3 browser storage keys use scs-v3 prefixes. Existing V2 localStorage and IndexedDB are left untouched. Service-worker cache names are scoped to the repository path; the cache list no longer includes the omitted practice entry pages.
Existing V2 session API and Worker are reused. A real V3 login may replace an existing V2 login for the same account/module. Use a suitable test account.

## Next stage
The shared scripts and non-backup styles used by the retained pages have intentionally been preserved while checking dependencies. Do not delete them wholesale; remove verified unused HTML, JavaScript and CSS in controlled steps and test both themes and workflows. Browser and live authentication tests are not yet completed.
