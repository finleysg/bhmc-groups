# BHMC Groups

Golf games for private groups. `docs/requirements.md` and `docs/technical-plan.md` say what to build, and `docs/implementation-plan.md` gives the order.

## Layout

- `apps/api`: NestJS API. In production it also serves the built website.
- `apps/web`: React website (Vite, Tailwind CSS 4, shadcn/ui).
- `packages/scoring`: Scoring rules shared by the API and the website. Plain TypeScript with no other dependencies.
- `e2e`: Playwright tests that run against the built app.

## Commands

Needs Node 24, pnpm, and Docker. Run `pnpm install` first.

| Command                                      | What it does                                                                                                                               |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm dev`                                   | Starts MySQL and Mailpit, applies migrations, and runs the website at http://localhost:3400 and the API at http://localhost:3401           |
| `pnpm build`                                 | Builds both apps                                                                                                                           |
| `pnpm lint`, `pnpm format`, `pnpm typecheck` | Static checks                                                                                                                              |
| `pnpm test`                                  | API tests against real MySQL, and scoring tests in Node and a browser. Run `pnpm db:up` and `pnpm exec playwright install chromium` first. |
| `pnpm test:e2e`                              | Browser tests. Run `pnpm build`, `pnpm db:up`, and `pnpm db:migrate` first.                                                                |
| `pnpm generate`                              | Rewrites `apps/api/openapi.json` and the website's API types. Run it after changing an endpoint. CI fails if they are out of date.         |
| `pnpm --filter api db:generate`              | Writes a migration after a change to `apps/api/src/database/schema.ts`                                                                     |

## Conventions

- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/).
- Color token names match bhmc.org and admin.bhmc.org (`finleysg/bhmc-admin`), so components can be copied from there. Only the values in `apps/web/src/global.css` differ.
- MySQL listens on port 23306 locally. The credentials in `apps/api/.env.development` are for local use only.
- Local email, including sign-in codes, goes to Mailpit at http://localhost:28025.
- Email that nobody is waiting for goes through `OutboxService`, in the same transaction as the change it is about. Only sign-in codes are sent directly.
- Show a player to others only through `toMember()`, which applies their contact-sharing settings. Changes to a group start by locking it (see `GroupsService`).
- Everyone can read every course, but only members of the group that added it can change it or see that group's name. Saving a course replaces its tees, rating sets, and holes, so copy them into a game instead of referring to them.
- The outside course directory (golfcourseapi.com) allows 35 requests a day, so reach it only through `DirectoryService`, which looks in `directory_courses` first and counts each request. Its key is `GOLF_COURSE_API_KEY`, in `apps/api/.env.local`. Tests never call it. Its terms don't allow publishing its data, so keep real responses in `samples/`, which git ignores.
- A round keeps its own copy of its course, and players sign up for a round, not a game. Changes to a game lock its group first. Times are stored in UTC and shown in the course's time zone.
- A pairing has four ordered slots, and teams follow from them: all four, or the first two and the last two (`rounds.team_size`). A pairing keeps its ID when its players change, so a team is its pairing and its half. Making new pairings replaces them all.
- Scores belong to a player's scorecard, not their pairing. Each change has an ID made by the device and the version it was based on, so sending it again is safe and a score that someone else changed isn't replaced. Every change stays in `score_changes`.
- The server stores scores, and the website works out the leaderboard from them with `packages/scoring`. It asks for new scores every four seconds while it is visible.
- Screens used on the course go inside `.sunlight`, which is always light and has at least 7:1 contrast. `e2e/scores.spec.ts` checks it.
- Browser tests give each player their own address (`e2e/sign-in.ts`), because sign-in codes are limited for each network.
- Endpoints need a session unless marked `@Public()`.
- The session cookie needs HTTPS or `localhost`. Safari refuses it on `localhost`, so use another browser there.
- Pushing a tag such as `v2027.01.01.01` deploys to production. See `docs/deployment.md`.
- All testing is in local Docker. `docs/phone-testing.md` covers testing on real phones. The `/trial` page is temporary.
