import type { MiddlewareHandler } from "astro";
import config from "virtual:brim/config";
import { itemPageOf } from "../content/content-types.ts";
import { normalizePagePath, pageScope, requestedPage, siteScope, typeScope } from "../content/ids.ts";
import { itemHead } from "../content/item-head.ts";
import { redirectFor } from "../content/redirects.ts";
import { requestUser } from "../server/auth.ts";
import { statsConfigured } from "../config.ts";
import { can } from "../auth/permissions.ts";
import { BrimContext } from "./context.ts";
import { connect } from "./connect.ts";
import { withKeptReads } from "../db/cached.ts";
import { upgradeFieldValues } from "../content/block-values.ts";
import { adoptLanguageScopes } from "../content/language-scopes.ts";
import { prepareImageSizes } from "./media.ts";
import { withEditing } from "./request-state.ts";
import { QueryCollector, collectingQueryReads } from "./query-reads.ts";
import { queryReads } from "./query-store.ts";

/**
 * Brim's own routes (`/admin`, forms, uploads, and the OAuth metadata MCP clients look for under `/.well-known`) check
 * who is asking themselves and show no page content.
 */
const OWN_ROUTES = /^\/(admin|_brim|uploads|\.well-known\/oauth-[a-z-]+)(\/|$)/;
/** The route Brim adds for pages added from templates and the pages of items. */
const TEMPLATE_ROUTE = "/[...page]";

/**
 * Reads every content type's items once when the server starts, while the first visitor's page is drawn, so the
 * listings after it find them in memory (see `ItemStore.listCached`) instead of reading hundreds of items each.
 */
let warming: Promise<void> | undefined;
async function warmItems(brim: Awaited<ReturnType<typeof connect>>): Promise<void> {
  // Texts of fields that became `blocks` are written as blocks first, so the lists read them as they now are.
  await upgradeFieldValues(brim.db, config.contentTypes);
  for (const type of config.contentTypes) {
    await brim.items.listCached(type.key).catch(() => undefined);
  }
}

/**
 * Gives every page its content and decides who sees private pages and the editor's markers:
 * everyone in dev, signed-in users on the server, nobody in a static build.
 */
export const onRequest: MiddlewareHandler = async (context, next) => {
  const { pathname } = context.url;
  if (config.mode === "server" && OWN_ROUTES.test(pathname)) return next();

  // Ways into the editor nobody has to remember: `?edit` on any page opens that page in it, and `/edit` (unless the
  // site has a page of its own there) opens it on the home page. A static build has no editor to open.
  if (config.mode !== "static" && !context.isPrerendered && !OWN_ROUTES.test(pathname)) {
    if (context.url.searchParams.has("edit")) return editorRedirect(pathname);
    if (normalizePagePath(pathname) === "/edit" && context.routePattern !== "/edit") return editorRedirect("/");
  }

  return withKeptReads(() => drawPage(context, next), context.request);
};

/**
 * Draws a visitor's page. Each read below is a round trip on a remote database: they are asked together, and kept
 * between visits until the content changes (see `withKeptReads`), so a visit usually costs one small query.
 */
