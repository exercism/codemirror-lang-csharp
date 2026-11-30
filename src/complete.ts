import {syntaxTree} from "@codemirror/language"
import {
  Completion,
  CompletionContext,
  CompletionResult,
  CompletionSource,
  completeFromList,
  snippetCompletion as snip
} from "@codemirror/autocomplete"
import {SyntaxNode, NodeWeakMap, IterMode} from "@lezer/common"
import type {Text} from "@codemirror/state"
import {onlyAtCursor} from "./typed-word"

/// Snippets for the constructs people type most often. The labels follow the
/// shortcuts Visual Studio uses (`cw`, `prop`, `ctor`, `foreach`), so they come
/// up under the words C# programmers already reach for.
export const snippets: readonly Completion[] = [
  snip("class ${Name}\n{\n\t${}\n}", {label: "class", detail: "definition", type: "keyword"}),
  snip("interface ${IName}\n{\n\t${}\n}", {label: "interface", detail: "definition", type: "keyword"}),
  snip("record ${Name}(${});", {label: "record", detail: "definition", type: "keyword"}),
  snip("struct ${Name}\n{\n\t${}\n}", {label: "struct", detail: "definition", type: "keyword"}),
  snip("enum ${Name}\n{\n\t${}\n}", {label: "enum", detail: "definition", type: "keyword"}),
  snip("public ${void} ${Name}(${})\n{\n\t${}\n}", {label: "method", detail: "definition", type: "keyword"}),
  snip("public static ${void} ${Name}(${})\n{\n\t${}\n}", {label: "static", detail: "method definition", type: "keyword"}),
  snip("public ${Name}(${})\n{\n\t${}\n}", {label: "ctor", detail: "constructor", type: "keyword"}),
  snip("public ${int} ${Name} { get; set; }", {label: "prop", detail: "property", type: "keyword"}),
  snip("if (${})\n{\n\t${}\n}", {label: "if", detail: "block", type: "keyword"}),
  snip("if (${})\n{\n\t${}\n}\nelse\n{\n\t${}\n}", {label: "if", detail: "/ else block", type: "keyword"}),
  snip("else\n{\n\t${}\n}", {label: "else", detail: "block", type: "keyword"}),
  snip("for (var ${i} = 0; ${i} < ${length}; ${i}++)\n{\n\t${}\n}", {label: "for", detail: "loop", type: "keyword"}),
  snip("foreach (var ${item} in ${collection})\n{\n\t${}\n}", {label: "foreach", detail: "loop", type: "keyword"}),
  snip("while (${})\n{\n\t${}\n}", {label: "while", detail: "loop", type: "keyword"}),
  snip("do\n{\n\t${}\n} while (${});", {label: "do", detail: "loop", type: "keyword"}),
  snip("switch (${})\n{\n\tcase ${}:\n\t\t${}\n\t\tbreak;\n\tdefault:\n\t\tbreak;\n}", {label: "switch", detail: "statement", type: "keyword"}),
  snip("switch\n{\n\t${} => ${},\n\t_ => ${}\n}", {label: "switch", detail: "expression", type: "keyword"}),
  snip("try\n{\n\t${}\n}\ncatch (${Exception} ${e})\n{\n\t${}\n}", {label: "try", detail: "/ catch block", type: "keyword"}),
  snip("try\n{\n\t${}\n}\nfinally\n{\n\t${}\n}", {label: "try", detail: "/ finally block", type: "keyword"}),
  snip("using ${System};", {label: "using", detail: "directive", type: "keyword"}),
  snip("namespace ${Name};", {label: "namespace", detail: "file scoped", type: "keyword"}),
  snip("Console.WriteLine(${});", {label: "cw", detail: "Console.WriteLine", type: "keyword"}),
  snip("throw new ${NotImplementedException}(${});", {label: "throw", detail: "new exception", type: "keyword"})
]

