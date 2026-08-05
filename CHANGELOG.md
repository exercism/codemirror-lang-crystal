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
