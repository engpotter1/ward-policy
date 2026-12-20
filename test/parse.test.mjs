import { parse } from "../src/parser.js";
const src = `world {
  role analyst, manager
  resource report, payroll
  attr clearance: int
}
rule r1 allow analyst to read report when subject.clearance >= 2 because "clearance"
rule r2 deny * to read payroll unless subject.role == manager`;
const ast = parse(src);
console.log(ast.world.roles, ast.world.resources, ast.world.attrs.map(a => a.name + ":" + a.type));
console.log(ast.rules.map(r => r.name + " " + r.decision + " " + r.subject + " " + r.action + " " + r.resource + " unless=" + r.unless));
console.log("cond", JSON.stringify(ast.rules[0].condition).slice(0, 160));
