# Staging

Staging runs at `https://groups-staging.bhmc.org` as the CapRover app `groups-staging`. Once the setup below is done, every merge to `main` that passes CI is deployed there. The container applies new database migrations before it starts.

## One-time setup

### 1. Database

Run this on the DigitalOcean MySQL instance as its admin user. Get a password from `openssl rand -hex 24`, which needs no escaping in a URL.

```sql
CREATE DATABASE groups_staging;
CREATE USER 'groups_staging'@'%' IDENTIFIED BY '<database password>' REQUIRE SSL;
GRANT ALL ON groups_staging.* TO 'groups_staging'@'%';
```

Also get the server's CA certificate. For a DigitalOcean managed database, it is **Download CA certificate** under the connection details. For MySQL installed on a Droplet, it is usually `/var/lib/mysql/ca.pem`.

### 2. Email

In Mailgun, add the sending domain `groups.bhmc.org` and create the DNS records it shows (SPF and DKIM). Then add an SMTP user named `staging` under **Domain settings > SMTP credentials**.

- Production will use the name `groups.bhmc.org` for the website too. Point it at the server with an A record then, because a CNAME can't share a name with the SPF record.
- If `bhmc.org` has no DMARC record, add a TXT record `_dmarc.groups` with `v=DMARC1; p=none`.

### 3. CapRover app

1. Add a DNS A record for `groups-staging.bhmc.org` with the CapRover server's IP address.
2. Create the app `groups-staging`, without persistent data.
3. Under **HTTP Settings**, connect `groups-staging.bhmc.org`, enable HTTPS, force HTTPS, and set the container HTTP port to `3000`.
4. Under **App Configs**, add these environment variables:

   | Name           | Value                                                                                                      |
   | -------------- | ---------------------------------------------------------------------------------------------------------- |
   | `DATABASE_URL` | `mysql://groups_staging:<database password>@<host>:<port>/groups_staging`, without `?ssl-mode=...`         |
   | `DATABASE_CA`  | The whole CA certificate, including its BEGIN and END lines                                                |
   | `AUTH_SECRET`  | The output of `openssl rand -hex 32`                                                                       |
   | `MAIL_FROM`    | `BHMC Groups <noreply@groups.bhmc.org>`                                                                    |
   | `SMTP_URL`     | `smtp://staging%40groups.bhmc.org:<SMTP password>@smtp.mailgun.org:2525?requireTLS=true`                   |
   | `PROXY_HOPS`   | `1`                                                                                                        |

   The port is 2525 because DigitalOcean blocks 25, 465, and 587 on Droplets.

5. Also under **App Configs**, limit its memory with this **Service Update Override**:

   ```yaml
   TaskTemplate:
     Resources:
       Limits:
         MemoryBytes: 419430400
   ```

6. Under **Deployment**, enable the app token.

### 4. GitHub

In the repository's **Settings > Secrets and variables > Actions**:

- Add the secret `CAPROVER_STAGING_TOKEN` with the app token.
- Add the variable `CAPROVER_URL` with the same value as in `bhmc-admin`. Deploys are skipped until it exists, so add it last.

Then open the latest CI run on `main` and choose **Re-run all jobs**. If CapRover can't download the image, make the `bhmc-groups` package public in its GitHub package settings, and run it again.

## Offline trial on real phones

Do this three times: in Safari on an iPhone, from the home screen on the same iPhone, and in Chrome on an Android phone. Safari and the home screen app store their data separately, so each has to be opened online first.

1. Open `https://groups-staging.bhmc.org`. For the home screen run, use **Share > Add to Home Screen**, then open it from there.
2. Tap **Try offline scoring** and wait for **Ready to use offline**. No account is needed.
3. Turn on airplane mode, and check that Wi-Fi is off too.
4. Enter 18 holes, including an X.
5. Force quit the browser or app.
6. Open the site again, still in airplane mode, and tap **Try offline scoring**.

It passes if all 18 scores are there. Write down the phone, its system version, and the lines above the scorecard, whether it passes or not. **Start over** clears the scorecard for another run.
