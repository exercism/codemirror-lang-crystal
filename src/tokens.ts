import {ExternalTokenizer, InputStream, Stack} from "@lezer/lr"
import {
  LineComment,
  MacroControl,
  MacroExpStart,
  SplicedMacroStart,
  SymbolMacroStart,
  MacroExpEnd,
  AsmBody,
  Heredoc,
  HeredocBody,
  StringStart,
  StringContent,
  StringEnd,
  Escape,
  InterpolationStart,
  SymbolStart,
  PercentLiteral,
  MacroVariable,
  Label,
  RegexStart,
  RegexEnd,
  BlockBrace,
  ImplicitBlockBrace,
  ImplicitDo,
  LastComma,
  LiteralBrace,
  ParamParen,
  ArgParen,
  TypeParen,
  RescueWord,
  SetterName,
  TypeColon,
  TypeBracket,
  EndlessRangeOp,
  TernaryColon,
  BlockParamsEnd,
  IndexQuestion,
  TypeQuestion,
  BlockAmp,
  FieldName,
  SelfWord,
  TypeComma,
  pathContinues,
  sameLine,
  ModIf,
  ModUnless,
  ModWhile,
  ModUntil,
  ModRescue
} from "./parser.terms.js"

const enum Ch {
  EOF = -1,
  Newline = 10,
  Return = 13,
  Tab = 9,
  Space = 32,
  Bang = 33,
  Quote = 34,
  Hash = 35,
  Dollar = 36,
  Percent = 37,
  Amp = 38,
  Apostrophe = 39,
  ParenL = 40,
  ParenR = 41,
  Star = 42,
  Plus = 43,
  Comma = 44,
  Dash = 45,
  Dot = 46,
  Slash = 47,
  Zero = 48,
  Nine = 57,
  Colon = 58,
  Semicolon = 59,
  Less = 60,
  Equals = 61,
  Greater = 62,
  Question = 63,
  At = 64,
  UpperA = 65,
  UpperZ = 90,
  BracketL = 91,
  Backslash = 92,
  BracketR = 93,
  Caret = 94,
  Underscore = 95,
  Backtick = 96,
  LowerA = 97,
  LowerR = 114,
  LowerS = 115,
  LowerZ = 122,
  BraceL = 123,
  Pipe = 124,
  BraceR = 125,
  Tilde = 126
}

function isWordChar(ch: number) {
  return (
    ch == Ch.Underscore ||
    (ch >= Ch.Zero && ch <= Ch.Nine) ||
    (ch >= Ch.UpperA && ch <= Ch.UpperZ) ||
    (ch >= Ch.LowerA && ch <= Ch.LowerZ) ||
    ch > 127
  )
}

// Whether a word begins here rather than a number. Asking a question of the
// input costs one character; asking the same question of the parser costs a
// walk up the stack, so every test below reads the characters first and only
// then asks whether the token it found has anywhere to go.
function startsAWord(input: InputStream) {
  const ch = input.next
  return isWordChar(ch) && !(ch >= Ch.Zero && ch <= Ch.Nine)
}

function isSpace(ch: number) {
  return ch == Ch.Space || ch == Ch.Tab || ch == Ch.Newline || ch == Ch.Return
}

function atLineStart(input: InputStream) {
  for (let back = -1; ; back--) {
    const ch = input.peek(back)
    if (ch == Ch.EOF || ch == Ch.Newline) return true
    if (ch != Ch.Space && ch != Ch.Tab && ch != Ch.Return) return false
  }
}

// A semicolon ends a statement as squarely as a newline does, so anything that
// asks whether it stands at the start of a statement accepts either.
function atStatementStart(input: InputStream) {
  for (let back = -1; ; back--) {
    const ch = input.peek(back)
    if (ch == Ch.EOF || ch == Ch.Newline || ch == Ch.Semicolon) return true
    if (ch != Ch.Space && ch != Ch.Tab && ch != Ch.Return) return false
  }
}

function matches(input: InputStream, word: string) {
  for (let i = 0; i < word.length; i++) if (input.peek(i) != word.charCodeAt(i)) return false
  return true
}

// The character the stream stands on. It is a number, but comparing it against
// one of the codes above narrows it to that code, and nothing tells TypeScript
// that `advance()` moves it on. So a loop that guarded on one character and
// then reads the next is read as comparing a constant against a constant.
// Every such read goes through here, where the type is as wide as the value.
function code(input: InputStream): number {
  return input.next
}

// ── Comments ──────────────────────────────────────────────────────────────────

/// `#` runs to the end of the line, and is the only comment Crystal has.
export const comments = new ExternalTokenizer((input: InputStream) => {
  if (input.next != Ch.Hash) return
  while (code(input) != Ch.EOF && code(input) != Ch.Newline) input.advance()
  input.acceptToken(LineComment)
})

// ── Macros ────────────────────────────────────────────────────────────────────

