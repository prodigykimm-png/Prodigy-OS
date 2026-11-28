"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { spawnSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "../../../../..");
const SCRIPT = path.join(ROOT, "SYSTEM/SCRIPTS/prodigy-secret-scan.js");

function sandbox(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "prodigy-secret-scan-"));
  for (const [relativePath, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, relativePath)), { recursive: true });
    fs.writeFileSync(path.join(root, relativePath), content);
  }
  return root;
}

function scan(root) {
  const result = spawnSync(process.execPath, [SCRIPT], { cwd: root, encoding: "utf8" });
  return { status: result.status, receipt: JSON.parse(result.stdout) };
}

test("clean roots pass and count every scanned JavaScript file", () => {
  const root = sandbox({ "SYSTEM/SCRIPTS/a.js": "module.exports = 1;\n", "SYSTEM/Views/b.js": "const id = \"prodigy-secret-id\";\n" });
  try {
    const { status, receipt } = scan(root);
    assert.equal(status, 0);
    assert.equal(receipt.ok, true);
    assert.equal(receipt.scanned_file_count, 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a provider key shape in either root fails the scan", () => {
  const key = "sk-" + "A".repeat(24);
  const root = sandbox({ "SYSTEM/SCRIPTS/a.js": "module.exports = 1;\n", "SYSTEM/Views/leak.js": `const key = "${key}";\n` });
  try {
    const { status, receipt } = scan(root);
    assert.equal(status, 1);
    assert.equal(receipt.secret_hits, 1);
    assert.equal(receipt.secret_details[0].file, "SYSTEM/Views/leak.js");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a missing scan root fails closed", () => {
  const root = sandbox({ "SYSTEM/SCRIPTS/a.js": "module.exports = 1;\n" });
  try {
    const { status, receipt } = scan(root);
    assert.equal(status, 1);
    assert.deepEqual(receipt.errors, ["required scan root missing: SYSTEM/Views"]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the live vault has no provider key shapes in SYSTEM/SCRIPTS or SYSTEM/Views", () => {
  const { status, receipt } = scan(ROOT);
  assert.equal(status, 0, JSON.stringify(receipt.secret_details));
});
