import { lex } from "../src/lexer.js";
const src = `world {
  role analyst, manager
  attr clearance: int
}
rule r1 allow analyst to read report when subject.clearance >= 2 because "above two"`;
const t = lex(src);
console.log(t.slice(0, 12).map((x) => x.type + ":" + x.value).join(" | "));
console.log("tokens", t.length, "last", t[t.length - 1].type);