// Nodes that hold names of their own. When the cursor is inside one, the names
// it holds are in scope, and nothing outside it can see them.
const scopeNodes = new Set([
  "SourceFile", "NamespaceBody", "MemberBlock", "Block", "SwitchBlock", "SwitchArm",
  "ClassDeclaration", "StructDeclaration", "InterfaceDeclaration", "RecordDeclaration",
  "EnumDeclaration", "DelegateDeclaration",
  "MethodDeclaration", "ConstructorDeclaration", "DestructorDeclaration", "LocalFunction",
  "OperatorDeclaration", "ConversionOperatorDeclaration", "IndexerDeclaration", "Accessor",
  "LambdaExpression", "AnonymousMethod", "QueryExpression",
  "ForStatement", "ForEachStatement", "UsingStatement", "FixedStatement", "CatchClause"
])

// For each node that can hold a Definition, the kind of completion its name
// becomes. A declaration's own name belongs to the scope around it, so it is
// skipped when the declaration itself is the scope being read.
const definitionKinds: {[parent: string]: string} = {
  ClassDeclaration: "class",
  StructDeclaration: "class",
  RecordDeclaration: "class",
  InterfaceDeclaration: "interface",
  EnumDeclaration: "enum",
  DelegateDeclaration: "type",
  TypeParameter: "type",
  EnumMember: "enum",
  MethodDeclaration: "method",
  LocalFunction: "function",
  PropertyDeclaration: "property",
  EventDeclaration: "property",
  UsingDirective: "namespace",
  Parameter: "variable",
  VariableDeclarator: "variable",
  DeclarationExpression: "variable",
  DeclarationPattern: "variable",
  VarPattern: "variable",
  TupleDesignation: "variable",
  PropertyPattern: "variable",
  PositionalPattern: "variable",
  ListPattern: "variable",
  ForEachStatement: "variable",
  CatchFilter: "variable",
  LambdaExpression: "variable",
  FromClause: "variable",
  LetClause: "variable",
  JoinClause: "variable",
  QueryExpression: "variable"
}

const ownName = new Set([
  "ClassDeclaration", "StructDeclaration", "RecordDeclaration", "InterfaceDeclaration",
  "EnumDeclaration", "DelegateDeclaration", "MethodDeclaration", "LocalFunction"
])

const fieldHolders = new Set(["FieldDeclaration", "EventFieldDeclaration"])

function kindOf(def: SyntaxNode): string | null {
  const parent = def.parent
  if (!parent) return null
  const kind = definitionKinds[parent.name]
  if (kind == "variable" && parent.name == "VariableDeclarator" &&
      parent.parent && fieldHolders.has(parent.parent.name)) return "property"
  return kind || null
}

// Error recovery reads a half-typed word as the name of something new: `fo`
// on its own becomes the parameter of a lambda with no arrow, and `pub` in a
// class body becomes a constructor. A name like that, with nothing in front of
// it and a syntax error after it, is a word still being typed.
const recoveredParents = new Set(["LambdaExpression", "Parameter", "ConstructorDeclaration"])

function isError(node: SyntaxNode | null) {
  return !!node && node.type.isError
}

function inProgress(def: SyntaxNode) {
  const parent = def.parent
  if (!parent || def.prevSibling || !recoveredParents.has(parent.name)) return false
  const next = def.nextSibling
  return next ? isError(next) : isError(parent.nextSibling) || isError(parent.parent?.lastChild ?? null)
}

const cache = new NodeWeakMap<readonly Completion[]>()

