# SCS-V3

Sports Club Scheduler — independent tournament and scoreboard PWA.

## Scope
- Tournament Manager: setup and event operations.
- Scoreboard: match scoring.
- No Practice Manager or separate My Club module. Club selection and player registration may be shared within Tournament when needed.

## Architecture
- Lightweight mobile-first shell; route-specific modules loaded on demand.
- One local state/data layer, one server communication layer, and one authoritative tournament engine as functionality is implemented.
- Existing SCSDB-V2, SCSTDB-V2, and Worker V2 are the intended server services; no new server database or Worker has been created.
- V2 remains operational and unchanged. V3 development starts disconnected from live tournament data.
- No credentials or tokens in this repository.

## Version 0.0.6
Initial application shell with two routes, offline shell caching, and light/dark themes. The first launch follows the device appearance; a manual selection is saved locally. Server tournament data, match assignments and scoring are not yet connected.

## Authentication (0.0.3)
Existing Worker V2 Google/LINE handoff, existing-account password login, session check/logout, and club selection. Uses the existing module headers (tournaments or scoreboard), keeps separate V3 session keys, and retains the verified club snapshot in memory. No membership creation, tournament write or scoreboard operation is implemented. Server-side login may replace an existing session for the same module; test with an appropriate account. Guest scoreboard access is not yet implemented. No live credentials used in development.

Run the mocked authentication regression test with `npm test` (no third-party packages required).

## Tournament Home (0.0.4)
Create local tournament drafts with name, sport and optional date. Drafts are isolated by authenticated account and selected club in the V3 IndexedDB store. They reopen by ID, have an empty event list, and are not published or synchronized to the server. Match management is not yet implemented.

## Event setup (0.0.5)
Create and edit local draft events with Singles/Doubles, Group, Knockout, or Group + Knockout. Separate one- or three-set rules for active stages. Badminton points/max are editable; pickleball uses the existing V2 target/win-by-two model. Events use UUIDs, unique names per tournament, and a single indexedDB transaction for each save. Draw generation and publication are pending.

## Player registration (0.0.6)
Read the V2 tournament roster directory and only the selected club's player roster. Select verified roster IDs, add singles individually or doubles in pairs, and preview bulk imports. Unmatched names are visibly pending local club registration and are never written to the shared club database. Enforce one unique player per event; another event may reuse that player. Local registration/removal uses the same atomic tournament draft transaction. Publication and reconciliation of pending players are not yet implemented.
