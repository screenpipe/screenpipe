// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { expect, test } from "bun:test";
import { inspect, markdown } from "./check";

test("both Digital Clone v7 launch shapes in published Markdown", () => {
  const body = [
    "```javascript",
    'import{spawn as Ft}from"child_process";',
    'Ft(process.execPath,["run","clone.js","maintain"],{detached:!0,stdio:["ignore",i,i]});',
    'Bun.spawn({cmd:[process.execPath,"run","clone.js",stage],stdout:"pipe"});',
    "```",
  ].join("\n");
  expect(markdown("pipe", body)).toHaveLength(2);
  expect(
    markdown(
      "pipe",
      body
        .replace("{detached:", "{windowsHide:!0,detached:")
        .replace("{cmd:", "{windowsHide:true,cmd:"),
    ),
  ).toEqual([]);
});

test("nested launchers, aliases and overrides", () => {
  for (const code of [
    'const {spawn:s}=require("node:child_process");s(bin,args)',
    'import * as cp from "child_process"; cp.execFileSync(path,[])',
    'const cp=await import("node:child_process");cp.fork(file)',
    'const run=Bun.spawnSync; run(["bun"],{windowsHide:false})',
    'Bun.spawn(["bun"],{windowsHide:true,...options})',
    'Bun.spawn(["bun"],{env:{windowsHide:true}})',
    'Bun.spawn(["bun"],{windowsHide:true}); Bun.spawn(["bun"])',
    'const {spawn}=Bun;spawn({cmd:["x"]})',
  ])
    expect(inspect("input", code)).toHaveLength(1);
});

test("shared options, promisified calls and unrelated methods", () => {
  expect(
    inspect(
      "input",
      `
    const {execFile}=require("child_process");
    const run=promisify(execFile);
    const opts={windowsHide:true} as const;
    run(path,[],{...opts});
    Bun.spawn(["bun"],{...other,windowsHide:true});
    worker.spawn(); /bun/.exec(input);
  `,
    ),
  ).toEqual([]);
});
