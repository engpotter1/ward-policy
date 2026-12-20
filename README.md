# Ward — a policy language that compiles to decisions

Syntax Summit entry. A typed domain-specific language for access-control rules, with a full pipeline: lexer → parser → type checker → optimiser → bytecode compiler → stack VM with a decision trace.

Built for **Syntax Summit 2027**. Live playground: https://engpotter1.github.io/ward-policy/


## Run it
Open `ward.html` in a browser. No build step, no server, no dependencies; the file is self-contained and works offline.

To rebuild from source (only needed if you change `src/`):

    python3 build.py        # inlines src/*.js into template.html -> ward.html
    node test/all.mjs       # 15 unit tests across lexer, parser, checker, optimiser, VM
    node test/fuzz.mjs      # differential test: 924 random requests, compiler+VM vs a reference interpreter

## What is in the box
| File | Role |
| --- | --- |
| `src/lexer.js` | tokens with line/column spans, strings, numbers, comments |
| `src/parser.js` | recursive descent for declarations and rules, Pratt parser for conditions |
| `src/check.js` | symbol tables, type checks, "did you mean" suggestions, unreachable-rule warnings |
| `src/compile.js` | constant folding, dead-rule elimination, deny-first ordering, bytecode, VM with trace |
| `src/ui.js` | the playground: editor, diagnostics, AST, disassembly, optimiser notes, request console |
| `test/ref.mjs` | an independent reference interpreter, used only for differential testing |
| `test/fuzz.mjs` | generates random programs and requests and asserts the compiled VM agrees with the reference |
| `template.html` | page shell and styles; `build.py` inlines the modules and the fonts |

## The language
```
world {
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
```

Semantics: deny beats allow; default is deny; `unless` inverts the condition; `log` records and continues.

## Why the pipeline is visible
The playground renders the same data the VM executes: the AST the parser produced, the diagnostics the checker produced, the bytecode the compiler emitted, and the trace the VM recorded. Nothing on the page is a mock-up; edit the source and every pane changes.

## Limits
Ward is a language for rules over a declared world, not a full policy engine: no time windows, no request history, no external attribute sources. It is a teaching and demonstration implementation, not hardened for adversarial input.
