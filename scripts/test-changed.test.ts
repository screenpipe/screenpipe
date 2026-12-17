// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { expect, test } from "bun:test";
import { commands, select, readWorkflow } from "./test-changed";

test("documentation avoids builds", () => expect(select(["docs/example.md"])).toEqual([]));
test("nested Rust and shared DB dependencies", () => {
  expect(select(["crates/screenpipe-db/src/db.rs"])).toEqual(
    expect.arrayContaining(["ci", "sdk", "sqlite-chaos", "gateway-e2e", "eval-diarization"]));
});
test("shared lock changes expand Rust coverage", () =>
  expect(commands(["Cargo.lock"])[0]).toContain("--workspace"));
test("frontend follows workflow filters", () => {
  expect(commands(["apps/screenpipe-app-tauri/components/foo.tsx"]).map(c => c.at(-1)))
    .toEqual(["typecheck", "test:vitest", "test:bun"]);
});
test("drafts defer builds and ready PRs keep testing new commits", () => {
  for (const name of ["ci", "sdk", "test-frontend", "sqlite-chaos", "gateway-e2e",
    "eval-diarization", "linux-appimage-smoke", "macos-intel-launch-smoke", "ort-init-smoke"]) {
    const workflow = readWorkflow(name);
    expect(workflow.on.pull_request.types).toEqual(["opened", "synchronize", "reopened", "ready_for_review"]);
    for (const job of Object.values(workflow.jobs))
      expect(job.if).toBe("github.event_name != 'pull_request' || !github.event.pull_request.draft");
    expect(select([`.github/workflows/${name}.yml`])).toContain(name);
  }
});
test("Windows CLI keeps scheduled, manual and full-ci runs", () => {
  const workflow = readWorkflow("windows-integration-test");
  expect(workflow.on.pull_request.types).toEqual(["opened", "synchronize", "reopened", "ready_for_review", "labeled"]);
  const guard = workflow.jobs["test-windows"].if;
  expect(guard).toContain("(needs.changes.outputs.cli == 'true' && !github.event.pull_request.draft)");
  expect(guard).toContain("github.event_name == 'schedule'");
  expect(guard).toContain("github.event_name == 'workflow_dispatch'");
  expect(guard).toContain("contains(github.event.pull_request.labels.*.name, 'full-ci')");
});