/// `{{ … }}` holds an expression and is parsed as one. The parser is asked
/// whether the closing `}}` may stand where it does, which is what keeps
/// `{{ {a: 1} }}` from ending at the first brace it meets.
///
/// `{% … %}` holds a directive and is skipped like a comment. A directive is
/// written between the statements it decides about rather than around them, so
/// a grammar that gave it a place in the tree would have to give it one inside
/// every list, and `[{% for x in y %} {{x}}, {% end %}]` would be an error
/// rather than a list of one thing. Skipping it costs the directive its own
/// colours and buys a parse that holds.
export const macros = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  // Nothing here reads anything that does not begin with one of four
  // characters, and three quarters of a file is made of the rest.
  const first = input.next
  if (first != Ch.BraceL && first != Ch.BraceR && first != Ch.Colon &&
      first != Ch.At && first != Ch.Backslash) return
  if (stack.canShift(StringContent)) return

  // A macro may name a symbol whole, and `getter :{{property.id}}` declares one
  // reader per property. The colon is the symbol's, so it is handed over on its
  // own and the macro follows it.
  if (input.next == Ch.Colon) {
    if (input.peek(1) != Ch.BraceL || input.peek(2) != Ch.BraceL ||
        !stack.canShift(SymbolMacroStart)) return
    input.advance()
    return input.acceptToken(SymbolMacroStart)
  }

  if (input.next == Ch.BraceR && input.peek(1) == Ch.BraceR && stack.canShift(MacroExpEnd)) {
    input.advance(2)
    return input.acceptToken(MacroExpEnd)
  }

  // A macro that writes a macro spells the inner one `\{{ … }}`, and an
  // instance variable whose name a macro decides is spelled `@{{ … }}`. Both
  // signs belong to the opening rather than to what stands before it.
  let pos = 0
  if (input.next == Ch.At) pos = input.peek(1) == Ch.At ? 2 : 1
  if (input.peek(pos) == Ch.Backslash) pos++
  if (input.peek(pos) != Ch.BraceL) return

  const second = input.peek(pos + 1)
  if (second == Ch.BraceL) {
    // A macro may splice a piece into the middle of a name: `Int{{n}}` is one
    // type per size and `int{{bits}}` the method that reads one. The brace is
    // written against the word it continues, which is the whole of the
    // difference between it and a macro standing on its own.
    if (pos == 0 && isWordChar(input.peek(-1)) && stack.canShift(SplicedMacroStart)) {
      input.advance(2)
      return input.acceptToken(SplicedMacroStart)
    }
    if (!stack.canShift(MacroExpStart)) return
    input.advance(pos + 2)
    return input.acceptToken(MacroExpStart)
  }

  if (second != Ch.Percent) return
  let at = pos + 2
  for (;;) {
    const ch = input.peek(at)
    if (ch == Ch.EOF) break
    if (ch == Ch.Percent && input.peek(at + 1) == Ch.BraceR) {
      at += 2
      break
    }
    at++
  }
  input.advance(at)
  input.acceptToken(MacroControl)
}, {contextual: true})

/// Inline assembly is read as far as its closing parenthesis and no further.
/// What stands between its colons is a constraint language of its own, and
/// nothing that reads Crystal has any use for a tree of it.
export const assembly = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (input.next != Ch.ParenL || !stack.canShift(AsmBody)) return
  let depth = 0
  for (;;) {
    if (code(input) == Ch.EOF) return
    if (input.next == Ch.ParenL) depth++
    else if (input.next == Ch.ParenR && --depth == 0) {
      input.advance()
      return input.acceptToken(AsmBody)
    }
    input.advance()
  }
}, {contextual: true})

// ── Heredocs ──────────────────────────────────────────────────────────────────

