// The grammar tests prove the tree is right. These prove the things a tree is
// for: that the highlighter attaches tags to it, that the indenter knows where
// a body sits, and that a body folds. A styleTags entry naming a node that does
// not exist is the classic silent failure here, so it is worth a test that
// looks at the classes rather than at the tree.

import {test} from "node:test"
import assert from "node:assert"
import {crystal, crystalLanguage} from "../dist/index.js"
import {highlightTree, tagHighlighter, tags as t} from "@lezer/highlight"
import {EditorState} from "@codemirror/state"
import {getIndentation, foldable, ensureSyntaxTree} from "@codemirror/language"

const probe = tagHighlighter([
  {tag: t.controlKeyword, class: "controlKeyword"},
  {tag: t.definitionKeyword, class: "definitionKeyword"},
  {tag: t.operatorKeyword, class: "operatorKeyword"},
  {tag: t.self, class: "self"},
  {tag: t.string, class: "string"},
  {tag: t.regexp, class: "regexp"},
  {tag: t.escape, class: "escape"},
  {tag: t.number, class: "number"},
  {tag: t.bool, class: "bool"},
  {tag: t.null, class: "null"},
  {tag: t.atom, class: "atom"},
  {tag: t.lineComment, class: "comment"},
  {tag: t.character, class: "character"},
  {tag: t.typeName, class: "typeName"},
  {tag: t.annotation, class: "annotation"},
  {tag: t.meta, class: "meta"},
  {tag: t.modifier, class: "modifier"},
  {tag: t.definition(t.className), class: "classDefinition"},
  {tag: t.className, class: "className"},
  {tag: t.definition(t.function(t.variableName)), class: "functionDefinition"},
  {tag: t.definition(t.variableName), class: "definition"},
  {tag: t.function(t.variableName), class: "functionCall"},
  {tag: t.function(t.propertyName), class: "methodCall"},
  {tag: t.special(t.propertyName), class: "instanceVariable"},
  {tag: t.special(t.variableName), class: "specialVariable"},
  {tag: t.standard(t.variableName), class: "standardVariable"},
  {tag: t.propertyName, class: "propertyName"},
  {tag: t.labelName, class: "labelName"},
  {tag: t.variableName, class: "variableName"},
  {tag: t.derefOperator, class: "deref"},
  {tag: t.definitionOperator, class: "assign"},
  {tag: t.updateOperator, class: "update"},
  {tag: t.special(t.brace), class: "interpolation"},
  {tag: t.operator, class: "operator"}
])

function classesFor(code: string) {
  const tree = crystalLanguage.parser.parse(code)
  const found: Array<[string, string]> = []
  highlightTree(tree, probe, (from, to, classes) => found.push([code.slice(from, to), classes]))
  return found
}

function has(code: string, text: string, cls: string) {
  const found = classesFor(code)
  const hit = found.find(([slice]) => slice === text)
  assert.ok(hit, `nothing highlighted for ${JSON.stringify(text)} in ${JSON.stringify(code)}`)
  assert.ok(
    hit![1].split(" ").includes(cls),
    `${JSON.stringify(text)} got ${hit![1]}, expected to include ${cls}`
  )
}

test("keywords, literals and comments carry tags", () => {
  has("def run\nend", "def", "definitionKeyword")
  has("if ready\nend", "if", "controlKeyword")
  has("x = a.as(Int32)", "as", "operatorKeyword")
  has("x = self", "self", "self")
  has('x = "hi"', '"hi"', "string")
  has("x = 42", "42", "number")
  has("x = true", "true", "bool")
  has("x = nil", "nil", "null")
  has("x = :name", ":name", "atom")
  has("x = 'a'", "'a'", "character")
  has("# a note\nx = 1", "# a note", "comment")
})

// The three things Crystal has that Ruby has none of, and the reason this
// grammar is its own rather than a dialect of the Ruby one.
test("a type, a macro and an annotation are each their own thing", () => {
  has("x : Int32 = 1", "Int32", "typeName")
  has("def f(n : String)\nend", "String", "typeName")
  has("x = {{ name }}", "{{", "meta")
  has("@[Flags]\nenum E\nend", "@[", "annotation")
  has("abstract def f", "abstract", "modifier")
})

