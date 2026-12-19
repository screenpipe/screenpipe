// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import ts from "typescript";
import { marked } from "marked";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const launch = /^(spawn(Sync)?|exec(File)?(Sync)?|fork)$/;
const modules = /^(node:)?(child_process|bun)$/;

// Resolve bindings in the input only. Never import or evaluate store code.
export function inspect(name: string, source: string) {
  const errors: string[] = [];
  if (!/child_process|\bBun\b|["\x27]bun["\x27]|process\.execPath/.test(source))
    return errors;
  const path = name.endsWith("sx") ? "input.tsx" : "input.ts";
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const options = { noLib: true, noResolve: true };
  const program = ts.createProgram([path], options, {
    ...ts.createCompilerHost(options),
    getSourceFile: (p) => (p === path ? file : undefined),
  });
  const checker = program.getTypeChecker();
  if (/child_process|\bspawn(Sync)?\b/.test(source))
    for (const diagnostic of program.getSyntacticDiagnostics(file)) {
      errors.push(
        name +
          " cannot parse launcher source: " +
          ts.flattenDiagnosticMessageText(diagnostic.messageText, " "),
      );
    }
  function resolve(node: ts.Node, seen = new Set<ts.Node>()): string {
    if (seen.has(node)) return "";
    seen.add(node);
    const follow = (n: ts.Node) => resolve(n, seen);
    if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node))
      return follow(node.expression);
    if (ts.isIdentifier(node)) {
      const decl = checker.getSymbolAtLocation(node)?.declarations?.[0];
      if (decl && ts.isVariableDeclaration(decl) && decl.initializer)
        return follow(decl.initializer);
      if (decl && ts.isBindingElement(decl)) {
        const v = decl.parent.parent;
        if (
          ts.isVariableDeclaration(v) &&
          v.initializer &&
          follow(v.initializer) === "module"
        )
          return (decl.propertyName ?? decl.name).getText();
      }
      if (
        decl &&
        (ts.isImportSpecifier(decl) ||
          ts.isNamespaceImport(decl) ||
          ts.isImportClause(decl))
      ) {
        const imp = ts.findAncestor(decl, ts.isImportDeclaration);
        if (
          imp &&
          ts.isStringLiteral(imp.moduleSpecifier) &&
          modules.test(imp.moduleSpecifier.text)
        )
          return ts.isImportSpecifier(decl)
            ? (decl.propertyName ?? decl.name).text
            : "module";
      }
      if (node.text === "Bun") return "module";
    }
    if (ts.isCallExpression(node)) {
      const arg = node.arguments[0];
      if (
        (node.expression.getText() === "require" ||
          node.expression.kind === ts.SyntaxKind.ImportKeyword) &&
        arg &&
        ts.isStringLiteral(arg) &&
        modules.test(arg.text)
      )
        return "module";
      if (arg && /(^|\.)promisify$/.test(node.expression.getText()))
        return follow(arg);
    }
    if (ts.isAwaitExpression(node)) return follow(node.expression);
    if (
      ts.isPropertyAccessExpression(node) &&
      follow(node.expression) === "module"
    )
      return node.name.text === "default" ? "module" : node.name.text;
    if (
      ts.isElementAccessExpression(node) &&
      ts.isStringLiteral(node.argumentExpression) &&
      follow(node.expression) === "module"
    )
      return node.argumentExpression.text;
    return "";
  }

  // Last write wins, including spreads. Unknown options cannot prove hiding.
  function hidden(
    node: ts.Node | undefined,
    seen = new Set<ts.Node>(),
  ): boolean | undefined {
    if (!node || seen.has(node)) return false;
    seen.add(node);
    if (ts.isIdentifier(node)) {
      const decl = checker.getSymbolAtLocation(node)?.valueDeclaration;
      return decl && ts.isVariableDeclaration(decl)
        ? hidden(decl.initializer, seen)
        : false;
    }
    if (
      ts.isAsExpression(node) ||
      ts.isParenthesizedExpression(node) ||
      ts.isSatisfiesExpression(node)
    )
      return hidden(node.expression, seen);
    if (!ts.isObjectLiteralExpression(node)) return false;
    for (const p of [...node.properties].reverse()) {
      if (ts.isSpreadAssignment(p)) {
        const result = hidden(p.expression, seen);
        if (result !== undefined) return result;
      } else if (p.name && ts.isComputedPropertyName(p.name)) return false;
      else if (
        p.name &&
        p.name.getText().replace(/["']/g, "") === "windowsHide"
      )
        return (
          ts.isPropertyAssignment(p) &&
          /^(true|!0)$/.test(p.initializer.getText())
        );
    }
    return undefined;
  }

  function visit(node: ts.Node) {
    if (ts.isCallExpression(node)) {
      const method = resolve(node.expression);
      if (launch.test(method)) {
        const [first, second, third] = node.arguments;
        const command = first?.getText() ?? "";
        // Unix system utilities are never launched on Windows.
        if (!/^["'`]+(\/usr\/bin\/security|which ldd|xattr )/.test(command)) {
          const opts =
            method === "exec" || method === "execSync"
              ? second
              : first && ts.isObjectLiteralExpression(first)
                ? first
                : third &&
                    !ts.isArrowFunction(third) &&
                    !ts.isFunctionExpression(third)
                  ? third
                  : (second ??
                    (method === "spawn" || method === "spawnSync"
                      ? first
                      : undefined));
          if (!hidden(opts)) {
            const loc = file.getLineAndCharacterOfPosition(node.getStart());
            errors.push(
              name +
                ":" +
                (loc.line + 1) +
                ":" +
                (loc.character + 1) +
                " " +
                method +
                " requires windowsHide: true",
            );
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return errors;
}

export function markdown(name: string, body: string) {
  const errors: string[] = [];
  let block = 0;
  marked.walkTokens(marked.lexer(body), (token) => {
    if (token.type === "code")
      errors.push(...inspect(name + " block " + ++block, token.text));
  });
  return errors;
}

async function store() {
  const base = "https://screenpi.pe/api/pipes/store";
  async function get(path: string) {
    const res = await fetch(base + path);
    if (!res.ok) throw Error(path + " HTTP " + res.status);
    return (await res.json()).data;
  }
  const seen = new Set<string>();
  const errors: string[] = [];
  while (true) {
    const page = await get("?offset=" + seen.size);
    if (!Array.isArray(page)) throw Error("Invalid store listing");
    if (!page.length) break;
    for (const { slug, version, published_source_sha256 } of page) {
      if (!/^[\w-]+$/.test(slug) || seen.has(slug))
        throw Error("Invalid or repeated store slug");
      seen.add(slug);
      try {
        const data = await get("/" + slug);
        if (
          data.slug !== slug ||
          data.version !== version ||
          !data.source_md ||
          createHash("sha256").update(data.source_md).digest("hex") !==
            published_source_sha256
        )
          throw Error("Published source mismatch");
        errors.push(...markdown(slug + " v" + version, data.source_md));
      } catch (e) {
        errors.push(slug + " " + e);
      }
    }
  }
  if (!seen.size) throw Error("Empty store");
  console.log("Checked", seen.size, "published pipes");
  return errors;
}

if (import.meta.main) {
  const errors: string[] = [];
  if (process.argv.includes("--store")) errors.push(...(await store()));
  else {
    const paths = execFileSync("git", [
      "ls-files",
      "-z",
      "apps",
      "packages",
      "crates",
    ])
      .toString()
      .split("\0");
    for (const path of paths) {
      if (
        /(^|\/)(tests?|__tests?__|fixtures|e2e|npm-e2e|scripts|router-eval|examples|benches)\/|\.(test|spec)\./.test(
          path,
        )
      )
        continue;
      if (/\.[cm]?[jt]sx?$/.test(path))
        errors.push(...inspect(path, await Bun.file(path).text()));
      if (/\/pipe\.md$/i.test(path))
        errors.push(...markdown(path, await Bun.file(path).text()));
    }
  }
  for (const error of errors) console.error(error);
  if (errors.length) process.exitCode = 1;
}
