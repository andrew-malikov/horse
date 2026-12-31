import { parse } from "@babel/parser";
import traverse, { type NodePath } from "@babel/traverse";
import { $ } from "bun";
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const directory = "coverage/quality";
const scenarios = resolve(directory, "scenarios");

async function collect() {
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(scenarios, { recursive: true });
  const unit =
    await $`vp test run --coverage --coverage.reporter=lcovonly --coverage.reportsDirectory=${directory}/unit`.nothrow();
  const host =
    await $`bun test .bun.test.ts --coverage --coverage-reporter=lcov --coverage-dir=${directory}/host`.nothrow();
  const browser = await $`HORSE_QUALITY=${scenarios} bun run test:features`.nothrow();
  return [unit, host, browser].some((result) => result.exitCode !== 0);
}

// LCOV lines are shared across suites. A hit in any suite covers the line.
function readCoverage() {
  const files = new Map<string, Map<number, boolean>>();
  for (const path of new Bun.Glob("**/*.info").scanSync(directory)) {
    let lines: Map<number, boolean> | undefined;
    for (const record of readFileSync(resolve(directory, path), "utf8").split("\n")) {
      if (record.startsWith("SF:")) {
        const file = resolve(record.slice(3));
        lines = files.get(file) ?? new Map<number, boolean>();
        files.set(file, lines);
      } else if (lines && record.startsWith("DA:")) {
        const [line, count] = record.slice(3).split(",");
        lines.set(Number(line), Number(count) > 0 || !!lines.get(Number(line)));
      }
    }
  }
  return files;
}

function functionName({ node, parent }: NodePath) {
  if ("id" in node && node.id?.type === "Identifier") return node.id.name;
  if (parent.type === "VariableDeclarator" && parent.id.type === "Identifier")
    return parent.id.name;
  const key = "key" in node ? node.key : "key" in parent ? parent.key : null;
  if (key?.type === "Identifier") return key.name;
  if (parent.type === "CallExpression") {
    const callee =
      parent.callee.type === "MemberExpression" ? parent.callee.property : parent.callee;
    if (callee.type === "Identifier") return callee.name + " callback";
  }
  return "anonymous";
}

function analyze(file: string, lines?: Map<number, boolean>) {
  const ast = parse(readFileSync(file, "utf8"), {
    sourceType: "module",
    plugins: ["typescript", ...(file.endsWith(".tsx") ? ["jsx" as const] : [])],
  });
  const rows: {
    file: string;
    line: number;
    name: string;
    complexity: number;
    coverage: number;
    score: number;
  }[] = [];
  const stack: { complexity: number; nested: Set<number> }[] = [];
  traverse(ast, {
    enter(path) {
      const node = path.node;
      const current = stack.at(-1);
      if (path.isFunction()) {
        if (current) {
          const { start, end } = node.loc!;
          for (let i = start.line; i <= end.line; i++) current.nested.add(i);
        }
        stack.push({ complexity: 1, nested: new Set() });
      } else if (
        current &&
        (path.isIfStatement() ||
          path.isLoop() ||
          path.isCatchClause() ||
          path.isConditionalExpression() ||
          path.isLogicalExpression() ||
          path.isAssignmentPattern() ||
          (node.type === "SwitchCase" && node.test) ||
          (node.type === "AssignmentExpression" && ["&&=", "||=", "??="].includes(node.operator)) ||
          ((node.type === "OptionalMemberExpression" || node.type === "OptionalCallExpression") &&
            node.optional))
      )
        current.complexity++;
    },
    Function: {
      exit(path) {
        const { complexity, nested } = stack.pop()!;
        const start = path.node.loc!.start.line;
        const body = path.node.body.loc!;
        let total = 0,
          hits = 0;
        for (let i = body.start.line; i <= body.end.line; i++) {
          if (!lines?.has(i) || (nested.has(i) && i !== start && i !== body.end.line)) continue;
          total++;
          if (lines.get(i)) hits++;
        }
        const coverage = total ? hits / total : 0;
        const score = complexity ** 2 * (1 - coverage) ** 3 + complexity;
        rows.push({ file, line: start, name: functionName(path), complexity, coverage, score });
      },
    },
  });
  return rows;
}

function report(failed: boolean) {
  const coverage = readCoverage();
  const rows = [...new Bun.Glob("src/**/*.{ts,tsx}").scanSync(".")]
    .filter((file) => !/(\.test|\.d)\.tsx?$/.test(file))
    .flatMap((file) => analyze(file, coverage.get(resolve(file))))
    .sort((a, b) => b.score - a.score || a.file.localeCompare(b.file) || a.line - b.line);
  if (!rows.length) throw new Error("No source functions found");
  const flagged = rows.filter((row) => row.score >= 30);
  const runs = [...new Bun.Glob("*.info").scanSync(scenarios)].length;
  const summary = [
    "## Horse quality",
    "",
    ...(failed ? ["**Partial coverage. One or more test suites failed.**", ""] : []),
    `**${flagged.length} of ${rows.length} functions (${((100 * flagged.length) / rows.length).toFixed(1)}%)** score 30 or higher.`,
    `CRAP estimate using unit and browser line coverage (${runs} scenario reports). Functions without data count as uncovered.`,
    "",
    "| Function | Complexity | Covered | CRAP |",
    "| --- | ---: | ---: | ---: |",
    ...rows
      .slice(0, 10)
      .map(
        (r) =>
          `| \`${r.name}\` · \`${r.file}:${r.line}\` | ${r.complexity} | ${(100 * r.coverage).toFixed(1)}% | ${r.score.toFixed(1)} |`,
      ),
    "",
  ].join("\n");
  console.log(summary);
  const path = directory + "/functions.json";
  writeFileSync(path, JSON.stringify(rows, null, 2));
  console.log("Full report written to " + path);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
}

const failed = await collect();
report(failed);
if (failed) process.exitCode = 1;
