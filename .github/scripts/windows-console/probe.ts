// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { dlopen } from "bun:ffi";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const { GetConsoleWindow } = dlopen("kernel32.dll", {
  GetConsoleWindow: { args: [], returns: "ptr" },
}).symbols;
const { IsWindowVisible } = dlopen("user32.dll", {
  IsWindowVisible: { args: ["ptr"], returns: "i32" },
}).symbols;
const mode = process.argv[2];
const hwnd = GetConsoleWindow();
if (mode === "control")
  assert.ok(hwnd, "positive control missed console allocation");
else if (mode === "child") {
  // windowsHide can suppress visibility without preventing allocation.
  if (hwnd)
    assert.equal(IsWindowVisible(hwnd), 0, "visible grandchild console");
} else {
  assert.ok(!hwnd, "desktop helper allocated a console");
  if (mode === "nested") {
    const args = [import.meta.path, "child"];
    const child = spawn(process.execPath, args, {
      detached: true,
      windowsHide: true,
      stdio: ["ignore", "inherit", "inherit"],
    });
    assert.equal((await once(child, "exit"))[0], 0);
    const stage = Bun.spawn({
      cmd: [process.execPath, ...args],
      windowsHide: true,
      stderr: "inherit",
    });
    assert.equal(await stage.exited, 0);
  }
}
