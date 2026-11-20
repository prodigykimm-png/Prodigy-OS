"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "../../../../../..");
const DESIGN_TOKENS = require(path.join(ROOT, "SYSTEM/Views/design-tokens.js"));
const WORKSPACE_REGISTRY = require(path.join(ROOT, "SYSTEM/Views/workspace-registry.js"));
const WORKSPACE_BAR_CORE = require(path.join(ROOT, "SYSTEM/Views/home-workspace-bar-core.js"));
const LONG_KOREAN_LABEL = "가".repeat(40);
const LONG_URL = "https://example.test/" + "a".repeat(200);

class ClassList {
  constructor(owner) {
    this.owner = owner;
    this.names = new Set();
  }

  add(...names) {
    names.forEach((name) => this.names.add(name));
    this.owner.attributes.class = Array.from(this.names).join(" ");
  }

  contains(name) {
    return this.names.has(name);
  }

  toggle(name, force) {
    const shouldAdd = force === undefined ? !this.names.has(name) : Boolean(force);
    if (shouldAdd) this.names.add(name);
    else this.names.delete(name);
    this.owner.attributes.class = Array.from(this.names).join(" ");
    return shouldAdd;
  }

  toString() {
    return Array.from(this.names).join(" ");
  }
}

class FakeElement {
  constructor(tagName, options = {}) {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parent = null;
    this.attributes = {};
    this.style = {
      setProperty(name, value) { this[name] = String(value); },
      getPropertyValue(name) { return typeof this[name] === "string" ? this[name] : ""; },
      removeProperty(name) { delete this[name]; }
    };
    this.classList = new ClassList(this);
    this.onclick = null;
    this.focusListeners = [];
    this.disabled = Boolean(options.disabled);
    this.textContent = "";
    this.text = "";
    this.clientWidth = options.clientWidth || 0;
    if (options.text) this.setText(options.text);
    if (options.attr) this.applyAttr(options.attr);
  }

  setText(value) {
    this.textContent = String(value);
    this.text = String(value);
  }

  applyAttr(attributes) {
    Object.entries(attributes).forEach(([key, value]) => {
      if (key === "class") {
        String(value).split(/\s+/).filter(Boolean).forEach((name) => this.classList.add(name));
        return;
      }
      if (key === "style") {
        this.attributes.style = String(value);
        return;
      }
      this.attributes[key] = String(value);
    });
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  focus() {
    if (global.document) global.document.activeElement = this;
    const listeners = this.focusListeners.splice(0);
    listeners.forEach((listener) => listener(this));
  }

  onceFocus(listener) {
    this.focusListeners.push(listener);
  }

  createEl(tagName, options = {}) {
    const child = new FakeElement(tagName, options);
    child.parent = this;
    this.children.push(child);
    return child;
  }

  createDiv(options = {}) {
    return this.createEl("div", options);
  }

  createSpan(options = {}) {
    return this.createEl("span", options);
  }

  empty() {
    this.children = [];
    this.textContent = "";
    this.text = "";
  }

  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter((child) => child !== this);
    this.parent = null;
  }

  closest(selector) {
    if (selector === ".workspace-leaf-content") return this.workspaceLeaf || null;
    return null;
  }

  getBoundingClientRect() {
    return { width: this.clientWidth, height: 0, top: 0, left: 0, right: this.clientWidth, bottom: 0 };
  }

  hasClass(name) {
    return this.classList.contains(name);
  }

  textTree() {
    return [this.textContent, ...this.children.map((child) => child.textTree())].filter(Boolean).join(" ");
  }

  findAll(predicate, found = []) {
    if (predicate(this)) found.push(this);
    this.children.forEach((child) => child.findAll(predicate, found));
    return found;
  }
}

