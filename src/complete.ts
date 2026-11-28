import {syntaxTree} from "@codemirror/language"
import {
  Completion,
  CompletionContext,
  CompletionResult,
  CompletionSource,
  completeFromList,
  ifNotIn,
  snippetCompletion
} from "@codemirror/autocomplete"
import type {SyntaxNode} from "@lezer/common"
import type {Text} from "@codemirror/state"

/// Snippets for the constructs written most often in Crystal.
export const snippets: readonly Completion[] = [
  snippetCompletion("def ${name}\n\t${}\nend", {label: "def", detail: "method", type: "keyword"}),
  snippetCompletion("def ${name}(${params}) : ${Type}\n\t${}\nend", {label: "def", detail: "method with types", type: "keyword"}),
  snippetCompletion("def self.${name}(${params})\n\t${}\nend", {label: "def", detail: "class method", type: "keyword"}),
  snippetCompletion("def initialize(${params})\n\t${}\nend", {label: "initialize", detail: "constructor", type: "keyword"}),
  snippetCompletion("class ${Name}\n\t${}\nend", {label: "class", detail: "definition", type: "keyword"}),
  snippetCompletion("class ${Name} < ${Parent}\n\t${}\nend", {label: "class", detail: "subclass", type: "keyword"}),
  snippetCompletion("struct ${Name}\n\t${}\nend", {label: "struct", detail: "definition", type: "keyword"}),
  snippetCompletion("module ${Name}\n\t${}\nend", {label: "module", detail: "definition", type: "keyword"}),
  snippetCompletion("enum ${Name}\n\t${Member}\nend", {label: "enum", detail: "definition", type: "keyword"}),
  snippetCompletion("record ${Name}, ${field} : ${Type}", {label: "record", detail: "definition", type: "keyword"}),
  snippetCompletion("if ${condition}\n\t${}\nend", {label: "if", detail: "block", type: "keyword"}),
  snippetCompletion("if ${condition}\n\t${}\nelse\n\t${}\nend", {label: "if", detail: "/ else block", type: "keyword"}),
  snippetCompletion("unless ${condition}\n\t${}\nend", {label: "unless", detail: "block", type: "keyword"}),
  snippetCompletion("case ${value}\nwhen ${match}\n\t${}\nelse\n\t${}\nend", {label: "case", detail: "/ when", type: "keyword"}),
  snippetCompletion("while ${condition}\n\t${}\nend", {label: "while", detail: "loop", type: "keyword"}),
  snippetCompletion("until ${condition}\n\t${}\nend", {label: "until", detail: "loop", type: "keyword"}),
  snippetCompletion("begin\n\t${}\nrescue ${error} : ${Exception}\n\t${}\nend", {label: "begin", detail: "/ rescue", type: "keyword"}),
  snippetCompletion("each do |${item}|\n\t${}\nend", {label: "each", detail: "do block", type: "method"}),
  snippetCompletion("map { |${item}| ${} }", {label: "map", detail: "block", type: "method"}),
  snippetCompletion("do |${item}|\n\t${}\nend", {label: "do", detail: "block", type: "keyword"}),
  snippetCompletion("->(${param} : ${Type}) { ${} }", {label: "->", detail: "proc", type: "keyword"})
]

const keywords = (
  "abstract alias annotation as as? asm begin break case class def do else elsif end ensure " +
  "enum false forall fun if in instance_sizeof is_a? lib macro module next nil nil? of out " +
  "pointerof private protected rescue responds_to? return select self sizeof struct super " +
  "then true type typeof uninitialized union unless until verbatim when while with yield " +
  "__FILE__ __LINE__ __DIR__"
)
  .split(" ")
  .map(label => ({label, type: "keyword"}))

// Methods and macros from the top level that are called without a receiver,
// the way keywords are.
const topLevelMethods = (
  "puts print p pp gets raise require include extend getter setter property getter? " +
  "property? class_getter class_setter class_property record loop spawn sleep rand " +
  "abort exit printf sprintf sprintf caller def_equals def_hash def_equals_and_hash " +
  "delegate forward_missing_to"
)
  .split(" ")
  .filter((name, i, all) => all.indexOf(name) == i)
  .map(label => ({label, type: "function"}))