async function drawPage(context: Parameters<MiddlewareHandler>[0], next: Parameters<MiddlewareHandler>[1]) {
  const { pathname } = context.url;
  const address = requestedPage(pathname, context.routePattern);
  const brim = await connect(config.databaseUrl, config.authToken);
  // A site that just turned languages on reads what was saved before as its default language's.
  if (config.locales) await adoptLanguageScopes(brim.db, config.locales.defaultLocale);
  if (config.mode === "server" && !warming) warming = warmItems(brim);
  if (config.mode === "dev") await upgradeFieldValues(brim.db, config.contentTypes);
  // A page rendered at build time has no visitor, and so no headers to read; a static build has no server to answer
  // a redirect.
  const live = config.mode !== "static" && !context.isPrerendered;
  const signedIn = config.mode === "server" && !context.isPrerendered;

  // What the owner changes on an item's page belongs to its type's template, shared by every item. A page written
  // in code keeps its own, even at an address under the type's slug. The item's visibility decides who sees it.
  const itemPage =
    context.routePattern === TEMPLATE_ROUTE ? itemPageOf(config.contentTypes, address, config.locales) : undefined;
  const locale = context.currentLocale;
  const scope = itemPage ? typeScope(itemPage.type.key, locale) : pageScope(address);
  const scopes = [siteScope(locale), scope];

  const [redirects, user, page, saved, item] = await Promise.all([
    live ? brim.content.redirects() : undefined,
    signedIn ? requestUser(brim, context.request) : undefined,
    brim.content.page(address),
    brim.content.loadNodes(scopes),
    itemPage ? brim.items.bySlug(itemPage.type.key, itemPage.slug, { locale: itemPage.locale }) : undefined,
    // `imageSources` gives uploads their width and height from what the media library measured.
    prepareImageSizes(brim.db, config.mode === "static" || context.isPrerendered),
  ]);

  // An old address the owner redirected answers before any page.
  const redirect = redirects && redirectFor(redirects, pathname, context.url.search);
  if (redirect) return redirect;
  const editing = config.mode === "dev" || (signedIn && user !== undefined);

  // The editor draws the page in a frame, with the changes nobody has saved yet; on the server any other visit shows
  // what is saved. In dev a page has no headers to tell (it is prerendered), and only its developer visits it.
  const preview =
    config.mode === "dev" || (signedIn && editing && context.request.headers.get("sec-fetch-dest") === "iframe");
  if (!editing && !itemPage && page.visibility === "private") {
    return new Response(null, { status: 404 });
  }

  const nodes = preview ? await brim.drafts.overlayNodes(saved, scopes) : saved;
  const seo = preview ? await brim.drafts.overlaySeo(page.path, page.seo) : page.seo;
  // What search engines and shared links are told of an item, unless the owner or the page's code says otherwise.
  const shown = item && preview ? await brim.drafts.overlayItem(item) : item;
  const head =
    shown && itemPage
      ? await itemHead(itemPage.type, shown, {
          types: config.contentTypes,
          publishedItems: (type) => brim.items.listCached(type, { publishedOnly: true }),
          locales: config.locales,
        })
      : undefined;
  context.locals.brim = new BrimContext(scope, locale, nodes, editing, seo, head, preview);
  // What the page reads of its address's query, noted while it is drawn (its blocks, `readsQuery`), so the server
  // can tell a host which parameters each page reads (see `QueryReads`). Only for pages a visitor gets on the server.
  const reads = signedIn && context.request.method === "GET" ? new QueryCollector() : undefined;
  const draw = () => withEditing(editing, next, locale, preview);
  const drawn = reads ? await collectingQueryReads(reads, draw) : await draw();
  // Whoever may edit gets the button: everyone on the dev server, signed-in users on the live site (whose pages are
  // never cached for others, see below). Visitors and a static copy never have it.
  // The page's views only for someone signed in whose role may read them: never for an anonymous visit, also on the
  // dev server, where the button itself is there for everyone.
  const viewer =
    editing && !context.isPrerendered && statsOn()
      ? (user ?? (config.mode === "dev" ? await requestUser(brim, context.request) : undefined))
      : undefined;
  const showViews = viewer !== undefined && can(viewer, "stats");
  // Who can see the page (or the item it draws) shows on the button, as in the editor's bar, with a menu to change it
  // for whoever's role may publish.
  const target = editing && !context.isPrerendered ? visibilityTargetOf(page, itemPage, item) : undefined;
  const publisher =
    target && (user ?? (config.mode === "dev" ? (viewer ?? (await requestUser(brim, context.request))) : undefined));
  const status = target && { target, publish: publisher !== undefined && can(publisher, "publish") };
  const response =
    editing && !context.isPrerendered
      ? await withEditButton(drawn, context.request, address, showViews, status)
      : drawn;
  // What an editor sees must never be stored and shown to visitors.
  if (signedIn && editing) response.headers.set("cache-control", "private, no-store");
  return reads ? learnWhenDrawn(response, pathname, reads, brim.db) : response;
}

/**
 * Remembers what a page read once it is drawn whole: Astro streams a page, and the blocks further down it run as it
 * is sent. Only a page a host would keep (200, not private) teaches anything, and only when no code of the site
 * reads the query without saying so, unless the page itself said what it reads (`readsQuery`).
 */
function learnWhenDrawn(
  response: Response,
  pathname: string,
  reads: QueryCollector,
  db: Parameters<typeof queryReads>[0],
): Response {
  if (response.status !== 200 || /private|no-store/i.test(response.headers.get("cache-control") ?? "")) return response;
  const learn = () => {
    if (!config.learnQuery && !reads.bySite) return;
    void queryReads(db)
      .record(pathname, reads.read)
      .catch(() => undefined);
  };
  if (!response.body) {
    learn();
    return response;
  }
  const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ flush: learn }));
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
}

