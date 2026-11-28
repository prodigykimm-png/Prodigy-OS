#!/usr/bin/env node
"use strict";

/**
 * prodigy-secret-scan.js
 * Scans every JavaScript file under SYSTEM/SCRIPTS and SYSTEM/Views for provider
 * secret shapes. Extracted unchanged from the region consolidation security audit,
 * retired with the auction/region workspaces (2026-11-28), so the release gate keeps
 * its repository-wide secret check.
 * Exit 0 = no hits and both roots scanned; exit 1 = hit or scan error.
 */

const fs = require("node:fs");
const path = require("node:path");

const SECRET_PATTERNS = [
  /sk-[A-Za-z0-9]{20,}/g,
  /ghp_[A-Za-z0-9]{20,}/g,
  /xox[bpras]-[A-Za-z0-9\-]{10,}/g,
  /AKIA[A-Z0-9]{16}/g,
];
const SECRET_ID_ALLOWLIST = /^prodigy-[a-z0-9-]+$/;
const SCAN_ROOTS = Object.freeze(["SYSTEM/SCRIPTS", "SYSTEM/Views"]);

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!key.startsWith("--") || value === undefined) continue;
    i += 1;
    if (key === "--run-id") options.runId = value;
    else if (key === "--output") options.outputPath = value;
  }
  return options;
}

function scanFileForSecrets(filePath) {
  const hits = [];
  const content = fs.readFileSync(filePath, "utf8");
  for (const pattern of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(content)) !== null) {
      if (!SECRET_ID_ALLOWLIST.test(match[0])) hits.push({ file: filePath, pattern: pattern.source.slice(0, 30), index: match.index });
    }
  }
  return hits;
}

function walkRequiredJsRoot(repoRoot, relativeRoot, errors) {
  const absoluteRoot = path.join(repoRoot, ...relativeRoot.split("/"));
  let rootStat;
  try { rootStat = fs.lstatSync(absoluteRoot); }
  catch (error) {
    if (error.code === "ENOENT") errors.push(`required scan root missing: ${relativeRoot}`);
    else errors.push(`required scan root unreadable: ${relativeRoot}: ${error.message}`);
    return [];
  }
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    errors.push(`required scan root is not a real directory: ${relativeRoot}`);
    return [];
  }
  const files = [];
  function walk(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const absolutePath = path.join(directory, entry.name);
      const stat = fs.lstatSync(absolutePath);
      if (stat.isSymbolicLink()) {
        errors.push(`security scan entry is a symlink: ${path.relative(repoRoot, absolutePath)}`);
      } else if (stat.isDirectory()) {
        walk(absolutePath);
      } else if (stat.isFile() && absolutePath.endsWith(".js")) {
        files.push(absolutePath);
      }
    }
  }
  walk(absoluteRoot);
  if (files.length === 0) errors.push(`required scan root has no JavaScript files: ${relativeRoot}`);
  return files;
}

function scanRepository(repoRoot) {
  const errors = [];
  const jsFiles = SCAN_ROOTS.flatMap((root) => walkRequiredJsRoot(repoRoot, root, errors));
  const secretHits = jsFiles.flatMap(scanFileForSecrets);
  return {
    ok: errors.length === 0 && secretHits.length === 0,
    scanned_file_count: jsFiles.length,
    secret_hits: secretHits.length,
    secret_details: secretHits.slice(0, 10).map((hit) => ({ ...hit, file: path.relative(repoRoot, hit.file) })),
    errors,
  };
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const repoRoot = process.cwd();
  const receipt = { ...scanRepository(repoRoot), run_id: options.runId || null, scanned_at: new Date().toISOString() };
  if (options.outputPath) {
    const outputPath = path.resolve(repoRoot, options.outputPath);
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, JSON.stringify(receipt, null, 2) + "\n");
  }
  process.stdout.write(JSON.stringify(receipt, null, 2) + "\n");
  if (!receipt.ok) process.exitCode = 1;
}

if (require.main === module) {
  try { main(); }
  catch (error) { process.stderr.write(`secret scan failed: ${error.message}\n`); process.exitCode = 1; }
}

module.exports = Object.freeze({ SECRET_PATTERNS, SCAN_ROOTS, parseArgs, scanFileForSecrets, walkRequiredJsRoot, scanRepository });
