// These tests put the cursor at the `§` in a piece of code and ask every
// completion source of the language which names it offers there.

import {test} from "node:test"
import assert from "node:assert"
import {crystal} from "../dist/index.js"
import {EditorState} from "@codemirror/state"
import {ensureSyntaxTree} from "@codemirror/language"
import {CompletionContext} from "@codemirror/autocomplete"
import type {CompletionResult, CompletionSource} from "@codemirror/autocomplete"

function optionsAt(code: string, explicit = false) {
  const pos = code.indexOf("§")
  const doc = code.slice(0, pos) + code.slice(pos + 1)
  let state = EditorState.create({doc, extensions: [crystal()]})
  // EditorState.create parses for a short time only, so a test under load can
  // see half a tree. Finish the parse, then take the state that holds it.
  ensureSyntaxTree(state, doc.length, 5000)
  state = state.update({}).state
  const context = new CompletionContext(state, pos, explicit)
  const sources = state.languageDataAt<CompletionSource>("autocomplete", pos)
  const labels: string[] = []
  for (const source of sources) {
    const result = source(context) as CompletionResult | null
    if (result) for (const option of result.options) labels.push(option.label)
  }
  return labels
}

test("keywords, snippets, types and top-level methods are offered", () => {
  const labels = optionsAt("x = 1\nwh§")
  for (const name of ["while", "def", "struct", "Int32", "puts", "getter"]) {
    assert.ok(labels.includes(name), name)
  }
})

test("a method's parameters and locals are offered inside it", () => {
  const labels = optionsAt("def score(word : String, bonus = 0) : Int32\n  total = 1\n  t§\nend")
  for (const name of ["word", "bonus", "total", "score"]) assert.ok(labels.includes(name), name)
})

test("a local is offered once it has been assigned", () => {
  const labels = optionsAt("def run\n  a§\n  later = 1\nend")
  assert.ok(!labels.includes("later"))
})

test("a typed declaration declares a local", () => {
  const labels = optionsAt("def run\n  count : Int32 = 0\n  c§\nend")
  assert.ok(labels.includes("count"))
})

test("a method body doesn't see the locals around it", () => {
  const labels = optionsAt("outer = 1\ndef run\n  o§\nend")
  assert.ok(!labels.includes("outer"))
})

test("a block sees the locals around it, and keeps its own parameters", () => {
  const inside = optionsAt("def run(list)\n  sum = 0\n  list.each { |item| s§ }\n  i\nend")
  assert.ok(inside.includes("sum"))
  assert.ok(inside.includes("item"))
  const after = optionsAt("def run(list)\n  sum = 0\n  list.each { |item| s }\n  i§\nend")
  assert.ok(!after.includes("item"))
})

test("do block parameters are offered inside the block", () => {
  const labels = optionsAt("[1, 2].each_with_index do |value, index|\n  v§\nend")
  assert.ok(labels.includes("value"))
  assert.ok(labels.includes("index"))
})

test("methods, types and constants defined anywhere are offered", () => {
  const labels = optionsAt(
    "module Game\n  LIMIT = 3\n  struct Robot\n    def go\n      m§\n    end\n\n    def move\n    end\n  end\n\n" +
    "  enum Colour\n    Red\n    Green = 2\n  end\nend"
  )
  for (const name of ["move", "go", "Robot", "Game", "LIMIT", "Colour", "Red", "Green"]) {
    assert.ok(labels.includes(name), name)
  }
})

test("getter, property and record declare names", () => {
  const labels = optionsAt(
    "record Point, x : Int32, y : Int32\nclass Clock\n  getter hours : Int32\n  property minutes = 0\n" +
    "  def to_s\n    h§\n  end\nend"
  )
  for (const name of ["Point", "x", "y", "hours", "minutes"]) assert.ok(labels.includes(name), name)
})

test("the variable named by rescue is offered", () => {
  const labels = optionsAt("def run\n  begin\n  rescue err : ArgumentError\n    e§\n  end\nend")
  assert.ok(labels.includes("err"))
})

test("instance variables of the type are offered after @", () => {
  const labels = optionsAt(
    "class Clock\n  def initialize(@minutes : Int32)\n    @hours = 0\n  end\n  def to_s\n    @§\n  end\nend"
  )
  assert.ok(labels.includes("@hours"))
  assert.ok(labels.includes("@minutes"))
  assert.ok(!labels.includes("while"))
})

test("an instance variable parameter is not offered as a local", () => {
  const labels = optionsAt("class Clock\n  def initialize(@minutes : Int32)\n    m§\n  end\nend")
  assert.ok(!labels.includes("minutes"))
})

test("after a dot, methods are offered and keywords and locals are not", () => {
  const labels = optionsAt("list = [1]\nlist.ma§")
  assert.ok(labels.includes("map"))
  assert.ok(!labels.includes("while"))
  assert.ok(!labels.includes("list"))
})

test("nothing is offered inside a string, a char or a comment", () => {
  assert.deepEqual(optionsAt('name = 1\nx = "na§"'), [])
  assert.deepEqual(optionsAt("name = 1\n# na§"), [])
})

test("code inside an interpolation is completed", () => {
  const labels = optionsAt('name = 1\nx = "hi #{na§}"')
  assert.ok(labels.includes("name"))
})
