## 1.0.2

Only the line that opens a block has a fold arrow.

## 1.0.1

The README is restructured. This release is the first published from GitHub Actions, with npm provenance.

## 1.0.0

This is Exercism's first release of the package, published as
`@exercism/codemirror-lang-crystal`. It adds completion of keywords, standard
library types and their methods, snippets and the names declared in the file,
and parses `!~`, a `when :-` branch after another `when` branch, and bare proc
types on parameters.

## 0.5.0 (2026-08-27)

### The corpus has a sieve

`npm run clean` puts every file to `crystal tool format --check` through
`tools/crystal-oracle.sh`, and moves out the 55 it reports a syntax error on.
Nothing else it says counts: a file that parses and is spelled some other way
than the formatter spells it is Crystal, and turning it down would be a house
style deciding what the language is.

Crystal parses a macro body without expanding it, so it turns down far less
than a compiler would. That is the right side to err on here, because what a
macro builds depends on the rest of the program and a highlighter has one file.

18 998 files: 96.32% clean, where the same grammar read 96.19% of the corpus
before the sieve.

## 0.4.0 (2026-08-27)

### The grammar learned

A macro writes half of Crystal, and it may stand in more places than this
parser let it.

- the symbol a macro names whole. `getter :{{property.id}}` declares one reader
  per property, and the colon is handed over on its own so the macro can follow
  it.
- the mark and the equals behind a name a macro spells out.
  `def {{name.id}}? : Bool` asks a question and `def {{name.id}}=(value)` sets,
  and the same two endings go on a name a macro is spliced into the middle of:
  `def v{{v.id}}?`.
- a spliced name as the whole of a method's name, and as what a singleton
  method is defined on. `def Int{{ int }}.new` gives a constructor to every
  size at once, and `def to_{{type.id}}(v) : Int32` names its return type.
- a macro behind the shorthand dot. `when .{{ivar.name}}?` asks the value one
  question per instance variable.
- the named arguments a macro hands on. `@[HTTP::Param({{**options}})]` passes
  them and nothing else.
- a fresh macro variable given a type, so `rescue %ex : {{klass.id}}` reads.
- a block parameter named after a word the language spells out, which is how
  `node.whens.each do |when|` walks the branches of a case.

19053 files: 95.77% clean before, 96.19% after.

## 0.1.1 (2026-08-06)

The repository link, which npm renders as a link and a browser cannot follow
with `git+` in front of it.

## 0.1.0 (unreleased)

### First release

Crystal language support: a Lezer grammar covering Crystal 1.x, plus
highlighting, folding, indentation and completion.

What CodeMirror had for Crystal until now is the stream mode in
`@codemirror/legacy-modes`, ported from CodeMirror 5. A stream mode reads a
line at a time and hands back a colour per token, which is enough to tell a
keyword from a string and not enough to tell anything from its place: there is
no tree, so nothing folds by structure, nothing indents by structure, and
`Int32?` is a name and a question mark rather than a type.

The grammar started as the Ruby one in `@codincod/codemirror-lang-ruby`,
because Crystal borrows Ruby's surface. What it does not borrow is most of the
work: types are their own language reached from the places a type may stand,
macros are a program about the program, and a `lib` is C. The README says what
that came to.

Measured against the Crystal compiler, its standard library and the shards
people depend on, 97.04% of files parse with no error node.
