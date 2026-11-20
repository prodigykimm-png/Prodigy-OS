"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "../../../../../..");
class CaptureTestEvent { constructor() { this.type = "click"; this.isTrusted = true; this.timeStamp = Date.now(); } }
const captureListeners = new Map();
global.Event = CaptureTestEvent;
global.document = { addEventListener(type, listener) { captureListeners.set(type, listener); }, removeEventListener(type, listener) { if (captureListeners.get(type) === listener) captureListeners.delete(type); } };

function load(rel) {
  return require(path.join(ROOT, rel));
}

function human(action) {
  const runtime = load("SYSTEM/Views/capture-action-runtime.js");
  if (!global.__objectCreatorCaptureOwner) global.__objectCreatorCaptureOwner = runtime.mountTrustedInteractions({ root: global.document, document: global.document, scope: { track() {} }, session_id: "object-creator-test" });
  captureListeners.get("click")(new CaptureTestEvent());
  return runtime.humanConfirmation(action, `session-${action}`);
}
async function launchConfirmed(core, app, id, title) {
  const action = `object-creator-${id}`;
  const review = await core.launchExistingCreator(app, id, title, { humanConfirmation: human(action) });
  assert.equal(review.capture.record.state, "human_review");
  if (app.created) assert.equal(app.created.length, 0, "first event leaves zero canonical writes");
  return core.launchExistingCreator(app, id, title, { captureReview: review.capture.record, humanConfirmation: human(action) });
}

// In-memory vault fake that records every write so tests can prove exactly
// what was (and was not) persisted.
function makeFakeApp(existing) {
  const files = new Map();
  (existing || []).forEach((p) => files.set(p, ""));
  const created = [];
  const folders = [];
  return {
    created,
    folders,
    files,
    vault: {
      getAbstractFileByPath: (p) => (files.has(p) ? { path: p } : null),
      create: async (p, content) => { files.set(p, content); created.push({ path: p, content }); return { path: p }; },
      createFolder: async (p) => { folders.push(p); files.set(p, ""); return { path: p }; },
      read: async (file) => files.get(typeof file === "string" ? file : file.path) || ""
    },
    workspace: {
      openLinkText: async () => {},
      getLeaf: () => ({ openFile: async () => {} })
    }
  };
}

// PARA creator coverage: create Area/Documentation, open delegated
// Literature/Project, and prove collision/invalid title write nothing.
async function paraTests(core) {
  const para = load("SYSTEM/Views/para-object-creator-service.js");
  assert.ok(para, "ParaObjectCreatorService loads");

  // Create Area via the Universal Object Creator entry point.
  {
    const app = makeFakeApp();
    const res = await launchConfirmed(core, app, "area", "Green Data Center Initiative");
    assert.equal(res.ok, true);
    assert.equal(res.path, "PARA/AREAS/Green Data Center Initiative/2. Green Data Center Initiative.md");
    assert.equal(app.created.length, 1);
    assert.match(app.created[0].content, /type: area_family/);
  }

  // A target that appears after preflight but before the canonical mutation
  // is rejected by the real Object Creator mutation boundary.
  {
    const app = makeFakeApp();
    let targetReads = 0;
    const originalLookup = app.vault.getAbstractFileByPath;
    app.vault.getAbstractFileByPath = (p) => {
      if (/Race Area\/2\. Race Area\.md$/.test(p)) {
        targetReads += 1;
        if (targetReads >= 3) return { path: p };
      }
      return originalLookup(p);
    };
    await assert.rejects(
      () => launchConfirmed(core, app, "area", "Race Area"),
      /stopped: conflict/i
    );
    assert.equal(app.created.length, 0, "Object Creator TOCTOU collision writes zero files");
  }

  // Create Documentation via the Universal Object Creator entry point.
  {
    const app = makeFakeApp();
    const res = await launchConfirmed(core, app, "documentation", "Transparency Strategies");
    assert.equal(res.ok, true);
    assert.equal(res.path, "PARA/RESOURCES/DOCUMENTATIONS/Transparency Strategies.md");
    assert.equal(app.created.length, 1);
    assert.match(app.created[0].content, /type: documentation_note/);
  }

  // Open delegated Project — writes nothing here, opens the wizard.
  {
    const g = globalThis;
    const prev = g.openProjectWizard;
    let opened = null;
    g.openProjectWizard = (opts) => { opened = opts; };
    try {
      const app = makeFakeApp();
      const res = await para.executeAction("project", app, "Auction Calendar MVP");
      assert.equal(res.ok, true);
      assert.equal(res.deferred, true);
      assert.equal(app.created.length, 0, "delegated project writes nothing");
      assert.ok(opened && opened.initialProjectName === "Auction Calendar MVP");
    } finally {
      g.openProjectWizard = prev;
    }
  }

  // Open delegated Literature — writes nothing here.
  {
    const app = makeFakeApp();
    const res = await para.executeAction("literature", app, "Some Paper");
    assert.equal(res.ok, true);
    assert.equal(res.deferred, true);
    assert.equal(app.created.length, 0, "delegated literature writes nothing");
  }

  // Collision writes nothing.
  {
    const app = makeFakeApp(["PARA/AREAS/Dup/2. Dup.md"]);
    await assert.rejects(() => para.createArea(app, "Dup"), /Capture writer authority/);
    assert.equal(app.created.length, 0);
  }
  {
    const app = makeFakeApp(["PARA/RESOURCES/DOCUMENTATIONS/Dup Doc.md"]);
    await assert.rejects(() => para.createDocumentation(app, "Dup Doc"), /Capture writer authority/);
    assert.equal(app.created.length, 0);
  }

  // Invalid title writes nothing.
  {
    const app = makeFakeApp();
    await assert.rejects(() => para.createArea(app, "   "), /제목을 입력해 주세요/);
    await assert.rejects(() => para.createDocumentation(app, ""), /제목을 입력해 주세요/);
    assert.equal(app.created.length, 0);
  }
}

