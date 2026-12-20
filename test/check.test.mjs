import { parse } from "../src/parser.js";
import { check } from "../src/check.js";
const src = `world {
  role analyst, manager
  resource report, payroll
  attr clearance: int
}
rule r1 allow analyst to read report when subject.clearance >= 2 because "clearance"
rule r2 deny * to read payroll unless subject.role == "manager" because "managers only"
rule r3 allow analist to read report because "typo"`;
const res = check(parse(src));
console.log(res.diagnostics);
const bad = `world { role a resource b attr x: int }
rule r allow a to read b when subject.x == "two" because "x"`;
console.log(check(parse(bad)).diagnostics.map(d => d.message + " | " + (d.hint||"")));
