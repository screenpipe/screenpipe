// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mergeConfig, parseEnterpriseBundleArgs } from "./native-build-queue";

const tauriRoot = join(import.meta.dir, "..", "src-tauri");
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

test("ordinary Windows package embeds servicing helpers only from the NSIS sibling build", () => {
  expect(enterprise.bundle.resources.some((resource: string) => resource.includes("persistence"))).toBe(false);
  const installer = readFileSync(join(tauriRoot, "windows", "enterprise-installer.nsi"), "utf8");
  expect(installer).toContain('!searchreplace SP_SERVICE_SOURCE "${MAINBINARYSRCPATH}" "${MAINBINARYNAME}.exe" "screenpipe-persistence-supervisor.exe"');
  expect(installer).toContain('File /oname=screenpipe-persistence-supervisor.exe "${SP_SERVICE_SOURCE}"');
  expect(installer).toContain('File /oname=remove-screenpipe-persistence.exe "${SP_REMOVER_SOURCE}"');
  expect(enterprise.bundle.windows.nsis.installerHooks).toBe("windows/hooks.nsh");
});