const types = [
  "Array", "Bool", "Bytes", "Channel", "Char", "Class", "Comparable", "Deque", "Dir",
  "Enumerable", "Exception", "File", "Float", "Float32", "Float64", "Hash", "IO", "Indexable",
  "Int", "Int8", "Int16", "Int32", "Int64", "Int128", "Iterator", "JSON", "Math", "Mutex",
  "NamedTuple", "Nil", "Number", "Object", "Path", "Pointer", "Proc", "Process", "Random",
  "Range", "Reference", "Regex", "Set", "Slice", "StaticArray", "String", "String::Builder",
  "Struct", "Symbol", "Time", "Tuple", "UInt8", "UInt16", "UInt32", "UInt64", "UInt128",
  "URI", "Value", "Void", "YAML", "BigInt", "BigFloat", "BigDecimal",
  "ArgumentError", "DivisionByZeroError", "IndexError", "KeyError", "NilAssertionError",
  "NotImplementedError", "OverflowError", "RuntimeError", "TypeCastError"
].map(label => ({label, type: "class"}))

// Methods of the standard library types, offered after a `.`.
const memberMethods = [
  "abs", "all?", "any?", "as", "as?", "at", "bytes", "bytesize", "capitalize", "ceil",
  "chars", "chomp", "clamp", "clone", "compact", "compact_map", "concat", "count",
  "cycle", "delete", "delete_at", "digits", "divmod", "downcase", "downto", "dup", "each",
  "each_char", "each_cons", "each_slice", "each_with_index", "each_with_object", "empty?",
  "ends_with?", "even?", "fetch", "find", "find_index", "first", "first?", "flat_map",
  "flatten", "floor", "group_by", "gsub", "has_key?", "includes?", "index", "insert",
  "inspect", "is_a?", "join", "keys", "last", "last?", "lines", "map", "map_with_index",
  "match", "max", "max_by", "merge", "min", "min_by", "minmax", "negative?", "new",
  "nil?", "none?", "not_nil!", "odd?", "one?", "partition", "pop", "positive?", "product",
  "push", "reduce", "reject", "responds_to?", "reverse", "rjust", "ljust", "round",
  "sample", "scan", "select", "shift", "shuffle", "size", "skip", "slice", "sort",
  "sort_by", "split", "squeeze", "starts_with?", "step", "strip", "sub", "sum", "tally",
  "take_while", "skip_while", "first", "times", "to_a", "to_f", "to_h", "to_i", "to_i64",
  "to_s", "to_set", "to_u8", "transform_values", "tr", "try", "uniq", "unshift", "upcase",
  "upto", "values", "with_index", "with_object", "zero?", "zip"
]
  .filter((name, i, all) => all.indexOf(name) == i)
  .map(label => ({label, type: "method"}))

/// Keywords, the top-level methods and macros, the standard library types and
/// the snippets.
export const globalCompletion: CompletionSource = completeFromList([
  ...snippets, ...keywords, ...topLevelMethods, ...types
])

/// The common methods of the standard library types.
export const memberCompletion: CompletionSource = completeFromList(memberMethods)

// A method, type or macro body starts a fresh set of local variables. A block
// sees the variables around it, and its own parameters and variables stay
// inside it.
const methodScopes = new Set([
  "Program", "MethodDefinition", "SingletonMethodDefinition", "MacroDefinition",
  "FunDefinition", "ClassDefinition", "StructDefinition", "ModuleDefinition",
  "EnumDefinition", "LibDefinition"
])
const blockScopes = new Set(["BraceBlock", "DoBlock", "ImplicitBlock", "ProcLiteral"])
const typeDefinitions = new Set([
  "ClassDefinition", "StructDefinition", "ModuleDefinition", "EnumDefinition",
  "AnnotationDefinition", "LibDefinition", "UnionDefinition"
])

const noCompletion = [
  "String", "StringContent", "PercentLiteral", "Heredoc", "HeredocBody", "Regex", "Symbol",
  "SymbolLiteral", "QuotedSymbol", "Char", "LineComment", "MethodName", "ParameterName",
  "Label"
]

// Code inside `#{...}` is code, and the rest of a string is text.
function inLiteral(node: SyntaxNode) {
  for (let p: SyntaxNode | null = node; p; p = p.parent) {
    if (p.name == "Interpolation") return false
    if (p.name == "String" || p.name == "Regex" || p.name == "QuotedSymbol") return true
  }
  return false
}

type Def = {name: string, type: string, from: number}

function text(doc: Text, node: SyntaxNode) {
  return doc.sliceString(node.from, node.to)
}

// A local is named by a plain identifier. `def initialize(@name)` assigns an
// instance variable, which is offered after `@` instead.
function localName(doc: Text, node: SyntaxNode | null, out: Def[]) {
  if (!node) return
  if (node.name == "ParameterName") node = node.firstChild
  if (node && node.name == "Identifier") out.push({name: text(doc, node), type: "variable", from: node.from})
}

