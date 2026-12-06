# Changelog

What changed in Brim.js, newest first. Versions are semantic: only a major version may break the API of components
and config, and says so here under **Changed**; a minor version adds, a patch version fixes. Database migrations are
append-only.

## 1.10.0

### Added

- **Measuring your ads.** `<Analytics advertising />` lets a site that runs Google Ads count conversions: when a
  visitor accepts, Google's consent mode also grants `ad_storage` and `ad_user_data`, so key events imported from
  Google Analytics count for the ad clicks that brought them. Ads are never personalised (`ad_personalization` stays
  denied). Visitors who accepted statistics before are asked again, the default text mentions ads, and taking consent
  back deletes the `_gcl_…` cookies too.

## 1.9.0

### Added

- **Who can see the page, on the Edit this page button.** On the live site the button now says, as the editor's bar
  does, whether the page (or the item an item page shows) is **Public** or **Private**; a private one turns the
  button a dark red, so it is not mistaken for what visitors see. For someone whose role may publish it opens a menu
  that makes the page or item public or private on the spot.

### Changed

- Changing who can see a page through `PUT /admin/api/pages` needs the `publish` permission, as it already did for
  items. Owners and editors have it.

## 1.8.1

### Changed

- The Edit this page button on the live site shows only the page's views of the last 30 days, without the small
  chart beside them: it said little at that size. The charts stay in the editor.

## 1.8.0

### Added

- **Statistics in the editor**, from the site's Google Analytics 4 property: the editor's bar shows how often the
  page being edited was seen in the last 30 days, with a line of each day, and opens a Statistics panel with this
  page and the whole site over 7, 30 or 90 days (visitors, page views and their change, views per day, top pages,
  where visitors came from). On the live site the Edit this page button shows the page's views too. Set
  `BRIM_GA4_PROPERTY_ID` (or `brim({ stats: { googleAnalytics: { propertyId } } })`) and a service account's key in
  `BRIM_GA4_CREDENTIALS` or `BRIM_GA4_CREDENTIALS_FILE`; `docs/statistics.md` walks through it. Without them nothing
  changes. Only users with the new `stats` permission (owners and editors) can read `/admin/api/stats/page` and
  `/admin/api/stats/site`; visitors' pages carry nothing extra. Answers are kept 10 minutes on the server. Other
  sources can implement the `StatsSource` type.

## 1.7.0

### Added

- **`<List>`**: a list whose rows the owner adds, removes and reorders inside the site's design: a plan's features,
  the steps of a process, figures. The code writes one row as a function of its item and `row`, and the row's
  elements take their node ids from `row.id(…)`. In the editor the toolbar of any element of a row moves it, adds a
  row after it or removes it, within `min` and `max`; the list itself adds a row at the end. The starter's components
  page shows one, and its notes for AI agents use it for lists inside sections.
- **`docs/reference.md` in the package**, written from the code when it is packed: every component's props, the
  functions that read content and their types, the icon names and the CSS classes of Brim's blocks.
- **`html.brim-editor`** on a page shown inside the editor, for the site's own CSS.
- **`brim check`** fails on a field name Brim refuses (`mapUrl`, `apply-link`) in the site settings or a content
  type, with the name to use, before the page fails when opened.
- **The page list and the Content browser** show each page's and item's picture, small; page cards say who sees them
  and their address.
- **Symbols in texts**: the text toolbar inserts arrows, ticks, stars, quotes, dashes, currency and other signs, as
  characters of the text.
- **The focus picker lights the part of the picture the page shows**, and says which moves change it (or that the
  page shows the whole picture).
- **The eye asks first** when there are unsaved changes: save and view, view without saving, or stay.

### Changed

- **The item form**: bigger fields; who sees the item is a menu (Published, Private) at the top, beside saving and a
  trash button; with nothing changed it says "All changes saved" instead of a button; the type's one picture sits
  on the right, the address under it. Back goes one step back (from an item to its list, from a folder to all
  content, then to the page), and the house returns to the page.
