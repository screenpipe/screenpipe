// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { cp, mkdir } from "node:fs/promises";
import { join } from "node:path";

const out = "dist";
await mkdir(out, { recursive: true });
const build = await Bun.build({
  entrypoints: ["./app.jsx"],
  outdir: out,
  naming: "bundle.js",
  minify: true,
  target: "browser",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
});
if (!build.success) throw new AggregateError(build.logs, "Desktop sample build failed");
for (const name of ["index.html", "app.css", "NOTICES.txt", "fonts"]) {
  await cp(name, join(out, name), { recursive: true });
}
for (const name of ["mark.svg", "prism.jpg"]) {
  await cp("../screenpipe-app-tauri/public/images/onboarding-" + name, join(out, name));
}
