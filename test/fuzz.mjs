// Differential test: random programs and requests, compiler+VM vs the reference interpreter.
import assert from "node:assert/strict";
import { parse } from "../src/parser.js";
import { compile, run } from "../src/compile.js";
import { evaluate } from "./ref.mjs";

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20270114);
const pick = (a) => a[Math.floor(rnd() * a.length)];

const ROLES = ["analyst", "manager", "auditor"];
const RES = ["report", "payroll", "ledger"];
const ACTIONS = ["read", "write", "delete"];

function condition() {
  const atoms = [
    () => `subject.clearance >= ${Math.floor(rnd() * 5)}`,
    () => `subject.clearance < ${Math.floor(rnd() * 5)}`,
    () => `subject.role == "${pick(ROLES)}"`,
    () => `subject.tier == "${pick(["gold", "silver", "bronze"])}"`,
    () => `subject.active == ${pick(["true", "false"])}`,
    () => `resource.name == "${pick(RES)}"`,
  ];
  let e = pick(atoms)();
  const depth = Math.floor(rnd() * 3);
  for (let i = 0; i < depth; i++) {
    const op = pick(["&&", "||"]);
    e = rnd() < 0.2 ? `!(${e}) ${op} (${pick(atoms)()})` : `(${e}) ${op} (${pick(atoms)()})`;
  }
  return e;
}

function program(nRules) {
  let src = `world {\n  role ${ROLES.join(", ")}\n  resource ${RES.join(", ")}\n  attr clearance: int\n  attr tier: string\n  attr active: bool\n}\n`;
  for (let i = 0; i < nRules; i++) {
    const dec = pick(["allow", "deny", "log"]);
    const subject = rnd() < 0.5 ? "*" : pick(ROLES);
    const action = rnd() < 0.5 ? "*" : pick(ACTIONS);
    const resource = rnd() < 0.5 ? "*" : pick(RES);
    const cond = rnd() < 0.25 ? "" : ` ${pick(["when", "unless"])} ${condition()}`;
    src += `rule r${i} ${dec} ${subject} to ${action} ${resource}${cond} because "r${i}"\n`;
  }
  return src;
}

function request() {
  return {
    subject: { role: pick(ROLES), clearance: Math.floor(rnd() * 6), tier: pick(["gold", "silver", "bronze"]), active: rnd() < 0.5 },
    action: pick(ACTIONS),
    resource: pick(RES)
  };
}

let cases = 0, mismatches = 0;
for (let i = 0; i < 500; i++) {
  const src = program(1 + Math.floor(rnd() * 5));
  let ast;
  try { ast = parse(src); } catch (e) { continue; }
  let prog;
  try { prog = compile(ast); } catch (e) { continue; }
  for (let j = 0; j < 4; j++) {
    const req = request();
    const a = run(prog, req);
    const b = evaluate(ast, req);
    cases++;
    if (a.decision !== b.decision) {
      mismatches++;
      if (mismatches <= 3) {
        console.log("MISMATCH\n" + src + "\nrequest " + JSON.stringify(req) + "\nvm " + a.decision + " " + a.rule + "\nref " + b.decision + " " + b.rule);
      }
    }
  }
}
console.log(cases + " requests compared, " + mismatches + " mismatches");
assert.equal(mismatches, 0, "the compiled VM disagreed with the reference interpreter");
