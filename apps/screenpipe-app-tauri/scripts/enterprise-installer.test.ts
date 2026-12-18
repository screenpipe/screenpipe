// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mergeConfig, parseEnterpriseBundleArgs } from "./native-build-queue";

const tauriRoot = join(import.meta.dir, "..", "src-tauri");
const prod = JSON.parse(readFileSync(join(tauriRoot, "tauri.prod.conf.json"), "utf8"));
const enterprise = JSON.parse(readFileSync(join(tauriRoot, "tauri.enterprise.conf.json"), "utf8"));
const persistence = JSON.parse(readFileSync(join(tauriRoot, "tauri.enterprise-persistent.conf.json"), "utf8"));

test("persistence package clears the ordinary custom template and stays machine-only", () => {
  const merged = mergeConfig(enterprise, persistence) as typeof enterprise;
  expect(merged.bundle.windows.nsis.installMode).toBe("perMachine");
  expect(merged.bundle.windows.nsis.template).toBeNull();
  expect(merged.bundle.windows.nsis.installerHooks).toBe("windows/persistent-hooks.nsh");
});

test("enterprise bundle keeps QA build bypasses explicit", () => {
  expect(parseEnterpriseBundleArgs(["--build", "--updater-artifacts", "--ignore-version-mismatches", "--config", "qa.json"])).toEqual({
    build: true,
    updaterArtifacts: true,
    upstreamTemplate: false,
    ignoreVersionMismatches: true,
    bundleArgs: ["--config", "qa.json"],
  });
});

test("ordinary Windows package embeds only the on-demand updater helper from the NSIS sibling build and never persistence", () => {
  expect(enterprise.bundle.resources.some((resource: string) => resource.includes("persistence") || resource.includes("updater"))).toBe(false);
  const installer = readFileSync(join(tauriRoot, "windows", "enterprise-installer.nsi"), "utf8");
  expect(installer).toContain('!searchreplace SP_UPDATER_SOURCE "${MAINBINARYSRCPATH}" "${MAINBINARYNAME}.exe" "screenpipe-updater.exe"');
  expect(installer).toContain('File /oname=screenpipe-updater.exe "${SP_UPDATER_SOURCE}"');
  expect(installer).not.toContain("screenpipe-persistence-supervisor.exe");
  expect(installer).not.toContain("remove-screenpipe-persistence.exe");
  expect(enterprise.bundle.windows.nsis.installerHooks).toBe("windows/hooks.nsh");
  expect(prod.bundle.windows.nsis).toEqual(enterprise.bundle.windows.nsis);
});

test("unified Windows installer preserves screenpipe-app.exe for per-user installs while legacy Enterprise retains sp-desktop.exe", () => {
  const installer = readFileSync(join(tauriRoot, "windows", "enterprise-installer.nsi"), "utf8");
  expect(installer).toMatch(
    /!if "\$\{PRODUCTNAME\}" == "screenpipe enterprise"\s+!define SP_USER_MAIN_BINARY "\$\{SCREENPIPE_USER_MAIN_BINARY\}"\s+!else\s+!define SP_USER_MAIN_BINARY "\$\{MAINBINARYNAME\}\.exe"\s+!endif/,
  );
  expect(installer).toContain('StrCpy $InstalledMainBinaryName "${SP_USER_MAIN_BINARY}"');
  expect(installer).toContain('File /oname=${SP_USER_MAIN_BINARY} "${MAINBINARYSRCPATH}"');
  expect(installer).not.toContain('File /oname=${SCREENPIPE_USER_MAIN_BINARY}');
});