test("a name is tagged by what is being said about it", () => {
  has("def greet\nend", "greet", "functionDefinition")
  has("class Point\nend", "Point", "classDefinition")
  has("x = Point.new", "Point", "className")
  has("run(now)", "run", "functionCall")
  has("list.append(x)", "append", "methodCall")
  has("x = person.name", "name", "propertyName")
  has("f(label: 1)", "label:", "labelName")
  has("def f(n)\nend", "n", "definition")
  has("@count = 1", "@count", "instanceVariable")
  has("x = $?", "$?", "specialVariable")
  has("puts __FILE__", "__FILE__", "standardVariable")
})

test("a word that trails a statement is still the keyword it looks like", () => {
  has("puts x if ready", "if", "controlKeyword")
  has("x = 1\nwhile ready do\nx\nend", "do", "controlKeyword")
  has("begin\nx\nrescue\ny\nend", "rescue", "controlKeyword")
})

test("a string keeps its escapes and the code inside it apart", () => {
  const found = classesFor('x = "a\\nb #{y} c"')
  assert.ok(
    found.some(([slice, cls]) => slice === "\\n" && cls.split(" ").includes("escape")),
    "an escape should be tagged as one"
  )
  assert.ok(
    found.some(([slice, cls]) => slice === "y" && cls.split(" ").includes("variableName")),
    "an interpolated expression should be code, not string"
  )
  assert.ok(
    found.some(([slice, cls]) => slice === '#{' && cls.split(" ").includes("interpolation")),
    "the opening of an interpolation should be marked"
  )
})

test("a pattern is not a division", () => {
  has("x = line =~ /ab/", "/", "regexp")
  has("x = a / b", "/", "operator")
})

test("operators are tagged by what they do", () => {
  has("x = a + b", "+", "operator")
  has("x = 1", "=", "assign")
  has("x += 1", "+=", "update")
  has("x = a.b", ".", "deref")
})

function indentAt(code: string, pos: number) {
  const state = EditorState.create({doc: code, extensions: [crystal()]})
  return getIndentation(state, pos)
}

test("a body indents and the word that closes it comes back out", () => {
  const code = "def main\n\nend\n"
  assert.equal(indentAt(code, code.indexOf("\n\n") + 1), 2)
  assert.equal(indentAt(code, code.indexOf("end")), 0)
})

test("a clause of a body sits at the indentation of what opened it", () => {
  const code = "if ready\n  run\nelse\n  stop\nend\n"
  assert.equal(indentAt(code, code.indexOf("else")), 0)
  assert.equal(indentAt(code, code.indexOf("stop")), 2)
})

test("a body folds", () => {
  const code = "def main\n  run\n  stop\nend\n"
  const state = EditorState.create({doc: code, extensions: [crystal()]})
  const range = foldable(state, 0, code.indexOf("\n"))
  assert.ok(range, "the body should be foldable")
})

test("only the line that opens a block has a fold", () => {
  const code = `class Robot
  MODEL = 7
  SERIES = 2

  def turn(side : Int32)
    @heading = side
    @moves = 1
  end

  def step(size : Int32)
    if size > 2
      speed = size
      speed *= 2
    else
      speed = 1
      speed *= 3
    end
    speed.times do |n|
      @moves = n
      @heading = n
    end
    speed
  rescue ArgumentError
    size = 0
    raise
  end
end

lib LibC
  fun rand : Int32
  fun srand(seed : UInt32)
end
`
  const created = EditorState.create({doc: code, extensions: [crystal()]})
  ensureSyntaxTree(created, code.length, 5000)
  const state = created.update({}).state
  const folding: string[] = []
  for (let i = 1; i <= state.doc.lines; i++) {
    const line = state.doc.line(i)
    if (foldable(state, line.from, line.to)) folding.push(line.text.trim())
  }
  assert.deepEqual(folding, ["class Robot", "def turn(side : Int32)", "def step(size : Int32)", "if size > 2", "speed.times do |n|", "lib LibC"])
})
