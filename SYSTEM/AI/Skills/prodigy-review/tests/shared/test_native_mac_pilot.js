"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "../../../../../..");
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");

test("Mac Home renders one source list and grouped rows instead of floating cards", () => {
  const sections = read("SYSTEM/Views/home-sections.js");
  const styles = read("SYSTEM/Views/home-styles.js");

  assert.match(sections, /home-native-sidebar-label/);
  assert.match(sections, /home-native-sidebar-group/);
  assert.match(styles, /\.prodigy-home\.home-wide \.home-ws-dock[\s\S]*?border-radius:\s*var\(--ke-radius-none\)/);
  assert.match(styles, /\.prodigy-home\.home-wide \.home-native-group[\s\S]*?border-block-end:\s*var\(--ke-border-width\)\s+solid\s+var\(--ke-color-border\)/);
  assert.match(styles, /\.prodigy-home\.home-wide \.home-card[\s\S]*?border-radius:\s*var\(--ke-radius-none\)[\s\S]*?background:\s*transparent/);
  assert.match(styles, /\.prodigy-app-shell\[data-workspace-id="home"\][\s\S]*?\.prodigy-workspace-title\s*\{[\s\S]*?display:\s*none/);
});

test("iPad Home places workspace shortcuts after the main content", () => {
  const styles = read("SYSTEM/Views/home-styles.js");
  const view = read("SYSTEM/Views/home-view.js");

  assert.match(
    styles,
    /\.prodigy-app-shell\[data-tier="medium"\] \.prodigy-home \.home-mc-stack\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\);[\s\S]*?grid-template-areas:[\s\S]*?"capture"[\s\S]*?"action"[\s\S]*?"context"[\s\S]*?"microlog"[\s\S]*?"fold"[\s\S]*?"dock";/,
  );
  assert.match(
    styles,
    /\.prodigy-app-shell\[data-tier="medium"\] \.prodigy-home \.home-ws-dock-row\s*\{[\s\S]*?grid-template-columns:\s*repeat\(4,\s*minmax\(var\(--ke-touch-target\),\s*1fr\)\)/,
  );
  assert.match(
    view,
    /syncWorkspaceDockPosition[\s\S]*?variant === "medium"[\s\S]*?stack\.appendChild\(workspaceDock\)[\s\S]*?stack\.insertBefore\(workspaceDock,\s*stack\.firstElementChild\)/,
  );
});

test("Prodigy Home owns Home while legacy Home Tab views remain loadable", () => {
  const plugins = JSON.parse(read(".obsidian/community-plugins.json"));
  const homepage = JSON.parse(read(".obsidian/plugins/homepage/data.json"));
  const homeTab = JSON.parse(read(".obsidian/plugins/home-tab/data.json"));
  const mobileWorkspace = read(".obsidian/workspace-mobile.json");

  assert.ok(plugins.includes("homepage"), "Homepage must remain enabled");
  assert.ok(plugins.includes("home-tab"), "Home Tab must remain available for persisted legacy views");
  assert.equal(homeTab.replaceNewTabs, false, "Home Tab must not replace new tabs with OmniSearch");
  assert.doesNotMatch(mobileWorkspace, /"type":\s*"home-tab-view"/);
  assert.equal(homepage.homepages["Main Homepage"].value, "HUB/00 Home");
  assert.equal(homepage.homepages["Main Homepage"].openOnStartup, true);
  // NOTE (2026-09-29): a stale `assert.equal(appConfig.openBehavior, "file:HUB/00 Home.md")`
  // line stood here and was removed, not relaxed. Evidence it was wrong: `.obsidian/app.json`
  // is gitignored user-local state; no tracked product code reads or writes an `openBehavior`
  // key (that line was its sole repo reference) and no doc specifies it, so no product change
  // can satisfy or break it — the live vault holds `''`. The subtest's real intent (Home opens
  // on startup) stays fully pinned by the Homepage-plugin asserts above.
});

test("Mac native controls use one quiet typographic hierarchy", () => {
  const home = read("SYSTEM/Views/home-styles.js");

  assert.match(home, /\.prodigy-home\.home-wide \.home-title\s*\{[\s\S]*?font-size:\s*var\(--ke-type-heading\)/);
  assert.match(home, /\.prodigy-home\.home-wide \.home-toolbar-utility[\s\S]*?font-size:\s*var\(--ke-type-label\)/);
  assert.doesNotMatch(home, /letter-spacing:\s*-\d/);
});

test("Hub notes hide only the active view header and keep the ribbon and status bar", () => {
  const base = read(".obsidian/snippets/base.css");

  assert.doesNotMatch(base, /body:has\([^)]*prodigy-hub-note[^)]*\) \.(?:workspace-ribbon|status-bar)/);
  assert.match(base, /\.workspace-leaf\.mod-active:has\(\.markdown-preview-view\.prodigy-hub-note\) \.view-header/);
});

test("Home keeps no retired workspace-list styles", () => {
  assert.doesNotMatch(read("SYSTEM/Views/home-styles.js"), /(?:^|\n)\s*\.(?:workspace-list|workspace-row|workspace-label|workspace-arrow|continue-row)\b/m);
});
