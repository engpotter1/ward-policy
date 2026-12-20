// Ward type checker: names must exist, conditions must be boolean, comparisons must match.
function levenshtein(a, b) {
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
function suggest(name, options) {
  let best = null, bestD = Infinity;
  for (const o of options) { const d = levenshtein(name, o); if (d < bestD) { bestD = d; best = o; } }
  return bestD <= Math.max(2, Math.floor(name.length / 3)) ? best : null;
}

export function check(ast) {
  const diags = [];
  const roles = new Set(ast.world.roles);
  const resources = new Set(ast.world.resources);
  const attrs = new Map(ast.world.attrs.map((a) => [a.name, a.type]));
  const ruleNames = new Set();

  const err = (message, node, hint) => diags.push({ severity: "error", message, line: node.line || 1, col: node.col || 1, hint });

  for (const r of ast.rules) {
    if (ruleNames.has(r.name)) err("duplicate rule name '" + r.name + "'", r);
    ruleNames.add(r.name);
    if (r.subject !== "*" && !roles.has(r.subject)) {
      const s = suggest(r.subject, [...roles]);
      err("role '" + r.subject + "' is not declared", r, s ? "did you mean '" + s + "'?" : "declare it in the world block");
    }
    if (r.resource !== "*" && !resources.has(r.resource)) {
      const s = suggest(r.resource, [...resources]);
      err("resource '" + r.resource + "' is not declared", r, s ? "did you mean '" + s + "'?" : "declare it in the world block");
    }
    if (r.condition) {
      const ty = typeOf(r.condition, { attrs, err });
      if (ty && ty !== "bool") err("a condition must be bool, found " + ty, r.condition, "compare two values, for example subject.clearance >= 2");
    }
    if (!r.because) diags.push({ severity: "warning", message: "rule '" + r.name + "' has no 'because' clause; the decision will be unexplained", line: r.line, col: r.col, hint: "add because \"...\"" });
  }

  // unreachable rules: an unconditional deny earlier for the same triple
  for (let i = 0; i < ast.rules.length; i++) {
    const a = ast.rules[i];
    if (a.decision !== "deny" || a.condition) continue;
    for (let j = i + 1; j < ast.rules.length; j++) {
      const b = ast.rules[j];
      if (b.decision === "deny") continue;
      if (sameTarget(a, b)) diags.push({ severity: "warning", message: "rule '" + b.name + "' can never fire: '" + a.name + "' denies the same request unconditionally", line: b.line, col: b.col, hint: "remove it or narrow '" + a.name + "'" });
    }
  }
  return { diagnostics: diags, roles, resources, attrs };
}

function sameTarget(a, b) {
  return (a.subject === "*" || b.subject === "*" || a.subject === b.subject) &&
    (a.action === "*" || b.action === "*" || a.action === b.action) &&
    (a.resource === "*" || b.resource === "*" || a.resource === b.resource);
}

function typeOf(node, ctx) {
  switch (node.type) {
    case "Number": return "int";
    case "String": return "string";
    case "Bool": return "bool";
    case "Var":
      ctx.err("unknown name '" + node.name + "'", node, "conditions compare subject or resource attributes");
      return null;
    case "Attr": {
      if (node.target === "subject" && node.name === "role") return "string";
      if (node.target === "resource" && node.name === "name") return "string";
      if (node.target === "subject") {
        const t = ctx.attrs.get(node.name);
        if (!t) {
          const s = suggest(node.name, [...ctx.attrs.keys()]);
          ctx.err("attribute '" + node.name + "' is not declared", node, s ? "did you mean 'subject." + s + "'?" : "declare it with attr " + node.name + ": <type>");
          return null;
        }
        return t;
      }
      ctx.err("resources have no declared attributes; only 'resource.name' is available", node);
      return null;
    }
    case "Unary": {
      const t = typeOf(node.expr, ctx);
      if (t && t !== "bool") ctx.err("'!' needs a bool, found " + t, node);
      return "bool";
    }
    case "Binary": {
      const l = typeOf(node.left, ctx), r = typeOf(node.right, ctx);
      if (["&&", "||"].includes(node.op)) {
        if (l && l !== "bool") ctx.err("'" + node.op + "' needs bool operands, found " + l, node);
        if (r && r !== "bool") ctx.err("'" + node.op + "' needs bool operands, found " + r, node);
        return "bool";
      }
      if (["<", ">", "<=", ">="].includes(node.op)) {
        if (l && r && (l !== "int" || r !== "int")) ctx.err("'" + node.op + "' compares ints; found " + l + " and " + r, node);
        return "bool";
      }
      if (["==", "!="].includes(node.op)) {
        if (l && r && l !== r) ctx.err("cannot compare " + l + " with " + r, node);
        return "bool";
      }
      return null;
    }
    default: return null;
  }
}