// `<<-SQL` promises a body, and the body starts on the line after the one the
// promise was written on. Rather than carry that promise from one token to the
// next, the body is read at the newline by looking back over the line that just
// ended. A line may promise more than one, and they arrive in the order they
// were promised.
//
// Crystal spells every heredoc with the dash that Ruby leaves optional, which
// is what keeps `io << Value` from promising a body it never delivers.
const heredocOpener = /<<-(?:(["'])([^"'\n]*)\1|([A-Za-z_]\w*))/g

/// The opening `<<-SQL` is the token that carries the string, and the body that
/// follows is skipped like whitespace. That way the promise is highlighted
/// where it stands and the body is coloured without the grammar having to hold
/// a place for something that arrives a line later.
export const heredocs = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (
    input.next == Ch.Less &&
    input.peek(1) == Ch.Less &&
    input.peek(2) == Ch.Dash &&
    stack.canShift(Heredoc)
  ) {
    let pos = 3
    const quote = input.peek(pos)
    if (quote == Ch.Quote || quote == Ch.Apostrophe) {
      pos++
      while (
        input.peek(pos) != quote &&
        input.peek(pos) != Ch.EOF &&
        input.peek(pos) != Ch.Newline
      ) {
        pos++
      }
      if (input.peek(pos) != quote) return
      pos++
    } else if (isWordChar(quote) && !(quote >= Ch.Zero && quote <= Ch.Nine)) {
      while (isWordChar(input.peek(pos))) pos++
    } else {
      return
    }
    input.advance(pos)
    return input.acceptToken(Heredoc)
  }

  if (input.next != Ch.Newline) return

  const line = lineBefore(input)
  const names: string[] = []
  heredocOpener.lastIndex = 0
  for (let match; (match = heredocOpener.exec(line)); ) names.push(match[2] ?? match[3])
  if (!names.length) return

  input.advance()
  for (const name of names) readHeredocBody(input, name)
  input.acceptToken(HeredocBody)
}, {contextual: true})

function lineBefore(input: InputStream) {
  let text = ""
  for (let back = -1; back > -4000; back--) {
    const ch = input.peek(back)
    if (ch == Ch.EOF || ch == Ch.Newline) break
    text = String.fromCharCode(ch) + text
  }
  return text
}

// Every Crystal heredoc closes on a line of its own, and the indentation in
// front of the closing name is what is stripped from the body, so there is no
// undented spelling to tell apart from an indented one. The name has to be the
// whole of that line: a body that opens with `<<-HTTP` and holds `HTTP/1.1 200`
// is not closed by its first line.
function readHeredocBody(input: InputStream, name: string) {
  for (;;) {
    if (input.next == Ch.EOF) return
    let pos = 0
    while (input.peek(pos) == Ch.Space || input.peek(pos) == Ch.Tab) pos++
    let i = 0
    while (i < name.length && input.peek(pos + i) == name.charCodeAt(i)) i++
    if (i == name.length && endsLine(input, pos + i)) {
      input.advance(pos + i)
      return
    }
    while (input.next != Ch.EOF && input.next != Ch.Newline) input.advance()
    if (input.next == Ch.Newline) input.advance()
  }
}

function endsLine(input: InputStream, pos: number) {
  const ch = input.peek(pos)
  if (ch == Ch.Return) return input.peek(pos + 1) == Ch.Newline
  return ch == Ch.EOF || ch == Ch.Newline
}

// ── Strings ───────────────────────────────────────────────────────────────────

const percentClosers: Record<number, number> = {
  [Ch.ParenL]: Ch.ParenR,
  [Ch.BracketL]: Ch.BracketR,
  [Ch.BraceL]: Ch.BraceR,
  [Ch.Less]: Ch.Greater
}

function readEscape(input: InputStream) {
  input.advance()
  if (input.next != Ch.EOF) input.advance()
  input.acceptToken(Escape)
}

/// A string is handed over in pieces so that `"a#{b}c"` can hold a real
/// expression, and which piece is wanted is read off the parser: the content
/// token is only shiftable inside a string, and a regular expression wants a
/// different closing token, so the tokenizer knows which delimiter it is
/// looking for without carrying any state of its own.
///
/// Everything that does not interpolate is one token: the percent literals
/// `%w %i %q %r %x` with whatever delimiter they were given.
export const strings = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  const inBody = stack.canShift(StringContent)

  if (inBody && stack.canShift(RegexEnd)) {
    if (input.next == Ch.Slash) return
    if (input.next == Ch.Backslash) return readEscape(input)
    if (input.next == Ch.Hash && input.peek(1) == Ch.BraceL) {
      input.advance(2)
      return input.acceptToken(InterpolationStart)
    }
    let read = 0
    while (
      input.next != Ch.EOF &&
      input.next != Ch.Slash &&
      input.next != Ch.Backslash &&
      !(input.next == Ch.Hash && input.peek(1) == Ch.BraceL)
    ) {
      input.advance()
      read++
    }
    if (read) input.acceptToken(StringContent)
    return
  }

  if (inBody && stack.canShift(StringEnd)) {
    if (input.next == Ch.Quote) {
      input.advance()
      return input.acceptToken(StringEnd)
    }
    if (input.next == Ch.Backslash) return readEscape(input)
    if (input.next == Ch.Hash && input.peek(1) == Ch.BraceL) {
      input.advance(2)
      return input.acceptToken(InterpolationStart)
    }
    let read = 0
    while (
      input.next != Ch.EOF &&
      input.next != Ch.Quote &&
      input.next != Ch.Backslash &&
      !(input.next == Ch.Hash && input.peek(1) == Ch.BraceL)
    ) {
      input.advance()
      read++
    }
    if (read) input.acceptToken(StringContent)
    return
  }

  // A field whose name is not a word is written in quotes, and the colon comes
  // after the closing one: `{"a.b": 1}`. It is looked at before the quote is
  // read as a string, which is the only thing that tells them apart.
  if (input.next == Ch.Quote && stack.canShift(Label)) {
    const end = quotedLabelEnd(input)
    if (end > 0) {
      input.advance(end)
      return input.acceptToken(Label)
    }
  }

  if (input.next == Ch.Quote) {
    input.advance()
    return input.acceptToken(StringStart)
  }

  // A command runs whatever stands between the backticks. It is read in one
  // piece, because what it holds is a shell's business rather than Crystal's.
  if (input.next == Ch.Backtick) {
    input.advance()
    while (code(input) != Ch.EOF && code(input) != Ch.Backtick) {
      if (code(input) == Ch.Backslash) input.advance()
      input.advance()
    }
    if (code(input) == Ch.Backtick) input.advance()
    return input.acceptToken(PercentLiteral)
  }

  if (input.next == Ch.Colon && input.peek(1) == Ch.Quote) {
    input.advance(2)
    return input.acceptToken(SymbolStart)
  }

  // `%name` is a variable a macro makes up for itself. A percent that follows
  // a value is a modulo, so only one that stands where a value is wanted is
  // looked at.
  if (
    input.next == Ch.Percent &&
    wantsAValue(input.peek(-1)) &&
    startsWord(input.peek(1)) &&
    !opensPercentLiteral(input)
  ) {
    let pos = 1
    while (isWordChar(input.peek(pos))) pos++
    input.advance(pos)
    return input.acceptToken(MacroVariable)
  }

  if (input.next == Ch.Percent) return readPercentLiteral(input)
}, {contextual: true})

