// Ward lexer: tokens with line/column spans.
export const T = {
  IDENT: "IDENT", NUMBER: "NUMBER", STRING: "STRING",
  KW: "KW", PUNCT: "PUNCT", EOF: "EOF"
};

const KEYWORDS = new Set([
  "world", "role", "resource", "attr", "rule", "allow", "deny", "log",
  "to", "on", "when", "unless", "because", "true", "false", "and", "or", "not"
]);

const PUNCT = [
  ">=", "<=", "==", "!=", "&&", "||", "!", ">", "<", "=", "{", "}", "(", ")", ",", ":", ";", ".", "*"
];

export function lex(src) {
  const tokens = [];
  let i = 0, line = 1, col = 1;
  const push = (type, value, start, startLine, startCol) =>
    tokens.push({ type, value, start, end: i, line: startLine, col: startCol });

  while (i < src.length) {
    const c = src[i];

    if (c === "\n") { i++; line++; col = 1; continue; }
    if (c === " " || c === "\t" || c === "\r") { i++; col++; continue; }

    if (c === "#" || (c === "/" && src[i + 1] === "/")) {
      while (i < src.length && src[i] !== "\n") { i++; col++; }
      continue;
    }

    const start = i, sLine = line, sCol = col;

    if (c === '"') {
      i++; col++;
      let value = "";
      while (i < src.length && src[i] !== '"') {
        if (src[i] === "\\" && i + 1 < src.length) {
          const n = src[i + 1];
          value += n === "n" ? "\n" : n === "t" ? "\t" : n;
          i += 2; col += 2; continue;
        }
        if (src[i] === "\n") throw err("unterminated string", sLine, sCol);
        value += src[i]; i++; col++;
      }
      if (i >= src.length) throw err("unterminated string", sLine, sCol);
      i++; col++;
      push(T.STRING, value, start, sLine, sCol);
      continue;
    }

    if (/[0-9]/.test(c)) {
      let value = "";
      while (i < src.length && /[0-9]/.test(src[i])) { value += src[i]; i++; col++; }
      push(T.NUMBER, Number(value), start, sLine, sCol);
      continue;
    }

    if (/[A-Za-z_]/.test(c)) {
      let value = "";
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) { value += src[i]; i++; col++; }
      push(KEYWORDS.has(value) ? T.KW : T.IDENT, value, start, sLine, sCol);
      continue;
    }

    let matched = null;
    for (const p of PUNCT) {
      if (src.startsWith(p, i)) { matched = p; break; }
    }
    if (!matched) throw err("unexpected character '" + c + "'", line, col);
    i += matched.length; col += matched.length;
    push(T.PUNCT, matched, start, sLine, sCol);
  }

  tokens.push({ type: T.EOF, value: "<eof>", start: i, end: i, line, col });
  return tokens;
}

function err(message, line, col) {
  const e = new Error(message);
  e.ward = { message, line, col };
  return e;
}
