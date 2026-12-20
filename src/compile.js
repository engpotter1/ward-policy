// Ward optimiser, compiler and VM.
export const OPS = ["RULE", "PUSH", "LOAD_ATTR", "LOAD_ROLE", "LOAD_RESOURCE", "LOAD_ACTION", "EQ", "NE", "LT", "LE", "GT", "GE", "AND", "OR", "NOT", "JMP_FALSE", "DECIDE", "HALT"];

/* ---------- optimiser ---------- */
export function optimise(ast) {
  const notes = [];
  const rules = [];
  for (const r of ast.rules) {
    let cond = r.condition;
    if (cond) {
      const before = JSON.stringify(cond);
      const folded = fold(cond);
      if (JSON.stringify(folded) !== before && folded.type === "Bool") { notes.push("folded a constant condition in '" + r.name + "'"); }
      cond = folded;
      if (cond.type === "Bool" && cond.value === false) { notes.push("removed '" + r.name + "': its condition is statically false"); continue; }
      if (cond.type === "Bool" && cond.value === true) { notes.push("removed the always-true condition in '" + r.name + "'"); cond = null; }
    }
    rules.push({ ...r, condition: cond });
  }
  const order = { deny: 0, log: 1, allow: 2 };
  const before = rules.map((r) => r.name).join(",");
  rules.sort((a, b) => order[a.decision] - order[b.decision]);
  if (rules.map((r) => r.name).join(",") !== before) notes.push("reordered rules so every deny is evaluated before any allow");
  return { rules, notes };
}

function fold(node) {
  if (!node || node.type !== "Binary") {
    if (node && node.type === "Unary" && node.expr.type === "Bool") return { ...node.expr, value: !node.expr.value };
    return node;
  }
  const left = fold(node.left), right = fold(node.right);
  const lv = left.type === "Number" || left.type === "Bool" || left.type === "String" ? left.value : undefined;
  const rv = right.type === "Number" || right.type === "Bool" || right.type === "String" ? right.value : undefined;
  if (lv === undefined || rv === undefined) return { ...node, left, right };
  switch (node.op) {
    case "&&": return { type: "Bool", value: Boolean(lv && rv), line: node.line, col: node.col };
    case "||": return { type: "Bool", value: Boolean(lv || rv), line: node.line, col: node.col };
    case "==": return { type: "Bool", value: lv === rv, line: node.line, col: node.col };
    case "!=": return { type: "Bool", value: lv !== rv, line: node.line, col: node.col };
    case ">": return { type: "Bool", value: lv > rv, line: node.line, col: node.col };
    case "<": return { type: "Bool", value: lv < rv, line: node.line, col: node.col };
    case ">=": return { type: "Bool", value: lv >= rv, line: node.line, col: node.col };
    case "<=": return { type: "Bool", value: lv <= rv, line: node.line, col: node.col };
    default: return { ...node, left, right };
  }
}

/* ---------- compiler ---------- */
export function compile(ast) {
  const { rules, notes } = optimise(ast);
  const code = [];
  const emit = (op, arg, line) => { code.push({ op, arg, line }); return code.length - 1; };

  for (const r of rules) {
    emit("RULE", r.name, r.line);
    const patch = [];
    if (r.subject !== "*") {
      emit("LOAD_ROLE", null, r.line);
      emit("PUSH", r.subject, r.line);
      emit("EQ", null, r.line);
      patch.push(emit("JMP_FALSE", null, r.line));
    }
    if (r.action !== "*") {
      emit("LOAD_ACTION", null, r.line);
      emit("PUSH", r.action, r.line);
      emit("EQ", null, r.line);
      patch.push(emit("JMP_FALSE", null, r.line));
    }
    if (r.resource !== "*") {
      emit("LOAD_RESOURCE", null, r.line);
      emit("PUSH", r.resource, r.line);
      emit("EQ", null, r.line);
      patch.push(emit("JMP_FALSE", null, r.line));
    }
    if (r.condition) {
      gen(r.condition, emit);
      if (r.unless) emit("NOT", null, r.line);
      patch.push(emit("JMP_FALSE", null, r.condition.line || r.line));
    }
    emit("DECIDE", { decision: r.decision, rule: r.name, because: r.because }, r.line);
    emit("HALT", null, r.line);
    for (const p of patch) code[p].arg = code.length;
  }
  emit("DECIDE", { decision: "deny", rule: "(default)", because: "no rule allowed this request" }, 0);
  emit("HALT", null, 0);
  return { code, notes, rules };
}

function gen(node, emit) {
  switch (node.type) {
    case "Number": case "String": case "Bool": emit("PUSH", node.value, node.line); return;
    case "Attr":
      if (node.target === "subject" && node.name === "role") emit("LOAD_ROLE", null, node.line);
      else if (node.target === "resource" && node.name === "name") emit("LOAD_RESOURCE", null, node.line);
      else emit("LOAD_ATTR", node.name, node.line);
      return;
    case "Unary": gen(node.expr, emit); emit("NOT", null, node.line); return;
    case "Binary": {
      gen(node.left, emit); gen(node.right, emit);
      const map = { "&&": "AND", "||": "OR", "==": "EQ", "!=": "NE", ">": "GT", "<": "LT", ">=": "GE", "<=": "LE" };
      emit(map[node.op], null, node.line);
      return;
    }
    default: throw new Error("cannot compile node " + node.type);
  }
}

/* ---------- VM ---------- */
export function run(program, request) {
  const { code } = program;
  const stack = [];
  const trace = [];
  let pc = 0, steps = 0, currentRule = "(none)";
  const push = (v) => stack.push(v);
  const pop = () => stack.pop();

  while (pc < code.length && steps < 10000) {
    const ins = code[pc]; steps++;
    switch (ins.op) {
      case "RULE": currentRule = ins.arg; break;
      case "PUSH": push(ins.arg); break;
      case "LOAD_ATTR": push(request.subject[ins.arg]); break;
      case "LOAD_ROLE": push(request.subject.role); break;
      case "LOAD_RESOURCE": push(request.resource); break;
      case "LOAD_ACTION": push(request.action); break;
      case "EQ": { const b = pop(), a = pop(); push(a === b); break; }
      case "NE": { const b = pop(), a = pop(); push(a !== b); break; }
      case "GT": { const b = pop(), a = pop(); push(a > b); break; }
      case "LT": { const b = pop(), a = pop(); push(a < b); break; }
      case "GE": { const b = pop(), a = pop(); push(a >= b); break; }
      case "LE": { const b = pop(), a = pop(); push(a <= b); break; }
      case "AND": { const b = pop(), a = pop(); push(Boolean(a && b)); break; }
      case "OR": { const b = pop(), a = pop(); push(Boolean(a || b)); break; }
      case "NOT": push(!pop()); break;
      case "JMP_FALSE": {
        const v = pop();
        if (!v) { trace.push({ rule: currentRule, matched: false, at: pc, line: ins.line }); pc = ins.arg; continue; }
        break;
      }
      case "DECIDE": {
        trace.push({ rule: ins.arg.rule, matched: true, decision: ins.arg.decision, because: ins.arg.because, at: pc, line: ins.line });
        if (ins.arg.decision === "log") { pc += 2; continue; }  // a log rule records and continues past its HALT
        return { decision: ins.arg.decision, rule: ins.arg.rule, because: ins.arg.because, steps, trace, halted: true };
      }
      case "HALT": return { decision: "deny", rule: "(halt)", because: "", steps, trace, halted: true };
    }
    pc++;
  }
  return { decision: "deny", rule: "(budget)", because: "instruction budget exhausted", steps, trace, halted: false };
}
