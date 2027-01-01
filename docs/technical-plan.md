# BHMC Groups technical plan

Status: Planning complete. Product decisions are resolved through the requirements interview. The implementation design records the recommended engineering approach; package compatibility, reference calculations, and deployment sizing will be verified during delivery.

Source: [requirements.md](requirements.md).

Where the original requirements and the confirmed interview decisions differ, this plan uses the interview decisions. In particular, participants can edit published games through pending corrections, and B Squad is deferred. The confirmed scope includes every other listed format and side game at the initial public release.

Revised 2026-12-31 for requirements edits made after the interview, which supersede the interview decisions they touch: the iPhone and Android apps are dropped and the mobile-first website is the only client; the email-or-text contact preference is dropped and email is the only notification channel; an IN response can carry optional notes; and scoring screens must be readable in bright sunlight.

Revised again 2026-12-31: hosting moves from DigitalOcean App Platform to the existing CapRover server at `groups.bhmc.org`, with data in the existing DigitalOcean MySQL instance.

## Confirmed decisions

### Backend and client technology

- Build the backend API with NestJS over MySQL.
- Build one client: a mobile-first website in React. Share TypeScript scoring rules between the website and the NestJS backend.
- Host on the existing CapRover server alongside the other BHMC sites, publicly at `groups.bhmc.org`. Store data in the existing DigitalOcean MySQL instance. Share no data or accounts with bhmc.org. Other unselected technology choices can be recommended to fit the agreed architecture.
- Plan the initial deployment for up to about twelve groups. Start with a small deployment that can scale as adoption grows. The validation section defines a conservative concurrent-game load target.
- Hosting reuses the existing server and database instance, so there is no separate hosting budget. Email usage is budgeted separately. Start with a small NestJS service and increase capacity based on measured usage.
- Initial launch is US-only. Use USD for buy-ins and payouts, and store each course's time zone explicitly for game times, joining deadlines, and tee times.
- There is no fixed launch date. Deliver against readiness milestones, with every agreed launch format complete before public release.

### Signup and authentication

- Open signup: anyone can verify their email and create a group, becoming its first member. Existing groups require an accepted invitation.
- Passwordless sign-in uses an emailed one-time code, with persistent sessions so players do not need to sign in before each round.
- Group members can see names and handicaps. Email and phone sharing is optional and controlled by the player; email notifications are delivered even when sharing is disabled. The phone number is profile information only.

### Platform and offline operation

- The mobile-first website is the only client. Native iPhone and Android apps are out of scope.
- The website supports the full workflow on phone and desktop browsers, including offline score entry, using browser storage and a service worker.
- Players can use the site in an ordinary browser tab. Adding it to the home screen is encouraged but never required.
- Score entry often happens in bright summer sunshine. Scoring screens and the leaderboard reached from them need large text and strong contrast.
- A scorekeeper must be able to record an entire round without connectivity after loading the game beforehand.
- Save scores locally immediately and synchronize when connectivity returns.
- Cache the course, tees, handicaps, and pairings needed for scoring. An offline leaderboard shows the last available standings and clearly indicates its status.
- Changes to pairings, tees, handicaps, and scorekeeper assignments require connectivity, as does finalization. Score entry and correction work offline.
- Scores remain associated with the player and hole when pairings change. Shared team scores instead belong to the stable team identity, as described below. Synchronized results use updated tees and handicaps.

### Participation and authority

- Every game participant must already be an accepted member of its group. No guest or unregistered participant entries. Adding a player on their behalf means selecting an existing group member.
- Any accepted group member can invite new players. Invitees must accept before accessing the group or joining its games.
- Any player participating in a game can manage its setup, pairings, handicaps, tees, and scores. These actions do not require an organizer role.
- Only the organizer can finalize a game.
- The organizer can manage and finalize a game without playing, provided they remain a group member. Organizer authority is independent of an IN response or playing entry.
- The current organizer or the group creator can transfer the organizer role to another current group member, who need not play in the game. Keep one current organizer at a time.
- If the organizer leaves or is removed from the group, the current group creator automatically becomes organizer until appointing a replacement. Preserve existing official publications.
- Finalization does not require every scorekeeper to synchronize or mark a scorecard complete. The organizer can fill in missing scores.
- If a delayed offline upload conflicts with an organizer-entered score, the organizer-entered score takes precedence. Preserve the uploaded value in change history and flag the discrepancy for organizer review.
- One scorekeeper per pairing is a convention, not an exclusive permission. Show who is keeping score and allow another participant to step in without a formal handoff.
- When competing submissions contain different scores for the same player and hole, retain the currently accepted score and preserve both submissions. Flag the conflict for any participant to resolve while online. Organizer-entered scores retain precedence.

### Group membership lifecycle

- A member can leave voluntarily. Only the original group creator, or their designated successor, can remove another member.
- Leaving or removal revokes group access, including the member list, upcoming games, and other players' records. Preserve the former member's own scorecards and personal results in their account.
- Preserve historical scores and results when membership ends.
- Before leaving a nonempty group, the creator chooses a current member to inherit membership-management authority. If the creator is the last member, archive the empty group while preserving historical records.
- The current organizer or group creator can transfer game-organizer responsibility as described above. When an organizer's membership ends, responsibility passes automatically to the current group creator.

### Notifications

- Email is the only notification channel at launch. There is no SMS, push (native or browser), or contact-preference setting.
- Notification events include game invitations, waitlist promotions, schedule or pairing changes, and finalized results.
- Routine score updates belong in the live leaderboard rather than notifications.

### Registration and capacity