// How far a quoted field name runs, counting the colon that follows it, or -1
// if what stands here is an ordinary string. Both the tokenizer that reads
// strings and the one that reads the rest of the brackets ask: only the first
// runs where a value may stand, and only the second where a type may, and
// `NamedTuple("a-b": String)` wants a name in a place a string cannot go.
function quotedLabelEnd(input: InputStream) {
  let pos = 1
  while (input.peek(pos) != Ch.Quote && input.peek(pos) != Ch.EOF && input.peek(pos) != Ch.Newline) {
    pos += input.peek(pos) == Ch.Backslash ? 2 : 1
  }
  if (input.peek(pos) == Ch.Quote && input.peek(pos + 1) == Ch.Colon && input.peek(pos + 2) != Ch.Colon) {
    return pos + 2
  }
  return -1
}

// `%w[` and `%q(` open a literal; `%w` with a word after it is a variable.
function opensPercentLiteral(input: InputStream) {
  const kind = input.peek(1)
  if (!"qQwWiIrx".includes(String.fromCharCode(kind))) return false
  const delimiter = input.peek(2)
  return !isWordChar(delimiter) && !isSpace(delimiter) && delimiter != Ch.EOF
}

function startsWord(ch: number) {
  return ch == Ch.Underscore || (ch >= Ch.LowerA && ch <= Ch.LowerZ)
}

// Nothing has been divided yet after an opening bracket, a comma or an
// operator, so a percent standing there opens a name rather than closing a
// modulo.
function wantsAValue(ch: number) {
  return (
    ch == Ch.EOF ||
    isSpace(ch) ||
    ch == Ch.ParenL ||
    ch == Ch.BracketL ||
    ch == Ch.BraceL ||
    ch == Ch.Comma ||
    ch == Ch.Semicolon ||
    ch == Ch.Equals ||
    ch == Ch.Pipe ||
    ch == Ch.Amp ||
    ch == Ch.Plus ||
    ch == Ch.Dash ||
    ch == Ch.Star
  )
}

function readPercentLiteral(input: InputStream) {
  let pos = 1
  const kind = input.peek(pos)
  if (kind == Ch.EOF) return
  if (isWordChar(kind)) {
    if (!"qQwWiIrx".includes(String.fromCharCode(kind))) return
    pos++
  }
  const open = input.peek(pos)
  if (open == Ch.EOF || open == Ch.Space || open == Ch.Tab || open == Ch.Newline || isWordChar(open)) {
    return
  }
  const close = percentClosers[open] ?? open
  const nests = close != open

  input.advance(pos + 1)
  let depth = 1
  while (input.next != Ch.EOF) {
    if (input.next == Ch.Backslash) {
      input.advance(2)
      continue
    }
    if (nests && input.next == open) depth++
    else if (input.next == close && --depth == 0) break
    input.advance()
  }
  if (input.next == close) input.advance()
  while (input.next != Ch.EOF && isWordChar(input.next) && input.next < 128) input.advance()
  input.acceptToken(PercentLiteral)
}

// ── Regular expressions ───────────────────────────────────────────────────────

// A slash after a value divides and a slash where a value is wanted opens a
// regular expression. The parser settles most of it: where a division cannot
// stand, the slash is a pattern. Where both could, the rule is that `a /b/`
// with a space in front and none behind is a call taking a pattern, and
// `a / b` is a division.
function looksLikeRegex(input: InputStream) {
  // `//` is Crystal's floor division. An empty pattern matches everything and
  // is worth writing nowhere, so the second slash settles it.
  if (input.peek(1) == Ch.Slash) return false
  const before = input.peek(-1)
  const after = input.peek(1)
  const spacedLeft = before == Ch.Space || before == Ch.Tab || before == Ch.Newline || before == Ch.EOF
  const spacedRight = after == Ch.Space || after == Ch.Tab || after == Ch.EOF
  if (spacedLeft && spacedRight) return false
  if (!spacedLeft && !isOpener(before)) return false
  // Where a division could not have stood at all, the pattern is free to run
  // over as many lines as it likes, which is what `/x` mode is for.
  return closes(input, afterOpener(input) ? 4000 : 0)
}

function afterOpener(input: InputStream) {
  for (let back = -1; ; back--) {
    const ch = input.peek(back)
    if (ch == Ch.Space || ch == Ch.Tab) continue
    return ch == Ch.EOF || ch == Ch.Newline || isOpener(ch)
  }
}

function isOpener(ch: number) {
  return (
    ch == Ch.ParenL ||
    ch == Ch.BracketL ||
    ch == Ch.BraceL ||
    ch == Ch.Comma ||
    ch == Ch.Equals ||
    ch == Ch.Tilde ||
    ch == Ch.Bang ||
    ch == Ch.Pipe ||
    ch == Ch.Amp ||
    ch == Ch.Semicolon ||
    ch == Ch.Newline
  )
}

function closes(input: InputStream, overrun: number) {
  const limit = 400 + overrun
  let lines = 0
  for (let pos = 1; pos < limit; pos++) {
    const ch = input.peek(pos)
    if (ch == Ch.EOF) return false
    if (ch == Ch.Newline && !overrun) return false
    if (ch == Ch.Newline && ++lines > 40) return false
    if (ch == Ch.Backslash) {
      pos++
      continue
    }
    if (ch == Ch.Slash) return true
  }
  return false
}

export const regexes = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (input.next != Ch.Slash) return

  if (stack.canShift(RegexEnd)) {
    input.advance()
    while (code(input) != Ch.EOF && code(input) < 128 && isWordChar(code(input))) input.advance()
    return input.acceptToken(RegexEnd)
  }

  if (!stack.canShift(RegexStart)) return
  if (stack.canShift(StringContent)) return
  if (!looksLikeRegex(input)) return
  input.advance()
  input.acceptToken(RegexStart)
}, {contextual: true})