- **The eye in the editor's bar** opens the page in the same tab, where its "Edit this page" button comes back.
- **The editor's bar** keeps its controls apart at any width: the buttons drop their words before running into
  each other.
- **The reorder arrows** of an ordered type's items are one small stepper.
- **The toolbar of a row of a `<List>`** shows the row's actions first, before the text tools.
- **The focus picker** no longer shows two small crops; "Center" is now "Back to the middle".
- **The New menu** lists the content types without notes.

### Fixed

- **Changing an element from the side panel** no longer scrolls the page to the element's top, also on sites that
  scroll smoothly.
- **A second scrollbar** no longer appears while scrolling a page with a blocks field (an article) in the editor.
- **An empty `<Image bare>`** shows a placeholder on localhost, not the browser's broken-picture icon.
- **`stagger`** no longer delays the site's own hover transitions on the children once they have appeared.
- **`brim seed`** says to convert an SVG picture to WebP, instead of failing on the upload.
- **The page list** keeps long titles and addresses to one line each.
- **A long word** in a text (typed by the owner, or an address) goes onto a new line instead of widening the page:
  Brim's text CSS now wraps it, in the `brim` layer, so a phone no longer scrolls sideways.
- **The toolbar over a selected element** uses the editor's space around a phone-sized preview instead of being cut
  off at its edge, and wraps onto more rows only when the whole canvas is too narrow.
- **The editor's bar** stays centred on laptop-width windows.

## 1.6.0

### Added

- **The documentation ships in the package**, in `node_modules/@brimsites/brimjs/docs/`, and the starter's notes for
  AI agents send them there before Brim's source.
- **`html.brim-motion` is set on every page** whose movement may play (not in the editor, not for visitors who asked
  for less motion), not only on pages with a `<Motion>`: the site's own CSS animations hang on it.
- **`<Listing class>`** styles a listing, scoped styles included.
- **The starter** has a privacy page, linked from its footer, where the form's consent box already pointed, and turns
  off Astro's dev toolbar. Its notes for AI agents use only the business's own photos, or ones whose licence clearly
  allows it, and leave the other image places empty for the owner, never stock photos; and take card texts from the
  items.

### Fixed

- **`brim seed` and `brim check --content`** make the owner of a new site on this computer, as `brim open` does,
  instead of failing until the editor was opened once.
- **Seed pictures** named from the site's folder (`seed/images/…`) are found.
- **"Edit this page"** sits above Astro's dev toolbar when a site keeps it, no longer under it.

## 1.5.1

### Fixed

- **An image block without a picture** shows its "No image yet" box across the whole block in the editor, where it
  stayed 32rem wide on the left of a wider block; it keeps a 16:9 shape, at most 24rem (or 60% of the screen) high.

## 1.5.0

### Added

- **`<Motion>`** brings movement to a site's design in code: `preset` fade, rise, drop, slide-left, slide-right,
  zoom, blur or clip plays as the element scrolls into view; `stagger` moves its children one after the other;
  `parallax` drifts with the scroll (drawn by the browser where it can) and `count` counts its number up from 0, written
  as it was. It stands still in the editor and for visitors who asked for less motion, and without JavaScript the page
  simply shows. `@brimsites/brimjs/client` gives the site's own scripts `inEditor()` and `prefersStill()`.
- **`brim open` makes the owner of a new site**: on a site of this computer with no owner yet, it creates one from
  the email given or git's `user.email`, with no password to remember, and signs them in. New sites run it as
  `npm run edit`; `brim user add` takes git's email when none is given, and `--no-password`. On localhost the sign-in
  form says how to get in with `npx brim open`.
- **`brim check`** fails on a `<Field>` given a text, rich text or picture field (the page would fail when drawn),
  warns when a site in another language leaves a `Newsletter`, `Form` or searchable `Listing` to Brim's English words,
  and when a site with sections of its own offers a single page template.
