import assert from "node:assert/strict";
import { lex } from "../src/lexer.js";
import { parse } from "../src/parser.js";
import { check } from "../src/check.js";
import { compile, run } from "../src/compile.js";

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok   " + name); }
  catch (e) { failed++; console.log("  FAIL " + name + "\n       " + e.message); }
}

const base = `world {
  role analyst, manager
  resource report, payroll
  attr clearance: int
}
rule r1 allow analyst to read report when subject.clearance >= 2 because "clearance"
rule r2 deny * to read payroll unless subject.role == "manager" because "managers only"
rule r3 log analyst to read report because "audit"
rule r4 allow manager to read payroll because "managers own payroll"`;

console.log("lexer");
test("tokenises keywords, numbers, strings", () => {
  const t = lex('world { attr x: int } rule r allow * to read report when 2 > 1 because "why"');
  assert.ok(t.some((x) => x.type === "KW" && x.value === "world"));
  assert.ok(t.some((x) => x.type === "NUMBER" && x.value === 2));
  assert.ok(t.some((x) => x.type === "STRING" && x.value === "why"));
});
test("reports an unterminated string with a position", () => {
  assert.throws(() => lex('rule r because "oops'), (e) => e.ward && e.ward.line === 1);
});

console.log("parser");
test("parses world and rules", () => {
  const ast = parse(base);
  assert.deepEqual(ast.world.roles, ["analyst", "manager"]);
  assert.equal(ast.rules.length, 4);
  assert.equal(ast.rules[0].decision, "allow");
  assert.equal(ast.rules[1].unless, true);
});
test("rejects a rule with no decision keyword", () => {
  assert.throws(() => parse("world { role a } rule r a to read b"), /expected 'allow', 'deny' or 'log'/);
});

console.log("type checker");
test("accepts the base program", () => {
  assert.equal(check(parse(base)).diagnostics.filter((d) => d.severity === "error").length, 0);
});
test("unknown role gets a suggestion", () => {
  const d = check(parse(base.replace("allow analyst", "allow analist"))).diagnostics[0];
  assert.match(d.message, /not declared/);
  assert.match(d.hint, /analyst/);
});
test("type mismatch is rejected", () => {
  const bad = base.replace("subject.clearance >= 2", 'subject.clearance == "two"');
  const d = check(parse(bad)).diagnostics[0];
  assert.match(d.message, /cannot compare int with string/);
});
test("unknown attribute is rejected", () => {
  const bad = base.replace("subject.clearance >= 2", "subject.cleareance >= 2");
  assert.match(check(parse(bad)).diagnostics[0].message, /attribute 'cleareance' is not declared/);
});

console.log("optimiser and compiler");
test("folds a constant and removes a dead rule", () => {
  const prog = compile(parse(base + '\nrule dead deny * to read report when 1 > 2 because "dead"'));
  assert.ok(prog.notes.some((n) => /statically false/.test(n)));
  assert.ok(!prog.rules.some((r) => r.name === "dead"));
});
test("orders deny before allow", () => {
  const prog = compile(parse(base));
  const decisions = prog.rules.map((r) => r.decision);
  assert.ok(decisions.lastIndexOf("deny") < decisions.indexOf("allow"));
});

console.log("VM");
test("allows when the condition holds", () => {
  const r = run(compile(parse(base)), { subject: { role: "analyst", clearance: 3 }, action: "read", resource: "report" });
  assert.equal(r.decision, "allow");
  assert.equal(r.rule, "r1");
});
test("denies by default when no allow matches", () => {
  const r = run(compile(parse(base)), { subject: { role: "analyst", clearance: 1 }, action: "read", resource: "report" });
  assert.equal(r.decision, "deny");
  assert.equal(r.rule, "(default)");
});
test("unless inverts the condition", () => {
  const prog = compile(parse(base));
  assert.equal(run(prog, { subject: { role: "analyst" }, action: "read", resource: "payroll" }).rule, "r2");
  assert.equal(run(prog, { subject: { role: "manager" }, action: "read", resource: "payroll" }).rule, "r4");
});
test("log rules record and continue", () => {
  const r = run(compile(parse(base)), { subject: { role: "analyst", clearance: 5 }, action: "read", resource: "report" });
  assert.ok(r.trace.some((t) => t.rule === "r3" && t.decision === "log"));
  assert.equal(r.decision, "allow");
});
test("trace records tested rules that did not match", () => {
  const r = run(compile(parse(base)), { subject: { role: "manager", clearance: 0 }, action: "read", resource: "report" });
  assert.ok(r.trace.some((t) => t.matched === false));
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
