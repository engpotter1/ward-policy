(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);

  const SAMPLES = {
    reports: `world {
  role analyst, manager
  resource report, payroll
  attr clearance: int
}

rule analysts_read_reports
  allow analyst to read report
  when subject.clearance >= 2
  because "analysts may read reports above clearance 2"

rule payroll_is_manager_only
  deny * to read payroll
  unless subject.role == "manager"
  because "payroll is restricted to managers"

rule managers_read_payroll
  allow manager to read payroll
  because "managers own the payroll resource"

rule audit_trail
  log analyst to read report
  because "analyst reads are audited"`,

    payroll: `world {
  role clerk, manager, auditor
  resource invoice, ledger
  attr limit: int
}

rule clerks_issue_small_invoices
  allow clerk to write invoice
  when subject.limit <= 5000
  because "clerks may issue invoices up to their limit"

rule managers_issue_anything
  allow manager to write invoice
  because "managers approve any invoice"

rule nobody_deletes_the_ledger
  deny * to delete ledger
  because "the ledger is append-only"

rule auditors_read
  allow auditor to read ledger
  because "auditors read the ledger"`,

    consent: `world {
  role clinician, researcher
  resource record, dataset
  attr consent: int
}

rule clinicians_read_records
  allow clinician to read record
  because "clinicians treat the patient"

rule research_needs_consent
  deny researcher to read record
  unless subject.consent == 1
  because "research use requires explicit consent"

rule deidentified_only
  allow researcher to read dataset
  because "the dataset is de-identified"

rule consent_audit
  log researcher to read record
  because "every research read is logged"`
  };

  let program = null, ast = null, checked = null;

  function setSource(text) {
    $("src").value = text;
    updateGutter();
    compileAll();
  }

  function updateGutter() {
    const lines = $("src").value.split("\n").length;
    $("gutter").textContent = Array.from({ length: lines }, (_, i) => i + 1).join("\n");
  }

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }

  function compileAll() {
    const src = $("src").value;
    $("pane-diag").innerHTML = "";
    try {
      const tokens = lex(src);
      ast = parse(src);
      checked = check(ast);
      program = compile(ast);
      const errors = checked.diagnostics.filter((d) => d.severity === "error");
      if (errors.length) {
        renderDiagnostics(checked.diagnostics);
        $("stats").innerHTML = stat("TOKENS", tokens.length) + stat("ERRORS", errors.length);
        return;
      }
      renderDiagnostics(checked.diagnostics);
      renderAst(ast);
      renderBytecode(program);
      renderOpt(program);
      populateConsole(ast);
      if (!$("decision").getAttribute("data-last")) evaluate();
      $("stats").innerHTML =
        stat("TOKENS", tokens.length) + stat("RULES", ast.rules.length) + stat("INSTRUCTIONS", program.code.length) + stat("DIAGNOSTICS", checked.diagnostics.length);
      const prev = $("decision").getAttribute("data-last");
      if (prev) evaluate();
    } catch (err) {
      const w = err.ward || { message: err.message, line: 1, col: 1 };
      $("pane-diag").innerHTML = '<div class="diag err"><span class="loc">' + w.line + ":" + w.col + "</span>" + esc(w.message) + "</div>";
      $("stats").innerHTML = stat("STATUS", "parse error");
      program = null;
    }
  }

  function stat(k, v) { return '<div class="stat"><span>' + k + "</span><b>" + esc(v) + "</b></div>"; }

  function renderDiagnostics(diags) {
    const box = $("pane-diag");
    if (!diags.length) { box.innerHTML = '<div class="diag ok">No diagnostics. The program is well-formed and type-correct.</div>'; return; }
    box.innerHTML = diags.map((d) =>
      '<div class="diag ' + (d.severity === "error" ? "err" : "warn") + '"><span class="loc">' + d.line + ":" + d.col + "</span>" +
      esc(d.message) + (d.hint ? ' <span class="loc">— ' + esc(d.hint) + "</span>" : "") + "</div>"
    ).join("");
  }

  function renderAst(ast) {
    const out = [];
    out.push("Program");
    out.push("  World");
    out.push("    roles: " + ast.world.roles.join(", "));
    out.push("    resources: " + ast.world.resources.join(", "));
    out.push("    attrs: " + (ast.world.attrs.map((a) => a.name + ": " + a.type).join(", ") || "(none)"));
    for (const r of ast.rules) {
      out.push("  Rule " + r.name + " [" + r.decision + "]");
      out.push("    target: " + r.subject + " " + r.action + " " + r.resource);
      out.push("    condition: " + (r.condition ? fmtExpr(r.condition) : "(always)") + (r.unless ? "  [unless]" : ""));
      out.push("    because: " + JSON.stringify(r.because || ""));
    }
    $("astOut").textContent = out.join("\n");
  }

  function fmtExpr(n) {
    switch (n.type) {
      case "Number": return String(n.value);
      case "String": return JSON.stringify(n.value);
      case "Bool": return String(n.value);
      case "Attr": return n.target + "." + n.name;
      case "Var": return n.name;
      case "Unary": return "!" + fmtExpr(n.expr);
      case "Binary": return "(" + fmtExpr(n.left) + " " + n.op + " " + fmtExpr(n.right) + ")";
      default: return "?";
    }
  }

  function renderBytecode(program) {
    const rows = program.code.map((ins, i) => {
      const arg = ins.arg === null || ins.arg === undefined ? "" : (typeof ins.arg === "object" ? ins.arg.decision + " " + ins.arg.rule : ins.arg);
      return '<tr><td class="pc">' + String(i).padStart(3, "0") + '</td><td class="op">' + ins.op + '</td><td>' + esc(arg) + '</td><td class="pc">' + (ins.line || "") + "</td></tr>";
    }).join("");
    $("byteOut").innerHTML = '<table><thead><tr><th>PC</th><th>OP</th><th>ARG</th><th>LINE</th></tr></thead><tbody>' + rows + "</tbody></table>";
  }

  function renderOpt(program) {
    const lines = [];
    lines.push("optimiser notes");
    lines.push("----------------");
    if (!program.notes.length) lines.push("(nothing to fold, remove or reorder)");
    for (const n of program.notes) lines.push("- " + n);
    lines.push("");
    lines.push("final rule order (deny first, then log, then allow)");
    lines.push("---------------------------------------------------");
    program.rules.forEach((r, i) => lines.push((i + 1) + ". " + r.name + " [" + r.decision + "] " + r.subject + " " + r.action + " " + r.resource + (r.condition ? " when " + fmtExpr(r.condition) : "")));
    $("optOut").textContent = lines.join("\n");
  }

  function populateConsole(ast) {
    const role = $("role"), resource = $("resource");
    const keepRole = role.value, keepRes = resource.value;
    role.innerHTML = ast.world.roles.map((r) => '<option value="' + r + '">' + r + "</option>").join("");
    resource.innerHTML = ast.world.resources.map((r) => '<option value="' + r + '">' + r + "</option>").join("");
    if (ast.world.roles.includes(keepRole)) role.value = keepRole;
    if (ast.world.resources.includes(keepRes)) resource.value = keepRes;
  }

  function evaluate() {
    if (!program) return;
    const req = {
      subject: { role: $("role").value, clearance: Number($("clearance").value || 0), limit: Number($("clearance").value || 0), consent: Number($("clearance").value || 0) },
      action: $("action").value.trim() || "read",
      resource: $("resource").value
    };
    const res = run(program, req);
    $("decision").setAttribute("data-last", "1");
    $("decision").innerHTML = '<span class="badge b-' + res.decision + '">' + res.decision.toUpperCase() + "</span>" +
      '<span class="note" style="margin:0">' + esc(res.rule) + (res.because ? " — " + esc(res.because) : "") + " · " + res.steps + " VM steps</span>";
    $("trace").innerHTML = res.trace.map((t) =>
      '<div class="' + (t.matched ? "matched" : "failed") + '">' + (t.matched ? "✓ " : "· ") + esc(t.rule) + " " +
      (t.matched ? t.decision.toUpperCase() : "no match") + (t.because ? " — " + esc(t.because) : "") + ' <span class="loc">line ' + (t.line || "?") + "</span></div>"
    ).join("");
  }

  // tabs
  Array.from(document.querySelectorAll(".tab")).forEach((tab) => {
    tab.addEventListener("click", () => {
      Array.from(document.querySelectorAll(".tab")).forEach((t) => t.setAttribute("aria-selected", "false"));
      tab.setAttribute("aria-selected", "true");
      Array.from(document.querySelectorAll(".pane")).forEach((p) => p.classList.remove("on"));
      $("pane-" + tab.getAttribute("data-pane")).classList.add("on");
    });
  });

  $("src").addEventListener("input", () => { updateGutter(); clearTimeout(window.__t); window.__t = setTimeout(compileAll, 220); });
  $("compileBtn").addEventListener("click", compileAll);
  $("runBtn").addEventListener("click", evaluate);
  $("sample").addEventListener("change", (e) => setSource(SAMPLES[e.target.value]));
  ["role", "resource", "action", "clearance"].forEach((id) => $(id).addEventListener("change", () => { if (program) evaluate(); }));

  setSource(SAMPLES.reports);
})();
