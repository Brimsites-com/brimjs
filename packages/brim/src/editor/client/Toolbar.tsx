import { useState } from "react";
import type { ContentType, PageStats, SitePage, User, Visibility } from "./api.ts";
import {
  ChevronDownIcon,
  DesktopIcon,
  EyeIcon,
  FolderIcon,
  MobileIcon,
  MoreIcon,
  PageIcon,
  PlusIcon,
  RedoIcon,
  SettingsIcon,
  TabletIcon,
  TemplateIcon,
  UndoIcon,
} from "./icons.tsx";
import { Menu } from "./Menu.tsx";
import { Sparkline, compactNumber } from "./StatsPanel.tsx";
import { type Theme, useTheme } from "./theme.ts";

export type Viewport = "desktop" | "tablet" | "mobile";

export interface LanguageChoice {
  current: string;
  options: { code: string; path: string; exists: boolean }[];
  /** Whether this page's text can be copied into the other languages: a page's can, an item's is its own. */
  copy: boolean;
}

export interface SaveStatus {
  state: "idle" | "saving" | "saved" | "error";
  message?: string;
}

const VIEWPORTS = [
  { value: "desktop", label: "Desktop · 992px and up", Icon: DesktopIcon },
  { value: "tablet", label: "Tablet · 480–991px", Icon: TabletIcon },
  { value: "mobile", label: "Mobile · 479px and below", Icon: MobileIcon },
] as const;

const STATUS_TEXT: Record<SaveStatus["state"], string> = {
  idle: "",
  saving: "",
  saved: "All changes saved",
  error: "Could not save",
};

/**
 * Changes wait in a draft only the editor shows until they are saved. `count` is how many there are on the whole
 * site; undo and redo step through the ones made in this window.
 */
export interface DraftControls {
  count: number;
  /** Text typed on the page that is not in the drafts yet: Save saves it first. */
  typing: boolean;
  saving: boolean;
  /** Saves every draft; true once all of them are saved. */
  onSave: () => Promise<boolean>;
  onDiscard: () => void;
  onUndo?: (() => void) | undefined;
  onRedo?: (() => void) | undefined;
}

/** Set once the owner chose to leave without saving, so the browser's own "Leave site?" does not ask a second time. */
let leaveChosen = false;
export const leavingChosen = (): boolean => leaveChosen;

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? "⌘" : "Ctrl+";

/** A page added from a template has its own title; otherwise `/about/team` → `Team`. */
export function pageTitle(path: string, title?: string): string {
  if (title) return title;
  const segment = path.split("/").filter(Boolean).at(-1);
  if (!segment) return "Home";
  return segment.charAt(0).toUpperCase() + segment.slice(1).replaceAll("-", " ");
}

