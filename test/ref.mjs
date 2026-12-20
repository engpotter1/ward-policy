// Reference interpreter: evaluates the AST directly, with no optimiser and no bytecode.
// Used only by the differential test, so the compiler has something independent to agree with.
export function evaluate(ast, req) {
  const logs = [];
  let firstAllow = null, firstDeny = null;
  for (const r of ast.rules) {
    if (!targetMatches(r, req)) continue;
    let ok = true;
    if (r.condition) {
      ok = Boolean(evalExpr(r.condition, req));
      if (r.unless) ok = !ok;
    }
    if (!ok) continue;
    if (r.decision === "log") { logs.push(r.name); continue; }
    if (r.decision === "deny" && !firstDeny) firstDeny = r;
    if (r.decision === "allow" && !firstAllow) firstAllow = r;
  }
  if (firstDeny) return { decision: "deny", rule: firstDeny.name, because: firstDeny.because, logs };
  if (firstAllow) return { decision: "allow", rule: firstAllow.name, because: firstAllow.because, logs };
  return { decision: "deny", rule: "(default)", because: "no rule allowed this request", logs };
}

function targetMatches(r, req) {
  return (r.subject === "*" || r.subject === req.subject.role) &&
    (r.action === "*" || r.action === req.action) &&
    (r.resource === "*" || r.resource === req.resource);
}

function evalExpr(n, req) {
  switch (n.type) {
    case "Number": case "String": case "Bool": return n.value;
    case "Attr":
      if (n.target === "subject" && n.name === "role") return req.subject.role;
      if (n.target === "resource" && n.name === "name") return req.resource;
      return req.subject[n.name];
    case "Unary": return !evalExpr(n.expr, req);
    case "Binary": {
      const a = evalExpr(n.left, req), b = evalExpr(n.right, req);
      switch (n.op) {
        case "&&": return a && b;
        case "||": return a || b;
        case "==": return a === b;
        case "!=": return a !== b;
        case ">": return a > b;
        case "<": return a < b;
        case ">=": return a >= b;
        case "<=": return a <= b;
      }
    }
  }
  throw new Error("bad node " + n.type);
}
