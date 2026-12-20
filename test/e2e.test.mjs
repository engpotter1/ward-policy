import { parse } from "../src/parser.js";
import { check } from "../src/check.js";
import { compile, run } from "../src/compile.js";
const src = `world {
  role analyst, manager
  resource report, payroll
  attr clearance: int
}
rule r1 allow analyst to read report when subject.clearance >= 2 because "clearance"
rule r2 deny * to read payroll unless subject.role == "manager" because "managers only"
rule r3 deny * to read report when 1 > 2 because "dead"
rule r4 log analyst to read report because "audit"
rule r5 allow manager to read payroll because "payroll is theirs"`;
const ast = parse(src);
console.log("diags", check(ast).diagnostics.map(d => d.severity + ": " + d.message));
const prog = compile(ast);
console.log("notes", prog.notes);
const cases = [
  ["analyst clearance 3 read report", { subject: { role: "analyst", clearance: 3 }, action: "read", resource: "report" }],
  ["analyst clearance 1 read report", { subject: { role: "analyst", clearance: 1 }, action: "read", resource: "report" }],
  ["analyst read payroll", { subject: { role: "analyst", clearance: 5 }, action: "read", resource: "payroll" }],
  ["manager read payroll", { subject: { role: "manager", clearance: 1 }, action: "read", resource: "payroll" }]
];
for (const [label, req] of cases) {
  const r = run(prog, req);
  console.log(label, "=>", r.decision, r.rule, "steps", r.steps, "trace", r.trace.map(t => t.rule + ":" + (t.matched ? t.decision : "no")).join(" > "));
}