// A parameter list or a block's parameters. The default values are left out,
// because a block written there opens a scope of its own.
function gatherParameters(doc: Text, list: SyntaxNode, out: Def[]) {
  for (let ch = list.firstChild; ch; ch = ch.nextSibling) {
    if (ch.name == "ParameterName") localName(doc, ch, out)
    else if (ch.name == "Parameter" || ch.name == "SplatParameter" ||
             ch.name == "DoubleSplatParameter" || ch.name == "BlockParameter" ||
             ch.name == "DestructuredParameter") gatherParameters(doc, ch, out)
  }
}

// `x = 1`, `x : Int32 = 1` and the names in front of `a, b = 1, 2`.
function assignedName(doc: Text, target: SyntaxNode | null, out: Def[]) {
  if (!target) return
  if (target.name == "Identifier") localName(doc, target, out)
  else if (target.name == "SplatExpression") assignedName(doc, target.lastChild, out)
}

// The local variables and parameters declared directly in a scope. Nested
// scopes are left out, apart from the parameters of the scope itself.
function gatherLocals(doc: Text, scope: SyntaxNode): Def[] {
  const out: Def[] = []
  const visit = (node: SyntaxNode) => {
    for (let ch = node.firstChild; ch; ch = ch.nextSibling) {
      if (methodScopes.has(ch.name) || blockScopes.has(ch.name)) continue
      switch (ch.name) {
        case "ParameterList":
        case "BlockParameters":
          continue
        case "Assignment":
        case "OperatorAssignment":
        case "TypeDeclaration":
          assignedName(doc, ch.firstChild, out)
          break
        case "ExpressionStatement": {
          let hasAssignment = false
          for (let c = ch.firstChild; c; c = c.nextSibling) if (c.name == "Assignment") hasAssignment = true
          if (hasAssignment) {
            for (let c = ch.firstChild; c && c.name != "Assignment"; c = c.nextSibling) assignedName(doc, c, out)
          }
          break
        }
        case "RescueClause":
          // `rescue ex : ArgumentError` and `rescue ex`.
          for (let c = ch.firstChild; c && c.name != "Body"; c = c.nextSibling) {
            if (c.name == "Identifier") localName(doc, c, out)
          }
          break
      }
      visit(ch)
    }
  }
  for (const name of ["ParameterList", "BlockParameters"]) {
    const params = scope.getChild(name)
    if (params) gatherParameters(doc, params, out)
  }
  visit(scope)
  return out
}

// Macros that define methods: `getter name : String` and `property count = 0`.
const accessorMacros = /^(class_)?(getter|setter|property)[?!]?$/

function gatherAccessors(doc: Text, call: SyntaxNode, out: Def[]) {
  for (let ch = call.firstChild; ch; ch = ch.nextSibling) {
    let target: SyntaxNode | null = ch
    if (ch.name == "TypeDeclaration" || ch.name == "Assignment") target = ch.firstChild
    if (target?.name == "Identifier") out.push({name: text(doc, target), type: "method", from: target.from})
    else if (target?.name == "Symbol") {
      const name = text(doc, target).replace(/^:/, "")
      if (/^[a-z_]\w*$/.test(name)) out.push({name, type: "method", from: target.from})
    }
  }
}

// Methods, types and constants defined anywhere in the file. Crystal finds
// these by name across the whole program, so where they are written doesn't
// limit where they can be used.
function gatherGlobals(doc: Text, top: SyntaxNode, members: boolean): Def[] {
  const out: Def[] = []
  const cursor = top.cursor()
  do {
    const node = cursor.node
    if (node.name == "MethodName") {
      const name = text(doc, node)
      if (/^[A-Za-z_]/.test(name)) out.push({name, type: "method", from: node.from})
    } else if (node.name == "MethodCall" && node.firstChild?.name == "Identifier") {
      const callee = text(doc, node.firstChild)
      if (accessorMacros.test(callee)) gatherAccessors(doc, node, out)
      else if (callee == "record" && !members) {
        const name = node.getChild("Constant")
        if (name) out.push({name: text(doc, name), type: "class", from: name.from})
        gatherAccessors(doc, node, out)
      }
    } else if (members) {
      continue
    } else if (typeDefinitions.has(node.name)) {
      const names = node.getChildren("Constant")
      const last = names[names.length - 1]
      if (last) out.push({name: text(doc, last), type: "class", from: last.from})
    } else if (node.name == "AliasStatement" || node.name == "TypeDefinition") {
      const name = node.getChild("Constant")
      if (name) out.push({name: text(doc, name), type: "type", from: name.from})
    } else if ((node.name == "Assignment" || node.name == "TypeDeclaration") &&
               node.firstChild?.name == "Constant") {
      out.push({name: text(doc, node.firstChild), type: "constant", from: node.from})
    } else if (node.name == "ExpressionStatement" && node.parent?.name == "Body" &&
               node.parent.parent?.name == "EnumDefinition" && node.firstChild?.name == "Constant") {
      // An enum member written on its own: `Red`.
      out.push({name: text(doc, node.firstChild), type: "constant", from: node.from})
    }
  } while (cursor.next())
  return out
}