function installDocument() {
  const styleElements = new Map();
  global.document = {
    activeElement: null,
    body: new FakeElement("body"),
    documentElement: new FakeElement("html"),
    head: {
      appendChild(element) {
        styleElements.set(element.id, element);
      }
    },
    createElement(tagName) {
      return new FakeElement(tagName);
    },
    getElementById(id) {
      return styleElements.get(id) || null;
    }
  };
  global.window = global;
  delete global.window.visualViewport;
  global.ResizeObserver = undefined;
  global.Notice = class Notice {
    constructor(message) {
      this.message = message;
    }
  };
  return styleElements;
}

function clearModules() {
  [
    "SYSTEM/Views/prodigy-adaptive-controls.js",
    "SYSTEM/Views/home-styles.js",
    "SYSTEM/Views/home-view.js"
  ].forEach((modulePath) => {
    const resolved = require.resolve(path.join(ROOT, modulePath));
    delete require.cache[resolved];
  });
  delete global.HomeStyles;
  delete global.HomeView;
  delete global.ProdigyAdaptiveControls;
}

function cssRule(css, selector) {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const target = selector.trim().replace(/\s*\{$/, "") + " {";
  let index = source.indexOf(target);
  while (index >= 0) {
    const prefix = source.slice(0, index).trimEnd();
    if (!prefix || prefix.endsWith("}") || prefix.endsWith("{")) {
      const open = index + target.length - 1;
      const close = source.indexOf("}", open + 1);
      return close < 0 ? "" : source.slice(open + 1, close);
    }
    index = source.indexOf(target, index + target.length);
  }
  return "";
}

function installHomeDependencies({ registryAvailable = true, registryItems = null } = {}) {
  global.ProdigyTokens = DESIGN_TOKENS;
  global.ProdigyUI = { ensureStyles() {} };
  global.MorningContextCore = {
    getTodayIsoDate: () => "2026-07-28",
    getWeekId: () => "2026-W31",
    getDaypart: () => "morning",
    buildMorningPackage: async () => ({
      local_date: "2026-07-28",
      day_of_week: "화",
      warnings: [],
      context: {
        todoist: { todayCount: 2, overdueCount: 1 },
        projects: [
          {
            name: LONG_KOREAN_LABEL,
            title: LONG_KOREAN_LABEL,
            status: "doing",
            path: LONG_URL,
            next_action: "다음 행동"
          }
        ],
        auctions: [],
        reading: [],
        continue_candidates: [
          {
            type: "project",
            name: LONG_KOREAN_LABEL,
            status: "doing",
            path: LONG_URL,
            next_action: LONG_URL
          }
        ],
        risks: [
          {
            label: LONG_KOREAN_LABEL,
            reason: LONG_URL,
            workspace_label: "프로젝트",
            dashboard_path: "HUB/40 Project.md",
            attention_level: "high"
          }
        ],
        review_inbox: [],
        recent_reflections: [],
        yesterday_review: null
      }
    }),
    generateDeterministicFallback: () => ({
      schema_version: "morning-result-v1",
      brief_mode: "rule_based",
      brief: "규칙 기반 브리프\n" + LONG_URL + "\n표시되면 안 되는 세 번째 줄",
      focus: [
        {
          id: "focus-1",
          label: LONG_KOREAN_LABEL,
          source_type: "project",
          object_path: LONG_URL,
          next_action: LONG_URL
        }
      ]
    }),
    selectFocusItems: ({ focusItems }) => focusItems
  };
  global.MorningBriefService = {
    generateMorningResult: async () => global.MorningContextCore.generateDeterministicFallback()
  };
  global.MorningCache = {
    getDailyCache: async () => ({
      pkg: null,
      result: global.MorningContextCore.generateDeterministicFallback()
    }),
    getApprovedFocus: async () => ({
      focus: [
        {
          id: "approved-1",
          label: LONG_KOREAN_LABEL,
          source_type: "project",
          object_path: LONG_URL,
          next_action: LONG_URL
        }
      ]
    }),
    getPinnedFocus: async () => null,
    checkIsStale: () => false,
    clearPinnedFocus: async () => {},
    saveApprovedFocus: async (_app, _date, focus) => ({ focus }),
    saveDailyCache: async () => {},
    clearApprovedFocus: async () => {}
  };
  global.MorningBriefContext = {
    buildMorningBriefContext: () => ({
      engine_ok: true,
      continue_by_workspace: {
        project: {
          label: LONG_KOREAN_LABEL,
          workspace: "project",
          action: LONG_URL,
          object_path: LONG_URL,
          dashboard_path: "HUB/40 Project.md",
          status: "doing"
        }
      },
      engine_states: {}
    }),
    toHomeRiskItems: () => [
      {
        label: LONG_KOREAN_LABEL,
        reason: LONG_URL,
        workspace: "project",
        workspace_label: "프로젝트",
        dashboard_path: "HUB/40 Project.md",
        attention_level: "high",
        evidence: [LONG_URL]
      }
    ]
  };
  global.JournalStore = { loadReview: async () => ({ status: "empty", blocks: [], fields: {} }) };
  global.WorkspaceLauncherCore = {
    loadWorkoutSnapshot: async () => null,
    buildLauncherCards: () => [
      { id: "project", name: "프로젝트", title: LONG_KOREAN_LABEL, detail: LONG_URL, path: "HUB/40 Project.md", actionVerb: "계속" }
    ]
  };
  global.WorkspaceLauncherView = {
    render({ container, cards }) {
      const card = container.createEl("div", { attr: { class: "prodigy-launcher-card" } });
      card.createEl("div", { text: cards[0].title });
      card.createEl("div", { text: cards[0].detail });
      card.createEl("button", { text: cards[0].actionVerb, attr: { type: "button" } });
    }
  };
  if (registryAvailable) {
    const items = Array.isArray(registryItems)
      ? registryItems
      : [{ id: "project", icon: "P", label: LONG_KOREAN_LABEL, path: LONG_URL }];
    global.ProdigyWorkspaceRegistry = {
      items: () => items.slice(),
      launcherItems: () => items.filter((item) => item.launcher !== false),
      find: (id) => items.find((item) => item.id === id) || null
    };
  } else {
    delete global.ProdigyWorkspaceRegistry;
  }
}

function createApp({ mobile }) {
  const openedDestinations = [];
  return {
    isMobile: mobile,
    openedDestinations,
    vault: {
      getAbstractFileByPath: () => ({ path: "fixture.md" }),
      read: async () => "",
      createFolder: async () => {},
      create: async (createdPath) => ({ path: createdPath })
    },
    workspace: {
      openLinkText(openedPath) {
        openedDestinations.push(/\.md$/i.test(openedPath) ? openedPath : `${openedPath}.md`);
      },
      getLeaf: () => ({ view: { contentEl: new FakeElement("div") } })
    },
    commands: { executeCommandById: () => false }
  };
}

async function renderHomeAtWidth(width, {
  mobile = false,
  registryAvailable = true,
  registryItems = null,
  workspaceBarSelection = null
} = {}) {
  clearModules();
  installDocument();
  installHomeDependencies({ registryAvailable, registryItems });
  global.window.innerWidth = width;
  require(path.join(ROOT, "SYSTEM/Views/home-styles.js"));
  const home = require(path.join(ROOT, "SYSTEM/Views/home-view.js"));
  const container = new FakeElement("div");
  container.workspaceLeaf = new FakeElement("div", { clientWidth: width });
  const app = createApp({ mobile });
  await home.renderHome({
    app,
    dv: {},
    container,
    workspaceBarSelection
  });
  return { app, container, css: global.document.getElementById("prodigy-home-styles").textContent };
}

async function renderHomeWithContainerOnlyWidth(width) {
  clearModules();
  installDocument();
  installHomeDependencies();
  global.window.innerWidth = 1440;
  require(path.join(ROOT, "SYSTEM/Views/home-styles.js"));
  const home = require(path.join(ROOT, "SYSTEM/Views/home-view.js"));
  const container = new FakeElement("div", { clientWidth: width });
  await home.renderHome({ app: createApp({ mobile: false }), dv: {}, container });
  return container;
}

async function renderHomeWithDocumentOnlyWidth(width) {
  clearModules();
  installDocument();
  installHomeDependencies();
  global.document.documentElement.clientWidth = width;
  global.document.body.clientWidth = width;
  global.window.innerWidth = 1440;
  global.window.visualViewport = { width };
  require(path.join(ROOT, "SYSTEM/Views/home-styles.js"));
  const home = require(path.join(ROOT, "SYSTEM/Views/home-view.js"));
  const container = new FakeElement("div");
  await home.renderHome({ app: createApp({ mobile: false }), dv: {}, container });
  return container;
}

function topLevelSections(container) {
  const stack = container.findAll((element) => element.hasClass("home-mc-stack"))[0];
  return stack.children.map((child) => {
    if (child.hasClass("quick-capture-row")) return "Capture";
    if (child.hasClass("home-action-queue")) return "Action Queue";
    if (child.hasClass("home-context-details")) return "Context";
    if (child.hasClass("home-micro-log-slot")) return "Micro Log";
    if (child.hasClass("home-secondary-fold")) return "Fold";
    return null;
  }).filter(Boolean);
}

function foldedSections(container) {
  const fold = container.findAll((element) => element.hasClass("home-secondary-fold"))[0];
  assert.ok(fold, "compact Home exposes a secondary fold");
  const body = fold.findAll((element) => element.hasClass("home-secondary-fold-body"))[0];
  assert.ok(body, "compact fold has a body");
  return body.children.map((child) => {
    if (child.hasClass("home-launcher-mount")) return "Launcher";
    const text = child.textTree();
    if (/주의가 필요함/.test(text)) return "Needs Attention";
    if (/빠른 실행/.test(text)) return "Quick Actions";
    if (/런처|프로젝트/.test(text)) return "Launcher";
    if (/시스템 상태/.test(text)) return "System Status";
    if (/Todoist/.test(text)) return "Todoist";
    return text.slice(0, 24);
  });
}

async function testCompactQuickStreamOrder() {
  // Given: a narrow Home render at a 390px-equivalent width
  const { container } = await renderHomeAtWidth(390, { mobile: false });

  // When: the compact stream is inspected
  // Then: it is one Home, ordered around capture and ranked action before secondary context
  assert.equal(container.hasClass("home-compact"), true);
  assert.equal(container.findAll((element) => element.hasClass("prodigy-home")).length, 1);
  assert.deepEqual(topLevelSections(container), [
    "Capture",
    "Action Queue",
    "Context",
    "Micro Log",
    "Fold"
  ]);
  const context = container.findAll((element) => element.hasClass("home-context-details"))[0];
  assert.ok(context, "compact Home retains Focus and Continue disclosure");
  assert.notEqual(context.open, true, "secondary narrative stays collapsed on compact Home");
  assert.deepEqual(foldedSections(container), [
    "Needs Attention",
    "Quick Actions",
    "Todoist",
    "Launcher",
    "System Status"
  ]);
  assert.equal(container.findAll((element) => element.hasClass("home-brief-text")).length, 0);
}

async function testCompactWorkspaceBarSingleRowContract() {
  // Given: canonical workspaces and an explicit compact-width bar selection
  const canonicalWorkout = WORKSPACE_REGISTRY.find("workout");
  const { app, container, css } = await renderHomeAtWidth(390, {
    registryItems: WORKSPACE_REGISTRY.items(),
    workspaceBarSelection: {
      pinnedIds: ["workout", "journal"],
      recentId: "project"
    }
  });

  // When: the compact workspace bar structure is inspected
  const rows = container.findAll((element) => element.hasClass("home-ws-dock-row"));

  // Then: exactly one non-wrapping, non-scrolling row exposes pinned 2 + recent 1 + all
  assert.equal(rows.length, 1);
  assert.equal(rows[0].attributes["data-row-count"], "1");
  assert.equal(rows[0].attributes["data-wrap"], "nowrap");
  assert.equal(rows[0].attributes["data-horizontal-scroll"], "false");
  const dockRule = cssRule(css, ".prodigy-home .home-ws-dock");
  const compactDockRule = cssRule(css, ".prodigy-home.home-compact .home-ws-dock");
  const rowRule = cssRule(css, ".prodigy-home .home-ws-dock-row");
  const labelRule = cssRule(css, ".prodigy-home .home-ws-dock-name");
  assert.match(
    compactDockRule,
    /display:\s*none/,
    "compact Home hides its duplicate dock because App Shell owns the visible workspace switcher"
  );
  assert.match(
    dockRule,
    new RegExp(`min-block-size:\\s*${DESIGN_TOKENS.CONTROL_HEIGHTS.workspaceBar}px`),
    "the fallback dock retains the canonical workspace-bar minimum control height"
  );
  assert.match(rowRule, /grid-template-columns:\s*repeat\(4,/, "the base dock preserves direct-item order without clipping");
  assert.doesNotMatch(rowRule, /overflow-x:\s*(auto|scroll|hidden)|overflow:\s*(hidden|clip)/);
  assert.match(labelRule, /white-space:\s*normal/, "workspace labels wrap instead of being truncated");
  assert.doesNotMatch(labelRule, /text-overflow:\s*ellipsis|overflow:\s*(hidden|clip)/);
  const buttons = rows[0].children.filter((element) => element.tagName === "BUTTON");
  assert.deepEqual(
    buttons.map((button) => button.attributes["data-workspace"]),
    ["workout", "journal", "project", "all"]
  );
  assert.equal(buttons[0].attributes["aria-label"], "운동 워크스페이스 열기");
  buttons[0].onclick();
  assert.deepEqual(app.openedDestinations, [canonicalWorkout.path]);

  // When: the overflow action is opened
  buttons[3].onclick();

  // Then: every registry workspace remains reachable from the bottom sheet
  const sheets = container.findAll((element) => element.hasClass("prodigy-bottom-sheet"));
  assert.equal(sheets.length, 1);
  assert.equal(sheets[0].hidden, false);
  assert.equal(buttons[3].attributes["aria-expanded"], "true");
  let sheetButtons = sheets[0].findAll((element) => element.hasClass("home-workspace-sheet-btn"));
  assert.deepEqual(
    sheetButtons.map((button) => button.attributes["data-workspace"]),
    WORKSPACE_REGISTRY.items().map((item) => item.id)
  );
  let prevented = 0;
  let focusReturnSignal = null;
  buttons[3].onceFocus((element) => { focusReturnSignal = element; });
  sheets[0].onkeydown({ key: "Escape", preventDefault() { prevented += 1; } });
  assert.equal(prevented, 1);
  assert.equal(focusReturnSignal, buttons[3], "Escape synchronously signals focus return to the subscribed opener");
  assert.equal(container.findAll((element) => element.hasClass("prodigy-bottom-sheet")).length, 0);
  assert.equal(buttons[3].attributes["aria-expanded"], "false");
  assert.equal(global.document.activeElement, buttons[3]);

  buttons[3].onclick();
  const reopenedSheet = container.findAll((element) => element.hasClass("prodigy-bottom-sheet"))[0];
  sheetButtons = reopenedSheet.findAll((element) => element.hasClass("home-workspace-sheet-btn"));
  const workoutSheetButton = sheetButtons.find((button) => button.attributes["data-workspace"] === "workout");
  workoutSheetButton.onclick();
  assert.deepEqual(app.openedDestinations, [canonicalWorkout.path, canonicalWorkout.path]);
  assert.equal(sheets[0].hidden, true);
  assert.equal(buttons[3].attributes["aria-expanded"], "false");
  assert.equal(global.document.activeElement, buttons[3]);
}

function testWorkspaceBarPinnedOrder() {
  // Given: two pinned workspace ids in user-defined order
  const selection = { pinnedIds: ["workout", "journal"], recentIds: ["project"] };

  // When: the pure hybrid-bar model is built from the canonical registry
  const model = WORKSPACE_BAR_CORE.buildWorkspaceBarModel(WORKSPACE_REGISTRY, selection);

  // Then: pinned order is preserved before the recent workspace
  assert.deepEqual(model.directItems.map((item) => item.id), ["workout", "journal", "project"]);

  // A pin saved before the Auction workspace was retired is skipped, never rendered as a dead route
  const stale = WORKSPACE_BAR_CORE.buildWorkspaceBarModel(WORKSPACE_REGISTRY, { pinnedIds: ["workout", "auction"], recentIds: ["project"] });
  assert.deepEqual(stale.directItems.map((item) => item.id), ["workout", "project", "knowledge"]);
}

function testWorkspaceBarRecentDeduplication() {
  // Given: the newest recent workspace is already pinned and an older recent remains
  const selection = {
    pinnedIds: ["journal", "project"],
    recentIds: ["project", "reading", "workout"]
  };

  // When: the pure hybrid-bar model excludes pinned duplicates
  const model = WORKSPACE_BAR_CORE.buildWorkspaceBarModel(WORKSPACE_REGISTRY, selection);

  // Then: the first non-pinned recent workspace occupies the recent slot
  assert.deepEqual(model.directItems.map((item) => item.id), ["journal", "project", "reading"]);
}

function testWorkspaceBarMissingRecentFallback() {
  // Given: two pinned workspaces and no recent history
  const selection = { pinnedIds: ["journal", "project"], recentIds: [] };

  // When: the pure hybrid-bar model is built
  const model = WORKSPACE_BAR_CORE.buildWorkspaceBarModel(WORKSPACE_REGISTRY, selection);

  // Then: the first remaining registry workspace fills the recent slot gracefully
  assert.deepEqual(model.directItems.map((item) => item.id), ["journal", "project", "knowledge"]);
}

function testWorkspaceBarRetainsAllRegistryEntries() {
  // Given: the canonical registry
  // When: the pure hybrid-bar model is built
  const model = WORKSPACE_BAR_CORE.buildWorkspaceBarModel(WORKSPACE_REGISTRY, {
    pinnedIds: ["journal", "project"],
    recentIds: ["reading"]
  });

  // Then: the bottom-sheet projection retains every registry id in registry order
  assert.deepEqual(
    model.sheetItems.map((item) => item.id),
    WORKSPACE_REGISTRY.items().map((item) => item.id)
  );
  assert.equal(model.sheetItems.every((item) => item.accessibleLabel.length > item.label.length), true);
}

async function testDesktopParityAndCompactPredicate() {
  // Given: desktop and compact Home widths
  const desktop = await renderHomeAtWidth(1024);
  const compact = await renderHomeAtWidth(430);
  const mobile = await renderHomeAtWidth(1024, { mobile: true });
  const containerOnlyCompact = await renderHomeWithContainerOnlyWidth(390);
  const documentOnlyCompact = await renderHomeWithDocumentOnlyWidth(390);

  // When: availability and compact predicates are inspected
  // Then: desktop retains full content while narrow/app mobile uses compact mode
  assert.equal(desktop.container.hasClass("home-compact"), false);
  assert.equal(compact.container.hasClass("home-compact"), true);
  assert.equal(mobile.container.hasClass("home-compact"), true);
  assert.equal(containerOnlyCompact.hasClass("home-compact"), true);
  assert.equal(documentOnlyCompact.hasClass("home-compact"), true);
  assert.ok(desktop.container.textTree().includes("Todoist"));
  assert.ok(desktop.container.textTree().includes("주의가 필요함"));
  assert.ok(desktop.container.textTree().includes("빠른 실행"));
  assert.ok(desktop.container.textTree().includes("시스템 상태"));
}

async function testCanonicalVariantsProjectTheSameHomeDom() {
  // Given: widths on both sides of the canonical Home breakpoints
  const compact = await renderHomeAtWidth(DESIGN_TOKENS.BREAKPOINTS.medium - 1);
  const mediumStart = await renderHomeAtWidth(DESIGN_TOKENS.BREAKPOINTS.medium);
  const mediumEnd = await renderHomeAtWidth(DESIGN_TOKENS.BREAKPOINTS.wide - 1);
  const wide = await renderHomeAtWidth(DESIGN_TOKENS.BREAKPOINTS.wide);

  // When: responsive classes and shared mission-control nodes are inspected
  // Then: one Home DOM is projected as compact, medium, or wide without dropping core sections
  assert.equal(compact.container.hasClass("home-compact"), true);
  assert.equal(mediumStart.container.hasClass("home-medium"), true);
  assert.equal(mediumEnd.container.hasClass("home-medium"), true);
  assert.equal(wide.container.hasClass("home-wide"), true);
  [compact.container, mediumStart.container, mediumEnd.container, wide.container].forEach((container) => {
    assert.equal(container.findAll((element) => element.hasClass("prodigy-home")).length, 1);
    assert.equal(container.findAll((element) => element.hasClass("home-ws-dock")).length, 1);
    assert.equal(container.findAll((element) => element.hasClass("home-micro-log-slot")).length, 1);
    assert.equal(container.findAll((element) => element.hasClass("home-secondary-fold")).length, 1);
    assert.equal(container.textTree().includes("오늘의 집중"), true);
    assert.equal(container.textTree().includes("이어하기"), true);
    assert.equal(container.findAll((element) => element.hasClass("home-brief-text")).length, 0);
  });
  assert.equal(compact.container.findAll((element) => element.hasClass("home-secondary-fold"))[0].open, false);
  assert.equal(mediumStart.container.findAll((element) => element.hasClass("home-secondary-fold"))[0].open, true);
  assert.equal(wide.container.findAll((element) => element.hasClass("home-secondary-fold"))[0].open, true);
}

async function testDesktopWorkspaceShortcutsRemainVisible() {
  // Given: desktop Home with a workspace registry and long item labels
  const { container, css } = await renderHomeAtWidth(1024);

  // When: the visible shortcut surface is inspected
  // Then: desktop has an obvious Home-owned workspace shortcut surface above lower launcher chrome
  assert.equal(container.hasClass("home-compact"), false);
  const shortcutSurface = container.findAll((element) => element.hasClass("home-ws-dock"))[0];
  assert.ok(shortcutSurface, "desktop Home must render a workspace shortcut surface");
  assert.equal(shortcutSurface.textTree().includes("워크스페이스 바로가기"), true);
  assert.equal(shortcutSurface.textTree().includes(LONG_KOREAN_LABEL), true);
  assert.equal(shortcutSurface.findAll((element) => element.tagName === "BUTTON").length >= 1, true);
  assert.match(cssRule(css, ".prodigy-home .home-ws-dock"), /display:\s*flex/);
  assert.doesNotMatch(cssRule(css, ".prodigy-home .home-ws-dock"), /display:\s*none/);
}

async function testDesktopWorkspaceShortcutFallbackWhenRegistryUnavailable() {
  // Given: desktop Home before the workspace registry is available
  const { container } = await renderHomeAtWidth(1024, { registryAvailable: false });

  // When: the shortcut surface is inspected
  // Then: it shows Korean recoverable workspace links instead of silently rendering nothing
  const shortcutSurface = container.findAll((element) => element.hasClass("home-ws-dock"))[0];
  assert.ok(shortcutSurface, "desktop Home must render fallback workspace shortcuts");
  assert.match(shortcutSurface.textTree(), /워크스페이스 바로가기/);
  assert.match(shortcutSurface.textTree(), /기본 바로가기|프로젝트/);
  assert.equal(shortcutSurface.findAll((element) => element.tagName === "BUTTON").length >= 1, true);
}

async function testDesktopNarrowDesktopStateDoesNotDropFocusContinue() {
  // Given: Home is rendered through desktop, narrow, then desktop widths
  const desktopBefore = await renderHomeAtWidth(1024);
  const narrow = await renderHomeAtWidth(390);
  const desktopAfter = await renderHomeAtWidth(1024);

  // Then: compact state does not leak and Focus/Continue remain available across the transition
  assert.equal(desktopBefore.container.hasClass("home-compact"), false);
  assert.equal(narrow.container.hasClass("home-compact"), true);
  assert.equal(desktopAfter.container.hasClass("home-compact"), false);
  [desktopBefore.container, narrow.container, desktopAfter.container].forEach((container) => {
    const text = container.textTree();
    assert.equal(text.includes("오늘의 집중"), true);
    assert.equal(text.includes("이어하기"), true);
    assert.equal(text.includes(LONG_KOREAN_LABEL), true);
  });
}

async function testFocusAndTouchContracts() {
  // Given: compact Home CSS and rendered controls
  const { container, css } = await renderHomeAtWidth(375);
  const buttons = container.findAll((element) => element.tagName === "BUTTON");

  // When: focus order and touch CSS are inspected
  // Then: buttons remain in DOM order and compact primary controls never override to min-height:0
  assert.ok(buttons.length >= 6);
  assert.match(buttons.map((button) => button.textTree()).join(" > "), /새 Object.*새로고침.*워크스페이스 열기/s);
  assert.doesNotMatch(buttons.map((button) => button.textTree()).join(" > "), /일기 쓰기|AI 분류/);
  assert.doesNotMatch(css, /home-compact[\s\S]*min-height:\s*0\s*!important/);
  assert.match(css, /home-compact[\s\S]*min-height:\s*var\(--ke-touch-target\)/);
  assert.match(css, /:focus-visible[\s\S]*outline:\s*2px solid var\(--(?:ke-color-accent|text-accent)\)/);
}

async function testResponsiveTextMotionAndOverflowContracts() {
  // Given: compact Home rendered at required widths with long CJK labels and an unbroken URL
  const widths = [320, 375, 390, 430];
  for (const width of widths) {
    const { container, css } = await renderHomeAtWidth(width);

    // When: classes and CSS contracts are inspected
    // Then: no nested vertical scroll contract is introduced and long text can wrap safely
    assert.equal(container.hasClass("home-compact"), true);
    assert.equal(
      container.style.width,
      "",
      "픽셀 폭 고정과 calc 마진은 좌측 잘림의 원인이었다 — 되살리지 말 것"
    );
    assert.equal(
      container.style.getPropertyValue("--home-measured-width"),
      `${Math.max(280, width - 16)}px`
    );
    assert.equal(container.textTree().includes(LONG_KOREAN_LABEL), true);
    assert.equal(container.textTree().includes(LONG_URL), true);
    assert.match(css, /overflow-wrap:\s*anywhere/);
    assert.match(css, /word-break:\s*keep-all/);
    assert.match(css, new RegExp(`--ke-touch-target:\\s*${DESIGN_TOKENS.CONTROL_HEIGHTS.touchTarget}px`));
    assert.doesNotMatch(css, /font-size:\s*[^;]*(?:vw|vh|vmin|vmax)/);
    assert.doesNotMatch(css, /home-compact[\s\S]*overflow-y:\s*(auto|scroll)/);
    assert.doesNotMatch(css, /home-ws-dock-row[\s\S]*overflow-x:\s*auto/);
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
  }
}

async function main() {
  testWorkspaceBarPinnedOrder();
  testWorkspaceBarRecentDeduplication();
  testWorkspaceBarMissingRecentFallback();
  testWorkspaceBarRetainsAllRegistryEntries();
  await testCompactQuickStreamOrder();
  await testCompactWorkspaceBarSingleRowContract();
  await testDesktopParityAndCompactPredicate();
  await testCanonicalVariantsProjectTheSameHomeDom();
  await testDesktopWorkspaceShortcutsRemainVisible();
  await testDesktopWorkspaceShortcutFallbackWhenRegistryUnavailable();
  await testDesktopNarrowDesktopStateDoesNotDropFocusContinue();
  await testFocusAndTouchContracts();
  await testResponsiveTextMotionAndOverflowContracts();
  console.log("Home mobile quick stream tests passed");
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
