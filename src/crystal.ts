import {parser} from "./parser.js"
import {
  LRLanguage,
  LanguageSupport,
  indentNodeProp,
  foldNodeProp,
  foldInside,
  delimitedIndent,
  continuedIndent,
  TreeIndentContext
} from "@codemirror/language"
import {styleTags, tags as t} from "@lezer/highlight"
import {completeFromList, CompletionSource} from "@codemirror/autocomplete"

// A Crystal body is opened by a word and closed by `end`, so there is no
// bracket to hang the indentation on. What decides it is the first word of the
// line being typed: `end`, `else`, `elsif`, `when`, `in`, `rescue` and `ensure`
// belong to the opener rather than to the body, and come back out.
const dedenting = /^\s*(end\b|else\b|elsif\b|when\b|in\b|rescue\b|ensure\b|\})/

function bodyIndent(context: TreeIndentContext) {
  const base = context.lineIndent(context.node.from)
  return dedenting.test(context.textAfter) ? base : base + context.unit
}

const worded =
  "MethodDefinition SingletonMethodDefinition MacroDefinition ClassDefinition " +
  "StructDefinition ModuleDefinition EnumDefinition AnnotationDefinition " +
  "LibDefinition UnionDefinition FunDefinition IfStatement UnlessStatement " +
  "WhileStatement UntilStatement CaseStatement SelectStatement BeginStatement DoBlock"

const clauses = "ElsifClause ElseClause WhenClause InClause RescueClause EnsureClause"

const foldable =
  "MethodDefinition SingletonMethodDefinition MacroDefinition ClassDefinition " +
  "StructDefinition ModuleDefinition EnumDefinition AnnotationDefinition " +
  "LibDefinition UnionDefinition FunDefinition IfStatement UnlessStatement " +
  "WhileStatement UntilStatement CaseStatement SelectStatement BeginStatement " +
  "DoBlock Body BodyWithRescue LibBody"

export const crystalLanguage = LRLanguage.define({
  name: "crystal",
  parser: parser.configure({
    props: [
      indentNodeProp.add({
        [worded]: bodyIndent,
        [clauses]: context => context.baseIndent + context.unit,
        "BraceBlock ImplicitBlock HashLiteral Interpolation MacroExpression": delimitedIndent({closing: "}"}),
        "ParameterList ArgumentList FunParameters ParenthesizedExpression":
          delimitedIndent({closing: ")"}),
        "ArrayLiteral Annotation": delimitedIndent({closing: "]"}),
        "BinaryExpression Assignment": continuedIndent()
      }),
      foldNodeProp.add({
        [foldable]: foldInside,
        "BraceBlock ImplicitBlock HashLiteral MacroExpression": foldInside,
        ArrayLiteral: foldInside
      }),
      styleTags({
        "def class module struct enum lib annotation union macro fun alias type":
          t.definitionKeyword,
        "abstract private protected forall": t.modifier,
        "if elsif else unless case when in while until do then break next select":
          t.controlKeyword,
        "return yield begin rescue ensure end with": t.controlKeyword,
        "ModIf ModUnless ModWhile ModUntil": t.controlKeyword,
        "RescueWord ModRescue": t.controlKeyword,
        "of out as as? is_a? proc": t.operatorKeyword,
        "sizeof instance_sizeof alignof instance_alignof offsetof pointerof typeof":
          t.operatorKeyword,
        "uninitialized asm": t.operatorKeyword,
        "self super SelfWord": t.self,
        nil: t.null,
        "true false": t.bool,
        "Integer Float": t.number,
        "String PercentLiteral": t.string,
        Char: t.character,
        "StringStart StringEnd StringContent": t.string,
        "Heredoc HeredocBody": t.string,
        "Regex RegexStart RegexEnd": t.regexp,
        "Symbol SymbolLiteral": t.atom,
        "SymbolStart QuotedSymbol/StringContent": t.atom,
        Escape: t.escape,
        InterpolationStart: t.special(t.brace),
        LineComment: t.lineComment,
        "MacroControl MacroExpStart MacroExpEnd SplicedMacroStart": t.meta,
        "AnnotationStart Annotation/Constant": t.annotation,
        "__FILE__ __LINE__ __DIR__ __END_LINE__": t.standard(t.variableName),
        Constant: t.className,
        "ClassDefinition/Constant StructDefinition/Constant ModuleDefinition/Constant":
          t.definition(t.className),
        "EnumDefinition/Constant LibDefinition/Constant AnnotationDefinition/Constant":
          t.definition(t.className),
        "TypeName/Constant TypeName/self": t.typeName,
        "TypeParameter/Constant Forall/Constant": t.definition(t.typeName),
        "MethodName/Identifier MethodName/Constant": t.definition(t.function(t.variableName)),
        "MethodName/SetterName MethodName/IndexName": t.definition(t.function(t.variableName)),
        "FunDeclaration/Identifier FunDefinition/Identifier":
          t.definition(t.function(t.variableName)),
        "CommandHashEntry/Label ShorthandEntry/Label NamedTypeArgument/Label": t.labelName,
        "MethodCall/Identifier": t.function(t.variableName),
        "MethodCall/MemberExpression/Identifier": t.function(t.propertyName),
        "ParameterName/Identifier ExternalName/Identifier": t.definition(t.variableName),
        FieldName: t.definition(t.variableName),
        "MemberExpression/Identifier ScopeExpression/Identifier ImplicitCall/Identifier":
          t.propertyName,
        Label: t.labelName,
        InstanceVariable: t.special(t.propertyName),
        ClassVariable: t.special(t.propertyName),
        GlobalVariable: t.special(t.variableName),
        Underscore: t.special(t.variableName),
        Identifier: t.variableName,
        "= SetterName/=": t.definitionOperator,
        OpAssign: t.updateOperator,
        "CompareOp EqualOp MatchOp BitOp ShiftOp AndOp OrOp PowOp UnaryOp WrapOp":
          t.operator,
        "FloorDiv UnaryMethodName RangeOp EndlessRangeOp": t.operator,
        '+ - "*" "/" % < > "!" ~ ^ & | ? BlockParamsEnd IndexQuestion': t.operator,
        "-> =>": t.punctuation,
        "( )": t.paren,
        "ParamParen ArgParen TypeParen": t.paren,
        "[ ]": t.squareBracket,
        "{ } BlockBrace": t.brace,
        ". ::": t.derefOperator,
        ", ; TypeComma": t.separator,
        "TypeColon TernaryColon": t.punctuation
      })
    ]
  }),
  languageData: {
    commentTokens: {line: "#"},
    closeBrackets: {brackets: ["(", "[", "{", "'", '"', "`"]},
    indentOnInput: /^\s*(end|else|elsif|when|in|rescue|ensure|\}|\)|\])$/
  }
})