// ── Words and brackets that mean two things ───────────────────────────────────

// `if`, `unless`, `while` and `until` open a statement at the start of a line
// and trail one everywhere else. This grammar skips newlines, so the line is
// the only thing that tells `x = 1` followed by `if y` from `x = 1 if y`.
const modifiers: Array<[string, number]> = [
  ["if", ModIf],
  ["unless", ModUnless],
  ["while", ModWhile],
  ["until", ModUntil]
]

/// A call written without parentheses takes its arguments from the line it
/// stands on, and nothing else in this grammar can see a newline. So the place
/// where an argument list may begin is marked with a token of no width, and the
/// mark is only made where an argument really does follow: on the same line,
/// where the parser would accept one, and in front of something that could be a
/// value.
///
/// Without that last question the two readings of `puts x` are both whole, and
/// the parser has no reason to prefer the call over two statements standing
/// next to each other.
export const lineMarks = new ExternalTokenizer(
  (input: InputStream, stack: Stack) => {
    if (atLineStart(input)) return
    // A path goes on where it was written, so `def f : String` ends at the end
    // of its line and the `::JWT` on the next one begins a statement. Without
    // the mark the two are one name, and the call after it has nowhere to go.
    if (input.next == Ch.Colon && input.peek(1) == Ch.Colon &&
        stack.canShift(pathContinues)) {
      return input.acceptToken(pathContinues)
    }
    if (!stack.canShift(sameLine)) return
    if (startsAnArgument(input)) input.acceptToken(sameLine)
  },
  {contextual: true}
)

// The words that may not be an argument. Everything else that is a word is a
// name, a number or a word that stands for a value.
const notAValue = [
  "abstract", "alias", "annotation", "as", "as?", "class", "def", "do",
  "else", "elsif", "end", "ensure", "enum", "for", "forall", "fun", "if",
  "in", "is_a?", "lib", "macro", "module", "of", "private", "protected",
  "rescue", "select", "struct", "then", "type", "union", "unless", "until",
  "when", "while", "with"
]

function startsAnArgument(input: InputStream) {
  const ch = input.next
  if (isWordChar(ch)) {
    let pos = 0
    while (isWordChar(input.peek(pos))) pos++
    if (input.peek(pos) == Ch.Question || input.peek(pos) == Ch.Bang) pos++
    let word = ""
    for (let i = 0; i < pos; i++) word += String.fromCharCode(input.peek(i))
    // `property end : Int32` names a field after a word the language spells
    // out. A word that would open something of its own opens nothing when what
    // follows it is the colon of a declaration.
    return !notAValue.includes(word) || declaresAType(input, pos)
  }
  if (ch == Ch.Quote || ch == Ch.Apostrophe || ch == Ch.Backtick) return true
  if (ch == Ch.At || ch == Ch.Dollar) return true
  // `-> {String, Int32}` returns a tuple. A brace opens a block or a hash
  // everywhere else, so it starts something worth reading only where the arrow
  // of a proc type stands in front of it.
  if (ch == Ch.BraceL) return followsAnArrow(input)
  if (ch == Ch.Colon) return input.peek(1) != Ch.Colon && !isSpace(input.peek(1))
  if (ch == Ch.Less) return input.peek(1) == Ch.Less && input.peek(2) == Ch.Dash
  // An argument written against the mark that opens it is an argument;
  // the same character with a space on both sides is an operator between two
  // values. This is the rule the language itself uses.
  if (ch == Ch.Percent || ch == Ch.BracketL || ch == Ch.Dash || ch == Ch.Plus ||
      ch == Ch.Star || ch == Ch.Amp || ch == Ch.Slash || ch == Ch.Bang || ch == Ch.Tilde) {
    if (continuesAnOperator(input)) return false
    // `**` is two characters wide, so what tells `a ** b` from `f **opts` is
    // what stands after the second of them.
    const width = ch == Ch.Star && input.peek(1) == Ch.Star ? 2 : 1
    const after = input.peek(width)
    return isSpace(input.peek(-1)) && !isSpace(after) && after != Ch.EOF
  }
  return false
}

// The words the grammar takes out of the identifier token, which are the words
// a name has to be handed back for. `keywordName` in the grammar is the same
// list; a word belongs in both or in neither.
const spelledOutWords = [
  "abstract", "alias", "annotation", "begin", "break", "case", "class", "def",
  "do", "else", "elsif", "end", "ensure", "enum", "false", "fun", "if", "in",
  "lib", "macro", "module", "next", "nil", "private", "protected", "return",
  "select", "self", "struct", "super", "then", "true", "union", "unless",
  "until", "when", "while", "yield"
]

// A declaration puts a space on both sides of its colon, which is the rule the
// TypeColon token is told by and the same one that lets a name be a word the
// language otherwise spells out.
function declaresAType(input: InputStream, pos: number) {
  let at = pos
  while (input.peek(at) == Ch.Space || input.peek(at) == Ch.Tab) at++
  if (at == pos || input.peek(at) != Ch.Colon || input.peek(at + 1) == Ch.Colon) return false
  // Crystal wants a space after the colon too. Without that rule `when :-`
  // would read as a field called `when` with a proc type.
  return isSpace(input.peek(at + 1))
}

