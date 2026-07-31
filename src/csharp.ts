import {parser} from "./parser.js"
import {
  LRLanguage,
  LanguageSupport,
  indentNodeProp,
  foldNodeProp,
  foldInside,
  delimitedIndent,
  TreeIndentContext
} from "@codemirror/language"
import {styleTags, tags as t} from "@lezer/highlight"
import {completeFromList, CompletionSource} from "@codemirror/autocomplete"

// C# indents a switch twice: once for the labels, and once again for what
// follows a label. The brace itself is the only thing at the switch's own
// indentation.
function switchIndent(context: TreeIndentContext) {
  const after = context.textAfter
  if (/^\s*\}/.test(after)) return context.baseIndent
  if (/^\s*(case\b|default\b)/.test(after)) return context.baseIndent + context.unit
  return context.baseIndent + 2 * context.unit
}

const braced =
  "Block MemberBlock NamespaceBody AccessorList EnumBody InitializerExpression " +
  "PropertySubpatterns SwitchExpression"

const bracketed = "ArgumentList ParameterList TupleExpression TupleType TypeArguments"

const squared = "ElementBracket BracketParameters CollectionExpression ListPattern AttributeList"

export const csharpLanguage = LRLanguage.define({
  name: "csharp",
  parser: parser.configure({
    props: [
      indentNodeProp.add({
        [braced]: delimitedIndent({closing: "}"}),
        SwitchBlock: switchIndent,
        [bracketed]: delimitedIndent({closing: ")"}),
        [squared]: delimitedIndent({closing: "]"}),
        BlockComment: () => null
      }),
      foldNodeProp.add({
        [braced]: foldInside,
        "SwitchBlock TypeArguments": foldInside,
        [squared]: foldInside,
        "BlockComment DocComment": foldInside
      }),
      styleTags({
        "class struct interface enum record delegate namespace using event operator":
          t.definitionKeyword,
        "extern alias global": t.definitionKeyword,
        "if else switch case default while do for foreach break continue return goto":
          t.controlKeyword,
        "try catch finally throw yield when lock": t.controlKeyword,
        "public private protected internal static readonly sealed const volatile new": t.modifier,
        "override abstract virtual unsafe implicit explicit partial async required file": t.modifier,
        "scoped params ref out in fixed where notnull unmanaged": t.modifier,
        "get set init add remove": t.modifier,
        "is as await checked unchecked stackalloc with": t.operatorKeyword,
        "typeof sizeof nameof default": t.operatorKeyword,
        "and or not": t.operatorKeyword,
        "from let join on equals into orderby ascending descending select group by":
          t.controlKeyword,
        "this base": t.self,
        null: t.null,
        Boolean: t.bool,
        Var: t.definitionKeyword,
        Discard: t.atom,
        IntegerLiteral: t.integer,
        FloatLiteral: t.float,
        CharLiteral: t.character,
        "String VerbatimString InterpolatedString VerbatimInterpolatedString RawString": t.string,
        "StringStart StringEnd VerbatimStart VerbatimEnd": t.string,
        "InterpolatedStart InterpolatedEnd VerbatimInterpolatedStart VerbatimInterpolatedEnd":
          t.string,
        "StringContent VerbatimContent InterpolatedContent VerbatimInterpolatedContent": t.string,
        Escape: t.escape,
        InterpolationOpen: t.special(t.brace),
        FormatSpec: t.special(t.string),
        LineComment: t.lineComment,
        BlockComment: t.blockComment,
        DocComment: t.docComment,
        Directive: t.processingInstruction,
        AttributeList: t.meta,
        "Attribute/TypeName Attribute/ScopedTypeName/TypeName": t.special(t.propertyName),
        PredefinedType: t.standard(t.typeName),
        TypeName: t.typeName,
        "ClassDeclaration/Definition StructDeclaration/Definition": t.definition(t.className),
        "InterfaceDeclaration/Definition RecordDeclaration/Definition": t.definition(t.className),
        "EnumDeclaration/Definition DelegateDeclaration/Definition": t.definition(t.typeName),
        "TypeParameter/Definition": t.definition(t.typeName),
        "MethodDeclaration/Definition LocalFunction/Definition": t.definition(
          t.function(t.variableName)
        ),
        "ConstructorDeclaration/Definition DestructorDeclaration/Definition": t.definition(
          t.function(t.className)
        ),
        "PropertyDeclaration/Definition EventDeclaration/Definition": t.definition(t.propertyName),
        "EnumMember/Definition": t.definition(t.propertyName),
        "Parameter/Definition": t.definition(t.variableName),
        "VariableDeclarator/Definition": t.definition(t.variableName),
        Definition: t.definition(t.variableName),
        "Invocation/Identifier": t.function(t.variableName),
        "Invocation/MemberAccess/PropertyName": t.function(t.propertyName),
        "Invocation/MemberAccess/GenericName/PropertyName": t.function(t.propertyName),
        PropertyName: t.propertyName,
        ArgumentName: t.labelName,
        Label: t.labelName,
        Identifier: t.variableName,
        ArithOp: t.arithmeticOperator,
        LogicOp: t.logicOperator,
        BitOp: t.bitwiseOperator,
        CompareOp: t.compareOperator,
        UpdateOp: t.updateOperator,
        AssignOp: t.definitionOperator,
        "=": t.definitionOperator,
        Arrow: t.definitionOperator,
        "< >": t.angleBracket,
        "( )": t.paren,
        "[ ]": t.squareBracket,
        "{ }": t.brace,
        ". ?. ::": t.derefOperator,
        "..": t.operator,
        "? : ^": t.operator,
        ", ;": t.separator
      })
    ]
  }),
  languageData: {
    commentTokens: {line: "//", block: {open: "/*", close: "*/"}},
    closeBrackets: {brackets: ["(", "[", "{", "'", '"']},
    indentOnInput: /^\s*(\}|\)|\]|case\s|default:)$/
  }
})

