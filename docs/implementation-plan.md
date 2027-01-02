# BHMC Groups implementation plan

Status: Proposed. No application code exists yet.

This plan turns [requirements.md](requirements.md) and [technical-plan.md](technical-plan.md) into an ordered set of pull requests. Those two documents still define *what* to build. This one covers build order, how each step is proven, a few suggested simplifications, and the rules that are still missing.

## Summary

- 22 pull requests in five phases. Each leaves `main` working and has a check that must pass before it merges.
- The main change from the technical plan's order is that **The Lawler comes before the other formats**. It exercises teams, a snake, segment prizes, skins, proxies, and payouts, so a real Lawler round is the best early pilot (after PR 13).
- Offline scoring on iPhones is the riskiest part, so it is tried on a real phone in PR 4, before much is built on it.
- Public release still includes every agreed format. Only the order changes.

## Suggested changes to the technical plan

All four are engineering recommendations in the technical plan, not interview decisions. Each removes work, and each can be added back later without changing stored data.

| Technical plan | Suggestion | Why |
| --- | --- | --- |
| WebSocket notifications plus REST, with polling as fallback | Polling only: every 4 seconds while a leaderboard or scorecard is visible | Polling has to be built anyway and meets the five-second target. At the 288-viewer load target it is about 72 small requests a second. It also removes the shared fan-out needed for a second API instance. |
| Rotating refresh tokens plus access tokens | One revocable session, held in a secure HttpOnly cookie | Token pairs mainly help multiple clients or services. There is one website, and sessions are already database records. |
| Turborepo and five shared packages | pnpm workspaces with `apps/api`, `apps/web`, and `packages/scoring` | Domain types and fixtures can live in `scoring`, and the generated API client in `web`, its only user. |
| Website and API as separate components | One container in which NestJS serves the website and the API | One CapRover app to deploy, one domain, no cross-origin setup, and the website and API can never be on different versions. |

## Hosting

BHMC Groups runs on the existing CapRover server at `groups.bhmc.org`, with its data in the existing DigitalOcean MySQL instance and nothing shared with bhmc.org. That affects the build in five ways:

- **Separate data.** BHMC Groups gets its own database on that instance and a login that can reach only that database. The connection stays on the private network, encrypted and checked against the database's CA certificate, and the database accepts only allowed IP addresses. A small connection pool leaves room for whatever else uses the instance.
- **Separate sign-in.** Browsers treat `groups.bhmc.org` and `bhmc.org` as the same site, so sharing nothing has to be enforced. The session cookie uses the `__Host-` prefix, which stops other BHMC sites setting or receiving it, and the API rejects changes whose `Origin` is not its own.
- **Shared server.** The container gets a memory limit, and images are built in CI rather than on the server. Load tests run elsewhere, never on the server that hosts the live BHMC sites.
- **Backups.** Confirm how the instance is backed up and for how long, and restore the BHMC Groups database as a test before release.
- **No staging site.** CapRover hosts production only. All testing is in local Docker, including on real phones ([phone-testing.md](phone-testing.md)).

## Rules that are still missing

The documents do not settle these. Each has a default, so none blocks the start. The last column is the pull request that first depends on the answer.

| # | Question | Default if you have no preference | Needed by |
| --- | --- | --- | --- |
| 1 | A player quits mid-round. Does their buy-in stay in the pot? | Yes, once they have any recorded score. Their entry is marked withdrawn and unranked. Before any score, they are removed and owe nothing. | PR 12 |
| 2 | The organizer finalizes with blank holes. How do skins treat a blank? | Like a pickup: it cannot win the hole, it does not stop others winning, and it fails validation. | PR 12 |
| 3 | In The Amateurs, do the player limit and waitlist apply per day or to the whole event? | Per day, because players may enter either day. Agreed. | PR 7 |
| 4 | Who picks the reference tee used for shared scores and hardest-hole tie breaks? | Whoever creates the game, during setup. Any participant can change it. Agreed. | PR 7 |
| 5 | What does a generated game name look like? | Course and date, such as "Bunker Hills, Sat Jun 12", with a number added if the group already has that name. Agreed. | PR 7 |
| 6 | In Lone Ranger with a missing player, who is the ranger on the missing player's holes? | The snake or blind score counts as the ranger's score. | PR 15 |
| 7 | A two-player format has an odd number of players. What happens to the single player? | They can record scores but are unranked, as with a short four-player team. | PR 15 |
| 8 | In a Nassau, what does a pickup do, and whose hole handicaps place the strokes? | A pickup loses the hole, and two pickups halve it. Strokes follow the hole handicaps of the tee played by the player receiving them. | PR 20 |