- **The starter** shows `<Motion>` in its hero and features and on the components page, and its notes for AI agents
  say how to work from a reference site (every section and every movement), which pictures to use, that each kind
  of page gets a template, to open the editor for the person at the end, and never to run `astro check`.

## 1.4.0

### Added

- **`<Tracking>`** holds the site's own statistics and tracking scripts (Plausible, Umami, a pixel, a Tag Manager
  container) and draws them for visitors only: not for whoever is signed in to the editor, never on the dev server.
- **`brim({ analytics: { countSignedIn: true } })`** counts signed-in editors too, in `<Analytics>` and `<Tracking>`.
  By default they are left out, as `<Analytics>` already did.

## 1.3.0

### Added

- **A code block**: `code` joins the blocks of a `blocks` field (and `<Code>` the components), so an article can show
  code. The owner pastes it in a monospace box in the side panel (Tab indents), picks its language and may name its
  file; Shiki, the highlighter Astro uses, colours it when the page is drawn, with no JavaScript in the page. `theme`
  picks the Shiki theme where the code places it, `brim({ code: { theme } })` for the whole site; the box is the
  site's CSS on `.brim-code`. AI apps write code into articles as a `code` block, never as rich text.
- **Blocks of the site's own**: `defineBlock({ type, label, fields, component })` in `src/blocks/index.ts`
  (`export const blocks = [...]`) adds a block to the site's `blocks` fields: the editor lists it in **Add a block**
  after Brim's, draws a side panel from its fields (text, textarea, code, number, checkbox, select, url, image), saves
  the values in the item checked against them, and the component receives them as props. A field's `blocks` list
  names it like Brim's; `brim_site` and `brim_block_schema` tell AI apps about it.

### Changed

- **The "Edit this page" button keeps out of the way**: it sits at the bottom centre of the page as a small pill,
  slides away while the page is scrolled down, and comes back when it is scrolled up, when the mouse nears the bottom
  edge, at the end of the page, or when it takes the keyboard focus. Still only for whoever may edit.

## 1.2.3

### Fixed

- **The focus point follows the mouse only while it is held**: it moves at once under the pointer and is saved once,
  when the button is let go, instead of saving and redrawing the page at every step; a release outside the picture
  (over the page) ends the drag. A click gives the point the keyboard focus, so the arrow keys fine-tune it.

### Added

- **AI apps set the focus too**: the MCP tells them how: `focus: { x, y }` in an image field or a gallery,
  `focalPointX` / `focalPointY` in an Image's or image block's settings (saved in the item for an Image bound to one),
  and `imageFocus` beside a page's SEO image in `brim_update_page`. They give it when the subject is not in the middle.

## 1.2.2

### Added

- **Pictures attached in ChatGPT go into the site**: `brim_upload_image` takes a `file` that ChatGPT fills with a picture
  the person attached in the chat (it declares it in `_meta["openai/fileParams"]`), fetches it from the short-lived
  link ChatGPT gives and puts it in the media library, ready for an article. Before, only a public address or base64
  worked, and a chat app cannot pass a picture's bytes.

## 1.2.1

### Added