- An IN response records the player's tee preference, current handicap index, and optional notes. Any group member can see the notes. Players can respond from an invitation or directly from the group's upcoming games.
- When a game reaches its player limit, further IN responses join a waitlist ordered by signup time.
- If an accepted player withdraws before the joining deadline, automatically promote the next waitlisted player and notify them.
- After the deadline, game participants manage replacements manually.
- When no joining deadline is set, automatic waitlist promotion stops at the game's first tee time. After that, participants manage replacements manually.

### Launch format scope

- The initial release includes every format and side game listed in the requirements, including custom formats and two-day events, except B Squad.
- B Squad is deferred until the user defines its rules.
- The format coverage matrix below defines the implementation scope. Remaining rule questions are listed at the end.

### Handicap calculation

- Calculate the handicap from the player's index and selected tee's slope, rating, and par, then apply the format's default handicap allowance.
- Participants can adjust the allowance or directly override a player's resulting playing handicap to accommodate house rules.
- Store the handicap inputs and settings with the game so subsequent profile changes do not alter past results.
- Use published USGA handicap allowances where defined, with 100% defaults for remaining house formats; keep all allowances editable. The implementation section specifies the agreed default table, including 100% for typical under-30-player individual fields.
- Shared-score formats use the game's reference tee for team hole pars and handicap-stroke allocation. Each actual player's selected tee still determines their contribution to the team handicap.
- Exact signed rounding and mixed-tee calculations require verified implementation fixtures.

### Teams and pairings

- All rounds in the initial release are 18 holes, including each day of The Amateurs. Nine-hole games are deferred.
- Two-player teammates must be in the same pairing. A pairing can contain up to two two-player teams.
- A four-player team stays together in one pairing. In individual formats, pairings organize tee times and scorekeeping.
- Automatic ABCD generation applies only to four-player formats. Sort players by game-specific handicap index, divide them into four tiers, and randomly assign one player from each tier to each foursome. Participants can rearrange the generated pairings manually.
- Individual and two-player formats support manual and random pairing generation; ABCD generation is limited to four-player formats.
- For team formats with individual scorecards, changing team membership after play starts recalculates the entire round using the revised teams. Scores remain attached to the individual players.
- For formats with a shared team score, recorded hole scores remain attached to a stable team identity when membership changes. Participants can explicitly correct scores as needed. Membership changes in these formats are an uncommon corner case and do not need a special workflow.
- Shotgun starts are out of scope.

### Course definitions and game snapshots

- Each game retains a snapshot of its course and tee definitions. Shared course edits apply to newly created games and do not automatically change existing games or results.
- Participants can explicitly refresh or correct a game's course data when needed.
- A physical tee can have multiple rating sets, such as men's and women's course ratings, slopes, and hole handicaps.
- Each player's game entry records the selected rated tee option so handicap calculations use the intended values.

### Snake for a missing fourth player

- Borrow a score from the three actual teammates according to the repeating sequence `1, 2, 3, 3, 2, 1` over actual hole numbers.
- Over 18 holes, the sequence is `1 2 3 3 2 1 | 1 2 3 3 2 1 | 1 2 3 3 2 1`.
- Player numbers come from their order in the pairing, not an independently sorted handicap order.
- In net formats, copy the selected player's net score, including that player's handicap strokes on the hole. Do not calculate a separate handicap for the snake.
- The sequence follows actual hole numbers regardless of starting hole, though shotgun starts are not supported.

### Blind and missing-player policy

- Snakes and blinds apply only to four-player formats built from individual scorecards. A short-handed scramble team records its own shared score and uses its actual roster for handicap calculations.
- Four-player formats with individual scorecards require at least three actual players per team for a ranked result. One snake or blind fills one missing spot. Smaller teams can record scores but remain unranked until participants rearrange the teams. Scrambles continue to use their actual roster and shared score.
- A blind is a randomly selected actual player from another team. Borrow that player's hole-by-hole scores for the entire round, using net scores in net formats and gross scores in gross formats.
- Normally draw the blind when pairings are set, before scores are entered. Allow a later draw to accommodate a no-show, including after play starts.
- Save the selection and keep it fixed for the round. Scores already recorded by a late-selected blind count retroactively for the short-handed team.
- The choice of snake or blind is a game-wide setting, not a team choice. The Lawler defaults to a snake.
- Borrowed scores count only toward team results. Skins, deuces, and proxies include actual players once each. A blind's real entry remains eligible, but the borrowed score creates no additional entry. A snake has no side-game entry or winnings.

### The Lawler

- On each hole, count the three lowest net scores among the team's four scores. For a three-player team, the snake supplies the fourth score before selecting the three lowest.
- Sum those hole totals separately for the front nine, back nine, and full 18 holes, with a separate winning team for each segment.
- Each actual player pays $10, with $2 allocated to each pot: front nine, back nine, full round, skins, and proxies.
- This is a fixed mandatory bundle: every actual Lawler player enters all five pots, with no skins or proxy opt-outs. This preset-specific rule overrides optional side-game participation in ordinary games.
- A three-player team contributes $30 total. The snake neither pays nor receives winnings.
- Split team winnings equally among the team's actual players.
- Skins use net scores without validation. Each outright lowest net score wins one skin. Tied holes award no skin, with no carryovers. Divide the skins pot equally among skins won; a player with multiple skins receives multiple shares.
- Proxies are closest-to-the-pin contests on the par-3 holes. Divide the proxy pot equally among those contests. Participants record winners manually, and a player can win multiple proxies.
- If some proxies have no winner, redistribute their shares by splitting the full proxy pot equally among awarded proxies. If none has a winner, refund the proxy buy-in.

### Chicago 39