## Build in from the first migration

These are costly to add later, so the schema includes them even though the first features do not need them:

- A game has one or more rounds, and signups belong to a round. The Amateurs then needs no restructuring.
- A scorecard belongs to either a player entry or a team. Shared-score formats use the same tables.
- IDs are UUIDs created on the device, so a score can exist before the server sees it.
- Every score change carries a command ID and the version it was based on, even while scoring is online only.
- A hole value is strokes, pickup, or unplayed. These are never represented by zero or a missing row.
- Money is integer cents. Course handicaps keep their unrounded value.
- Published results are separate, immutable records.

## Pull requests

"Tests" means automated tests in CI. API tests run against real MySQL 8.4, the version the DigitalOcean instance runs.

### Phase A: Foundation

| PR | Builds | Done when |
| --- | --- | --- |
| 1. Skeleton | Workspaces, NestJS health endpoint, React page with the BHMC-based teal theme and page frame, migration runner, local MySQL, CI, `CLAUDE.md` with project commands | From a clean clone, one command starts everything. CI builds, migrates an empty database, and loads the page in a browser. Stuart approves the look beside bhmc.org. |
| 2. Scoring core | Course and playing handicap, stroke allocation, net and gross low total, Stableford | Fixtures pass in Node and in a browser. They cover plus handicaps, handicaps over 18, and rounding at .5. |
| 3. Sign-in and profile | Emailed codes, sessions, profile, contact-sharing settings, email adapter | Tests cover expired, reused, and over-attempted codes. A browser test signs in, edits the profile, and signs out. |
| 4. Offline trial | Container image, the app over HTTPS in local Docker, service worker, one trial scorecard saved on the device | **On a real Android phone:** load, switch to airplane mode, enter 18 holes, force quit, reopen, and find every score. The same in Safari on a Mac, with the site stopped. A real iPhone is needed before Pilot 1. |

### Phase B: Groups and games

| PR | Builds | Done when |
| --- | --- | --- |
| 5. Groups | Create, invite, accept, leave, remove, creator succession | Tests show a non-member cannot read any group endpoint and hidden contact details never leave the API. |
| 6. Courses | Courses, tees, rating sets, holes, copying, edit rights | A real course is entered on a phone. Another group can copy it but not edit it. |
| 7. Games and signup | Setup, course snapshot, IN/OUT with tee, index, and notes, limits, deadline, waitlist, organizer transfer | Two simultaneous signups for the last place give one IN and one waitlisted. Editing a course leaves existing games unchanged. |
| 8. Pairings | Manual, random, and ABCD pairings, tee times, teams, index and tee adjustments | ABCD tests cover every field size from 8 to 24. A player reaches their pairing from the home screen in one tap. |

### Phase C: A complete Lawler round

| PR | Builds | Done when |
| --- | --- | --- |
| 9. Score entry and leaderboard | Hole-by-hole scoring, pickups, polling leaderboard, sunlight-first design | A browser test scores a full round. Contrast checks pass at 7:1. You can read it outdoors. |
| 10. Offline scoring | Game download, pending-score queue, sync, readiness and sync status | Tests drop responses, repeat uploads, and restart mid-sync with no lost or doubled score. The PR 4 phone test passes on the real screens. |
| 11. Conflicts | Competing scores, organizer precedence, resolution screen | Two offline devices enter different scores for one hole. Both values are kept and the right one is current. |
| 12. Lawler and money | Three of four, snake, segments, net skins, proxies, tie breaks, cent-exact payouts | A real past Lawler round matches its known results. Generated random rounds always have payouts plus refunds equal to buy-ins. |
| 13. Finalizing | Published results, corrections, republishing | A late upload never changes a published result. Finalizing against stale data is refused. |

**Pilot 1:** play a real Lawler round, with paper scoring alongside. Fix what it turns up before Phase D.

### Phase D: Remaining formats

PRs 14 to 18 are largely independent and can be built in any order.