/** The editor's top bar: where you are, who can see it, the preview size, and the page's own settings. */
export function Toolbar({
  user,
  page,
  viewport,
  status,
  drafts,
  siteMapOpen,
  pageSettingsOpen,
  onSiteMap,
  onContent,
  newTypes = [],
  onNew,
  onViewport,
  onVisibility,
  onPageSettings,
  onSiteSettings,
  onChangePassword,
  onConnectedApps,
  onHistory,
  onSignOut,
  languages,
  onLanguage,
  template,
  onEditTemplate,
  views,
  statsOpen = false,
  onStats,
}: {
  user: User;
  page: SitePage;
  viewport: Viewport;
  status: SaveStatus;
  drafts: DraftControls;
  siteMapOpen: boolean;
  pageSettingsOpen: boolean;
  onSiteMap: () => void;
  /** Opens the content browser: the site's content types and their items. */
  onContent: () => void;
  /** The content types a new item can be started of from here; none hides the New menu. */
  newTypes?: ContentType[];
  onNew?: ((type: string) => void) | undefined;
  onViewport: (viewport: Viewport) => void;
  onVisibility: (visibility: Visibility) => void;
  onPageSettings: () => void;
  /** Absent for editors: Site Settings are the owners'. */
  onSiteSettings?: (() => void) | undefined;
  /** Opens the form to change one's own password; absent when the user signed in another way (an access token). */
  onChangePassword?: (() => void) | undefined;
  /** Opens the AI apps connected to the site's MCP, and the address to connect one. */
  onConnectedApps: () => void;
  /** Opens the site's history: what changed lately, and taking a change back. */
  onHistory: () => void;
  onSignOut: () => void;
  /** The page's language and the same page in the site's other languages; absent on a site with one language. */
  languages?: LanguageChoice | undefined;
  /** `fill`: copy this page's text into that language where it has none, then open it. */
  onLanguage?: (code: string, fill: boolean) => void;
  /** Set while a content type's template is edited: the bar names it and offers to go back to the item. */
  template?: { title: string; note: string; onDone: () => void } | undefined;
  /** Set on the page of an item whose type's template can be edited. */
  onEditTemplate?: (() => void) | undefined;
  /** This page's views of the last 30 days, when the site has statistics and the page was seen. */
  views?: PageStats | null | undefined;
  statsOpen?: boolean;
  /** Opens the site's statistics; absent when the site has none, or the user may not read them. */
  onStats?: (() => void) | undefined;
}) {
  const isPublic = page.visibility === "published";
  /** The eye was pressed with unsaved changes: the page as visitors see it would not show them. */
  const [leaving, setLeaving] = useState(false);
  const unsaved = drafts.count > 0 || drafts.typing;
  const view = (): void => {
    leaveChosen = true;
    window.location.assign(page.path);
  };

  return (
    <header className="brim-editor-toolbar">
      <div className="toolbar-zone toolbar-zone-left">
        {template ? (
          <>
            <span className="toolbar-template">
              <strong>{template.title}</strong>
              {template.note}
            </span>
            <button type="button" className="brim-toolbar-btn brim-toolbar-btn--outline" onClick={template.onDone}>
              Done
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="breadcrumb-page-trigger"
              aria-expanded={siteMapOpen}
              aria-label="Site map"
              title="Site map"
              onClick={onSiteMap}
            >
              <span className="breadcrumb-page-icon">
                <PageIcon />
              </span>
              <span className="breadcrumb-page-title">{pageTitle(page.path, page.title)}</span>
              <ChevronDownIcon />
            </button>
            {languages && (
              <Menu
                label="Language of this page"
                className="brim-toolbar-btn brim-toolbar-btn--outline toolbar-language"
                trigger={
                  <>
                    {languages.current.toUpperCase()}
                    <ChevronDownIcon />
                  </>
                }
              >
                {(close) => (
                  <>
                    {languages.options.map((option) => (
                      <button
                        key={option.code}
                        type="button"
                        role="menuitem"
                        className="brim-editor-menu__item"
                        aria-current={option.code === languages.current ? "true" : undefined}
                        onClick={() => {
                          close();
                          if (option.code !== languages.current) onLanguage?.(option.code, false);
                        }}
                      >
                        <span>{option.code.toUpperCase()}</span>
                        <code>
                          {option.code === languages.current
                            ? "This page"
                            : option.exists
                              ? option.path
                              : `Translate into ${option.code.toUpperCase()}`}
                        </code>
                      </button>
                    ))}
                    {languages.copy &&
                      languages.options.some((option) => option.code !== languages.current && option.exists) && (
                        <div className="brim-editor-menu__separator" />
                      )}
                    {languages.options
                      .filter((option) => languages.copy && option.code !== languages.current && option.exists)
                      .map((option) => (
                        <button
                          key={`copy-${option.code}`}
                          type="button"
                          role="menuitem"
                          className="brim-editor-menu__item"
                          onClick={() => {
                            close();
                            onLanguage?.(option.code, true);
                          }}
                        >
                          <span>Copy this page's text to {option.code.toUpperCase()}</span>
                          <code>Only where {option.code.toUpperCase()} has none yet</code>
                        </button>
                      ))}
                  </>
                )}
              </Menu>
            )}
            <button
              type="button"
              className="brim-toolbar-btn brim-toolbar-btn--outline"
              title="Content: the site's content types and their items"
              aria-label="Content"
              onClick={onContent}
            >
              <FolderIcon />
              <span className="brim-toolbar-label">Content</span>
            </button>
            {onNew && newTypes.length > 0 && (
              <Menu
                label="New content"
                className="brim-toolbar-btn brim-toolbar-btn--outline"
                trigger={
                  <>
                    <PlusIcon />
                    <span className="brim-toolbar-label">New</span>
                  </>
                }
              >
                {(close) =>
                  newTypes.map((type) => (
                    <button
                      key={type.key}
                      type="button"
                      role="menuitem"
                      className="brim-editor-menu__item"
                      onClick={() => {
                        close();
                        onNew(type.key);
                      }}
                    >
                      <span>{type.singular}</span>
                    </button>
                  ))
                }
              </Menu>
            )}
            <span className="toolbar-zone-divider" />
            <Menu
              label="Who can see this page"
              className="toolbar-status-pill"
              trigger={
                <>
                  <span className="toolbar-status-dot" data-state={page.visibility} />
                  <span className="toolbar-status-text">{isPublic ? "Public" : "Private"}</span>
                  <ChevronDownIcon />
                </>
              }
            >
              {(close) => (
                <button
                  type="button"
                  role="menuitem"
                  className="brim-editor-menu__item"
                  onClick={() => {
                    close();
                    onVisibility(isPublic ? "private" : "published");
                  }}
                >
                  <span>{isPublic ? "Make Private" : "Make Public"}</span>
                  <code>{isPublic ? "Only in the editor" : "On the public site"}</code>
                </button>
              )}
            </Menu>
            {views && views.views > 0 && (
              <button
                type="button"
                className="toolbar-views-pill"
                aria-pressed={statsOpen}
                aria-label={`${views.views} views in the last 30 days: open statistics`}
                title={`${views.views.toLocaleString()} ${views.views === 1 ? "view" : "views"} in the last 30 days, ${views.daily
                  .slice(-7)
                  .reduce((sum, day) => sum + day.views, 0)
                  .toLocaleString()} in the last 7. Open statistics`}
                onClick={onStats}
              >
                <Sparkline values={views.daily.map((day) => day.views)} width={34} height={14} />
                <span className="toolbar-views-count">{compactNumber(views.views)}</span>
                <span className="toolbar-views-label">views</span>
              </button>
            )}
            {onEditTemplate && (
              <button
                type="button"
                className="brim-toolbar-btn brim-toolbar-btn--outline"
                title="Edit template: change what every item of this type shows"
                aria-label="Edit template"
                onClick={onEditTemplate}
              >
                <TemplateIcon />
                <span className="brim-toolbar-label">Edit template</span>
              </button>
            )}
          </>
        )}
        <span className="brim-editor-autosave" role="status" data-state={status.state} title={status.message}>
          {status.state === "error"
            ? (status.message ?? STATUS_TEXT.error)
            : drafts.count > 0
              ? `${drafts.count} unsaved ${drafts.count === 1 ? "change" : "changes"}`
              : STATUS_TEXT[status.state]}
        </span>
      </div>

      <div className="toolbar-zone toolbar-zone-center">
        <div className="device-preview-pill" role="group" aria-label="Preview size">
          {VIEWPORTS.map(({ value, label, Icon }) => (
            <button
              key={value}
              type="button"
              className="brim-toolbar-btn brim-toolbar-btn--icon"
              aria-pressed={viewport === value}
              aria-label={label}
              title={label}
              onClick={() => onViewport(value)}
            >
              <Icon />
            </button>
          ))}
        </div>
      </div>

      <div className="toolbar-zone toolbar-zone-right">
        <button
          type="button"
          className="brim-toolbar-btn brim-toolbar-btn--icon"
          aria-label="Undo"
          title={`Undo (${MOD}Z)`}
          disabled={!drafts.onUndo}
          onClick={drafts.onUndo}
        >
          <UndoIcon />
        </button>
        <button
          type="button"
          className="brim-toolbar-btn brim-toolbar-btn--icon toolbar-redo"
          aria-label="Redo"
          title={`Redo (${isMac ? "⇧⌘Z" : "Ctrl+Y"})`}
          disabled={!drafts.onRedo}
          onClick={drafts.onRedo}
        >
          <RedoIcon />
        </button>
        {drafts.count > 0 && (
          <button
            type="button"
            className="brim-toolbar-btn brim-toolbar-btn--outline"
            title="Throw away every unsaved change"
            disabled={drafts.saving}
            onClick={drafts.onDiscard}
          >
            Discard
          </button>
        )}
        <button
          type="button"
          className="brim-toolbar-btn brim-toolbar-btn--action brim-toolbar-save"
          title={drafts.count > 0 || drafts.typing ? `Save, so visitors see the changes (${MOD}S)` : "Nothing to save"}
          disabled={(drafts.count === 0 && !drafts.typing) || drafts.saving}
          onClick={() => void drafts.onSave()}
        >
          {drafts.saving ? "Saving…" : "Save"}
        </button>
        <span className="toolbar-separator" />
        <a
          className="brim-toolbar-btn brim-toolbar-btn--icon toolbar-preview"
          // Back to the page as visitors see it, in this tab: its "Edit this page" button comes back here.
          href={page.path}
          title="View the page"
          aria-label="View the page"
          onClick={(event) => {
            if (!unsaved || event.metaKey || event.ctrlKey || event.shiftKey) return;
            event.preventDefault();
            setLeaving(true);
          }}
        >
          <EyeIcon />
        </a>
        {leaving && (
          <div className="cb-modal-overlay" onClick={() => setLeaving(false)}>
            <div
              className="cb-modal"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="brim-leave-title"
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => event.key === "Escape" && setLeaving(false)}
            >
              <h3 id="brim-leave-title">Save before viewing the page?</h3>
              <p>
                {drafts.count > 0
                  ? `You have ${drafts.count} unsaved ${drafts.count === 1 ? "change" : "changes"}.`
                  : "You are still typing a change."}{" "}
                Visitors only see them once you save. If you don't, they wait here as a draft.
              </p>
              <div className="cb-modal-actions">
                <button type="button" className="cb-toolbar-btn" onClick={() => setLeaving(false)}>
                  Cancel
                </button>
                <button type="button" className="cb-toolbar-btn" onClick={view}>
                  View without saving
                </button>
                <button
                  type="button"
                  className="cb-new-btn"
                  autoFocus
                  disabled={drafts.saving}
                  onClick={() => void drafts.onSave().then((saved) => saved && view())}
                >
                  {drafts.saving ? "Saving…" : "Save and view"}
                </button>
              </div>
            </div>
          </div>
        )}
        <span className="toolbar-separator" />
        {!template && (
          <button
            type="button"
            className="brim-toolbar-btn brim-toolbar-btn--icon"
            aria-pressed={pageSettingsOpen}
            aria-label="Page settings"
            title="Page settings"
            onClick={onPageSettings}
          >
            <SettingsIcon />
          </button>
        )}
        <Menu label="Account" className="brim-toolbar-btn brim-toolbar-btn--icon" align="end" trigger={<MoreIcon />}>
          {(close) => (
            <>
              <p className="brim-editor-menu__note">{user.email}</p>
              <div className="brim-editor-menu__separator" />
              <button
                type="button"
                role="menuitem"
                className="brim-editor-menu__item"
                onClick={() => {
                  close();
                  onHistory();
                }}
              >
                History
              </button>
              {onStats && (
                <button
                  type="button"
                  role="menuitem"
                  className="brim-editor-menu__item"
                  onClick={() => {
                    close();
                    onStats();
                  }}
                >
                  Statistics
                </button>
              )}
              {onSiteSettings && (
                <button
                  type="button"
                  role="menuitem"
                  className="brim-editor-menu__item"
                  onClick={() => {
                    close();
                    onSiteSettings();
                  }}
                >
                  Site settings
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="brim-editor-menu__item"
                onClick={() => {
                  close();
                  onConnectedApps();
                }}
              >
                Connected apps
              </button>
              <ThemeChoice />
              <div className="brim-editor-menu__separator" />
              {onChangePassword && (
                <button
                  type="button"
                  role="menuitem"
                  className="brim-editor-menu__item"
                  onClick={() => {
                    close();
                    onChangePassword();
                  }}
                >
                  Change password
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="brim-editor-menu__item"
                onClick={() => {
                  close();
                  onSignOut();
                }}
              >
                Sign out
              </button>
            </>
          )}
        </Menu>
      </div>
    </header>
  );
}

const THEMES: { value: Theme; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** Light, dark, or as the system is: the editor's own appearance, remembered in this browser. */
function ThemeChoice() {
  const [theme, setTheme] = useTheme();
  return (
    <div className="brim-editor-menu__theme" role="group" aria-label="Appearance">
      <span className="brim-editor-menu__theme-label">Appearance</span>
      <div className="brim-editor-menu__theme-options">
        {THEMES.map((option) => (
          <button
            key={option.value}
            type="button"
            role="menuitemradio"
            aria-checked={theme === option.value}
            className="brim-editor-menu__theme-option"
            onClick={() => setTheme(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