function getScope(doc: Text, node: SyntaxNode): readonly Completion[] {
  const cached = cache.get(node)
  if (cached) return cached
  const completions: Completion[] = []
  const seen = new Set<string>()
  node.cursor(IterMode.IncludeAnonymous).iterate(cur => {
    if (cur.from == node.from && cur.to == node.to && cur.name == node.name) return
    if (cur.name == "Definition") {
      const def = cur.node
      if (ownName.has(node.name) && def.parent!.from == node.from &&
          def.parent!.name == node.name) return false
      const kind = inProgress(def) ? null : kindOf(def)
      const label = doc.sliceString(cur.from, cur.to)
      if (kind && !seen.has(label)) {
        seen.add(label)
        completions.push({label, type: kind})
      }
      return false
    }
    // A declaration's name is read above, and its insides belong to it.
    if (scopeNodes.has(cur.name)) {
      const def = cur.node.getChild("Definition")
      if (def) {
        const kind = kindOf(def)
        const label = doc.sliceString(def.from, def.to)
        if (kind && !seen.has(label)) {
          seen.add(label)
          completions.push({label, type: kind})
        }
      }
      return false
    }
    // `void IDisposable.Dispose()` names a member nobody calls by its bare name.
    if (cur.name == "ExplicitMemberName") return false
  })
  cache.set(node, completions)
  return completions
}

const Identifier = /^@?[\w\xa1-￿][\w\d\xa1-￿]*$/

// Places where completing a name would get in the way: inside strings and
// comments, and where a new name is being written.
export const dontComplete = [
  "String", "VerbatimString", "InterpolatedString", "VerbatimInterpolatedString", "RawString",
  "StringStart", "StringContent", "StringEnd", "VerbatimStart", "VerbatimContent", "VerbatimEnd",
  "InterpolatedStart", "InterpolatedContent", "InterpolatedEnd",
  "VerbatimInterpolatedStart", "VerbatimInterpolatedContent", "VerbatimInterpolatedEnd",
  "Escape", "FormatSpec", "CharLiteral",
  "LineComment", "BlockComment", "DocComment", "Directive",
  "Definition", "Label", "ArgumentName"
]

// After a dot the name belongs to whatever stands in front of it, so the bare
// names in scope are no use there.
function afterDot(node: SyntaxNode) {
  if (node.name == "." || node.name == "?.") return true
  const prev = node.prevSibling
  // An unfinished `Console.Wr` is read as a dotted type name.
  return (node.name == "PropertyName" || node.name == "TypeName") && !!prev &&
    (prev.name == "." || prev.name == "?.")
}

function inExcluded(node: SyntaxNode | null) {
  if (node && node.name == "Definition" && inProgress(node)) return false
  for (let pos = node; pos; pos = pos.parent) {
    if (dontComplete.indexOf(pos.name) > -1) return pos.name != "InterpolatedString" &&
      pos.name != "VerbatimInterpolatedString"
    if (pos.name == "Interpolation") return false
  }
  return false
}

/// Completion source that offers the names declared in the file and in scope
/// at the cursor: types, members of the enclosing types, parameters, locals
/// and pattern variables.
export const localCompletionSource: CompletionSource = (context: CompletionContext): CompletionResult | null => {
  const inner = syntaxTree(context.state).resolveInner(context.pos, -1)
  if (inExcluded(inner) || afterDot(inner)) return null
  // Error recovery can stretch the node over the space after the word, so the
  // word is read from the text in front of the cursor.
  const word = context.matchBefore(/@?[\w\xa1-\uffff]+/)
  if (!word && !context.explicit) return null
  let options: Completion[] = []
  for (let pos: SyntaxNode | null = inner; pos; pos = pos.parent) {
    if (scopeNodes.has(pos.name)) options = options.concat(getScope(context.state.doc, pos))
  }
  options = options.filter(o => !onlyAtCursor(context, o.label))
  return {options, from: word ? word.from : context.pos, validFor: Identifier}
}

const keywords = (
  "abstract as base bool break byte case catch char checked class const continue decimal " +
  "default delegate do double else enum event explicit extern false finally fixed float for " +
  "foreach goto if implicit in int interface internal is lock long namespace new null object " +
  "operator out override params private protected public readonly ref return sbyte sealed " +
  "short sizeof stackalloc static string struct switch this throw true try typeof uint ulong " +
  "unchecked unsafe ushort using virtual void volatile while var record init required file " +
  "async await yield partial nameof when where global dynamic nint nuint scoped with and or not " +
  "get set value"
)
  .split(" ")
  .map(label => ({label, type: "keyword"}))