const keywords = (
  "abstract alias annotation as asm begin break case class def do else elsif end ensure " +
  "enum extend false for forall fun if in include instance_sizeof is_a? lib macro module " +
  "next nil of offsetof out pointerof private protected require rescue return select self " +
  "sizeof struct super then true type typeof uninitialized union unless until verbatim " +
  "when while with yield getter setter property record puts pp raise spawn"
)
  .split(" ")
  .map(label => ({label, type: "keyword"}))

// The types somebody reaches for without looking them up, which is the half of
// the standard library worth proposing.
const types = [
  "Array", "Bool", "Bytes", "Channel", "Char", "Class", "Comparable", "Deque", "Dir",
  "Enumerable", "Exception", "File", "Float", "Float32", "Float64", "Hash", "IO", "Indexable",
  "Int", "Int8", "Int16", "Int32", "Int64", "Int128", "Iterator", "JSON", "Math", "Mutex",
  "NamedTuple", "Nil", "Number", "Object", "Path", "Pointer", "Proc", "Process", "Random",
  "Range", "Reference", "Regex", "Set", "Slice", "StaticArray", "String", "StringBuilder",
  "Struct", "Symbol", "Time", "Tuple", "UInt8", "UInt16", "UInt32", "UInt64", "UInt128",
  "URI", "Value", "Void", "YAML",
  "ArgumentError", "DivisionByZeroError", "IndexError", "KeyError", "NilAssertionError",
  "NotImplementedError", "OverflowError", "RuntimeError", "TypeCastError"
].map(label => ({label, type: "class"}))

const methods = [
  "abs", "all?", "any?", "as", "as?", "at", "chars", "chomp", "compact", "count", "dup",
  "each", "each_with_index", "each_with_object", "empty?", "find", "first", "flat_map",
  "flatten", "gsub", "includes?", "index", "inspect", "join", "keys", "last", "map",
  "map_with_index", "max", "max_by", "min", "min_by", "new", "nil?", "not_nil!", "partition",
  "pop", "push", "reduce", "reject", "responds_to?", "reverse", "select", "shift", "size",
  "sort", "sort_by", "split", "strip", "sum", "to_a", "to_f", "to_h", "to_i", "to_json",
  "to_s", "to_slice", "to_unsafe", "try", "uniq", "unshift", "upcase", "values", "zip"
].map(label => ({label, type: "method"}))

/// Autocompletion for Crystal's keywords and the parts of the standard library
/// that are reached for often enough to be worth proposing.
export const crystalCompletion: CompletionSource = completeFromList([
  ...keywords,
  ...types,
  ...methods
])

/// Crystal language support, with completion for keywords and the standard
/// library.
export function crystal() {
  return new LanguageSupport(crystalLanguage, [
    crystalLanguage.data.of({autocomplete: crystalCompletion})
  ])
}

export {parser}