/** Whether the site has visitor statistics, read once: the environment does not change while the server runs. */
let stats: boolean | undefined;
const statsOn = (): boolean => (stats ??= config.mode !== "static" && statsConfigured(config.stats));

/** The editor, opened on a page of the site. */
function editorRedirect(pathname: string): Response {
  const page = normalizePagePath(pathname);
  return new Response(null, {
    status: 302,
    headers: { location: `/admin/edit${page === "/" ? "" : page}`, "cache-control": "no-store" },
  });
}

/** Who can see what a page shows, and what changes it: the page itself, or the item an item page draws. */
type VisibilityTarget = { visibility: "private" | "published" } & (
  { kind: "page"; path: string } | { kind: "item"; id: string }
);

function visibilityTargetOf(
  page: { path: string; visibility: "private" | "published" },
  itemPage: unknown,
  item: { id: string; visibility: "private" | "published" } | undefined,
): VisibilityTarget | undefined {
  if (itemPage) return item && { kind: "item", id: item.id, visibility: item.visibility };
  return { kind: "page", path: page.path, visibility: page.visibility };
}

/**
 * A floating "Edit this page" button on every page someone who may edit opens in the browser (anyone on the dev
 * server, a signed-in user on the live site), so nobody has to know the editor's address. Not inside the editor's
 * own frame (the browser says it draws a frame), and never for visitors or in a static copy.
 *
 * It sits at the bottom centre and keeps out of the way: it slides away while the page is scrolled down and comes
 * back when it is scrolled up, when the pointer nears the bottom edge, at the end of the page, or when it takes the
 * keyboard focus. Without its script (a site's CSP) it simply stays.
 *
 * With `stats` (the site reads visitor statistics, see `StatsOptions`) it also shows how often the page was seen in
 * the last 30 days, asked from the editor's API by the browser once the page is there. It is given only to someone
 * signed in with the `stats` permission, and until the numbers come (or when the page has no visits) nothing shows.
 *
 * Beside it (`status`), as in the editor's bar, whether the page (or the item it draws) is Public or Private; for
 * someone whose role may publish it opens a menu that makes it public or private through the editor's API, without
 * leaving the page.
 */
async function withEditButton(
  response: Response,
  request: Request,
  pathname: string,
  stats = false,
  status?: { target: VisibilityTarget; publish: boolean },
): Promise<Response> {
  const type = response.headers.get("content-type") ?? "";
  if (!type.includes("text/html") || response.status !== 200) return response;
  if (request.headers.get("sec-fetch-dest") === "iframe") return response;
  const html = await response.text();
  const page = normalizePagePath(pathname);
  const views = stats ? "<span data-brim-edit-views hidden></span>" : "";
  const link = `<a href="/admin/edit${page === "/" ? "" : page}" data-brim-edit-link title="Only you see this: open this page in the editor">${EDIT_ICON}<span>Edit this page</span>${views}</a>`;
  const button =
    `<div data-brim-edit-button${status?.target.visibility === "private" ? " data-private" : ""}>${link}${status ? visibilityMenu(status.target, status.publish) : ""}</div>` +
    `${EDIT_BUTTON_STYLE}${EDIT_BUTTON_SCRIPT}${stats ? viewsScript(page) : ""}${status?.publish ? VISIBILITY_SCRIPT : ""}`;
  const body = html.includes("</body>")
    ? html.replace(/<\/body>(?![\s\S]*<\/body>)/, `${button}</body>`)
    : html + button;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}

const EDIT_ICON =
  '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';