// The corner of the base class library somebody reaches for without looking it
// up, which is the half worth proposing.
const types = [
  "String", "Int32", "Int64", "Double", "Decimal", "Boolean", "Char", "Byte", "Object",
  "List", "Dictionary", "HashSet", "Queue", "Stack", "Array", "IEnumerable", "ICollection",
  "IList", "IDictionary", "IReadOnlyList", "IReadOnlyDictionary", "IComparable", "IEquatable",
  "IDisposable", "Task", "ValueTask", "CancellationToken", "Exception", "ArgumentException",
  "ArgumentOutOfRangeException", "ArgumentNullException", "InvalidOperationException",
  "NotImplementedException", "Console", "Math", "DateTime", "TimeSpan", "Guid", "Regex",
  "StringBuilder", "Stream", "File", "Path", "Directory", "Func", "Action", "Predicate",
  "Nullable", "Tuple", "KeyValuePair", "Span", "Memory", "LinkedList", "SortedDictionary",
  "SortedSet", "Convert", "Enumerable", "Encoding", "Random", "BitConverter", "BigInteger",
  "CultureInfo", "StringComparison", "Lazy"
].map(label => ({label, type: "type"}))

// Members are proposed after a dot, where they are what people type next.
const members = [
  "WriteLine", "ReadLine", "Write", "ToString", "Parse", "TryParse", "Length", "Count",
  "Add", "Remove", "Contains", "ContainsKey", "TryGetValue", "IndexOf", "Substring", "Split",
  "Join", "Replace", "Trim", "ToUpper", "ToLower", "ToCharArray", "StartsWith", "EndsWith",
  "IsNullOrEmpty", "IsNullOrWhiteSpace", "IsDigit", "IsLetter", "IsUpper", "IsLower",
  "IsWhiteSpace", "Select", "SelectMany", "Where", "OrderBy", "OrderByDescending", "ThenBy",
  "GroupBy", "Distinct", "First", "FirstOrDefault", "Last", "LastOrDefault", "Single", "Any",
  "All", "Sum", "Min", "Max", "Average", "Range", "Repeat", "Empty", "ToArray", "ToList",
  "ToDictionary", "ToHashSet", "Aggregate", "Zip", "Skip", "Take", "Reverse", "Equals",
  "GetHashCode", "GetType", "Format", "Concat", "Sort", "Clear", "Abs", "Pow", "Sqrt",
  "Floor", "Ceiling", "Round", "PadLeft", "PadRight", "Insert", "Empty", "Now", "Today",
  "Value", "HasValue", "Keys", "Values", "Key"
].map(label => ({label, type: "method"}))

/// Keywords, snippets and common base class library types, offered wherever a
/// name could start.
const keywordList = completeFromList([...snippets, ...keywords, ...types])

export const keywordCompletionSource: CompletionSource = context => {
  const inner = syntaxTree(context.state).resolveInner(context.pos, -1)
  if (inExcluded(inner) || afterDot(inner)) return null
  return keywordList(context)
}

const memberKinds = new Set(["property", "method"])

/// Members offered after a `.` or `?.`. After `this.` they are the members of
/// the enclosing type, and after anything else the common base class library
/// members.
export const memberCompletionSource: CompletionSource = context => {
  const inner = syntaxTree(context.state).resolveInner(context.pos, -1)
  if (!afterDot(inner) || inExcluded(inner)) return null
  const dot = inner.name == "." || inner.name == "?." ? inner : inner.prevSibling!
  const word = context.matchBefore(/@?[\w\xa1-\uffff]+/)
  const from = word && word.from > dot.from ? word.from : context.pos
  let options: readonly Completion[] = members
  if (dot.prevSibling?.name == "this") {
    for (let pos: SyntaxNode | null = inner; pos; pos = pos.parent) {
      if (pos.name == "MemberBlock") {
        options = getScope(context.state.doc, pos)
          .filter(o => memberKinds.has(o.type!) && !onlyAtCursor(context, o.label))
        break
      }
    }
  }
  return {options, from, validFor: Identifier}
}
