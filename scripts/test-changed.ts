// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
// From the repo root: bun scripts/test-changed.ts [--run] [base-ref]
// Preview by default. Local checks do not replace platform-specific jobs.
import { readFileSync } from "node:fs";

const workflows = ["ci", "test-frontend", "sdk", "gateway-e2e", "sqlite-chaos",
  "eval-diarization", "macos-intel-launch-smoke", "linux-appimage-smoke", "ort-init-smoke"];

export function readWorkflow(name: string) {
  const source = readFileSync(`.github/workflows/${name}.yml`, "utf8");
  return Bun.YAML.parse(source) as {
    on: { pull_request: { types: string[], paths: string[] } };
    jobs: Record<string, { if?: string }>;
  };
}

export function select(files: string[]) {
  return workflows.filter(name => {
    const paths = readWorkflow(name).on.pull_request.paths;
    // GitHub ** crosses directories, including in the pattern **.rs.
    return files.some(file => paths.some(path =>
      new Bun.Glob(path === "**.rs" ? "**/*.rs" : path).match(file)));
  });
}

function git(...args: string[]) {
  const result = Bun.spawnSync(["git", ...args]);
  if (!result.success) throw Error(result.stderr.toString());
  return result.stdout.toString();
}

export function commands(files: string[], selected = select(files)) {
  const checks: string[][] = [];
  if (selected.includes("ci")) {
    const crates = new Set<string>();
    for (const file of files) {
      const match = /^crates\/(screenpipe-[a-z0-9-]+)\//.exec(file);
      if (match && Bun.file(`crates/${match[1]}/Cargo.toml`).size) crates.add(match[1]);
    }
    const broad = files.some(f => /^(Cargo\.(toml|lock)|\.github\/|\.cargo\/)/.test(f));
    checks.push(["cargo", "test", ...(broad || !crates.size
      ? ["--workspace", "--exclude", "screenpipe-rfdetr-mlx"]
      : [...crates].flatMap(c => ["-p", c]))]);
  }
  if (selected.includes("test-frontend"))
    for (const task of ["typecheck", "test:vitest", "test:bun"])
      checks.push(["bun", "run", "--cwd", "apps/screenpipe-app-tauri", task]);
  if (selected.includes("sdk")) checks.push(["cargo", "test", "--manifest-path", "packages/sdk/Cargo.toml", "--locked", "--workspace", "--lib"]);
  if (selected.includes("gateway-e2e")) checks.push(["cargo", "test", "-p", "screenpipe-gateway", "-p", "screenpipe-telemetry-wire", "-p", "screenpipe-sync"]);
  return checks;
}

if (import.meta.main) {
  const args = Bun.argv.slice(2);
  const base = args.find(a => !a.startsWith("-")) ?? "origin/main";
  const ancestor = git("merge-base", "HEAD", base).trim();
  const files = [...new Set([git("diff", "--no-renames", "--name-only", "-z", ancestor, "--"),
    git("ls-files", "-oz", "--exclude-standard")].flatMap(s => s.split("\0")).filter(Boolean))];
  const selected = select(files);
  console.log("Matching workflows", selected.join(", ") || "none");
  const checks = commands(files, selected);
  if (!checks.length) console.log("No mapped local command. Review platform and integration checks separately.");
  for (const cmd of checks) {
    console.log(cmd.join(" "));
    if (args.includes("--run")) {
      const result = Bun.spawnSync(cmd, { stdio: ["inherit", "inherit", "inherit"] });
      if (!result.success) process.exit(result.exitCode || 1);
    }
  }
}