- Set each player's quota to `max(3, 39 - course handicap)`; the minimum quota is 3.
- Award points from gross hole scores: double bogey or worse = 0, bogey = 1, par = 2, birdie = 4, eagle = 8.
- Award 16 points for an albatross and continue doubling for each additional stroke below par (32 for four under par).
- Rank by `points earned - quota`, highest first. Handicap affects the quota only; do not also apply handicap strokes to hole scores.

### Stableford

- Stableford is net only, including The Amateurs; no gross Stableford variant.
- Apply handicap strokes hole by hole before converting scores to points.
- Use standard Stableford points: net double bogey or worse = 0, bogey = 1, par = 2, birdie = 3, eagle = 4, albatross = 5, continuing one additional point per stroke better.
- Highest total points wins.

### The Amateurs

- A two-day net Stableford event with daily competitions and daily net skins with validation.
- Players may enter either day or both days.
- Only players who play both days qualify for the overall standings and overall prize pool. Sum their two daily Stableford point totals.
- Single-day participants remain eligible for that day's Stableford competition and skins.
- Configure buy-ins separately for each day's Stableford competition, each day's skins, and the two-day overall competition. Single-day players pay only for their chosen daily competitions; the overall buy-in is available only to players entered for both days.
- For a tied two-day total, apply the selected tie-break rule to day 2 first, then day 1 if still tied. If no tie break is selected, or both days' comparisons remain tied, split the affected prize money.

### Skins with validation

- A potential skin requires an outright lowest score on the hole and par or better on the next hole to validate it.
- Hole 18 validates against hole 1 of the same round, keeping each day of The Amateurs independent.
- Failed validation awards no skin, with no carryover and no award to the next-lowest scorer.
- A tied low score awards no skin, even if only one tied player satisfies the validation requirement.
- Net skins require net par or better to validate; gross skins require gross par or better. The Amateurs therefore validates against net par.

### Payouts and ties

- BHMC Groups calculates entry fees, prizes, refunds, and each player's net balance. Players settle actual payments outside the app in the initial release. Future invitation fees are a separate feature.
- When a side game has no winners at all, return its buy-in to the contributing players and show the refund in the payout summary.
- When no tie break is selected, tied players or teams split the combined prize money for the places they occupy. For example, two teams tied for first split the first- and second-place prizes equally.
- In The Lawler's winner-only team pots, tied winners split the relevant pot equally.
- Hardest-to-easiest tie-breaking compares one hole at a time in ascending hole-handicap order, using the format's net, gross, or team score. Use one reference tee's hole-handicap ranking for the entire game when tees differ. If all holes match, retain the tie.
- Last-9/6/3/1 tie-breaking compares holes 10–18, then 13–18, then 16–18, then hole 18, using the format's scores or points. If all comparisons match, retain the tie.
- Tie-breaking for a segment prize uses only that segment's holes. For a front-nine countback, compare holes 4–9, then 7–9, then hole 9. Hardest-to-easiest uses only the segment's holes in handicap order. Apply the equivalent rule to back-nine prizes.
- The Lawler preselects hardest-to-easiest tie-breaking, but participants can change the setting for a game. Save the selected rule with the game.
- Calculate payouts to the cent. Allocate leftover pennies consistently so total payouts and refunds exactly equal collected buy-ins. Groups handle any cash rounding outside the app. The deterministic allocation method is an implementation detail to specify.

### Side-game participation and scoring

- Each side game has its own handicap allowance, separate from the main format, using the same saved player index and tee selection.
- Each side game has its own participant list, defaulting to everyone in the main game. A player can participate in one side game while skipping another.
- The Lawler is an exception to per-side-game opt-in: its fixed $10 buy-in includes every actual player in all five pots, without opt-outs.
- Any score can win a skin if it satisfies that skins competition's winning rules. There is no birdie-or-better requirement.
- Canadian skins compares net scores first and uses lowest gross score to break a net tie. If both remain tied, award no skin and do not carry it over.
- In Deuces, every score of exactly 2 earns one share of the pot, using gross or net scores according to the chosen variant. Multiple players can win on the same hole, and a player can win multiple shares across holes.
- In shared-team-score formats such as scramble and alternate shot, skins and Deuces are contested by teams using their shared gross or net hole score. Split winnings equally among actual team members. Proxies still have individual winners.
- Team skins and Deuces require the entire team to enter together. Every actual team member pays the side-game buy-in, and winnings split equally among those members. Individual side games retain per-player opt-in.
- The earlier real-player-only side-game rule excludes synthetic snake/blind entries; it does not exclude real teams in shared-score formats.

### Other four-player formats

- Cha cha cha repeats a count of the lowest one, two, then three scores on successive holes through the round. Sum the selected scores, using the game's net or gross setting.
- Lone ranger counts the designated ranger's score plus the lowest score of the other three players on each hole. The ranger rotates in pairing order `1, 2, 3, 4`, repeating over actual hole numbers. Use the game's net or gross setting.
- Shamble counts the lowest two individual scores on each hole after play from the selected drive, using the game's net or gross setting.

### Nassau side-bet calculation

- Use the difference between the two players' course handicaps. The lower-handicap player plays off zero; the higher-handicap player receives the difference, allocated by hole handicap.
- Compare scores as match play and report separate front-nine, back-nine, and full-round results.

### Published results and corrections

- Participants can correct scores after finalization.
- Corrections remain pending while the last finalized leaderboard and winnings stay published.
- The organizer finalizes again to publish revised results and winnings.
- Consequently, the original requirement that closed games are read-only is superseded for score corrections by this publication workflow.

### Pickups and incomplete scoring

