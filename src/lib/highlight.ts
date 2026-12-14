// A small, dependency-free syntax highlighter for writeup code blocks.
// Tokens are [class, text] pairs and are only ever rendered as text nodes inside
// <span class="t-…">, so highlighting can never introduce markup.

export type Token = [cls: string, text: string];
export type Lang = "terminal" | "bash" | "python" | "javascript" | "rust" | "lua" | "xml" | "ini" | "ldif" | "asm" | "jinja" | "tex" | "text";

export const LANG_LABEL: Record<Lang, string> = {
  terminal: "terminal", bash: "bash", python: "python", javascript: "javascript", rust: "rust", lua: "lua",
  xml: "xml", ini: "config", ldif: "ldif", asm: "asm", jinja: "jinja", tex: "latex", text: "output",
};

const MAX_CHARS = 40000;

class Out {
  toks: Token[] = [];
  push(cls: string, text: string) {
    if (!text) return;
    const last = this.toks[this.toks.length - 1];
    if (last && last[0] === cls) last[1] += text;
    else this.toks.push([cls, text]);
  }
  add(toks: Token[]) { for (const [c, t] of toks) this.push(c, t); }
}

const words = (s: string) => new Set(s.split(" "));

// ---------------------------------------------------------------- shell

const SH_KW = words("if then else elif fi for in do done while until case esac function select return export local readonly declare unset shift break continue exit source alias set trap eval");
const SH_KEEP = words("if then else elif do while until ! time");
const SH_LEAD = words("sudo env nohup exec xargs watch timeout nice strace ltrace proxychains proxychains4 doas command builtin stdbuf unbuffer rlwrap");
const SH_ARG_FLAGS = words("-u -g -C -n -s -p");
const SH_VAR = /^\$(\{[^}\n]*\}?|[A-Za-z_]\w*|[0-9@#?$!*-])/;
const IPV4 = /\b\d{1,3}(?:\.\d{1,3}){3}(?::\d{1,5})?\b/;
const URL_RE = /^[a-z][\w+.-]*:\/\/\S+$/i;

function shellWordTokens(out: Out, word: string) {
  const m = IPV4.exec(word);
  if (!m) { out.push("", word); return; }
  out.push("", word.slice(0, m.index));
  out.push("n", m[0]);
  out.push("", word.slice(m.index + m[0].length));
}

function classifyArg(out: Out, word: string) {
  if (URL_RE.test(word)) return out.push("u", word);
  if (/^-{1,2}[A-Za-z][\w.-]*=/.test(word)) {
    const eq = word.indexOf("=");
    out.push("a", word.slice(0, eq));
    out.push("o", "=");
    return classifyArg(out, word.slice(eq + 1));
  }
  if (/^--?[A-Za-z?][\w.-]*$/.test(word) || word === "-" || word === "--") return out.push("a", word);
  if (/^\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(?:\/\d+)?$/.test(word) || /^\d+(?:\.\d+)?$/.test(word)) return out.push("n", word);
  shellWordTokens(out, word);
}

/** Tokenise shell source. Newlines (other than escaped ones) start a new command. */
export function shell(src: string, out = new Out(), startCmd = true): Out {
  let i = 0;
  let cmd = startCmd;
  let skipArg = false;
  let leadFlags = false;
  let atStart = true;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const rest = src.slice(i);
    if (c === "\n") { out.push("", c); i++; cmd = true; atStart = true; leadFlags = false; continue; }
    if (c === " " || c === "\t") { const m = /^[ \t]+/.exec(rest)!; out.push("", m[0]); i += m[0].length; continue; }
    if (c === "\\" && src[i + 1] === "\n") { out.push("o", "\\"); out.push("", "\n"); i += 2; continue; }
    if (c === "#" && (atStart || /\s/.test(src[i - 1] ?? " "))) {
      const end = src.indexOf("\n", i);
      const stop = end < 0 ? n : end;
      out.push("c", src.slice(i, stop)); i = stop; continue;
    }
    atStart = false;
    if (c === "'") {
      const end = src.indexOf("'", i + 1);
      const stop = end < 0 ? n : end + 1;
      out.push("s", src.slice(i, stop)); i = stop; cmd = false; continue;
    }
    if (c === "$" && src[i + 1] === "'") {
      const m = /^\$'(?:[^'\\]|\\.)*'?/.exec(rest)!;
      out.push("s", m[0]); i += m[0].length; cmd = false; continue;
    }
    if (c === '"') {
      let j = i + 1;
      let buf = '"';
      while (j < n && src[j] !== '"') {
        if (src[j] === "\\" && j + 1 < n) { buf += src.slice(j, j + 2); j += 2; continue; }
        const v = src[j] === "$" ? SH_VAR.exec(src.slice(j)) : null;
        if (v) { out.push("s", buf); buf = ""; out.push("v", v[0]); j += v[0].length; continue; }
        buf += src[j]; j++;
      }
      if (j < n) { buf += '"'; j++; }
      out.push("s", buf); i = j; cmd = false; continue;
    }
    if (c === "$" && src[i + 1] === "(") { out.push("o", "$("); i += 2; cmd = true; continue; }
    if (c === "$") {
      const v = SH_VAR.exec(rest);
      if (v) { out.push("v", v[0]); i += v[0].length; cmd = false; continue; }
    }
    if (c === "`") { out.push("o", c); i++; cmd = true; continue; }
    let m = /^<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1/.exec(rest);
    if (m) {
      const op = m[0].match(/^<<-?/)![0];
      out.push("o", op); out.push("", m[0].slice(op.length, m[0].length - m[1].length * 2 - m[2].length));
      out.push("k", m[0].slice(m[0].length - m[1].length * 2 - m[2].length));
      i += m[0].length; cmd = false; continue;
    }
    m = /^(?:\d*(?:>>|>&|<&|&>>?|>\||<>|<<<|>|<)(?:&?\d+|-)?)/.exec(rest);
    if (m) { out.push("o", m[0]); i += m[0].length; continue; }
    m = /^(?:&&|\|\||;;|\|&|[|;&])/.exec(rest);
    if (m) { out.push("o", m[0]); i += m[0].length; cmd = true; leadFlags = false; continue; }
    if (c === "(" || c === ")") { out.push("p", c); i++; cmd = c === "("; continue; }
    // a plain word, stopping before quotes, operators and real variables
    let j = i;
    while (j < n) {
      const ch = src[j];
      if (/[\s|&;<>()`'"]/.test(ch)) break;
      if (ch === "$" && (src[j + 1] === "(" || src[j + 1] === "{" || /[A-Za-z_0-9@#?!*-]/.test(src[j + 1] ?? ""))) break;
      if (ch === "\\" && j + 1 < n) { j += 2; continue; }
      j++;
    }
    if (j === i) { out.push("", c); i++; continue; }
    const word = src.slice(i, j);
    i = j;
    if (skipArg) { skipArg = false; out.push("", word); continue; }
    if (cmd) {
      const asg = /^([A-Za-z_]\w*)=/.exec(word);
      if (asg) {
        out.push("v", asg[1]); out.push("o", "=");
        classifyArg(out, word.slice(asg[0].length));
        continue;
      }
      if (leadFlags && word.startsWith("-")) { out.push("a", word); if (SH_ARG_FLAGS.has(word)) skipArg = true; continue; }
      if (SH_KW.has(word)) { out.push("k", word); cmd = SH_KEEP.has(word); continue; }
      if (word === "{" || word === "}") { out.push("p", word); continue; }
      out.push("m", word);
      leadFlags = SH_LEAD.has(word);
      cmd = leadFlags;
      continue;
    }
    classifyArg(out, word);
  }
  return out;
}

/** True when the shell text ends inside an unterminated quote. */
function openQuote(src: string): string | null {
  let q: string | null = null;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q === "'") { if (c === "'") q = null; continue; }
    if (c === "\\") { i++; continue; }
    if (q === '"') { if (c === '"') q = null; continue; }
    if (c === "'" || c === '"') q = c;
    else if (c === "#" && (i === 0 || /\s/.test(src[i - 1]))) { const nl = src.indexOf("\n", i); if (nl < 0) return null; i = nl; }
  }
  return q;
}

// ---------------------------------------------------------------- code (python / js / rust)

interface Spec {
  kw: Set<string>; lit: Set<string>; bi: Set<string>; self: Set<string>;
  defKw: Set<string>; typeKw: Set<string>;
  hash: boolean; slash: boolean; dash?: boolean; triple: boolean; backtick: boolean;
  deco: boolean; attr: boolean; keyColon: boolean; kwarg: boolean; macro: boolean; lifetime: boolean;
}

const PY: Spec = {
  kw: words("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield"),
  lit: words("True False None NotImplemented Ellipsis __name__ __main__ __file__"),
  bi: words("print len range open str int bytes bytearray dict list set frozenset tuple float bool type isinstance issubclass hasattr getattr setattr delattr super enumerate zip map filter sorted reversed min max sum abs any all ord chr hex oct bin input format repr iter next object exit quit exec eval compile __import__ globals locals vars dir id hash round divmod pow callable staticmethod classmethod property memoryview slice Exception BaseException ValueError KeyError IndexError TypeError OSError IOError RuntimeError KeyboardInterrupt StopIteration"),
  self: words("self cls"),
  defKw: words("def"), typeKw: words("class"),
  hash: true, slash: false, triple: true, backtick: false, deco: true, attr: false, keyColon: false, kwarg: true, macro: false, lifetime: false,
};

const JS: Spec = {
  kw: words("break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof let new of return super switch throw try typeof var void while with yield async await static from as"),
  lit: words("true false null undefined NaN Infinity"),
  bi: words("console window document JSON Object Array String Number Boolean Promise Math Date RegExp Error Map Set Symbol fetch require module exports process Buffer setTimeout setInterval clearTimeout parseInt parseFloat encodeURIComponent decodeURIComponent atob btoa localStorage sessionStorage navigator location crypto XMLHttpRequest"),
  self: words("this"),
  defKw: words("function"), typeKw: words("class extends new"),
  hash: false, slash: true, triple: false, backtick: true, deco: false, attr: false, keyColon: true, kwarg: false, macro: false, lifetime: false,
};

const RS: Spec = {
  kw: words("as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return static struct super trait type unsafe use where while"),
  lit: words("true false None Some Ok Err"),
  bi: words("i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 bool char str String Vec Option Result Box Rc Arc HashMap HashSet Path PathBuf Command"),
  self: words("self Self"),
  defKw: words("fn"), typeKw: words("struct enum trait impl type"),
  hash: false, slash: true, triple: false, backtick: false, deco: false, attr: true, keyColon: true, kwarg: false, macro: true, lifetime: true,
};

const LUA: Spec = {
  kw: words("and break do else elseif end for function goto if in local not or repeat return then until while"),
  lit: words("true false nil"),
  bi: words("redis cjson string table math pairs ipairs tostring tonumber print type error pcall"),
  self: words("self"),
  defKw: words("function"), typeKw: new Set(),
  hash: false, slash: false, dash: true, triple: false, backtick: false, deco: false, attr: false, keyColon: false, kwarg: false, macro: false, lifetime: false,
};

const NUM = /^(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)(?:[a-zA-Z]\w*)?/;

export function code(src: string, spec: Spec, out = new Out()): Out {
  const n = src.length;
  let i = 0;
  let prev = "";        // previous significant token text
  let prevCls = "";
  const stack: string[] = [];
  const sig = (cls: string, text: string) => { out.push(cls, text); prev = text; prevCls = cls; };
  while (i < n) {
    const c = src[i];
    const rest = src.slice(i);
    let m: RegExpExecArray | null;
    if ((m = /^\s+/.exec(rest))) { out.push("", m[0]); i += m[0].length; continue; }
    if ((spec.hash && c === "#") || (spec.slash && rest.startsWith("//")) || (spec.dash && rest.startsWith("--"))) {
      const end = src.indexOf("\n", i);
      const stop = end < 0 ? n : end;
      out.push("c", src.slice(i, stop)); i = stop; continue;
    }
    if (spec.slash && rest.startsWith("/*")) {
      const end = src.indexOf("*/", i + 2);
      const stop = end < 0 ? n : end + 2;
      out.push("c", src.slice(i, stop)); i = stop; continue;
    }
    if (spec.attr && (m = /^#!?\[[^\]\n]*\]?/.exec(rest))) { sig("d", m[0]); i += m[0].length; continue; }
    if (spec.deco && c === "@" && /^\s*$/.test(src.slice(src.lastIndexOf("\n", i - 1) + 1, i)) && (m = /^@[\w.]+/.exec(rest))) {
      sig("d", m[0]); i += m[0].length; continue;
    }
    // strings
    const pre = spec.triple ? /^[rRbBfFuU]{0,2}(?='''|"""|'|")/.exec(rest) : null;
    const prefix = pre && !/\w/.test(src[i - 1] ?? "") ? pre[0] : "";
    const q0 = src[i + prefix.length];
    if (spec.triple && (rest.startsWith(prefix + "'''") || rest.startsWith(prefix + '"""'))) {
      const delim = q0.repeat(3);
      const end = src.indexOf(delim, i + prefix.length + 3);
      const stop = end < 0 ? n : end + 3;
      sig("s", src.slice(i, stop)); i = stop; continue;
    }
    if ((prefix || !/\w/.test(src[i - 1] ?? "")) && (q0 === '"' || q0 === "'" || (spec.backtick && q0 === "`"))) {
      if (spec.lifetime && q0 === "'" && !prefix) {
        const ch = /^'(?:\\.|[^'\\])'/.exec(rest);
        if (ch) { sig("s", ch[0]); i += ch[0].length; continue; }
        const lt = /^'[A-Za-z_]\w*/.exec(rest);
        if (lt) { sig("t", lt[0]); i += lt[0].length; continue; }
      }
      let j = i + prefix.length + 1;
      const multi = q0 === "`" || (spec.lifetime && q0 === '"');
      while (j < n && src[j] !== q0) {
        if (src[j] === "\\") { j += 2; continue; }
        if (src[j] === "\n" && !multi) break;
        j++;
      }
      if (src[j] === q0) j++;
      const text = src.slice(i, Math.min(j, n));
      const key = spec.keyColon && /^\s*:(?!:)/.test(src.slice(j)) && stack[stack.length - 1] === "{";
      sig(key ? "a" : "s", text); i += text.length; continue;
    }
    if ((m = NUM.exec(rest)) && m[0] !== "." && !/[\w$]/.test(src[i - 1] ?? "")) { sig("n", m[0]); i += m[0].length; continue; }
    if ((m = /^[A-Za-z_$][\w$]*/.exec(rest))) {
      const w = m[0];
      const after = src.slice(i + w.length);
      i += w.length;
      if (spec.macro && after.startsWith("!") && !after.startsWith("!=")) { sig("b", w + "!"); i++; continue; }
      let cls = "";
      if (prev === "." && prevCls === "p") cls = /^\s*\(/.test(after) ? "f" : "";
      else if (spec.kw.has(w)) cls = "k";
      else if (spec.lit.has(w)) cls = "l";
      else if (spec.self.has(w)) cls = "v";
      else if (spec.defKw.has(prev) && prevCls === "k") cls = "f";
      else if (spec.typeKw.has(prev) && prevCls === "k") cls = "t";
      else if (spec.kwarg && stack[stack.length - 1] === "(" && /^\s*=(?!=)/.test(after)) cls = "a";
      else if (spec.keyColon && stack[stack.length - 1] === "{" && /^\s*:(?!:)/.test(after)) cls = "a";
      else if (spec.bi.has(w)) cls = "b";
      else if (/^\s*\(/.test(after) || (spec.macro && /^\s*::\s*<?/.test(after) && /^[A-Z]/.test(w))) cls = /^[A-Z][a-z]/.test(w) ? "t" : "f";
      else if (/^[A-Z][A-Z0-9_]{2,}$/.test(w)) cls = "l";
      else if (/^[A-Z][a-z]\w*$/.test(w)) cls = "t";
      sig(cls, w); continue;
    }
    if ((m = /^(?:=>|->|::|\*\*=?|\/\/=?|<<=?|>>=?|[=!<>]=?=?|&&|\|\||[-+*/%&|^~?:@]=?|\.\.\.?)/.exec(rest)) && m[0] !== ".") {
      sig("o", m[0]); i += m[0].length; continue;
    }
    if ("([{".includes(c)) stack.push(c);
    else if (")]}".includes(c)) stack.pop();
    sig("p", c); i++;
  }
  return out;
}

