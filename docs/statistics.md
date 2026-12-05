---
title: Statistics in the editor
section: Run
order: 7
lead: The site's visitor numbers from Google Analytics, shown to its owners and editors inside Brim: views of each page, and a panel for the whole site.
---

## What the owner sees

Once the site is connected to its Google Analytics 4 property, everyone signed in with a role that may read statistics (owners and editors) sees:

- **On the editor's bar**, beside Public / Private: how often the page being edited was seen in the last 30 days, with a small line of each day. Hovering it gives the last 7 days too. Clicking it opens the Statistics panel.
- **The Statistics panel** (that button, or Statistics in the account menu): this page and the whole site over 7, 30 or 90 days, visitors and page views with the change from the period before, page views per day, the most seen pages (click one to open it in the editor) and where visitors came from (search, direct, social, referral…).
- **On the live site**, inside the floating Edit this page button: the page's views of the last 30 days.

Visitors never see any of it, and their pages carry nothing extra: the numbers are asked from `/admin/api/stats/…` by the browser of someone signed in, and the server answers only them. A page with no visits shows nothing: no empty boxes, no zeros. Without a connection the editor looks exactly as before.

Numbers are kept on the server for 10 minutes, shared by everyone signed in, so opening pages in the editor does not use up Google's quota. Google itself takes a few hours to count the latest visits.

Statistics only read what the site already measures. To count visits in the first place, add `<Analytics>` with `BRIM_GOOGLE_ANALYTICS_ID` ([Visitor statistics](./seo-and-pages.md#visitor-statistics)), or your own Google tag.

## Connect Google Analytics

Brim reads the property with the Google Analytics Data API, as a *service account*: a Google identity for a program, with its own key, which you give read access to the property. It takes about ten minutes, once per site.

1. **Find the property id.** In [Google Analytics](https://analytics.google.com), open Admin → Property → Property details. The property id is a number, such as `412345678` (not the `G-…` measurement id).
2. **Create a Google Cloud project**, or pick one you have, at [console.cloud.google.com](https://console.cloud.google.com). The project is only where the service account lives; it costs nothing.
3. **Turn on the API.** In that project, open APIs & Services → Library, search for **Google Analytics Data API** and choose Enable.
4. **Create the service account.** Open IAM & Admin → Service accounts → Create service account. Give it a name such as `brim-stats` and finish; it needs no role in the project. Note its email, such as `brim-stats@your-project.iam.gserviceaccount.com`.
5. **Make its key.** Open the service account → Keys → Add key → Create new key → JSON. A `.json` file downloads. It is a secret: never put it in the site's folder or in git.
6. **Give it access to the property.** Back in Google Analytics, open Admin → Property → Property access management → + → Add users, enter the service account's email, choose the **Viewer** role, untick "Notify new users" and Add.
7. **Set the environment** where the server runs, in your host's settings:

| Variable | What it holds |
| --- | --- |
| `BRIM_GA4_PROPERTY_ID` | The property id from step 1 |
| `BRIM_GA4_CREDENTIALS` | The whole content of the JSON key from step 5, as it is or in base64 |
| `BRIM_GA4_CREDENTIALS_FILE` | Instead of the variable above: the path to the key file, on a server where you can put files outside the project |

To try it on your computer, keep the key outside the project and start the dev server with the variables:

```bash
BRIM_GA4_PROPERTY_ID=412345678 BRIM_GA4_CREDENTIALS_FILE=~/keys/brim-stats.json npm run dev   # betterleaks:allow (a path, not a secret)
```

Restart the server after setting them. The editor's bar shows the views of the pages Google has numbers for. When something is wrong, the Statistics panel says what Google answered, for example that the service account has no access to the property.

The property id is not secret, so you can also write it in the code; the key never is:

```js
// astro.config.mjs
brim({ stats: { googleAnalytics: { propertyId: "412345678" } } });
```

To put the key in one line, for a host that takes one-line values: `base64 -i key.json | tr -d '\n'` on macOS, `base64 -w0 key.json` on Linux.

## Who may read them

The `stats` permission. Owners and editors have it ([Users and tokens](./users-and-tokens.md)); someone signed out gets `401` from the endpoints.

## Other sources

The editor speaks one small contract, `StatsSource` (exported as a type from `@brimsites/brimjs`): a `name`, `page(path, days)` and `site(days)`, answering the shapes `PageStats` and `SiteStats`, or `null` when there is nothing to show. Google Analytics is the one source Brim has today; another service (Plausible, Matomo, a host's own counter) can be added by implementing it. The endpoints:

| Request | Answer |
| --- | --- |
| `GET /admin/api/stats/page?path=/about&days=30` | `{ source, stats: PageStats \| null }`: views, visitors, the period before and each day |
| `GET /admin/api/stats/site?days=7\|30\|90` | `{ source, stats: SiteStats \| null }`: visitors, views, each day, top pages, sources |

`GET /admin/api/info` lists the capability `stats` when a source is set up.