- Support `X` as a picked-up hole, distinct from a blank/unplayed hole and from a numeric score.
- In Stableford and Chicago, `X` earns zero points. Preserve the pickup status in personal score history.
- A pickup is ineligible for skins and Deuces on that hole.
- In stroke-based formats, an `X` prevents a ranked result only when the entry requires that score to produce its total. An individual with an `X` has no complete stroke-play total; a two-of-four team can still produce a valid hole result if at least two teammates finish.
- The organizer can finalize a game with incomplete entries clearly marked and unranked where a required total cannot be calculated.

## Implementation design — recommended

These are engineering recommendations derived from the confirmed decisions. Specific package versions will be pinned together during implementation, after checking compatibility; they are not implied by a documentation site's latest version.

### Architecture and repository

Use a TypeScript monorepo with pnpm workspaces and Turborepo. Keep application-specific tasks in their packages, with root scripts delegating through `turbo run`. Declare workspace dependencies explicitly, cache actual build outputs, and keep each app's environment configuration local to that app.

| Component | Recommendation | Purpose |
| --- | --- | --- |
| Web | React, Vite, mobile-first responsive UI, installable as a home-screen web app | The complete workflow: phone scoring and desktop setup |
| Offline storage | IndexedDB with Dexie; Workbox service worker | Transactional local scores, pending commands, and cached application assets |
| API | NestJS modular monolith; REST and OpenAPI | One authorization and transaction boundary |
| Persistence | Drizzle with mysql2, as in bhmc-admin; the existing DigitalOcean MySQL instance, with a database and login used only by BHMC Groups | Relational constraints, migrations, and transactional writes |
| Live updates | Authenticated WebSocket notifications plus REST snapshots | Notify clients of committed revisions; recover after reconnect |
| Background work | Transactional MySQL outbox processed by a NestJS job module | Retry notifications and scheduled registration actions |

