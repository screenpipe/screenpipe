// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const windowsDir = join(import.meta.dir, "..", "src-tauri", "windows");

/**
 * The command each process-launching line of an NSIS source runs, with the
 * instruction, its options and comment text removed. For example
 * `nsExec::ExecToLog /TIMEOUT=30000 '"$SYSDIR\x.exe" -a'` yields
 * `'"$SYSDIR\x.exe" -a'`.
 */
function execCommands(source: string): string[] {
  return source
    .split(/\r?\n/)
    .map((line) => line.replace(/;.*$/, "").trim())
    .filter((line) => /^(?:nsExec::Exec\w*|ExecWait|ExecShell)\b/i.test(line))
    .map((line) =>
      line
        .replace(/^nsExec::Exec\w+\b(?:\s+\/\w+(?:=\d+)?)*/i, "")
        .replace(/^(?:ExecWait|ExecShell)\b/i, "")
        .trim(),
    );
}

test("installer hooks launch every interpreter from an absolute path", () => {
  const hooks = readFileSync(join(windowsDir, "hooks.nsh"), "utf8");

  // NSIS searches the installer's own directory before System32 when a
  // command is given by bare name, so a program launched by name here could
  // be replaced by a file dropped beside the installer. `$INSTDIR` and
  // `$PLUGINSDIR` hold files this installer wrote itself; `$SYSDIR` and
  // `$WINDIR` are the OS directories.
  const absolutePath = /^["'`]"\$(?:SYSDIR|WINDIR|INSTDIR|PLUGINSDIR)\\/;

  const byName = execCommands(hooks).filter((command) => !absolutePath.test(command));

  expect(byName).toEqual([]);
});

test("enterprise installer quotes executable paths", () => {
  const nsi = readFileSync(join(windowsDir, "enterprise-installer.nsi"), "utf8");
  const commands = execCommands(nsi);
  for (const cmd of commands) {
    if (cmd.startsWith("'$R1'") || cmd.startsWith("`$R1`")) continue;
    expect(cmd).toMatch(/^['"`]["`$]/);
  }
});

test("system-level install owns dormant on-demand ScreenpipeUpdater without enabling persistence", () => {
  const hooks = readFileSync(join(windowsDir, "hooks.nsh"), "utf8");
  const installer = readFileSync(join(windowsDir, "enterprise-installer.nsi"), "utf8");
  expect(hooks).toContain('$InstallScope == "all"');
  expect(hooks).toContain('"$INSTDIR\\screenpipe-updater.exe" install');
  expect(hooks).toContain('"$INSTDIR\\screenpipe-updater.exe" remove');
  expect(hooks).not.toContain("install-machine-update");
  expect(hooks).not.toContain("machine-update-enabled");
  expect(hooks).toContain("!ifdef SCREENPIPE_PERSISTENT_INSTALLER");
  expect(installer).toMatch(/Function SelectAllUsersScope[\s\S]*Call SetAllUsersScope[\s\S]*FunctionEnd/);
  expect(installer).toMatch(/Function SetAllUsersScope[\s\S]*ReadEnvStr \$AllUsersDefaultDir "ProgramW6432"[\s\S]*FunctionEnd/);
  expect(installer).toMatch(
    /Function DetectExplicitAllUsersChoice[\s\S]*StrCase[\s\S]*StrLoc} \$1 \$0 " \/ARGS"[\s\S]*StrCpy \$0 \$0 \$1[\s\S]*StrLoc} \$1 \$0 " \/SPCURRENTUSER "[\s\S]*StrLoc} \$1 \$0 " \/SPALLUSERS "[\s\S]*ProgramW6432[\s\S]*CreateWellKnownSid\(i 22[\s\S]*CheckTokenMembership[\s\S]*FunctionEnd/,
  );
  expect(installer.indexOf("Call SetAllUsersScope")).toBeLessThan(installer.indexOf("Call DetectExistingInstall"));
  expect(installer).toMatch(
    /Function \.onInit[\s\S]*!insertmacro SetContext[\s\S]*Call SetCurrentUserScope[\s\S]*Call DetectExplicitAllUsersChoice[\s\S]*Call SetAllUsersScope[\s\S]*Call DetectExistingInstall/,
  );
  expect(installer).toMatch(/\$UpdateMode = 1\s+\$\{AndIf} \$InstallScope != "all"[\s\S]*StrCpy \$MachineToUserMigration 1/);
});
