# Ward — a policy language that compiles to decisions

Syntax Summit entry. Deadline Jan 14, 2027 14:00 Cairo. Built inside the window (Jul 18, 2026 – Jan 14, 2027).

## The problem
Access rules today are JSON blobs evaluated by a library. Nothing checks them until a request is denied in production: a typo in a role name, a rule that can never fire, a deny that silently overrides an allow. A language can catch those at compile time.

## The language
A small, typed DSL. A program declares a world and a set of rules:

```
world {
  role analyst, manager, auditor
  resource report, payroll, audit_log
  attr clearance: int
}

rule analysts_read_reports
  allow analyst to read report
  when subject.clearance >= 2
  because "analysts may read reports above clearance 2"

rule payroll_is_manager_only
  deny * to read payroll
  unless subject.role == "manager"
```

Semantics: deny wins over allow; a request with no matching allow is denied by default; rules are ordered only for explanation, not for precedence.

## Pipeline
1. **Lexer** — tokens with line/column, string and number literals, comments.
2. **Parser** — recursive descent for declarations, Pratt expression parser for conditions.
3. **Type checker** — symbols for roles, resources, attributes; every referenced name must exist; conditions must be boolean; comparisons must be type-compatible. Errors carry a span and a hint.
4. **Optimiser** — constant folding, dead-rule elimination (a rule whose condition is statically false), and deny-precedence reordering for the VM.
5. **Compiler** — emits bytecode for a stack VM: LOAD_ATTR, PUSH, CMP, JMP_IF_FALSE, ALLOW, DENY, HALT.
6. **VM** — executes a request against the compiled program and records a trace: which rule matched, which condition decided it, how many instructions ran.

## The playground
One page, four panes: source editor with line numbers, diagnostics, bytecode disassembly, and a request console (subject, action, resource) with a decision and an explanation trace. Sample programs load with one click; every keystroke recompiles.

## Why it can win a compiler category
- A real pipeline, not a regex evaluator: AST, typed AST, IR with basic blocks, bytecode, VM.
- Diagnostics that name the span and suggest the fix ("role 'analist' is not declared; did you mean 'analyst'?").
- An optimiser with observable effects: the disassembly before/after shows folded constants and eliminated rules.
- A trace that maps each VM step back to a source line.

## Scope discipline
One file, no dependencies, runs offline. No parser generators, no external libraries. The language is deliberately small: declarations, rules, conditions with comparisons and boolean operators, and three actions (allow, deny, log).
