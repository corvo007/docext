#!/usr/bin/env node
/**
 * Audit PE imports of Windows native binaries in <targetDir> using `dumpbin /dependents`
 * and copy the required MSVC C++ runtime redistributable DLLs alongside them.
 *
 * Usage: node scripts/bundle-vcruntime.mjs <targetDir>
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

if (process.platform !== "win32") {
  console.log("bundle-vcruntime: skipping on non-win32 platform");
  process.exit(0);
}

const targetArg = process.argv[2];
if (!targetArg) {
  console.error("Usage: node scripts/bundle-vcruntime.mjs <targetDir>");
  process.exit(1);
}
const targetDir = resolve(targetArg);
if (!existsSync(targetDir)) {
  console.error(`Target directory does not exist: ${targetDir}`);
  process.exit(1);
}

const vswhere = "C:/Program Files (x86)/Microsoft Visual Studio/Installer/vswhere.exe";
if (!existsSync(vswhere)) {
  console.error(`vswhere.exe not found at ${vswhere}`);
  process.exit(1);
}

const vsPath = execFileSync(
  vswhere,
  [
    "-latest",
    "-products",
    "*",
    "-requires",
    "Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
    "-property",
    "installationPath",
  ],
  { encoding: "utf8" },
).trim();
if (!vsPath) {
  console.error("No Visual Studio installation with VC x86/x64 tools found");
  process.exit(1);
}

function compareVersionsDesc(a, b) {
  const pa = a.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pb[i] ?? 0) - (pa[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

const toolsRoot = join(vsPath, "VC", "Tools", "MSVC");
const toolVersions = readdirSync(toolsRoot).sort(compareVersionsDesc);
let dumpbinPath = null;
for (const ver of toolVersions) {
  const candidate = join(toolsRoot, ver, "bin", "Hostx64", "x64", "dumpbin.exe");
  if (existsSync(candidate)) {
    dumpbinPath = candidate;
    break;
  }
}
if (!dumpbinPath) {
  console.error(`dumpbin.exe not found under ${toolsRoot}`);
  process.exit(1);
}

const redistRoot = join(vsPath, "VC", "Redist", "MSVC");
const redistVersions = readdirSync(redistRoot).sort(compareVersionsDesc);
let crtDir = null;
for (const ver of redistVersions) {
  const x64Dir = join(redistRoot, ver, "x64");
  if (!existsSync(x64Dir)) continue;
  const crtSubdir = readdirSync(x64Dir).find((d) => /^Microsoft\.VC14\d*\.CRT$/i.test(d));
  if (crtSubdir) {
    crtDir = join(x64Dir, crtSubdir);
    break;
  }
}
if (!crtDir) {
  console.error(`VC CRT redist directory (x64/Microsoft.VC14*.CRT) not found under ${redistRoot}`);
  process.exit(1);
}

const CRT_DLL_RE = /^\s*((?:msvcp|vcruntime|vcomp|concrt)[^.\s]*\.dll)\s*$/i;
const binaries = readdirSync(targetDir).filter((name) => {
  if (!/\.(node|dll|exe)$/i.test(name)) return false;
  return !CRT_DLL_RE.test(name);
});
if (binaries.length === 0) {
  console.error(`No binaries found to inspect in ${targetDir}`);
  process.exit(1);
}

const required = new Map(); // lowerDllName -> Set<binaryName>
for (const name of binaries) {
  const output = execFileSync(dumpbinPath, ["/dependents", join(targetDir, name)], { encoding: "utf8" });
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(CRT_DLL_RE);
    if (!match) continue;
    const dll = match[1].toLowerCase();
    if (!required.has(dll)) required.set(dll, new Set());
    required.get(dll).add(name);
  }
}

if (required.size === 0) {
  console.error(`dumpbin found no VC++ CRT imports across: ${binaries.join(", ")}`);
  process.exit(1);
}

const redistFiles = new Map(readdirSync(crtDir).map((f) => [f.toLowerCase(), f]));
console.log(`bundle-vcruntime: using CRT from ${crtDir}`);
for (const [dll, importers] of [...required.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  const actualName = redistFiles.get(dll);
  if (!actualName) {
    console.error(`Missing required CRT DLL ${dll} (imported by ${[...importers].join(", ")}) in ${crtDir}`);
    process.exit(1);
  }
  const src = join(crtDir, actualName);
  const dest = join(targetDir, dll);
  copyFileSync(src, dest);
  const kb = (statSync(dest).size / 1024).toFixed(1);
  console.log(`  copied ${dll} (${kb} KB) <- ${[...importers].join(", ")}`);
}