function gatherInstanceVariables(doc: Text, node: SyntaxNode): Def[] {
  let scope: SyntaxNode = node
  for (let p: SyntaxNode | null = node; p; p = p.parent) {
    scope = p
    if (typeDefinitions.has(p.name)) break
  }
  const out: Def[] = []
  const cursor = scope.cursor()
  do {
    if (cursor.name == "InstanceVariable" || cursor.name == "ClassVariable") {
      out.push({name: doc.sliceString(cursor.from, cursor.to), type: "variable", from: cursor.from})
    }
  } while (cursor.next())
  return out
}

function dedupe(defs: Def[], skip: (d: Def) => boolean): Completion[] {
  const seen = new Set<string>()
  const result: Completion[] = []
  for (const d of defs) {
    if (seen.has(d.name) || skip(d)) continue
    seen.add(d.name)
    result.push({label: d.name, type: d.type})
  }
  return result
}

function afterDot(doc: Text, from: number) {
  const before = doc.sliceString(Math.max(0, from - 2), from)
  return /\.$/.test(before) && !/\.\.$/.test(before)
}

/// Completes the names declared in the file. Local variables and parameters
/// are offered in the scope that declares them, once they have been declared.
/// Methods, types and constants are offered everywhere. After `@`, the
/// instance variables of the surrounding type are offered.
export const localCompletionSource: CompletionSource = (context: CompletionContext): CompletionResult | null => {
  const doc = context.state.doc
  const tree = syntaxTree(context.state)
  const inner = tree.resolveInner(context.pos, -1)
  if (noCompletion.includes(inner.name) || inLiteral(inner)) return null

  const ivar = context.matchBefore(/@{1,2}\w*$/)
  if (ivar) {
    const options = dedupe(gatherInstanceVariables(doc, inner), d => d.from == ivar.from)
    return {from: ivar.from, options, validFor: /^@{1,2}\w*$/}
  }

  const word = context.matchBefore(/[A-Za-z_]\w*[?!]?$/)
  if (!word && !context.explicit) return null
  const from = word ? word.from : context.pos
  const isMember = afterDot(doc, from)

  const defs: Def[] = []
  if (!isMember) {
    for (let p: SyntaxNode | null = inner; p; p = p.parent) {
      if (!blockScopes.has(p.name) && !methodScopes.has(p.name)) continue
      for (const d of gatherLocals(doc, p)) if (d.from < from) defs.push(d)
      if (methodScopes.has(p.name)) break
    }
  }
  defs.push(...gatherGlobals(doc, tree.topNode, isMember))

  return {
    from,
    options: dedupe(defs, d => d.from == from),
    validFor: /^\w*[?!]?$/
  }
}

/// Completes a method of the standard library types after a `.`.
export const memberMethodSource: CompletionSource = (context: CompletionContext) => {
  const inner = syntaxTree(context.state).resolveInner(context.pos, -1)
  if (noCompletion.includes(inner.name) || inLiteral(inner)) return null
  const word = context.matchBefore(/[A-Za-z_]\w*[?!]?$/)
  const from = word ? word.from : context.pos
  if (!afterDot(context.state.doc, from)) return null
  return memberCompletion(context)
}

/// Completes keywords, snippets, the standard library types and the top-level
/// methods, everywhere outside strings, comments, symbols and member access.
export const keywordSource: CompletionSource = ifNotIn(noCompletion, (context: CompletionContext) => {
  if (inLiteral(syntaxTree(context.state).resolveInner(context.pos, -1))) return null
  if (context.matchBefore(/@{1,2}\w*$/)) return null
  const word = context.matchBefore(/[A-Za-z_]\w*[?!]?$/)
  const from = word ? word.from : context.pos
  const before = context.state.doc.sliceString(Math.max(0, from - 2), from)
  if (afterDot(context.state.doc, from) || /::$/.test(before)) return null
  return globalCompletion(context)
})
