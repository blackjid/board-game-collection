// @vitest-environment node
// Nothing a "use client" file imports may reach the database: that would ship
// Prisma and libSQL to the browser. `import "server-only"` can't guard it here,
// as server.ts and vitest load lib/prisma outside React's server condition.
import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = process.cwd();
/** For Next's bundles only: server.ts loads lib/ outside them */
const NEXT_RUNTIME = /^next\//;
const SERVER_ONLY = /^(@prisma\/|@libsql\/|prisma$)|[\\/]lib[\\/]prisma$/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(file);
    return /\.tsx?$/.test(file) && !file.includes(".test.") ? [file] : [];
  });
}

const VARIABLE = "<variable import>";

/**
 * Module specifiers that survive compilation (type-only imports are erased).
 * A path only known at run time comes back as VARIABLE: nothing can vouch for it.
 */
function runtimeImports(file: string, code = readFileSync(file, "utf8")): string[] {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const named = clause?.namedBindings;
      const typesOnly =
        clause &&
        (clause.phaseModifier === ts.SyntaxKind.TypeKeyword ||
          (!clause.name &&
            !!named &&
            ts.isNamedImports(named) &&
            named.elements.every((e) => e.isTypeOnly)));
      if (!typesOnly) found.push((node.moduleSpecifier as ts.StringLiteral).text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && !node.isTypeOnly) {
      found.push((node.moduleSpecifier as ts.StringLiteral).text);
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.escapedText === "require"))
    ) {
      const [specifier] = node.arguments;
      found.push(specifier && ts.isStringLiteralLike(specifier) ? specifier.text : VARIABLE);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** The file a project specifier names; null for packages */
function resolve(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/")
    ? path.join(root, specifier.slice(2))
    : specifier.startsWith(".")
      ? path.resolve(path.dirname(from), specifier)
      : null;
  if (!base) return null;
  return (
    [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find(
      (file) => existsSync(file) && statSync(file).isFile()
    ) ?? null
  );
}

const parsed = new Map<string, string[]>();

/** Client files share most of what they import, so read each file once */
function importsOf(file: string): string[] {
  const known = parsed.get(file) ?? runtimeImports(file);
  parsed.set(file, known);
  return known;
}

/** The import chain from a file to a forbidden module (server code), or null */
function leak(file: string, seen: Set<string>, forbidden = SERVER_ONLY): string[] | null {
  if (seen.has(file)) return null;
  seen.add(file);
  for (const specifier of importsOf(file)) {
    const target = resolve(file, specifier);
    const name = target ? target.replace(/\.tsx?$/, "") : specifier;
    if (specifier === VARIABLE || forbidden.test(name)) return [path.relative(root, file), specifier];
    const chain = target && leak(target, seen, forbidden);
    if (chain) return [path.relative(root, file), ...chain];
  }
  return null;
}

const clientFiles = ["app", "components", "hooks", "lib"]
  .flatMap((dir) => sourceFiles(path.join(root, dir)))
  .filter((file) => /^\s*(\/\/.*\n|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(readFileSync(file, "utf8")));

describe("client bundle", () => {
  it("never reaches lib/prisma", () => {
    expect(clientFiles.length).toBeGreaterThan(20);
    const leaks = clientFiles.map((file) => leak(file, new Set())).filter(Boolean);
    expect(leaks).toEqual([]);
  });

  it("reads every way of importing", () => {
    const code = `
      import a from "a";
      import type b from "b";
      export * from "c";
      import("d");
      import(\`e\`);
      require("f");
      import(name);
      import(\`./x/\${name}\`);
      require(name);
    `;
    expect(runtimeImports("x.ts", code)).toEqual(
      ["a", "c", "d", "e", "f", VARIABLE, VARIABLE, VARIABLE]
    );
  });

  it("would notice if it did", () => {
    expect(leak(path.join(root, "lib/games.ts"), new Set())).toEqual(["lib/games.ts", "./prisma"]);
  });
});

describe("custom server", () => {
  it("never reaches Next's runtime modules", () => {
    expect(leak(path.join(root, "server.ts"), new Set(), NEXT_RUNTIME)).toBeNull();
    expect(leak(path.join(root, "lib/api-route.ts"), new Set(), NEXT_RUNTIME)).toEqual([
      "lib/api-route.ts",
      "next/server",
    ]);
  });
});
