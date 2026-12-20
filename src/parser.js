// Ward parser: recursive descent for declarations, Pratt for expressions.
import { T, lex } from "./lexer.js";

export class ParseError extends Error {
  constructor(message, token) { super(message); this.ward = { message, line: token ? token.line : 0, col: token ? token.col : 0, length: token && token.value ? String(token.value).length : 1 }; }
}

export function parse(src) {
  const tokens = lex(src);
  let p = 0;
  const peek = (k = 0) => tokens[Math.min(p + k, tokens.length - 1)];
  const at = (type, value) => peek().type === type && (value === undefined || peek().value === value);
  const next = () => tokens[p++];
  const expect = (type, value, what) => {
    if (!at(type, value)) throw new ParseError("expected " + (what || value || type) + " but found '" + peek().value + "'", peek());
    return next();
  };
  const isKw = (v) => at(T.KW, v);

  function program() {
    const world = worldDecl();
    const rules = [];
    while (!at(T.EOF)) rules.push(ruleDecl());
    if (!rules.length) throw new ParseError("a program needs at least one rule", peek());
    return { type: "Program", world, rules, tokens };
  }

  function worldDecl() {
    const kw = expect(T.KW, "world", "'world'");
    expect(T.PUNCT, "{", "'{'");
    const roles = [], resources = [], attrs = [];
    while (!at(T.PUNCT, "}")) {
      if (isKw("role")) {
        next();
        roles.push(...identList());
      } else if (isKw("resource")) {
        next();
        resources.push(...identList());
      } else if (isKw("attr")) {
        const a = next();
        const name = expect(T.IDENT, undefined, "attribute name");
        expect(T.PUNCT, ":", "':'");
        const ty = expect(T.IDENT, undefined, "type (int, string, bool)");
        if (!["int", "string", "bool"].includes(ty.value)) throw new ParseError("unknown type '" + ty.value + "'; use int, string or bool", ty);
        attrs.push({ name: name.value, type: ty.value, line: a.line, col: a.col });
      } else {
        throw new ParseError("expected 'role', 'resource' or 'attr' in the world block", peek());
      }
    }
    expect(T.PUNCT, "}", "'}'");
    if (!roles.length) throw new ParseError("declare at least one role in the world block", kw);
    return { type: "World", roles: roles.map((r) => r.value), resources: resources.map((r) => r.value), attrs };
  }

  function identList() {
    const list = [expect(T.IDENT, undefined, "a name")];
    while (at(T.PUNCT, ",")) { next(); list.push(expect(T.IDENT, undefined, "a name")); }
    return list;
  }

  function ruleDecl() {
    const kw = expect(T.KW, "rule", "'rule'");
    const name = expect(T.IDENT, undefined, "rule name");
    let decision;
    if (isKw("allow")) { next(); decision = "allow"; }
    else if (isKw("deny")) { next(); decision = "deny"; }
    else if (isKw("log")) { next(); decision = "log"; }
    else throw new ParseError("expected 'allow', 'deny' or 'log' after the rule name", peek());

    const subject = subjectRef();
    expect(T.KW, "to", "'to'");
    const action = subjectRef("action");
    const resource = subjectRef("resource");

    let condition = null, unless = false, because = "";
    if (isKw("when") || isKw("unless")) {
      unless = isKw("unless");
      next();
      condition = expr(0);
    }
    if (isKw("because")) {
      next();
      const s = expect(T.STRING, undefined, "a reason string");
      because = s.value;
    }
    if (isKw("because")) throw new ParseError("only one 'because' clause per rule", peek());
    return { type: "Rule", name: name.value, decision, subject, action, resource, condition, unless, because, line: kw.line, col: kw.col };
  }

  function subjectRef(what) {
    if (at(T.PUNCT, "*")) { next(); return "*"; }
    const t = expect(T.IDENT, undefined, what || "a subject");
    return t.value;
  }

  const BIN = [
    ["||"], ["&&"], ["==", "!="], [">", "<", ">=", "<="]
  ];

  function expr(level) {
    if (level >= BIN.length) return unary();
    let left = expr(level + 1);
    while (peek().type === T.PUNCT && BIN[level].includes(peek().value)) {
      const op = next();
      const right = expr(level + 1);
      left = { type: "Binary", op: op.value, left, right, line: op.line, col: op.col };
    }
    return left;
  }

  function unary() {
    if (at(T.PUNCT, "!")) { const op = next(); return { type: "Unary", op: "!", expr: unary(), line: op.line, col: op.col }; }
    if (isKw("not")) { const op = next(); return { type: "Unary", op: "!", expr: unary(), line: op.line, col: op.col }; }
    return primary();
  }

  function primary() {
    const t = peek();
    if (t.type === T.NUMBER) { next(); return { type: "Number", value: t.value, line: t.line, col: t.col }; }
    if (t.type === T.STRING) { next(); return { type: "String", value: t.value, line: t.line, col: t.col }; }
    if (isKw("true") || isKw("false")) { next(); return { type: "Bool", value: t.value === "true", line: t.line, col: t.col }; }
    if (at(T.PUNCT, "(")) { next(); const e = expr(0); expect(T.PUNCT, ")", "')'"); return e; }
    if (t.type === T.IDENT) {
      next();
      if (at(T.PUNCT, ".")) {
        next();
        const attr = (peek().type === T.IDENT || peek().type === T.KW) ? next() : expect(T.IDENT, undefined, "an attribute name");
        if (t.value !== "subject" && t.value !== "resource") throw new ParseError("only 'subject' and 'resource' have attributes", t);
        return { type: "Attr", target: t.value, name: attr.value, line: t.line, col: t.col };
      }
      return { type: "Var", name: t.value, line: t.line, col: t.col };
    }
    throw new ParseError("unexpected '" + t.value + "' in a condition", t);
  }

  return program();
}