- **The focus is chosen on the picture**: every image widget (an Image, an image field, gallery and carousel images,
  a page's preview image) shows the picture with a point to click or drag, the part that stays in sight where the site
  crops it. A new picture starts at its middle and asks for it at once; a wide and a square crop preview it. The Image
  block's Crop tab is gone. An image value keeps it as `{ src, alt, focus: { x, y } }`, a page's preview image as
  `imageFocus`; an Image bound to an item's picture saves it in the item, and on an item's page the preview image
  shows the item's picture and its focus until another is chosen. `Image`, a gallery's `image.img`, a carousel's
  `slide.img`, `Listing` cards and menu links apply it, and `focusStyle(image.focus)` from `@brimsites/brimjs/content`
  gives the `style` for the site's own markup.

## 1.2.0

### Added

- **New in the editor's toolbar** starts an item of any content type. One with a page asks in a small dialog for its
  title and the fields it cannot be saved without (those in its address first, e.g. the category of
  `/shop/[category]/[slug]`), showing the address they make, then opens on its page as a private draft. One without a
  page opens its form. The site map, listings and Content start new items the same way.

### Changed

- **The item form in two columns**: what the item says on the left; on the right its status with Publish / Save as
  draft (Unpublish once it is out) and how it is filed: address, image, author, dates and tags, titled Article for an
  `article` type. A required field left empty says so under itself, ⌘S saves, and the address shows as the link it
  makes and follows the title until it is changed. Beside an item's page the same fields come under what it says.
- **Content lists folders only**: the content types, Pages and Form responses; the site's pages moved into Pages.
- An empty select says Choose… instead of showing nothing, and a number field takes numbers.

## 1.1.2

### Changed

- **An AI app connected by signing in publishes nothing on its own**: the pages and items it adds stay private, and its
  changes to what visitors already see wait as drafts in the editor, until the person saves them there or asks the app
  to publish (new tool `brim_publish_drafts`). It is told to publish only when asked in so many words, and every
  change answers an `editUrl`: the editor's page to open, edit and publish. Clients with an access token
  (`brim token add`) save at once, as before.

## 1.1.1

### Fixed

- **AI apps write articles with pictures where they belong**: the MCP tells them that a `richtext` field cannot hold
  pictures, so text with pictures between its paragraphs goes in a `blocks` field as text and image blocks in reading
  order, and to fill each new item's preview picture. `brim_site` (and `/admin/api/types`) names it per type as
  `previewImage`. Before, ChatGPT wrote a whole article into one rich text and could only add a picture after it.

## 1.1.0

### Added

- **AI apps connect to the site's MCP by signing in (OAuth)**: paste `https://your-site.com/admin/mcp` into ChatGPT,
  Claude or any MCP client that signs in, sign in on the site and choose Allow. The app acts as you, with your role,
  and stays connected (it renews its hour-long access token itself) until you disconnect it in the editor's menu
  (**Connected apps**), change your password or are removed. The site serves the OAuth metadata under
  `/.well-known/oauth-*`, registers apps by itself and requires PKCE; `/admin/api/connections` lists and disconnects
  apps, and `/admin/api/info` says `oauth`. Access tokens (`brim token add`) work as before. Database migration 15.

## 1.0.5

### Fixed

- **Astro's integrations directory can find brimjs**: the package carries the `withastro` and `astro-integration`
  keywords that the directory on astro.build looks for on npm, and both packages name what they are for in npm search.

## 1.0.4

### Fixed

- **robots.txt and the sitemap say how long they may be kept** when the site's address is set (robots.txt an hour, the
  sitemap asked again each time). Left unsaid, a CDN kept them as long as it liked: a site moved to a new domain went
  on naming the old one in robots.txt.

## 1.0.3

### Changed

- **The starter opens with a welcome page**: that Brim.js is installed, and the four things to do first. Its samples are
  shorter and say what is true of a new site.

### Fixed

- **A form could not be sent again after a refused attempt** without reloading the page: each new attempt was refused
  as too fast. A wrong answer, or a hurried first try, now only costs that try.
- The words on the starter's buttons could not be read: its rule for links took their color. Its rules for bare
  elements now sit in a layer below Brim's. A site made with 1.0.0 to 1.0.2 changes `a { color: inherit }` in
  `src/styles/global.css` to `a:not([class*="brim-"]) { color: inherit }`.

## 1.0.2

### Fixed

- The packages' homepage and documentation links point to https://brimjs.org, where the site is.

## 1.0.1

### Fixed

- The starter is published as `@brimsites/create-brim`, so a new site starts with `npm create @brimsites/brim@latest`.
  The package's README and `brim init` named the old command, `npm create brim`.

## 1.0.0

The first release, published on npm as `@brimsites/brimjs` (with `@brimsites/create-brim`, `npm create @brimsites/brim`, to start a site). What it does is in
the [README](README.md) and at https://brimjs.org/docs.
