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

## Version 0.0.2
Initial application shell with two routes, offline shell caching, and light/dark themes. The first launch follows the device appearance; a manual selection is saved locally. Authentication, tournament data, match assignments and scoring are not yet connected or implemented.
