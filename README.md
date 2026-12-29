# SCS-V3 · Rev3-011
One consolidated browser entry: app.js. The V2 startup flow is restored: Open → verify session if needed → choose club only when needed → Tournament Home. A valid saved club bypasses My Clubs. Change club and logout use the home menu. Scoreboard retains its V2 optional club selector.

V2 home uses the existing Live/Draft/Completed structure, actual club tournament store read and parent-card grouping, with no write actions. Only server index rows are displayed at this stage; local draft recovery, live feeds, tournament actions, help and creation remain pending. No new database or Worker. No live account test; a V3 login may replace the same account's V2 workspace session.

Tournament cards now open the V2 access-choice interface. Overview verifies existing admin PIN through the V2 status/unlock contract and displays saved event status from the current parent/child list. Prepare and Conduct remain disabled until their real editors are extracted. No password changes, database writes or creation; grants stay in memory. Live account/browser testing is pending.