const keywords = (
  "abstract as base bool break byte case catch char checked class const continue decimal " +
  "default delegate do double else enum event explicit extern false finally fixed float for " +
  "foreach goto if implicit in int interface internal is lock long namespace new null object " +
  "operator out override params private protected public readonly ref return sbyte sealed " +
  "short sizeof stackalloc static string struct switch this throw true try typeof uint ulong " +
  "unchecked unsafe ushort using virtual void volatile while var record init required file " +
  "async await yield partial nameof when where global dynamic nint nuint scoped with and or not"
)
  .split(" ")
  .map(label => ({label, type: "keyword"}))

// The corner of the base class library somebody reaches for without looking it
// up, which is the half worth proposing.
const types = [
  "String", "Int32", "Int64", "Double", "Decimal", "Boolean", "Char", "Byte", "Object",
  "List", "Dictionary", "HashSet", "Queue", "Stack", "Array", "IEnumerable", "ICollection",
  "IList", "IDictionary", "IReadOnlyList", "IComparable", "IEquatable", "IDisposable",
  "Task", "ValueTask", "CancellationToken", "Exception", "ArgumentException",
  "InvalidOperationException", "NotImplementedException", "Console", "Math", "DateTime",
  "TimeSpan", "Guid", "Regex", "StringBuilder", "Stream", "File", "Path", "Directory",
  "Func", "Action", "Predicate", "Nullable", "Tuple", "KeyValuePair", "Span", "Memory",
  "LinkedList", "SortedDictionary", "Convert", "Enumerable", "Encoding", "Random"
].map(label => ({label, type: "type"}))

const methods = [
  "WriteLine", "ReadLine", "Write", "ToString", "Parse", "TryParse", "Length", "Count",
  "Add", "Remove", "Contains", "IndexOf", "Substring", "Split", "Join", "Replace", "Trim",
  "ToUpper", "ToLower", "Select", "Where", "OrderBy", "OrderByDescending", "GroupBy",
  "First", "FirstOrDefault", "Last", "Any", "All", "Sum", "Min", "Max", "Average",
  "ToArray", "ToList", "ToDictionary", "Aggregate", "Zip", "Skip", "Take", "Reverse",
  "Equals", "GetHashCode", "GetType", "Format", "Concat", "Sort", "Clear"
].map(label => ({label, type: "method"}))

/// Autocompletion for C#'s keywords and the parts of the base class library
/// that are used often enough to be worth proposing.
export const csharpCompletion: CompletionSource = completeFromList([
  ...keywords,
  ...types,
  ...methods
])

/// C# language support, with completion for keywords and the base class
/// library.
export function csharp() {
  return new LanguageSupport(csharpLanguage, [
    csharpLanguage.data.of({autocomplete: csharpCompletion})
  ])
}

export {parser}