The browser service worker caches the app shell; IndexedDB owns mutable game data and the pending-command queue. Reconnection while the app is open is the required synchronization path. Background execution is an optimization, not a condition for reliable scoring; in particular, do not depend on the Background Sync API, which iOS Safari does not provide. See [Workbox service worker overview](https://developer.chrome.com/docs/workbox/service-worker-overview/).

With no native app, browser storage is the only offline copy of a score, so its limits need explicit handling. Request persistent storage with `navigator.storage.persist()`, and treat a refusal as a warning rather than a failure. Safari can delete a site's script-writable storage after seven days of browser use without interaction with that site; home-screen web apps are effectively exempt ([WebKit policy](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/)). Encourage installation, prompt players to open the game shortly before the round, and warn clearly while unsynchronized scores remain. On iOS, a home-screen app and Safari have separate storage and sessions, so a game loaded in one is not ready offline in the other. Show offline readiness for the context actually in use, and prompt players to score in one place.

Use NestJS's [OpenAPI support](https://docs.nestjs.com/openapi/introduction) to generate the client contract, and [Drizzle](https://orm.drizzle.team/docs/get-started-mysql) for database access. Commit and review generated migrations, and change deployed databases only through them, never with `drizzle-kit push`.

```text
apps/
  api/                  NestJS API, migrations, job runner, provider adapters
  web/                  React / Vite, screens, IndexedDB store, sync queue, service worker
packages/
  domain/               IDs, domain values, versioned format configuration
  scoring/              Pure handicap, score, ranking, side-game and payout functions
  api-client/           Generated API types, including sync commands, and transport client
  test-fixtures/        Independently calculated reference rounds and expected results
  tooling/              Shared TypeScript and lint configuration
docs/
  requirements.md
  technical-plan.md
```

The website and API share the domain and scoring packages, so provisional offline results and official results come from the same code. Synchronization has a single client and lives in `apps/web`, separated from the screens so it can be tested on its own. Shared packages must not depend on NestJS, MySQL, React, browser APIs, or another app's private files.

```mermaid
flowchart LR
  W[Mobile-first website] <--> B[(IndexedDB)]
  W <-->|REST and revision notifications| A[NestJS API]
  A <--> D[(MySQL)]
  J[NestJS job runner] <--> D
  J --> N[Email provider]
  S[Shared TypeScript scoring engine] -.-> W
  S -.-> A
```

### Domain and database model

Keep one group-scoped game aggregate with one or more rounds. Ordinary games contain one round; The Amateurs contains two. Each round has its own course snapshot, date, entries, handicaps, pairings, and scorecards. Competitions select the relevant rounds, holes, entrants, scoring rules, and prize pool. This composes the Lawler's three team segments and two side games without a separate game system.

| Records | Responsibilities and important constraints |
| --- | --- |
| `users`, `auth_challenges`, `sessions` | Verified email identity, profile, contact sharing, expiring one-time codes, revocable sessions |
| `groups`, `memberships`, `group_invitations` | Unique normalized group name; current creator/successor; membership history; pending invitations |
| `courses`, `course_versions`, `tees`, `rating_sets`, `holes` | Owning group; copy provenance; physical tees; rating/slope/par/stroke-index data; IANA time zone |
| `games`, `rounds`, `round_course_snapshots` | Generated unique game name, organizer, schedule, capacity, registration cutoff, pinned course data |
| `round_entries` | User, IN/OUT/waitlist status, ordered signup sequence, index snapshot, selected rating set, optional player notes |
| `pairings`, `teams`, `team_members`, `replacement_slots` | Tee times, player ordering, conventional scorekeeper, stable teams, saved blind draws and snake rules |
| `competitions`, `competition_entries`, `handicap_settings` | Format/version, net/gross mode, included rounds/holes, participant or team entries, allowances and overrides |
| `scorecards`, `hole_scores`, `score_revisions` | A card belongs to exactly one individual entry or real team; one current value per card/hole; append-only edit history |
| `sync_commands`, `score_conflicts`, `game_changes` | Idempotent commands, base versions, competing values, conflict resolutions, monotonically ordered change cursor |
| `proxy_contests`, `proxy_awards` | Selected contest holes and manually recorded eligible winners |
| `result_publications`, `result_entries`, `payout_lines` | Immutable official revisions with complete calculation inputs, results, prize allocations and refunds |
| `notification_outbox`, `notification_deliveries` | Durable jobs, retry/deduplication state and email delivery receipts |
| `format_suggestions`, `audit_events` | Suggestions for the system administrator and attributable management actions |

Use UUID identifiers generated before offline writes, integer cents for USD, decimal/index representations with explicit rounding, UTC instants plus an IANA course time zone, and integer record versions. Never use client timestamps to decide which edit wins.

Database constraints should cover normalized unique group names and account emails, one active entry per user/round, one score per card/hole, one team assignment per entry for a team competition, unique command IDs, unique game publication revisions, and deduplicated delivery jobs. Foreign keys and transactions must prevent cross-game teams, pairings, cards, and entries from being combined.

Index memberships by user/group/status, games by group/date, waitlists by game/signup sequence, scores by card/hole, changes by game/cursor, outbox jobs by status/next-attempt time, and personal results by user/date. The usual 8–24-player range is not a hard cap; enforce only each game's explicitly configured capacity.

### Access and identity

Every request checks current membership and the requested action on the server, even if the client cached earlier permissions. Group membership grants viewing; accepted game participation or current organizer status grants editing. Only the current organizer can finalize. Use a distinct system-administrator identity for format suggestions and support, not an implicit group administrator role.

Game creation is available to any group member. A group member may create a game and act as its initial organizer before the roster is populated; organizer identity is separate from a playing scorecard. An organizer need not play. If their membership ends, atomically assign responsibility to the current group creator; process any creator succession before this fallback.

Invitations are bound to an email address and group, expire, and can be reissued. Redeeming one requires that verified email identity and explicit acceptance. Keep group identity in membership records rather than deriving it from an email string, so a verified email change does not destroy membership or history. Unique group names should be normalized consistently in the API and database, without exposing private group details during name checks.

Recommended authentication defaults: a six-digit emailed code, ten-minute expiry, limited attempts, resend cooldown, and account/IP rate limits. Store a keyed code digest and atomically consume successful challenges. Use rotating revocable refresh sessions; keep the refresh token in a secure HttpOnly cookie with CSRF protections, and keep access tokens out of persistent JavaScript storage. Session expiry must not erase pending local scores; reauthentication resumes synchronization for the same account.

Email and phone sharing are separate settings. Enforce contact redaction at the API response level. After membership ends, future API access is revoked immediately; clear cached group data at the next authorized client check while retaining only the user's permitted personal history. Already disconnected devices cannot be remotely erased before reconnecting.

### Core user workflows

The home screen lists the user's groups and upcoming games, with a direct route to today's pairing and scorecard. Game setup selects date, course, named format, optional buy-ins/place percentages, and side games. Sending a game invitation is optional; members can also RSVP directly from the group, providing their current index, preferred rated tee, and optional notes. Notes are short plain text, editable by the player until the game's first tee time, and shown to all group members in the roster and pairing screens. Tell players this next to the notes field. Group invitations and game invitations remain separate actions.

Scoring focuses on one hole and the pairing's relevant individual or team cards. Provide large numeric targets, a distinct X action, visible handicap strokes, previous/next-hole navigation, and a persistent switch between scoring and the leaderboard. Show device-save/sync state without requiring the user to manage a queue. Conflict details should explain the competing values and who entered them.

Design the scoring screens and leaderboard for direct sunlight first:

- Use a light theme with near-black text by default on these screens, even when the phone is in dark mode. A dark theme can be an explicit choice.
- Meet at least 7:1 contrast for all text (WCAG AAA) and 3:1 for control boundaries. Avoid light gray text, thin font weights, and text over images or gradients.
- Start from about 32 px for score numerals, 18 px for player names and other supporting text, and 56 px for score buttons. Adjust these after outdoor testing.
- Never signal sync state, conflicts, handicap strokes, or under/over par by color alone; pair color with text, shape, or an icon.
- Respect the phone's text-size settings, and show fewer items per screen rather than shrinking text.

### Visual style

Base the look on bhmc.org and admin.bhmc.org, with a separate palette whose primary color is teal. Both sites live in the [bhmc-admin](https://github.com/finleysg/bhmc-admin) repository and already share one design, differing mainly in primary color: navy for the public site and jade for admin.

Carry over from those sites:

- Tailwind CSS 4 with shadcn/ui components (New York style, slate base) and Lucide icons.
- The same color token names, so components can be copied between projects unchanged.
- Montserrat headings, Open Sans body text, and a 0.5rem corner radius. Bundle the font files so they work offline.
- The page frame: a sticky header in the primary color, a sidebar on wide screens, and a slide-out menu on phones.
- The Standard, Larger, and Largest text-size setting, and light and dark themes.
- Scorecard marks: circles for under par and squares for over par.

| Token | Light | Dark | Note |
| --- | --- | --- | --- |
| `primary`, `header`, `ring` | `184 78% 22%` | `182 60% 45%` | Dark-theme header uses the card color, as on bhmc.org |
| `primary-foreground` | `184 40% 98%` | `184 47% 8%` | 7.2:1 on primary in light |
| `background` | `184 30% 98%` | `184 40% 10%` | |
| `card`, `popover` | `0 0% 100%` | `184 47% 8%` | |
| `foreground` | `184 24% 28%` | `184 20% 88%` | |
| `muted`, `accent` | `184 40% 96%` | `184 33% 14%` | |
| `muted-foreground` | `184 16% 38%` | `184 20% 65%` | |
| `border`, `input` | `184 32% 91%` | `184 33% 17%` | |
| `secondary` | `215 19% 35%` | `215 20% 65%` | Slate, as in admin; the public site's green is too close to teal |
| `accent-cta` | `23 93% 52%` | `23 93% 46%` | Same orange as both sites, but with dark text because white is only 2.9:1 |

Tokens not listed, such as `destructive`, keep the values used on bhmc.org.

Scoring screens and the leaderboard keep this style but follow the sunlight rules above where they are stricter. There, use `184 40% 10%` for text, `184 16% 28%` for supporting text, `184 16% 45%` for control borders, and the larger sizes already listed. The standard buttons on the other sites are 36 px tall, which is too small for score entry.

Profile settings include name, verified email, phone, self-maintained current handicap index, and contact sharing. Personal history distinguishes individual rounds, shared-team rounds, pickups, and official versus corrected results. Do not fabricate personal stroke totals from team cards or calculate an official handicap index from stored rounds.

Formats and side games come from a versioned predefined catalog; users select and configure permitted settings but cannot create algorithms. A suggestion form records ideas for the system administrator. Invitations are free in this release; retain invitation records as a future billing boundary without implementing fee collection now.

### Offline scoring and synchronization

1. Loading a game downloads a versioned bundle containing course/rating snapshots, format definitions and versions, pairings, roster, handicaps, existing scores, published results, and a change cursor. Show whether the game is ready for offline scoring.
2. Score entry stores the typed value (`STROKES`, `PICKUP`, or cleared/unplayed) and a command in the same local transaction. Show “saved on this device” only after that transaction commits; show “synced” only after server acknowledgement.
3. Commands identify the actor/session, device, game, card, hole, unique command ID, observed score version, and new value. Preserve the order of repeated edits on one device using command dependencies; an acknowledged predecessor supplies the successor's base version. Do not mistake successive local corrections for independent conflicts.
4. On open, foreground, reconnection, and explicit retry, send pending commands in bounded batches. Retry with backoff. Check current authorization and payload bounds for each command.
5. The API transaction records command identity, compares the base version, writes the accepted score and edit history, and advances the game revision/change log. A duplicate command returns its original result, including when the original response was lost.
6. If the base version is stale but the intended value is already current, acknowledge without creating a false conflict. If it differs, preserve both values and retain the currently accepted value. A current organizer-entered score retains precedence over a conflicting delayed upload. Conflicts are visible and resolved explicitly while online.
7. Organizer precedence applies to conflicting stale uploads; it is not a permanent lock on a score. A participant making a deliberate correction against the current version can still edit, in accordance with open scoring permissions. Record author and organizer status at the time of each edit.
8. After acknowledgement, persist returned versions and change cursor atomically before deleting commands. Keep unresolved or authorization-rejected commands available for explanation/recovery rather than silently dropping recorded scores.
9. Use WebSocket messages to announce committed game revisions. Clients fetch changes from the durable cursor, with a full bundle refresh if necessary. Reconnects and missed notifications must not lose updates. Poll active views periodically if the socket cannot be maintained.

Pairing, index, tee, and roster changes are online operations. Individual scores survive these changes because card identity does not depend on a pairing; team cards keep stable team identity. Recalculate from the latest accepted configuration. The shared engine may show provisional offline results from cached remote scores plus local edits, but labels must distinguish provisional, last-synced, and official results.

A local database migration or service-worker update must preserve pending commands. Test reopening the browser tab and the home-screen app while offline. Browser storage denial/eviction should be detected and surfaced; an unavailable local transaction must never be reported as a successful save. Keep sensitive game data in account-scoped storage and prevent account switching from displaying another user's cached records.

### Results, corrections, and finalization

Separate the mutable working game from immutable published result revisions. Before the first publication, standings are provisional. After publication, corrections update working scores and calculations while the previous official revision stays visible. Offer an explicit pending-corrections view and a clear indication that the official result predates those changes.

Finalization is an online organizer command containing the working revision that was reviewed. In a transaction, verify the organizer and revision, calculate standings and payouts from one consistent input snapshot, insert the publication and payout lines, update the official revision pointer, and enqueue notifications. Concurrent edits force the organizer to refresh the calculation instead of publishing a mixture of revisions. Do not require scorekeepers to synchronize or mark cards complete.

Missing or X-dependent totals remain visibly incomplete/unranked; the organizer may fill missing scores. A late upload never rewrites an official result. Republish only through organizer finalization, retaining prior publications and the differences between them. Daily and overall Amateurs results must record their input round revisions so a day-one correction cannot silently rewrite the two-day award.

Use exact integer-cent allocations. Calculate ideal shares, allocate whole cents, and distribute residual cents by largest remainder with a stable entrant-ID tiebreaker. Apply the procedure at pot, tied-place, and teammate splits. Paid-place percentages must total 100%; recommend a winner-only default when a generic prize pool is first configured. As an implementation fallback, refund any unawardable place allocation to contributors if insufficient eligible finishers remain, preserving the agreed ability to finalize with incomplete entries. Assert that prizes plus refunds equal contributions for every pot. These are calculated obligations, not a record of funds held or payments processed by BHMC Groups.

### Scoring engine and format coverage

Implement a pure versioned `scoreCompetition(input) -> result` boundary, including eligibility, per-hole contributions, standings, tie comparisons, warnings, and payout inputs. Random draws occur during setup and their results are persisted; rendering a leaderboard must never redraw a blind or pairing. Retain old rule versions for historical recalculation. A game configuration change creates an audited revision rather than altering a global format definition.

| Format | Recorded card | Calculation / variant |
| --- | --- | --- |
| Individual low total | Individual | Sum strokes; net or gross |
| Stableford | Individual | Confirmed net points table only |
| Chicago 39 | Individual | Gross points minus personal quota |
| Best ball / fourball | Individual | Lowest teammate score per hole; net or gross |
| Two-player scramble | Team | Shared hole score; net or gross |
| Pinehurst | Team | Shared hole score; net or gross; format-specific team handicap |
| Greensomes / modified alternate shot | Team | Shared hole score; net or gross; format-specific team handicap |
| Foursomes / true alternate shot | Team | Shared hole score; net or gross; format-specific team handicap |
| Two of four | Individual | Sum two lowest per hole; net or gross |
| Three of four | Individual | Sum three lowest per hole; net or gross |
| Cha cha cha | Individual | Confirmed 1/2/3 repeating contribution count; net or gross |
| Lone ranger | Individual | Confirmed rotating mandatory score plus best other; net or gross |
| Four-player scramble | Team | Shared hole score; net or gross; actual-roster handicap |
| Shamble | Individual | Two lowest per hole; net or gross |
| The Lawler | Individual | Confirmed three-of-four net segment competitions, skins and proxies |
| The Amateurs | Individual, per day | Two daily net Stablefords, validated daily net skins, two-day points total |

Implement shared side-game evaluators for gross/net skins, Canadian skins, validated gross/net skins, gross/net Deuces, and manually awarded proxies. The named Amateurs two-day-total side competition reuses the same aggregate evaluator. Nassau is an on-demand comparison of two eligible individual cards; shared team scores cannot be presented as invented individual scores. Shot-by-shot enforcement is not required to record Pinehurst, scramble, or alternate-shot hole results.

X is an explicit completed pickup, not zero strokes. Ignore an X when a best-N format has enough other eligible scores; a mandatory ranger X or insufficient completed contributors makes that hole's team result incomplete. A missing donor score makes the borrowed snake/blind contribution pending; preserve the distinction from an actual donor X. Validation after an X fails, while validation against an unplayed hole remains pending.

For four-player individual-card formats, the confirmed replacement rule covers exactly one missing player. A team with fewer than three actual players remains unranked until rearranged, while retaining its recorded scores. Save blind source entry and pairing order changes in the audit trail. Borrowed results must use the target competition's gross/net basis and allowance, not an unrelated side-game calculation.

### Handicap implementation and agreed defaults

For 18 holes, compute the unrounded course handicap from `index × slope / 113 + (rating − par)`. Retain the unrounded value when applying a playing allowance, then round according to the applicable handicap rule. Preserve input index, rating set, calculated values, allowance, explicit override, and rule version. See the [USGA course/playing handicap FAQ](https://www.usga.org/content/usga/home-page/handicapping/world-handicap-system/world-handicap-system-usga-golf-faqs/faqs---calculate-course-handicap-and-playing-handicap.html/1000) and [standard calculation rule](https://www.usga.org/handicapping/roh/Content/rules/6%202a%20Standard%20Calculation.htm).

Agreed defaults: use published format allowances, with 100% for the typical under-30-player individual field. Fourball and two-of-four use 85%; three-of-four uses 100%; foursomes uses half the combined handicaps; Pinehurst and greensomes use 60% of the lower plus 40% of the higher. Two-player scramble uses 35%/15%, three-player scramble 30%/20%/10%, and four-player scramble 25%/20%/15%/10%, ordered low to high. These values are supported by [USGA Appendix C](https://www.usga.org/content/usga/home-page/handicapping/roh/Content/rules/Appendix%20C%20Handicap%20Allowances.htm). Use 100% for Cha cha cha, Lone ranger, Shamble, and individual net side games unless a house rule is specified; these are product defaults, not claimed USGA recommendations.

Use full signed values, including plus indexes, and support handicaps over 18 with multiple strokes per hole. Freeze allowances in the game configuration; a late signup must not silently change the chosen percentage. Do not apply a team allowance twice, or apply handicap strokes to Chicago points after adjusting its quota. Override values remain explicit until cleared, with calculated values still available for inspection. Pin mixed-tee/par adjustments, signed rounding cases, and stroke allocation to independently verified reference examples before implementation is considered complete.

### Registration, pairing generation, and course management

Allocate IN places inside a transaction that locks the registration/capacity record. Use a server-assigned sequence for first-come order, including entries made on another player's behalf. Enforce deadlines server-side. A withdrawal and any eligible waitlist promotion are atomic, with notification work inserted into the same transaction.

Keep teams inside pairings. Save the seed/result for random or ABCD generation, allow manual rearrangement, and move a complete team when changing its tee-time pairing. For an uneven ABCD field, distribute vacancies to keep as many three/four-player teams as possible, assigning actual players to A, B, C, then D tiers; show unsupported smaller teams as incomplete. Only four-player formats expose ABCD generation. Tee times are stored individually, with an optional setup helper that applies an editable interval to the first tee time.

Course definitions are globally readable by authenticated users. Any current member of the owning group can edit the definition; other groups can copy and rename it into their own ownership. Validate 18 holes, complete par values, and a valid stroke-index permutation for each rating set. Manual course entry and copying satisfy launch requirements; no GHIN or course-data integration is required. Refreshing a game snapshot is explicit and triggers revised calculations, subject to the publication workflow.

### API surface and transaction boundaries

Version the API under `/v1`. Generate transport types without importing server database entities into clients.

| Area | Representative operations |
| --- | --- |
| Identity | Request/verify email code; refresh/revoke session; read/update profile and sharing |
| Groups | Create/list groups; invite/accept; leave/remove; transfer creator authority |
| Courses | Search/read/create/edit/copy; create rating sets and hole definitions |
| Games | Create/read/edit; configure rounds and competitions; set buy-ins/place percentages; RSVP with tee, index, and notes; manage entries |
| Pairings | Generate random/ABCD; reorder; move teams/players; tee-time edits; designate conventional scorekeeper |
| Scoring | Download bundle; upload command batch; read changes; list/resolve conflicts |
| Results | Provisional/official leaderboards; finalize reviewed revision; publication history and payout details |
| Other | Assign proxy winner; calculate Nassau; personal history; submit format suggestion |

Every mutation returns a revision or clear validation/authorization/conflict result. Audit setup and access changes, not only hole scores. Durable mutations must not depend on an email provider responding successfully. Keep external requests outside MySQL transactions.

### Notifications and operations

Put transactional email behind a provider adapter so the delivery service can change independently of the domain. Sign-in codes need email from the first milestone, so select the provider account and configure the sending domain (SPF, DKIM, DMARC) then. Sign-in codes, group invitations, and game messages all use email. Deduplicate by event, recipient, and revision. Coalesce rapid pairing edits rather than sending one message per drag operation. Preserve delivery status and retry failures without duplicating game mutations.

Deploy one CapRover app: a container in which NestJS serves both the API and the built website, with a leased MySQL-outbox job loop in the same service. Separate the worker or add API instances only when usage warrants it; before multiple API instances, add shared fan-out for live notifications. Use TLS, secrets held in CapRover's app configuration, a health check, a container memory limit, and bounded database connection pools.

There is no staging site: CapRover hosts production only, and testing uses local Docker. Confirm the MySQL instance's backup schedule and retention, then perform and document a restore drill before release. Monitor save/sync failures, unresolved conflicts, outbox age, authentication delivery failures, API latency, database saturation, and server memory and disk. Logs carry correlation IDs and redact authentication codes, tokens, and contact details.

### Validation and release milestones

There is no calendar deadline. Internal pilot milestones do not reduce the full initial public-release scope.

| Milestone | Deliverable | Exit evidence |
| --- | --- | --- |
| 1. Domain contract and foundation | Versioned format schemas, fixtures, monorepo, migrations, local API, email provider, authentication | Confirmed rules encoded in reference fixtures; builds and MySQL migrations reproducible |
| 2. Groups, courses, and registration | Invitation lifecycle, privacy, course snapshots, games, RSVP with notes, capacity and waitlist | Cross-group access tests and simultaneous last-place signup test pass |
| 3. Complete offline round | Sunlight-readable scoring, durable queue, team/card identity, sync and conflicts | Airplane-mode full round survives restart in iPhone Safari, an iPhone home-screen app, and Android Chrome; duplicate and competing uploads reconcile correctly; scoring is readable outdoors in direct sun |
| 4. All formats and money calculations | Every matrix entry, allowances, snake/blind, side games, ties and payouts | Independent reference rounds and money-conservation checks pass for every format |
| 5. Official results and multi-day events | Publication revisions, corrections, Lawler and Amateurs, history | Late scores cannot alter official payouts; republishing and daily/overall dependencies verified |
| 6. Delivery and operational readiness | Notification emails, install guidance, monitoring and backups | Email delivery tests, phone/desktop browser testing, restore drill and pilot rounds pass |

Test the scoring engine against independently calculated fixtures, including mixed tees/rating sets, plus and over-18 handicaps, fractional rounding boundaries, X/unplayed distinctions, ties, empty prize pots, uneven pennies, missing fourth players, and team membership corrections. Run identical fixtures in server and browser runtimes. Exercise all supported formats; do not treat testing one shared-card format as evidence that its handicap formula matches another.

Use real MySQL integration tests for capacity races, membership revocation, duplicate commands, transactional finalization, and outbox recovery. Run browser workflow tests with Playwright, including automated contrast checks on the scoring and leaderboard screens. Because emulation does not reproduce mobile storage and service-worker behavior, also run the offline workflow on actual iPhones and Android phones. Verify the core path with large text, screen readers, touch targets, fast switching between score entry and leaderboard, and outdoor use in direct sun, including with polarized sunglasses.

Proposed load target for the small launch: twelve simultaneous 24-player games (288 connected viewers, around 72 active scorekeepers), plus a burst reconnect uploading all locally recorded holes. Treat this as a test assumption, not a player-count limit. Target immediate local feedback, under-one-second p95 ordinary online writes under that load, and visible leaderboard changes within five seconds of an accepted write. Measure and revise deployment size using the result.

Public release requires no unexplained score loss in disconnect/restart tests, matching results in the browser and on the server, all agreed formats implemented, finalization permissions verified, payout totals conserved, and a successful backup restoration.

## Implementation follow-through

The interview decisions are complete. Delivery starts with milestone 1. Provider account setup, exact compatible dependency versions, migration scripts, and verified signed/mixed-tee handicap fixtures are implementation tasks within this plan. Measure load and recovery behavior before treating the proposed deployment size or performance targets as verified.

This plan has been checked against all ten requirement areas and the complete format/side-game list, including the 2026-12-31 requirements edits. Implementation and runtime tests have not yet been performed.
