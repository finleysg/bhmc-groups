# Deployment

Production is one CapRover app, `groups`, at https://groups.bhmc.org. Its container serves both the API and the website, and applies database migrations each time it starts.

## Deploy

On an up-to-date `main`, push a tag with today's date and a number that starts at 01:

```bash
git tag v2027.01.01.01
git push origin v2027.01.01.01
```

The Deploy workflow runs every CI check, builds the image, pushes it to `ghcr.io/finleysg/bhmc-groups`, and tells CapRover to run it. Then check that https://groups.bhmc.org/api/health answers `{"status":"ok"}`.

To go back to an earlier version, choose it in the app's **Deployment** tab in CapRover. Migrations aren't undone.

## Set up once

### DNS

Add an `A` record for `groups.bhmc.org` with the same address as `bhmc.org`.

### CapRover app

1. **HTTP Settings:** set **Container HTTP Port** to `3000`. Connect the domain `groups.bhmc.org`, enable HTTPS, and force HTTPS. Don't turn on HTTP Basic Auth.
2. **App Configs:** keep the instance count at 1, and add these environment variables:

| Name                  | Value                                                                                                     |
| --------------------- | --------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`        | `mysql://user:password@host:port/database`, with special characters in the password percent-encoded. Leave out `?ssl-mode=REQUIRED`       |
| `DATABASE_CA` | The database's CA certificate, which DigitalOcean offers for download with the connection details. Paste the whole file, or put it on one line with `\n` in place of each line break. Required, because MySQL refuses new logins over an unencrypted connection |
| `AUTH_SECRET`         | The output of `openssl rand -hex 32`. Changing it only stops sign-in codes that haven't been used yet     |
| `PUBLIC_URL`          | `https://groups.bhmc.org`                                                                                 |
| `MAIL_FROM`           | `BHMC Groups <noreply@bhmc.org>`, or another address that the mail provider allows                        |
| `SMTP_URL`            | `smtp://user:password@host:587`, with special characters percent-encoded. An `@` in the user name is `%40` |
| `PROXY_HOPS`          | `1`, for CapRover's nginx. Without it, everyone shares one sign-in limit                                  |
| `GOLF_COURSE_API_KEY` | The golfcourseapi.com key. Optional                                                                       |

3. **Deployment:** enable the app token, for the next section.

The database login needs every privilege on its own database, because migrations create and change tables, and none on any other. The database must accept connections from the CapRover server.

CapRover needs to be able to download the image. Either add `ghcr.io` under **Cluster > Docker Registry Configuration** with a GitHub token that has `read:packages`, or make the package public on GitHub after the first build.

### GitHub

```bash
gh variable set CAPROVER_URL --body https://captain.captain.mycaptain.bhmc.org
gh variable set CAPROVER_APP --body groups
gh secret set CAPROVER_APP_TOKEN
```

The last one asks for the app token from CapRover.