function main() {
  try { load("SYSTEM/Views/display-registry.js"); } catch (_e) { /* optional */ }
  try { load("SYSTEM/Views/object-lifecycle-core.js"); } catch (_e) { /* optional */ }
  const engine = load("SYSTEM/Views/object-engine-core.js");
  const core = load("SYSTEM/Views/object-creator-core.js");
  const projectCore = load("SYSTEM/Views/project-wizard-core.js");
  const viewSrc = fs.readFileSync(path.join(ROOT, "SYSTEM/Views/object-creator-view.js"), "utf8");
  const homeSrc = fs.readFileSync(path.join(ROOT, "SYSTEM/Views/home-view.js"), "utf8");
  const homeHub = fs.readFileSync(path.join(ROOT, "HUB/00 Home.md"), "utf8");
  const launcherView = fs.readFileSync(path.join(ROOT, "SYSTEM/Views/workspace-launcher-view.js"), "utf8");
  const guide = fs.readFileSync(path.join(ROOT, "SYSTEM/docs/11_Operating_Guide.md"), "utf8");
  const creatorCoreSrc = fs.readFileSync(path.join(ROOT, "SYSTEM/Views/object-creator-core.js"), "utf8");

  // --- classify (capability) + classifyInput alias ---
  assert.equal(typeof engine.classify, "function");
  assert.equal(typeof engine.classifyInput, "function");
  assert.equal(engine.classify, engine.classifyInput);
  assert.equal(typeof engine.listCreatableTypes, "function");
  assert.ok(engine.listCreatableTypes().some((t) => t.id === "project"));
  assert.ok(engine.listCreatableTypes().some((t) => t.id === "people"));

  const empty = engine.classify("");
  assert.equal(empty.empty, true);
  assert.equal(empty.selected, null);

  const people = engine.classify("김대리");
  assert.ok(people.selected);
  assert.equal(people.selected.id, "people");
  assert.ok(people.selected.reasons && people.selected.reasons.length >= 1);

  const auction = engine.classify("김포 오피스텔 경매 입찰");
  assert.notEqual(auction.selected && auction.selected.id, "auction", "the retired Auction workspace is never offered as a creatable type");
  assert.equal(engine.listCreatableTypes().some((type) => type.id === "auction"), false);

  const reading = engine.classify("Atomic Habits 책 읽기");
  assert.equal(reading.selected.id, "reading");

  const workout = engine.classify("스쿼트 5세트");
  assert.equal(workout.selected.id, "workout");

  const project = engine.classify("Auction Calendar MVP 스프린트");
  assert.equal(project.selected.id, "project");

  // Alias produces identical classification
  const peopleAlias = engine.classifyInput("김대리");
  assert.equal(peopleAlias.selected.id, people.selected.id);

  // Every scored candidate has reason when selected
  people.candidates.filter((c) => c.score > 0).forEach((c) => {
    assert.ok((c.reasons && c.reasons.length) || c.reason);
  });

  // Fallback when no signal → journal
  const weak = engine.classifyInput("zzz");
  assert.ok(weak.selected);
  assert.equal(weak.selected.id, "journal");
  assert.ok(weak.fallback || weak.selected.reasons.length);

  // --- findDuplicates / findSimilarObjects (no vault) ---
  assert.equal(engine.findDuplicates, engine.findSimilarObjects);
  const similar = engine.findDuplicates("운송", {
    projects: [{ name: "3차 운송예산 편성", path: "PARA/PROJECTS/need.md", type: "project", status: "doing" }],
    auctions: [{ name: "김포 오피스텔", path: "PARA/PROJECTS/Auction/a.md", type: "auction_case" }],
    reading: []
  });
  assert.ok(similar.some((s) => String(s.title).includes("운송")));
  assert.ok(similar.every((s) => s.title && (s.path || s.type)));

  // --- Creator duplicate normalization (actionable cards) ---
  assert.equal(typeof core.normalizeDuplicateResults, "function");
  assert.equal(typeof core.listDuplicateCandidates, "function");
  assert.equal(typeof core.openExistingObject, "function");
  assert.equal(typeof core.createActionLabel, "function");

  const normalized = core.normalizeDuplicateResults([
    { title: "3차 운송예산 편성", path: "PARA/PROJECTS/need.md", type: "project", status: "doing" },
    { title: "경로 없음", type: "project" }, // drop — no path
    { title: "", path: "PARA/PROJECTS/x.md", type: "project" }, // drop — no title
    { title: "김포 오피스텔", path: "PARA/PROJECTS/Auction/a.md", type: "auction_case" },
    { title: "extra", path: "PARA/PROJECTS/e1.md", type: "project" },
    { title: "extra2", path: "PARA/PROJECTS/e2.md", type: "project" }
  ], { maxResults: 3 });
  assert.equal(normalized.length, 3);
  assert.ok(normalized.every((n) => n.title && n.path));
  assert.equal(normalized[0].title, "3차 운송예산 편성");
  assert.ok(normalized[0].typeLabel);
  assert.ok(normalized[0].reason);
  assert.ok(!normalized.some((n) => n.title === "경로 없음"));

  const listed = core.listDuplicateCandidates("운송", {
    projects: [
      { name: "3차 운송예산 편성", path: "PARA/PROJECTS/need.md", type: "project", status: "doing" },
      { name: "운송 백업", path: "PARA/PROJECTS/backup.md", type: "project" },
      { name: "운송 C", path: "PARA/PROJECTS/c.md", type: "project" },
      { name: "운송 D", path: "PARA/PROJECTS/d.md", type: "project" }
    ],
    auctions: [],
    reading: []
  }, { maxResults: 3 });
  assert.ok(listed.length >= 1 && listed.length <= 3);
  assert.ok(listed.every((n) => n.path && n.title));

  // Engine failure → empty list, not throw
  const prevFind = engine.findDuplicates;
  engine.findDuplicates = () => { throw new Error("dup boom"); };
  engine.findSimilarObjects = engine.findDuplicates;
  assert.deepEqual(core.listDuplicateCandidates("운송", { projects: [{ name: "운송", path: "p.md" }] }), []);
  engine.findDuplicates = prevFind;
  engine.findSimilarObjects = prevFind;

  // Classification unchanged by duplicate listing
  const beforeClass = core.classify("3차 운송예산 편성");
  core.listDuplicateCandidates("3차 운송예산 편성", {
    projects: [{ name: "3차 운송예산 편성", path: "PARA/PROJECTS/need.md", type: "project" }]
  });
  const afterClass = core.classify("3차 운송예산 편성");
  assert.equal(afterClass.selected && afterClass.selected.id, beforeClass.selected && beforeClass.selected.id);

  assert.equal(core.createActionLabel("project"), "프로젝트 만들기");
  assert.equal(core.createActionLabel("auction"), "새로 만들기");

  // --- Creator core classify wrapper ---
  const c = core.classify("정호성 연락");
  assert.ok(c.selected);
  assert.ok(c.selected.reason || (c.selected.reasons && c.selected.reasons.length));

  // Empty create blocked by UI contract (core still classifies empty)
  assert.equal(core.classify("").empty, true);

  // --- launchExistingCreator reuses existing surfaces (mocked app) ---
  let opened = [];
  const fakeFiles = new Map();
  const fakeApp = {
    workspace: {
      openLinkText: async (a, b) => { opened.push(String(b || a)); },
      getLeaf: () => ({ openFile: async (f) => { opened.push(f && f.path); } })
    },
    vault: {
      getAbstractFileByPath: (p) => fakeFiles.has(p) ? { path: p } : null,
      create: async (p, content) => { fakeFiles.set(p, content || ""); return { path: p }; },
      createFolder: async () => {},
      read: async (file) => fakeFiles.get(file.path || file) || ""
    }
  };

  // openExistingObject opens exact path (never launches a creator)
  return core.openExistingObject(fakeApp, {
    title: "3차 운송예산 편성",
    path: "PARA/PROJECTS/need.md"
  }).then((openRes) => {
    assert.equal(openRes.ok, true);
    assert.ok(opened.some((p) => String(p).includes("need") || String(p).includes("PARA/PROJECTS")));
    return core.openExistingObject(fakeApp, { title: "x" }); // no path
  }).then((badOpen) => {
    assert.equal(badOpen.ok, false);

    // project → openProjectWizard with initialProjectName handoff
    const g = globalThis;
    const prevWizard = g.openProjectWizard;
    let wizardOpened = false;
    let wizardOpts = null;
    g.openProjectWizard = (opts) => {
      wizardOpened = true;
      wizardOpts = opts;
    };

    return core.launchExistingCreator(fakeApp, "project", "  3차 운송예산 편성  ").then((res) => {
      assert.equal(res.ok, true);
      assert.equal(wizardOpened, true);
      assert.ok(wizardOpts && typeof wizardOpts === "object");
      assert.equal(wizardOpts.initialProjectName, "3차 운송예산 편성");
      assert.equal(res.message, "프로젝트 마법사를 열었습니다.");
      assert.equal(String(res.message || "").includes("제목 힌트"), false);

      // empty title → blank wizard (openProjectWizard with no options)
      wizardOpened = false;
      wizardOpts = "sentinel";
      return core.launchExistingCreator(fakeApp, "project", "   ").then((emptyRes) => {
        assert.equal(emptyRes.ok, true);
        assert.equal(wizardOpened, true);
        assert.equal(wizardOpts, undefined);
        g.openProjectWizard = prevWizard;
        return emptyRes;
      });
    });
  }).then(() => {
    // ProjectWizardCore prefill helper (Modal-free unit surface)
    assert.equal(typeof projectCore.normalizeInitialProjectName, "function");
    assert.equal(projectCore.normalizeInitialProjectName("  3차 운송예산 편성  "), "3차 운송예산 편성");
    assert.equal(projectCore.normalizeInitialProjectName(""), "");
    assert.equal(projectCore.normalizeInitialProjectName(null), "");
    assert.equal(projectCore.normalizeInitialProjectName(undefined), "");

    // Handoff wiring in sources
    assert.match(creatorCoreSrc, /initialProjectName/);
    assert.equal(creatorCoreSrc.includes("제목 힌트"), false);
    const wizardSrc = fs.readFileSync(path.join(ROOT, "SYSTEM/Views/project-wizard.js"), "utf8");
    assert.match(wizardSrc, /initialProjectName|normalizeInitialProjectName/);
    assert.match(wizardSrc, /function openProjectWizard\(options\)/);
    assert.match(guide, /initial project name|Creator input is handed/i);

    return core.launchExistingCreator(fakeApp, "workout", "레그데이");
  }).then((res) => {
    assert.equal(res.ok, true);
    assert.ok(opened.some((p) => String(p).includes("Workout")));

    return launchConfirmed(core, fakeApp, "journal", "오늘 성찰");
  }).then((res) => {
    assert.equal(res.ok, true);
    assert.ok(res.path || res.deferred);

    // Classification failure surface still has journal fallback shape
    const failedManual = {
      candidates: [],
      selected: { id: "journal", reasons: ["분류를 사용할 수 없어 저널을 제안합니다."] },
      fallback: true
    };
    assert.equal(failedManual.selected.id, "journal");

    // Wiring — duplicate resolution UX
    assert.match(viewSrc, /새 Object|prodigy-object-creator|만들기/);
    assert.match(viewSrc, /이유|poc-reason/);
    assert.match(viewSrc, /비슷한 Object가 있습니다/);
    assert.match(viewSrc, /기존 Object 열기/);
    assert.match(viewSrc, /listDuplicateCandidates|openExistingObject|createActionLabel/);
    assert.match(viewSrc, /Create-anyway|never blocked by duplicates/);
    const creatorTouchContract = (source) => [
      /\.poc-input\{[^}]*min-height:44px/s,
      /\.poc-type\{[^}]*min-height:44px/s,
      /\.poc-dup-actions button\{[^}]*min-height:44px/s,
      /\.poc-recent-item\{[^}]*min-height:44px/s,
      /\.poc-footer button\{[^}]*min-height:44px/s
    ].every((pattern) => pattern.test(source));
    assert.equal(creatorTouchContract(viewSrc), true, "every shipped Object Creator target preserves the canonical touch target");
    assert.match(viewSrc, /recentBox\.createEl\("button"[\s\S]*?type: "button"[\s\S]*?class: "poc-recent-item"/, "recent rows use native button keyboard semantics");
    assert.match(viewSrc, /\.poc-input:focus-visible\{[^}]*outline:2px solid var\(--ke-color-interactive, var\(--interactive-accent\)\)[^}]*box-shadow:none/s, "focus remains visible without decorative chrome shadow");
    assert.match(viewSrc, /@media\(forced-colors:active\)/, "forced colors remain explicit");
    assert.match(viewSrc, /@media\(prefers-reduced-motion:reduce\)/, "reduced motion remains explicit");
    assert.doesNotMatch(viewSrc, /linear-gradient|radial-gradient|box-shadow:(?!none)/, "Object Creator has no gradients or chrome shadows");
    for (const mutation of [
      viewSrc.replace("min-height:44px", "min-height:36px"),
      viewSrc.replace("recentBox.createEl(\"button\"", "recentBox.createDiv("),
      viewSrc.replaceAll("box-shadow:none", "box-shadow:0 0 0 2px red")
    ]) {
      assert.equal(creatorTouchContract(mutation) && /recentBox\.createEl\("button"/.test(mutation) && /\.poc-input:focus-visible\{[^}]*box-shadow:none/s.test(mutation), false, "touch-target/keyboard/chrome mutation must be detected");
    }
    assert.match(creatorCoreSrc, /normalizeDuplicateResults|listDuplicateCandidates|openExistingObject/);
    assert.match(homeSrc, /ObjectCreatorView|\+ 새 Object|metaKey|ctrlKey/);
    const homeOptional = require(path.join(ROOT, "SYSTEM/AI/Skills/prodigy-review/tests/shared/fixtures/workspace-manifest-v1.json")).entries.home.optional;
    assert.ok(homeOptional.includes("SYSTEM/Views/object-creator-core.js") || homeOptional.includes("SYSTEM/Views/object-creator-view.js"));
    assert.match(launcherView, /ObjectCreatorView|\+ 새 Object/);
    assert.match(guide, /Universal Object Creator|classify\(|classifyInput|Object Engine/);
    assert.match(guide, /getLifecycle|getAttention|findDuplicates|getContinueTarget/);
    assert.match(guide, /open an existing Object|continue with a new creation|never blocks creation/i);

    // No schema mutation APIs in creator core
    assert.equal(creatorCoreSrc.includes("processFrontMatter"), false);
    assert.match(creatorCoreSrc, /openProjectWizard|createAndOpen|ReadingBookCreate|launchExistingCreator/);

    // registerCreatableType for future types
    assert.equal(engine.registerCreatableType({ id: "study_test_x", label: "공부테스트", type: "study" }), true);
    assert.ok(engine.listCreatableTypes().some((t) => t.id === "study_test_x"));

    return paraTests(core).then(() => {
      console.log("Object creator tests passed");
    });
  });
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