// ---------------------------------------------------------------- output, markup and config

const OUT_RE = new RegExp([
  /(\[\+\]|\(Pwn3d!\)|\bSUCCESS\b)/.source,
  /(\[\*\]|\[i\])/.source,
  /(\[-\]|\[x\]|\bPermission denied\b|\bTraceback\b|\b(?:Error|ERROR|FAILED|FATAL)\b)/.source,
  /(\[!\]|\bWARNING\b)/.source,
  /(\b[A-Za-z0-9_]{2,}\{[^{}\s]{4,}\})/.source,
  /([a-z][\w+.-]*:\/\/[^\s"'<>]+)/.source,
  /(\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(?:\/\d{1,2})?\b)/.source,
  /(\b\d+\/(?:tcp|udp)\b)/.source,
  /("(?:[^"\\\n]|\\.)*")/.source,
].join("|"), "g");
const OUT_CLS = ["ok", "in", "er", "wa", "fl", "u", "n", "n", "s"];

export function output(line: string, base: string, out = new Out()): Out {
  if (/^\s*PORT\s+STATE\s+SERVICE/.test(line) || /^HTTP\/\d(?:\.\d)?\s+\d{3}\b/.test(line)) { out.push("h", line); return out; }
  let i = 0;
  const header = /^([A-Z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*:)(?=\s)/.exec(line);
  if (header && (header[1].includes("-") || /^(?:Server|Location|Host|Date|Cookie|Connection|Expires|Pragma|Vary|Via|Allow|Authorization|Origin|Referer):$/.test(header[1]))) {
    out.push("a", header[1]); i = header[1].length;
  }
  const ports = /\b\d+\/(?:tcp|udp)\b/.test(line);
  OUT_RE.lastIndex = i;
  let m: RegExpExecArray | null;
  const plain = (s: string) => {
    if (!ports) return out.push(base, s);
    let k = 0;
    for (const w of s.matchAll(/\b(open|filtered|closed|open\|filtered)\b/g)) {
      out.push(base, s.slice(k, w.index)); out.push(w[1] === "open" ? "ok" : "wa", w[0]); k = w.index! + w[0].length;
    }
    out.push(base, s.slice(k));
  };
  while ((m = OUT_RE.exec(line))) {
    plain(line.slice(i, m.index));
    const g = m.slice(1).findIndex(Boolean);
    out.push(OUT_CLS[g], m[0]);
    i = m.index + m[0].length;
  }
  plain(line.slice(i));
  return out;
}

export function xml(src: string, out = new Out()): Out {
  const re = /(<!--[\s\S]*?(?:-->|$))|(<!\[CDATA\[[\s\S]*?(?:\]\]>|$))|(<[?!][\s\S]*?>)|(<\/?)([\w:.-]+)|(\/?>)|(&[#\w]+;)/g;
  let i = 0;
  let inTag = false;
  let m: RegExpExecArray | null;
  const tagBody = (s: string) => {
    let k = 0;
    for (const a of s.matchAll(/([\w:.-]+)(\s*=\s*)?("[^"]*"?|'[^']*'?)?/g)) {
      out.push("", s.slice(k, a.index));
      out.push("a", a[1]); out.push("o", a[2] ?? ""); out.push("s", a[3] ?? "");
      k = a.index! + a[0].length;
    }
    out.push("", s.slice(k));
  };
  while ((m = re.exec(src))) {
    const between = src.slice(i, m.index);
    if (inTag) tagBody(between); else out.push("", between);
    if (m[1]) out.push("c", m[1]);
    else if (m[2]) out.push("s", m[2]);
    else if (m[3]) out.push("d", m[3]);
    else if (m[4]) { out.push("p", m[4]); out.push("g", m[5]); inTag = true; }
    else if (m[6]) { if (inTag) { out.push("p", m[6]); inTag = false; } else out.push("", m[6]); }
    else if (m[7]) out.push("l", m[7]);
    i = m.index + m[0].length;
  }
  const tail = src.slice(i);
  if (inTag) tagBody(tail); else out.push("", tail);
  return out;
}

function value(out: Out, v: string) {
  if (/^\s*-?\d+(?:\.\d+)?\s*$/.test(v)) out.push("n", v);
  else if (/^\s*(?:true|false|yes|no|on|off|null)\s*$/i.test(v)) out.push("l", v);
  else out.push("s", v);
}

export function ini(src: string, out = new Out()): Out {
  src.split("\n").forEach((line, idx) => {
    if (idx) out.push("", "\n");
    let m: RegExpExecArray | null;
    if (/^\s*[;#]/.test(line)) out.push("c", line);
    else if ((m = /^(\s*)(\[[^\]]*\])(.*)$/.exec(line))) { out.push("", m[1]); out.push("g", m[2]); out.push("", m[3]); }
    else if ((m = /^(\s*)([^=:\s][^=:]*?)(\s*[=:]\s*)(.*)$/.exec(line))) { out.push("", m[1]); out.push("a", m[2]); out.push("o", m[3]); value(out, m[4]); }
    else out.push("", line);
  });
  return out;
}

export function ldif(src: string, out = new Out()): Out {
  src.split("\n").forEach((line, idx) => {
    if (idx) out.push("", "\n");
    const m = /^([\w;.-]+)(::?)(\s?)(.*)$/.exec(line);
    if (/^#/.test(line)) out.push("c", line);
    else if (m) { out.push(m[1] === "dn" ? "k" : "a", m[1]); out.push("o", m[2]); out.push("", m[3]); out.push(m[1] === "dn" ? "g" : "s", m[4]); }
    else out.push("", line);
  });
  return out;
}

const REG = /^(?:[re]?(?:ax|bx|cx|dx|si|di|bp|sp|ip)|r(?:[89]|1[0-5])[dwb]?|[abcd][lh]|[sd]il|[bs]pl|[xyz]mm\d{1,2}|[cdefgs]s|rflags|eflags|pc|lr|[xw]\d{1,2})$/;

export function asm(src: string, out = new Out()): Out {
  src.split("\n").forEach((line, idx) => {
    if (idx) out.push("", "\n");
    let rest = line;
    const addr = /^(\s*[0-9a-fA-F]+:)(\s+(?:[0-9a-f]{2} )+\s*)?/.exec(rest);
    if (addr) { out.push("x", addr[0]); rest = rest.slice(addr[0].length); }
    const cm = /\s[;#].*$|^[;#].*$/.exec(rest);
    const comment = cm ? rest.slice(cm.index) : "";
    if (cm) rest = rest.slice(0, cm.index);
    const head = /^(\s*)([a-z][a-z0-9.]{1,9})\b/i.exec(rest);
    if (head) { out.push("", head[1]); out.push("k", head[2]); rest = rest.slice(head[0].length); }
    for (const t of rest.matchAll(/(<[^>]+>)|(0x[\da-fA-F]+|\b\d+\b)|\b(qword|dword|word|byte|ptr|xmmword|ymmword)\b|([A-Za-z_]\w*)|([^\w<]+|.)/g)) {
      if (t[1]) out.push("f", t[1]);
      else if (t[2]) out.push("n", t[2]);
      else if (t[3]) out.push("t", t[3]);
      else if (t[4]) out.push(REG.test(t[4]) ? "v" : "", t[4]);
      else out.push(/^[\s]+$/.test(t[0]) ? "" : "p", t[0]);
    }
    out.push("c", comment);
  });
  return out;
}

export function tex(src: string, out = new Out()): Out {
  let i = 0;
  for (const m of src.matchAll(/(%.*$)|(\\[A-Za-z@]+|\\.)|([{}[\]])|(\d+(?:\.\d+)?)|(\$[^$\n]*\$)/gm)) {
    out.push("", src.slice(i, m.index));
    out.push(m[1] ? "c" : m[2] ? "k" : m[3] ? "p" : m[4] ? "n" : "s", m[0]);
    i = m.index! + m[0].length;
  }
  out.push("", src.slice(i));
  return out;
}

export function jinja(src: string, out = new Out()): Out {
  let i = 0;
  for (const m of src.matchAll(/(\{\{|\{%-?|\{#)([\s\S]*?)(\}\}|-?%\}|#\}|$)/g)) {
    out.push("", src.slice(i, m.index));
    if (m[1] === "{#") out.push("c", m[0]);
    else { out.push("k", m[1]); code(m[2], PY, out); out.push("k", m[3]); }
    i = m.index! + m[0].length;
  }
  out.push("", src.slice(i));
  return out;
}

// ---------------------------------------------------------------- terminal sessions

const PROMPT = /^(\$|[\w.-]+@[\w.-]+(?::[^\s$#]*)?\s?[$#]|\[[^\]\n]+\][$#]|└─+[$#]|bash-[\d.]+[$#]|sh-[\d.]+[$#]|PS [^>\n]*>|meterpreter >|msf\d? [^>\n]*>|smb: [^>\n]*>|ftp>|evil-winrm[^>\n]*>|mysql>|sqlite>|>>>|\.\.\.)( |$)/;
const PY_LINE = /^\s*(?:def |class \w|import \w|from [\w.]+ import |for \w[\w, ]* in |while |with |try:|except\b|return\b|print\(|if __name__|elif |else:|raise |@\w)|^\s*[a-z_][\w.]*\(\s*[[{'"]|^\s*[A-Za-z_][\w.]*(?:\[[^\]]*\])?\s*(?:[+\-*/|]?=)(?!=)\s*(?:[(\[{'"]|[bfr]['"]|[A-Za-z_][\w.]*\(|\d+\s*$|\d+\s*[+\-*/]|True\b|False\b|None\b)/;

function depth(s: string) {
  let d = 0;
  let q: string | null = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = null; continue; }
    if (c === "#") break;
    if (c === "'" || c === '"') q = c;
    else if ("([{".includes(c)) d++;
    else if (")]}".includes(c)) d--;
  }
  return d;
}

function looksPython(text: string) { return detect(text) === "python"; }

function closingQuote(s: string, q: string, from = 0) {
  for (let i = from; i < s.length; i++) {
    if (q === '"' && s[i] === "\\") { i++; continue; }
    if (s[i] === q) return i;
  }
  return -1;
}

function embedPython(out: Out, first: string, lines: string[], at: number): number | null {
  // `python3 -c "…"` with the program inline: colour the program as Python.
  const m = /^(.*?\bpython(?:[23](?:\.\d+)?)?\s+(?:-\w+\s+)*-c\s+)(["'])/.exec(first);
  if (!m) return null;
  const q = m[2];
  let body = first.slice(m[0].length);
  let end = closingQuote(body, q);
  let used = 0;
  while (end < 0 && at + used + 1 < lines.length && used < 200) {
    used++;
    const from = body.length + 1;
    body += "\n" + lines[at + used];
    end = closingQuote(body, q, from);
  }
  if (end < 0) return null;
  shell(m[1], out);
  out.push("s", q);
  code(body.slice(0, end), PY, out);
  out.push("s", q);
  shell(body.slice(end + 1), out, false);
  return used;
}

/** Colours one command (with continuation lines and any heredoc body). Returns extra lines used. */
function commandBlock(out: Out, lines: string[], at: number, first = lines[at]): number {
  const embedded = embedPython(out, first, lines, at);
  let used = embedded ?? 0;
  let src = first;
  if (embedded !== null) {
    for (let k = 1; k <= used; k++) src += "\n" + lines[at + k];
  } else {
    while (at + used + 1 < lines.length) {
      if (/\\$/.test(used ? lines[at + used] : first)) { used++; src += "\n" + lines[at + used]; continue; }
      if (openQuote(src)) {
        let k: number = used;
        let joined = src;
        while (at + k + 1 < lines.length && k - used < 60) {
          k++;
          joined += "\n" + lines[at + k];
          if (!openQuote(joined)) break;
        }
        if (!openQuote(joined)) { used = k; src = joined; continue; }
      }
      break;
    }
    shell(src, out);
  }
  const doc = /<<-?\s*(['"]?)([A-Za-z_]\w*)\1/.exec(src);
  if (!doc) return used;
  const term = doc[2];
  const start = at + used + 1;
  let end = start;
  while (end < lines.length && lines[end].trim() !== term) end++;
  const body = lines.slice(start, end).join("\n");
  if (start < lines.length) out.push("", "\n");
  if (end > start) {
    if (/\.py\b|\bpython/.test(src) || looksPython(body)) code(body, PY, out);
    else {
      const lang = detect(body);
      if (lang === "text" || lang === "terminal") body.split("\n").forEach((l, k) => { if (k) out.push("", "\n"); out.push("s", l); });
      else out.add(tokens(body, lang));
    }
  }
  if (end < lines.length) {
    if (end > start) out.push("", "\n");
    out.push("k", lines[end]);
    return end - at;
  }
  return end - at - 1;
}

function terminal(src: string, out = new Out()): Out {
  const lines = src.split("\n");
  let pyDepth = 0;
  let inPy = false;
  for (let i = 0; i < lines.length; i++) {
    if (i) out.push("", "\n");
    const line = lines[i];
    const p = PROMPT.exec(line);
    if (p) {
      inPy = false; pyDepth = 0;
      out.push("pr", p[1]);
      out.push("", p[2]);
      const rest = line.slice(p[0].length);
      if (p[1] === ">>>" || p[1] === "...") { code(rest, PY, out); continue; }
      if (/^(?:mysql|sqlite)>$/.test(p[1])) { output(rest, "", out); continue; }
      i += commandBlock(out, lines, i, rest);
      continue;
    }
    const continuing = inPy && (pyDepth > 0 || /^\s+\S/.test(line) || /^\s*[)\]}]/.test(line));
    if (continuing || PY_LINE.test(line)) {
      inPy = true;
      code(line, PY, out);
      pyDepth = Math.max(0, pyDepth + depth(line));
      continue;
    }
    inPy = false; pyDepth = 0;
    if (/^\s*#/.test(line)) out.push("c", line);
    else output(line, "x", out);
  }
  return out;
}

function bash(src: string, out = new Out()): Out {
  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (i) out.push("", "\n");
    const line = lines[i];
    const cron = /^(\s*(?:@\w+|(?:[\d*/,-]+\s+){5}))(?:([a-z_][\w-]*)(\s+)(?=\S))?/.exec(line);
    if (cron && !/^\s*#/.test(line)) {
      out.push("n", cron[1]);
      if (cron[2]) { out.push("v", cron[2]); out.push("", cron[3]); }
      shell(line.slice(cron[0].length), out);
      continue;
    }
    if (!line.trim() || /^\s*#/.test(line)) { out.push(line.trim() ? "c" : "", line); continue; }
    i += commandBlock(out, lines, i);
  }
  return out;
}

// ---------------------------------------------------------------- detection

const ALIASES: Record<string, Lang> = {
  console: "terminal", terminal: "terminal", "shell-session": "terminal", shellsession: "terminal",
  sh: "bash", shell: "bash", bash: "bash", zsh: "bash",
  py: "python", python: "python", python3: "python",
  js: "javascript", javascript: "javascript", ts: "javascript", typescript: "javascript", json: "javascript", node: "javascript",
  rs: "rust", rust: "rust",
  xml: "xml", html: "xml", svg: "xml",
  ini: "ini", toml: "ini", conf: "ini", cfg: "ini", properties: "ini",
  ldif: "ldif", asm: "asm", nasm: "asm", x86: "asm", gas: "asm",
  jinja: "jinja", jinja2: "jinja", django: "jinja", twig: "jinja", lua: "lua", tex: "tex", latex: "tex",
  text: "text", txt: "text", plain: "text", output: "text",
};

export function detect(src: string, hint?: string | null): Lang {
  const alias = hint ? ALIASES[hint.toLowerCase()] : undefined;
  if (alias) return alias;
  const lines = src.split("\n");
  const first = lines.find(l => l.trim()) ?? "";
  if (lines.some(l => PROMPT.test(l) && !/^\.\.\.( |$)/.test(l))) return "terminal";
  if (/^\s*[[{]/.test(first) && /"[\w$-]+"\s*:/.test(src) && /[\]}]\s*$/.test(src)) return "javascript";
  if (/^\s*</.test(first) && /<\/?[\w:-]+[\s>/]/.test(src)) return "xml";
  if (/^dn:\s/m.test(first) || /^dn:\s/.test(src)) return "ldif";
  if (/^\s*[0-9a-fA-F]+:\s+(?:(?:[0-9a-f]{2} )+\s*)?[a-z]{2,6}\b/m.test(first)) return "asm";
  if (/^#!.*\bpython/.test(first)) return "python";
  if (/^#!.*\b(?:ba|z|da)?sh\b/.test(first) || /^\s*(?:@\w+|(?:[\d*/,-]+\s+){5})\S/.test(first)) return "bash";
  if (/^\s*\\(?:documentclass|begin|input|immediate|write18|openin|read\d|def|newcommand|usepackage)\b/m.test(src)) return "tex";
  if (/^\s*local\s+\w+\s*=|\bredis\.call\(/m.test(src)) return "lua";
  if (/^\s*\(\s*\w+\s*;/.test(first)) return "bash";
  if (/^\s*\[[\w .:/-]+\]\s*$/m.test(src) && /^\s*[\w.-]+\s*=/m.test(src) && !/^\s*(?:def|import|class) /m.test(src)) return "ini";
  if (/\{\{[\s\S]*\}\}|\{%[\s\S]*%\}/.test(src) && !/^\s*(?:def|import|function|const) /m.test(src)) return "jinja";
  if (/^\s*(?:pub\s+)?(?:fn\s+\w+\s*[<(]|impl\b|struct\s+\w|enum\s+\w|use\s+\w+::)/m.test(src) || /\blet\s+mut\b|&self\b|&mut\b/.test(src)) return "rust";
  if (/^\s*(?:def |class \w+[:(]|import \w|from [\w.]+ import |@[\w.]+(?:\(.*\))?\s*$|if __name__)/m.test(src) || /^\s*print\(/m.test(src)) return "python";
  if (/\bfunction\b|=>|^\s*(?:const|let|var) \w|\.then\(|\bwindow\.|\bdocument\.|\bfetch\(|\brequire\(|console\.log/m.test(src) || /^\s*[\w$]+(?:\.[\w$]+)*\(\{/m.test(src)) return "javascript";
  if (lines.filter(l => l.trim()).every(l => PY_LINE.test(l) || /^\s+\S/.test(l) || /^\s*[)\]}#]/.test(l))) return "python";
  return "text";
}

export function tokens(src: string, lang: Lang): Token[] {
  switch (lang) {
    case "terminal": return terminal(src).toks;
    case "bash": return bash(src).toks;
    case "python": return code(src, PY).toks;
    case "javascript": return code(src, JS).toks;
    case "rust": return code(src, RS).toks;
    case "lua": return code(src, LUA).toks;
    case "tex": return tex(src).toks;
    case "xml": return xml(src).toks;
    case "ini": return ini(src).toks;
    case "ldif": return ldif(src).toks;
    case "asm": return asm(src).toks;
    case "jinja": return jinja(src).toks;
    default: {
      const out = new Out();
      src.split("\n").forEach((l, k) => { if (k) out.push("", "\n"); output(l, "", out); });
      return out.toks;
    }
  }
}

/** Highlight source into lines of tokens. The concatenated text always equals `src`. */
export function highlight(src: string, hint?: string | null): { lang: Lang; lines: Token[][] } {
  const lang = detect(src, hint);
  const flat: Token[] = src.length > MAX_CHARS ? [["", src]] : tokens(src, lang);
  const lines: Token[][] = [[]];
  for (const [cls, text] of flat) {
    const parts = text.split("\n");
    parts.forEach((part, k) => {
      if (k) lines.push([]);
      if (part) lines[lines.length - 1].push([cls, part]);
    });
  }
  return { lang, lines };
}

const INLINE = new Set(["CODE", "SPAN", "B", "STRONG", "EM", "I", "U", "MARK", "SMALL", "SAMP", "KBD", "VAR", "A"]);

/** Plain text of a <pre>, or null when it holds anything other than simple inline markup. */
function textOf(node: Node): string | null {
  let text = "";
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 3) text += (child as Text).data;
    else if (child.nodeType === 1) {
      const name = child.nodeName;
      if (name === "BR") text += "\n";
      else if (INLINE.has(name)) { const inner = textOf(child); if (inner === null) return null; text += inner; }
      else return null;
    }
  }
  return text;
}

/** Replace a <pre>'s children with highlighted, line-wrapped spans (text nodes only). */
export function paint(pre: Element) {
  const raw = textOf(pre);
  if (raw === null) return;
  const text = raw.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  if (!text.trim()) return;
  const first = pre.firstElementChild;
  const hint = first?.nodeName === "CODE" ? /(?:^|\s)(?:lang|language)-([\w+-]+)/.exec(first.getAttribute("class") ?? "")?.[1] : undefined;
  const { lang, lines } = highlight(text, hint);
  const doc = pre.ownerDocument;
  const out = doc.createElement("code");
  lines.forEach((toks, i) => {
    const ln = doc.createElement("span");
    ln.className = "ln";
    for (const [cls, t] of toks) {
      if (!cls) { ln.appendChild(doc.createTextNode(t)); continue; }
      const span = doc.createElement("span");
      span.className = "t-" + cls;
      span.textContent = t;
      ln.appendChild(span);
    }
    if (i < lines.length - 1) ln.appendChild(doc.createTextNode("\n"));
    out.appendChild(ln);
  });
  while (pre.firstChild) pre.removeChild(pre.firstChild);
  pre.appendChild(out);
  pre.setAttribute("class", `code code--${lang}`);
}
