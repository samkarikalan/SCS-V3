# SCS-V3 · Rev3-016
One consolidated browser entry: app.js. The V2 startup flow is restored: Open → verify session if needed → choose club only when needed → Tournament Home. A valid saved club bypasses My Clubs. Change club and logout use the home menu. Scoreboard retains its V2 optional club selector.

V2 home uses the existing Live/Draft/Completed structure, actual club tournament store read and parent-card grouping, with no write actions. Only server index rows are displayed at this stage; local draft recovery, live feeds, tournament actions, help and creation remain pending. No new database or Worker. No live account test; a V3 login may replace the same account's V2 workspace session.

Tournament cards now open the V2 access-choice interface. Overview verifies existing admin PIN through the V2 status/unlock contract and displays saved event status from the current parent/child list. Prepare and Conduct remain disabled until their real editors are extracted. No password changes, database writes or creation; grants stay in memory. Live account/browser testing is pending.

Group-first milestone: create a tournament and add Singles/Doubles Group-only events, using the existing V2 PIN service and a single account/club-scoped IndexedDB journal. Drafts stay local until the future explicit Publish action. Existing V2 server rows remain read-only; scoreboard code management, remember-PIN UI, event setup and publishing are pending. No new server DB. 

Rev3-013: use the actual V2 Worker tournament endpoints directly (/v2/tournament/store/get and /v2/tournament/access), matching V2's existing v2-session.js routing. Legacy disabled routes are not used. Worker and database unchanged.

Rev3-014: Group Assist step 1, registered-player selection using the V2 roster contract, Singles entries and Doubles team editing; local-only draft updates with existing admin access validation. Remaining group stages and registration are not yet extracted.

Rev3-015: Preserve editable local Group drafts when a server draft with matching identity is downloaded; keep online-only and active online tournaments read-only. Show why Prepare and Conduct are unavailable.

Rev3-016: Extract V2 Group Assist Setup Groups markup, CSS, distribution validation and slot assignment. Group-only drafts continue to use the shared local journal. Manual team swaps and next stages are pending.