| PR | Builds | Done when |
| --- | --- | --- |
| 14. Individual formats | Chicago 39, buy-ins with paid places, last 9/6/3/1 tie breaks | Fixtures pass, including the minimum quota, tied places, and too few finishers. |
| 15. Teams with individual cards | Best ball, two of four, three of four, cha cha cha, lone ranger, shamble | Fixtures pass for net and gross, with pickups and a missing player. |
| 16. Teams with one card | Two- and four-player scramble, Pinehurst, greensomes, foursomes | Fixtures pass for each team handicap formula. An offline browser test scores a team card. |
| 17. Side games | Gross, Canadian, and validated skins, Deuces, separate signup and allowance, team entry | Fixtures pass for each, including no winners and hole 18 validating against hole 1. |
| 18. Blinds | Random draw, late draw for a no-show, saved selection | The draw never changes on reload, and the borrowed player gains no extra side-game entry. |
| 19. The Amateurs | Two rounds, daily and overall competitions, separate buy-ins | A one-day player is left out of the overall. A day 1 correction does not alter the published overall result. |
| 20. Nassau and history | Side-bet calculation from the leaderboard, personal score history | Fixtures pass. A former member sees their own history and nothing else from the group. |

### Phase E: Release

| PR | Builds | Done when |
| --- | --- | --- |
| 21. Notifications and suggestions | Game emails with retry and batching, format suggestion form | Rapid pairing edits send one email. A provider outage delays email but never blocks a save. |
| 22. Release readiness | Monitoring, install guidance, accessibility pass, load test, backup restore | The load target in the technical plan is met, a backup is restored, production is live at `groups.bhmc.org`, and a second pilot covers a shared-score format and a two-day event. |

Invitation emails ship with groups in PR 5, using the retrying outbox introduced there. PR 21 adds the game messages.

## Dependencies

```mermaid
flowchart LR
  P1[1 Skeleton] --> P2[2 Scoring core]
  P1 --> P3[3 Sign-in] --> P4[4 Offline trial] --> P5[5 Groups]
  P5 --> P6[6 Courses] --> P7[7 Games] --> P8[8 Pairings] --> P9[9 Scoring]
  P2 --> P9
  P9 --> P10[10 Offline] --> P11[11 Conflicts] --> P13[13 Finalizing]
  P2 --> P12[12 Lawler and money]
  P9 --> P12
  P12 --> P13 --> Pilot{{Pilot 1}}
  Pilot --> D[14 to 18 Formats] --> P19[19 Amateurs] --> P21[21 Notifications] --> P22[22 Release]
  Pilot --> P20[20 Nassau and history] --> P22
```

## What is needed from Stuart

| Before | Need |
| --- | --- |
| PR 4 | An Android phone for the offline test. |
| Pilot 1 | A borrowed iPhone for the offline test, because Safari is where offline use is most likely to fail. |
| Pilot 1 | Production: a CapRover app and deploy token, DNS for `groups.bhmc.org`, an email provider account with DNS records for sending from it, and a database and login on the DigitalOcean MySQL instance. Phones on the course can't reach local Docker. |
| PR 12 | One or two past Lawler rounds with scores, handicaps, and who won what. Results worked out by your group are a far better check than examples written by whoever wrote the code. |
| PRs 14 to 19 | The same for any other format your group has played, especially The Amateurs. |

## Versions and hosting checked on 2026-12-31

| Item | Finding |
| --- | --- |
| API packages | NestJS 12 and mysql2 3.27 install together with TypeScript 7.1, and the decorator metadata NestJS relies on compiles correctly. Drizzle was chosen later and has not been checked with these versions; bhmc-admin runs it with NestJS 11 and TypeScript 5.9. |
| Web packages | React 19, Vite 8, vite-plugin-pwa 2, Workbox 7.4, Dexie 4.4, and Vitest 5 install together. No app was built with them. |
| API client generator | `openapi-typescript` 7.13 will not install alongside TypeScript 7. `@hey-api/openapi-ts` declares support, but has not been run. PR 1 settles this. |
| MySQL | The DigitalOcean instance runs 8.4, confirmed by Stuart. MySQL 8.4.13 also runs in the cloud environment used for this work, so database tests can run there. |
| Hosting | CapRover can deploy a prebuilt image ([docs](https://caprover.com/docs/deployments)). The BHMC server itself has not been inspected. |
| Handicap allowances | Every USGA-based default in the technical plan matches Appendix C of the 2024 Rules of Handicapping, read in the [copy published by GolfRSA](https://www.golfrsa.com/wp-content/uploads/2024/01/WHS_Rules_of_Handicapping_2024.pdf) because the USGA pages could not be opened. Individual stroke play and Stableford are 95% for fields of 30 to 100 players, and 100% can be used below 30. |