/** A value put in a double-quoted HTML attribute. */
function escapeAttribute(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

// Its own look, whatever the site's CSS: every rule is scoped to the button and marked important where a site's
// global styles for links and buttons could reach it.
const EDIT_BUTTON_STYLE = `<style>
[data-brim-edit-button]{position:fixed;left:50%;bottom:calc(20px + env(safe-area-inset-bottom,0px));z-index:2147483647;
display:inline-flex!important;align-items:stretch;border-radius:999px;white-space:nowrap;
background:rgba(24,24,27,.86);color:#fff!important;font:600 14px/1 system-ui,-apple-system,sans-serif;letter-spacing:.01em;
border:1px solid rgba(255,255,255,.14);box-shadow:0 8px 30px rgba(0,0,0,.28),0 1px 2px rgba(0,0,0,.2);
-webkit-backdrop-filter:blur(12px) saturate(1.4);backdrop-filter:blur(12px) saturate(1.4);
transform:translate(-50%,0);opacity:1;transition:transform .28s cubic-bezier(.2,.8,.2,1),opacity .2s ease,background .15s ease}
body:has(astro-dev-toolbar) [data-brim-edit-button]{bottom:calc(72px + env(safe-area-inset-bottom,0px))}
[data-brim-edit-button]:hover{background:rgba(24,24,27,.96)}
[data-brim-edit-button][data-private]{background:rgba(46,18,20,.9);border-color:rgba(239,68,68,.45);
box-shadow:0 8px 30px rgba(0,0,0,.28),0 0 0 3px rgba(239,68,68,.12)}
[data-brim-edit-button][data-private]:hover{background:rgba(52,20,22,.97)}
[data-brim-edit-button][data-private] [data-brim-edit-state] i{background:#ff6b6b;box-shadow:0 0 0 3px rgba(255,107,107,.3)}
[data-brim-edit-link]{display:inline-flex!important;align-items:center;gap:8px;padding:10px 18px 10px 15px;
color:#fff!important;font:inherit!important;text-decoration:none!important;border-radius:999px}
[data-brim-edit-button] :focus-visible{outline:2px solid #ff6928!important;outline-offset:-2px}
[data-brim-edit-status]{position:relative;display:inline-flex!important;align-items:center;padding:0 6px 0 4px;
border-left:1px solid rgba(255,255,255,.2)}
[data-brim-edit-state]{all:unset;display:inline-flex!important;align-items:center;gap:7px;padding:7px 10px;border-radius:999px;
color:#fff!important;font:600 13px/1 system-ui,-apple-system,sans-serif;cursor:pointer}
span[data-brim-edit-state]{cursor:default}
button[data-brim-edit-state]:hover,[data-brim-edit-state][aria-expanded="true"]{background:rgba(255,255,255,.12)}
[data-brim-edit-state] i{width:8px;height:8px;border-radius:50%;background:#ef4444}
[data-brim-edit-state] i[data-state="published"]{background:#22c55e}
[data-brim-edit-state] svg{opacity:.7}
[data-brim-edit-menu]{position:absolute;bottom:calc(100% + 10px);right:0;display:flex;flex-direction:column;min-width:220px;
padding:4px;border-radius:10px;background:rgba(24,24,27,.97);border:1px solid rgba(255,255,255,.14);
box-shadow:0 8px 30px rgba(0,0,0,.32);font:500 13px/1.3 system-ui,-apple-system,sans-serif}
[data-brim-edit-menu][hidden]{display:none!important}
[data-brim-edit-menu] button{all:unset;display:flex!important;align-items:center;justify-content:space-between;gap:12px;
padding:9px 10px;border-radius:6px;color:#fff!important;cursor:pointer}
[data-brim-edit-menu] button:hover,[data-brim-edit-menu] button:focus-visible{background:rgba(255,105,40,.18)}
[data-brim-edit-menu] small{color:rgba(255,255,255,.55);font:400 11px/1.3 system-ui,-apple-system,sans-serif}
[data-brim-edit-menu] button[disabled]{opacity:.6;cursor:progress}
[data-brim-edit-button][data-hidden]{transform:translate(-50%,calc(100% + 40px));opacity:0;pointer-events:none}
@media (max-width:420px){[data-brim-edit-button]:has([data-brim-edit-status]) [data-brim-edit-link]>span:not([data-brim-edit-views]){display:none}}
@media (prefers-reduced-motion:reduce){[data-brim-edit-button],[data-brim-edit-button][data-hidden]{transition:opacity .15s ease;transform:translate(-50%,0)}}
@media print{[data-brim-edit-button]{display:none!important}}
</style>`;

// Hidden while the page is read downwards; shown again when it is wanted.
const EDIT_BUTTON_SCRIPT = `<script>(()=>{const b=document.querySelector("[data-brim-edit-button]");if(!b)return;
let last=scrollY,shown=true;const show=v=>{if(v===shown)return;shown=v;v?b.removeAttribute("data-hidden"):b.setAttribute("data-hidden","")};
const atEnd=()=>innerHeight+scrollY>=document.documentElement.scrollHeight-80;
addEventListener("scroll",()=>{const y=scrollY,d=y-last;if(Math.abs(d)<6)return;last=y;
show(d<0||y<80||atEnd()||b.matches(":focus-within"))},{passive:true});
addEventListener("pointermove",e=>{if(e.pointerType==="mouse"&&e.clientY>innerHeight-110)show(true)},{passive:true});
b.addEventListener("focusin",()=>show(true))})();</script>`;

const CHEVRON =
  '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>';

/** Public or Private, as in the editor's bar; a menu to change it when `publish`. */
function visibilityMenu(target: VisibilityTarget, publish: boolean): string {
  const isPublic = target.visibility === "published";
  const state = `<i data-state="${target.visibility}" aria-hidden="true"></i><span>${isPublic ? "Public" : "Private"}</span>`;
  const title = isPublic ? "Visitors see this page" : "Only people signed in to the editor see this page";
  if (!publish) return `<span data-brim-edit-status><span data-brim-edit-state title="${title}">${state}</span></span>`;
  return (
    `<span data-brim-edit-status data-target="${escapeAttribute(JSON.stringify(target))}">` +
    `<button type="button" data-brim-edit-state aria-haspopup="menu" aria-expanded="false" title="${title}">${state}${CHEVRON}</button>` +
    `<span role="menu" data-brim-edit-menu hidden><button type="button" role="menuitem">` +
    `<span>${isPublic ? "Make Private" : "Make Public"}</span><small>${isPublic ? "Only in the editor" : "On the public site"}</small>` +
    `</button></span></span>`
  );
}

// The menu opens above the button; its one choice changes who can see the page through the editor's API, as the
// editor's "Make Public" does, and the page is drawn again as it now is.
const VISIBILITY_SCRIPT = `<script>(()=>{const s=document.querySelector("[data-brim-edit-status][data-target]");if(!s||!window.fetch)return;
const t=s.querySelector("[data-brim-edit-state]"),m=s.querySelector("[data-brim-edit-menu]"),c=m.querySelector("button");
const open=v=>{m.hidden=!v;t.setAttribute("aria-expanded",String(v));if(v)c.focus()};
t.addEventListener("click",()=>open(m.hidden));
document.addEventListener("click",e=>{if(!s.contains(e.target))open(false)});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!m.hidden){open(false);t.focus()}});
c.addEventListener("click",()=>{let g;try{g=JSON.parse(s.dataset.target)}catch{return}
const visibility=g.visibility==="published"?"private":"published",item=g.kind==="item";
c.disabled=true;
fetch(item?"/admin/api/items/visibility":"/admin/api/pages",{method:"PUT",credentials:"same-origin",
headers:{"content-type":"application/json",accept:"application/json"},
body:JSON.stringify(item?{id:g.id,visibility}:{path:g.path,visibility})})
.then(r=>r.ok?location.reload():r.json().catch(()=>({})).then(a=>{throw new Error(a.error||"Could not change it ("+r.status+")")}))
.catch(e=>{c.disabled=false;alert(e.message)})})})();</script>`;

/**
 * Fills the button's views: the number of the last 30 days, without a chart (the editor has those). JSON in a script
 * is kept from closing it (`<` written as `\u003c`).
 */
function viewsScript(page: string): string {
  const path = JSON.stringify(page).replaceAll("<", "\\u003c");
  return `${VIEWS_STYLE}<script>(()=>{const v=document.querySelector("[data-brim-edit-views]");if(!v||!window.fetch)return;
fetch("/admin/api/stats/page?days=30&path="+encodeURIComponent(${path}),{credentials:"same-origin",headers:{accept:"application/json"}})
.then(r=>r.ok?r.json():null).then(a=>{const s=a&&a.stats;if(!s||!(s.views>0))return;
const n=new Intl.NumberFormat(undefined,{notation:"compact",maximumFractionDigits:1}).format(s.views);
const full=new Intl.NumberFormat().format(s.views);
v.innerHTML="<b>"+n+"</b><span>views</span>";
const t=full+(s.views===1?" view":" views")+" of this page in the last 30 days"+(a.source?" ("+a.source+")":"");
v.title=t;v.setAttribute("aria-label",t);v.hidden=false}).catch(()=>{})})();</script>`;
}

const VIEWS_STYLE = `<style>
[data-brim-edit-views]{display:inline-flex!important;align-items:center;gap:6px;margin-left:5px;padding-left:12px;
border-left:1px solid rgba(255,255,255,.2);color:rgba(255,255,255,.72);font-weight:500;font-variant-numeric:tabular-nums;
animation:brim-views-in .35s ease both}
[data-brim-edit-views][hidden]{display:none!important}
[data-brim-edit-views] b{color:#fff;font-weight:650}
@keyframes brim-views-in{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){[data-brim-edit-views]{animation:none}}
</style>`;