function followsAnArrow(input: InputStream) {
  let back = -1
  while (input.peek(back) == Ch.Space || input.peek(back) == Ch.Tab) back--
  return input.peek(back) == Ch.Greater && input.peek(back - 1) == Ch.Dash
}

// `x += 1` and `a && b` write the same characters against the same values, and
// neither is a call. What tells them apart is what comes next: an operator that
// goes on into `=`, or doubles, is an operator however it is spaced.
function continuesAnOperator(input: InputStream) {
  const ch = input.next, next = input.peek(1)
  if (next == Ch.Equals && input.peek(2) != Ch.Equals && input.peek(2) != Ch.Tilde) return true
  if (ch == Ch.Slash && next == Ch.Slash) return true
  // `a !~ /x/` asks whether the text fails to match. `!~` is one operator.
  if (ch == Ch.Bang && next == Ch.Tilde) return true
  if (ch == Ch.Star && next == Ch.Star) return input.peek(2) == Ch.Equals
  if (ch == Ch.Amp) {
    if (next == Ch.Amp) return true
    if (next == Ch.Plus || next == Ch.Dash || next == Ch.Star) return true
  }
  return false
}

// Whether what stands after this comma closes the list it is in. Block
// parameters close on a bar and every other list on a bracket of some kind,
// and everything the parser skips is skipped here too: the blank lines, the
// comments, the line continuations, and the macro directives, which is what
// makes the comma of `{% for … %} x, {% end %} )` the last one.
function closesAfter(input: InputStream) {
  let pos = 1
  for (;;) {
    const ch = input.peek(pos)
    if (isSpace(ch)) {
      pos++
    } else if (ch == Ch.Backslash && input.peek(pos + 1) == Ch.Newline) {
      pos += 2
    } else if (ch == Ch.Hash) {
      while (input.peek(pos) != Ch.Newline && input.peek(pos) != Ch.EOF) pos++
    } else if (ch == Ch.BraceL && input.peek(pos + 1) == Ch.Percent) {
      pos += 2
      while (input.peek(pos) != Ch.EOF &&
             !(input.peek(pos) == Ch.Percent && input.peek(pos + 1) == Ch.BraceR)) pos++
      if (input.peek(pos) == Ch.EOF) return false
      pos += 2
    } else {
      return ch == Ch.ParenR || ch == Ch.BracketR || ch == Ch.BraceR || ch == Ch.Pipe
    }
  }
}

// A type may begin with a constant, a brace, a parenthesis, an underscore, a
// splat, the arrow of a proc or the colons of a rooted path. A hash key may
// begin with none of them.
// A method's parameter may take a proc type written bare, as in
// `def fold(list, fn : Acc, T -> Acc)`. The comma belongs to the type only if
// an arrow follows before the parameter ends, and Crystal looks ahead the same
// way to tell it from the comma before the next parameter.
function arrowAhead(input: InputStream, start: number) {
  let depth = 0
  for (let pos = start; pos < start + 400; pos++) {
    const ch = input.peek(pos)
    if (ch == Ch.EOF || ch == Ch.Newline) return false
    if (ch == Ch.ParenL || ch == Ch.BraceL || ch == Ch.BracketL) depth++
    else if (ch == Ch.ParenR || ch == Ch.BraceR || ch == Ch.BracketR) {
      if (depth == 0) return false
      depth--
    } else if (depth == 0 && ch == Ch.Dash && input.peek(pos + 1) == Ch.Greater) return true
    else if (depth == 0 && ch == Ch.Equals && input.peek(pos + 1) != Ch.Greater) return false
  }
  return false
}

function startsType(ch: number) {
  return (
    (ch >= Ch.UpperA && ch <= Ch.UpperZ) ||
    ch == Ch.ParenL ||
    ch == Ch.BraceL ||
    ch == Ch.Dash ||
    ch == Ch.Star ||
    ch == Ch.Underscore ||
    ch == Ch.Colon
  )
}

// A word may follow a type, and the words that do are all of them words the
// language spells out. Anything else after a question mark is the middle of a
// ternary.
const afterAType = ["forall", "do", "then", "end", "if", "unless", "while", "until",
                    "rescue", "ensure", "else"]

function followsAType(input: InputStream, pos: number) {
  for (const word of afterAType) {
    let i = 0
    while (i < word.length && input.peek(pos + i) == word.charCodeAt(i)) i++
    if (i == word.length && !isWordChar(input.peek(pos + i))) return true
  }
  return false
}

/// `{` opens a block after a call and a hash everywhere else. The parser knows
/// where a block may stand, so it is asked, and the answer decides which token
/// this is. The same question settles the two parentheses and the two
/// `rescue`s.
export const contextual = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  // `x rescue nil` catches an error in one expression and `rescue` on a line of
  // its own opens a clause. The newline tells them apart, and so does this:
  // only the second may stand at the start of a line.
  if (input.next == Ch.LowerR && matches(input, "rescue") && !isWordChar(input.peek(6))) {
    const opensAClause = atStatementStart(input)
    input.advance(6)
    return input.acceptToken(opensAClause ? RescueWord : ModRescue)
  }

  // The pipe that closes a block's parameters is the same character as the one
  // that ors two numbers, and `{ |i, k = 0| ... }` puts a number in front of it.
  // Only the closing pipe may stand where the parameters end.
  if (input.next == Ch.Pipe && stack.canShift(BlockParamsEnd)) {
    input.advance()
    return input.acceptToken(BlockParamsEnd)
  }

  // `a[0]?` asks for the element or nil and `a[0] ? b : c` asks a question.
  // Crystal writes the first against the bracket, and that is the whole of the
  // difference between them.
  if (input.next == Ch.Question && input.peek(-1) == Ch.BracketR && stack.canShift(IndexQuestion)) {
    input.advance()
    return input.acceptToken(IndexQuestion)
  }

  // `UInt8[10]` is a static array of ten and `[10]` on a line of its own is a
  // list of one. Crystal writes the first against the type it counts, which is
  // what tells the bracket that closes a type from the one that opens a value.
  if (input.next == Ch.BracketL && stack.canShift(TypeBracket) && !isSpace(input.peek(-1))) {
    input.advance()
    return input.acceptToken(TypeBracket)
  }

  // `String?` is a nilable type and `a ? b : c` is a question. Crystal writes
  // the first against the name it makes nilable, and what follows it is never
  // the start of an expression.
  //
  // An empty pair of brackets in front of the mark is neither: `[]?` is the
  // name of the method that reads an element or nil, and `&.[]?` hands that
  // name over. A static array counts what it holds, so a type that ends in a
  // bracket has something between the pair and this is the whole of the
  // difference. The question is not put to the parser there because it cannot
  // answer it: the reduction it would have to walk is longer than the stack it
  // stands on, and it walks off the bottom rather than say no.
  if (input.next == Ch.Question && !isSpace(input.peek(-1)) &&
      !(input.peek(-1) == Ch.BracketR && input.peek(-2) == Ch.BracketL) &&
      stack.canShift(TypeQuestion)) {
    let pos = 1
    while (input.peek(pos) == Ch.Space || input.peek(pos) == Ch.Tab) pos++
    const after = input.peek(pos)
    const closesType =
      after == Ch.EOF || after == Ch.Newline || after == Ch.ParenR || after == Ch.BracketR ||
      after == Ch.BraceR || after == Ch.Comma || after == Ch.Semicolon || after == Ch.Pipe ||
      after == Ch.Dot || after == Ch.BraceL ||
      // `def {{name.id}}? : Bool` puts the mark on a name a macro spells out,
      // and the colon behind it opens the return type.
      (after == Ch.Colon && input.peek(pos + 1) != Ch.Colon) ||
      (after == Ch.Dash && input.peek(pos + 1) == Ch.Greater) ||
      (after == Ch.Equals && input.peek(pos + 1) != Ch.Equals) ||
      followsAType(input, pos)
    if (closesType) {
      input.advance()
      return input.acceptToken(TypeQuestion)
    }
  }

  // A field may be called after a word the language spells out, and
  // `property end : Int32` declares one. Read as the keyword it would close
  // something, so where a name may stand and a declaration's colon follows, it
  // is handed over as a name instead.
  if (startsAWord(input)) {
    let pos = 0
    while (isWordChar(input.peek(pos))) pos++
    if (declaresAType(input, pos)) {
      let word = ""
      for (let i = 0; i < pos; i++) word += String.fromCharCode(input.peek(i))
      if (spelledOutWords.includes(word) && stack.canShift(FieldName)) {
        input.advance(pos)
        return input.acceptToken(FieldName)
      }
    }
  }

  // A name may end in a question mark, so `self?` reaches the parser as one
  // word where `Int32?` reaches it as two. Where a type may stand, `self` is
  // handed over without the mark and the mark is left for the type to take.
  if (input.next == Ch.LowerS && matches(input, "self?") && stack.canShift(SelfWord)) {
    input.advance(4)
    return input.acceptToken(SelfWord)
  }

  // A comma inside a type belongs to the type when a type follows it:
  // `&block : String, String -> Nil` takes two arguments where the parameter
  // list it stands in takes one. Crystal settles it by the same look ahead.
  if (input.next == Ch.Comma && stack.canShift(TypeComma)) {
    let pos = 1
    while (isSpace(input.peek(pos))) pos++
    if (startsType(input.peek(pos)) && arrowAhead(input, pos)) {
      input.advance()
      return input.acceptToken(TypeComma)
    }
  }

  // A comma in front of something that closes is the last one, and every list
  // in the language allows it there. Telling it apart from an ordinary comma
  // is what lets `[foo "a",]` end the call at the comma rather than wait for
  // the argument the comma promises, which is a promise the bracket breaks.
  if (input.next == Ch.Comma && stack.canShift(LastComma) && closesAfter(input)) {
    input.advance()
    return input.acceptToken(LastComma)
  }

  // `&->foo` hands a method over as a block. Read as one token the ampersand
  // and the dash would wrap a subtraction instead.
  if (input.next == Ch.Amp && input.peek(1) == Ch.Dash && input.peek(2) == Ch.Greater &&
      stack.canShift(BlockAmp)) {
    input.advance()
    return input.acceptToken(BlockAmp)
  }

  if (input.next == Ch.Colon && input.peek(1) != Ch.Colon) {
    // `a ? b : c` asks a question and `x : Int32` declares a type, and both
    // spell the colon the same way. Only one of them can be waiting for the
    // middle of a ternary, so the parser is asked which is.
    if (stack.canShift(TernaryColon)) {
      input.advance()
      return input.acceptToken(TernaryColon)
    }
    // A declaration puts a space in front of its colon and a named argument
    // never does, which is Crystal's own rule and one the grammar cannot see.
    // What follows settles the rest, so that `foo :bar` still passes a symbol.
    if (stack.canShift(TypeColon)) {
      const spacedLeft = isSpace(input.peek(-1))
      const after = input.peek(1)
      const spelledAsType = spacedLeft && (isSpace(after) || startsType(after))
      if (spelledAsType || (!spacedLeft && !stack.canShift(Label))) {
        input.advance()
        return input.acceptToken(TypeColon)
      }
    }
  }

  // The quoted spelling of the same name. Where a type may stand the tokenizer
  // that reads strings never runs, so it is asked about here as well.
  if (input.next == Ch.Quote && stack.canShift(Label)) {
    const end = quotedLabelEnd(input)
    if (end > 0) {
      input.advance(end)
      return input.acceptToken(Label)
    }
  }

  // `name:` is a named argument and `Name::Other` is a path through two
  // constants. A regular token would take the longer match and read `A::B` as
  // the argument `A:` followed by the symbol `:B`, so the second colon is
  // looked at first.
  if (startsAWord(input)) {
    let pos = 0
    while (isWordChar(input.peek(pos))) pos++
    if (input.peek(pos) == Ch.Question || input.peek(pos) == Ch.Bang) pos++
    if (input.peek(pos) == Ch.Colon && input.peek(pos + 1) != Ch.Colon &&
        (stack.canShift(Label) || stack.canShift(sameLine))) {
      input.advance(pos + 1)
      return input.acceptToken(Label)
    }
  }

  // `def name=(v)` defines a setter. The `=` belongs to the name only when it
  // is written against it, which is a rule no grammar can see.
  if (startsAWord(input)) {
    let pos = 0
    while (isWordChar(input.peek(pos))) pos++
    if (input.peek(pos) == Ch.Equals) {
      const after = input.peek(pos + 1)
      if (after != Ch.Equals && after != Ch.Greater && after != Ch.Tilde &&
          stack.canShift(SetterName)) {
        input.advance(pos + 1)
        return input.acceptToken(SetterName)
      }
    }
  }

  // A `do` is the other spelling of the block the brace above opens, and it
  // goes to the same call for the same reason.
  if (matches(input, "do") && !isWordChar(input.peek(2)) && stack.canShift(ImplicitDo)) {
    input.advance(2)
    return input.acceptToken(ImplicitDo)
  }

  // `1..` runs to no end and `1 .. 5` runs to five. Whether the range has a
  // right-hand side is a question about what follows the dots, and the parser
  // would have to guess before it could see that far.
  if (input.next == Ch.Dot && input.peek(1) == Ch.Dot) {
    let pos = input.peek(2) == Ch.Dot ? 3 : 2
    while (input.peek(pos) == Ch.Space || input.peek(pos) == Ch.Tab) pos++
    const after = input.peek(pos)
    if (after == Ch.EOF || after == Ch.Newline || after == Ch.Return || after == Ch.ParenR ||
        after == Ch.BracketR || after == Ch.BraceR || after == Ch.Comma || after == Ch.Semicolon) {
      input.advance(input.peek(2) == Ch.Dot ? 3 : 2)
      return input.acceptToken(EndlessRangeOp)
    }
    return
  }

  if (!atStatementStart(input)) {
    for (const [word, term] of modifiers) {
      if (input.next != word.charCodeAt(0) || !matches(input, word)) continue
      if (isWordChar(input.peek(word.length)) || !stack.canShift(term)) break
      input.advance(word.length)
      return input.acceptToken(term)
    }
  }

  if (input.next == Ch.BraceL) {
    if (input.peek(1) == Ch.BraceL) return
    // `Set{1, 2}` is a collection with a name in front of it, and Crystal
    // writes the name against the brace. `Foo { }` with a space between them
    // is something else entirely.
    if (stack.canShift(LiteralBrace) && !isSpace(input.peek(-1))) {
      input.advance()
      return input.acceptToken(LiteralBrace)
    }
    // A block belongs to the call it was written after, and a brace that opens
    // a line was written after nothing.
    if (atLineStart(input)) return
    // Where a `&.` names the call, that call takes the block: the one it was
    // handed to has no slot left for it.
    if (stack.canShift(ImplicitBlockBrace)) {
      input.advance()
      return input.acceptToken(ImplicitBlockBrace)
    }
    if (!stack.canShift(BlockBrace)) return
    input.advance()
    return input.acceptToken(BlockBrace)
  }

  // The parenthesis after `def name` opens a parameter list, and the one after
  // anything else opens an expression. Only the first of those may stand where
  // a parameter list may stand, so the parser is asked which this is rather
  // than left to read `(x = 1)` both ways. Both belong to what precedes them,
  // so a parenthesis that opens a line belongs to neither.
  if (input.next != Ch.ParenL || atLineStart(input)) return
  if (stack.canShift(ParamParen)) {
    input.advance()
    return input.acceptToken(ParamParen)
  }
  // And the one that holds a generic's arguments is asked about before the one
  // that holds a call's, so that a type wins wherever a type may stand.
  if (stack.canShift(TypeParen)) {
    input.advance()
    return input.acceptToken(TypeParen)
  }
  // And the one that opens an argument list is told from the one that groups an
  // expression the same way: only after something that could be called.
  if (stack.canShift(ArgParen)) {
    input.advance()
    input.acceptToken(ArgParen)
  }
}, {contextual: true})
