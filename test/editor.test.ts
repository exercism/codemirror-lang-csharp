// The grammar tests prove the tree is right. These prove the things a tree is
// for: that the highlighter attaches tags to it, that the indenter knows where
// a body sits, and that a body folds. A styleTags entry naming a node that does
// not exist is the classic silent failure here, so it is worth a test that
// looks at the classes rather than at the tree.

import {test} from "node:test"
import assert from "node:assert"
import {csharp, csharpLanguage} from "../dist/index.js"
import {highlightTree, tagHighlighter, tags as t} from "@lezer/highlight"
import {EditorState} from "@codemirror/state"
import {getIndentation, foldable} from "@codemirror/language"

const probe = tagHighlighter([
  {tag: t.controlKeyword, class: "controlKeyword"},
  {tag: t.definitionKeyword, class: "definitionKeyword"},
  {tag: t.modifier, class: "modifier"},
  {tag: t.operatorKeyword, class: "operatorKeyword"},
  {tag: t.self, class: "self"},
  {tag: t.string, class: "string"},
  {tag: t.escape, class: "escape"},
  {tag: t.special(t.brace), class: "interpolation"},
  {tag: t.special(t.string), class: "format"},
  {tag: t.integer, class: "number"},
  {tag: t.float, class: "number"},
  {tag: t.character, class: "character"},
  {tag: t.bool, class: "bool"},
  {tag: t.null, class: "null"},
  {tag: t.lineComment, class: "comment"},
  {tag: t.blockComment, class: "comment"},
  {tag: t.docComment, class: "docComment"},
  {tag: t.processingInstruction, class: "directive"},
  {tag: t.meta, class: "meta"},
  {tag: t.special(t.propertyName), class: "attributeName"},
  {tag: t.definition(t.className), class: "classDefinition"},
  {tag: t.definition(t.typeName), class: "typeDefinition"},
  {tag: t.definition(t.function(t.variableName)), class: "functionDefinition"},
  {tag: t.definition(t.function(t.className)), class: "constructorDefinition"},
  {tag: t.definition(t.propertyName), class: "propertyDefinition"},
  {tag: t.definition(t.variableName), class: "definition"},
  {tag: t.function(t.variableName), class: "functionCall"},
  {tag: t.function(t.propertyName), class: "methodCall"},
  {tag: t.standard(t.typeName), class: "predefinedType"},
  {tag: t.typeName, class: "typeName"},
  {tag: t.propertyName, class: "propertyName"},
  {tag: t.labelName, class: "labelName"},
  {tag: t.variableName, class: "variableName"},
  {tag: t.atom, class: "atom"},
  {tag: t.definitionOperator, class: "assign"},
  {tag: t.arithmeticOperator, class: "arithmetic"},
  {tag: t.compareOperator, class: "compare"},
  {tag: t.logicOperator, class: "logic"},
  {tag: t.bitwiseOperator, class: "bitwise"},
  {tag: t.updateOperator, class: "update"},
  {tag: t.angleBracket, class: "angleBracket"},
  {tag: t.derefOperator, class: "deref"},
  {tag: t.operator, class: "operator"}
])

function classesFor(code: string) {
  const tree = csharpLanguage.parser.parse(code)
  const found: Array<[string, string]> = []
  highlightTree(tree, probe, (from, to, classes) => found.push([code.slice(from, to), classes]))
  return found
}

function has(code: string, text: string, cls: string, nth = 0) {
  const found = classesFor(code)
  const hit = found.filter(([slice]) => slice === text)[nth]
  assert.ok(hit, `nothing highlighted for ${JSON.stringify(text)} in ${JSON.stringify(code)}`)
  assert.equal(hit![1], cls, `${JSON.stringify(text)} in ${JSON.stringify(code)}`)
}

test("keywords are told apart by what they do", () => {
  has("class A { }", "class", "definitionKeyword")
  has("class A { void M() { if (x) return; } }", "if", "controlKeyword")
  has("class A { public int x; }", "public", "modifier")
  has("class A { void M() { var y = x is int; } }", "is", "operatorKeyword")
  has("class A { void M() { M(this); } }", "this", "self")
})

test("a declared name is coloured as a definition", () => {
  has("class Greeter { }", "Greeter", "classDefinition")
  has("class A { void Greet() { } }", "Greet", "functionDefinition")
  has("class Box { Box(int n) { } }", "Box", "constructorDefinition", 1)
  has("class A { public int Count { get; } }", "Count", "propertyDefinition")
  has("class A { void M(int n) { } }", "n", "definition")
  has("class A { void M() { int total = 0; } }", "total", "definition")
  has("enum Level { Low }", "Low", "propertyDefinition")
})

test("a type is coloured as a type wherever it stands", () => {
  has("class A { Stream s; }", "Stream", "typeName")
  has("class A { int n; }", "int", "predefinedType")
  has("class A { List<string> xs; }", "List", "typeName")
  has("class A : Base { }", "Base", "typeName")
})

test("a call is coloured as a call", () => {
  has("class A { void M() { Run(); } }", "Run", "functionCall")
  has("class A { void M() { x.Run(); } }", "Run", "methodCall")
  has("class A { void M() { var n = x.Count; } }", "Count", "propertyName")
})

test("every kind of string is a string", () => {
  has('class A { string s = "hi"; }', '"hi"', "string")
  has('class A { string s = @"C:tmp"; }', '@"C:tmp"', "string")
  has('class A { string s = """raw"""; }', '"""raw"""', "string")
  has('class A { string s = "a\\nb"; }', "\\n", "escape")
  has('class A { void M() { var s = $"n: {n}"; } }', "{", "interpolation")
  has('class A { void M() { var s = $"n: {n:F2}"; } }', "F2", "format")
})

test("a comment says which kind it is", () => {
  has("// note\nclass A { }", "// note", "comment")
  has("/// <summary>x</summary>\nclass A { }", "/// <summary>x</summary>", "docComment")
  has("/* note */\nclass A { }", "/* note */", "comment")
  has("//// ----\nclass A { }", "//// ----", "comment")
})

test("an attribute and a directive are marked as such", () => {
  has("[Serializable]\nclass A { }", "Serializable", "attributeName")
  has("#if DEBUG\nclass A { }\n#endif", "#if DEBUG", "directive")
})

test("literals", () => {
  has("class A { int n = 42; }", "42", "number")
  has("class A { double d = 1.5e3; }", "1.5e3", "number")
  has("class A { char c = 'x'; }", "'x'", "character")
  has("class A { bool b = true; }", "true", "bool")
  has("class A { string s = null; }", "null", "null")
  has("class A { void M() { if (x is not null) { } } }", "not", "operatorKeyword")
})

function indentAfter(code: string) {
  const state = EditorState.create({doc: code, extensions: [csharp()]})
  return getIndentation(state, code.length)
}

// The unit is the editor's, and two spaces is what CodeMirror hands a language
// that has not been told otherwise.
test("a body indents by one unit", () => {
  assert.equal(indentAfter("class A\n{\n"), 2)
  assert.equal(indentAfter("class A\n{\n  void M()\n  {\n"), 4)
})

test("a switch indents its labels once and its statements twice", () => {
  const code = "class A\n{\n  void M()\n  {\n    switch (x)\n    {\n      case 1:\n        Run();\n"
  const state = EditorState.create({doc: code, extensions: [csharp()]})
  assert.equal(getIndentation(state, code.indexOf("case")), 6)
  assert.equal(getIndentation(state, code.indexOf("Run")), 8)
  assert.equal(indentAfter(code), 8)
})

test("a block folds", () => {
  const code = "class A {\n  void M() {\n    Run();\n  }\n}\n"
  const state = EditorState.create({doc: code, extensions: [csharp()]})
  const range = foldable(state, 0, code.indexOf("\n"))
  assert.ok(range, "the class body did not fold")
  assert.ok(code.slice(range!.from, range!.to).includes("void M()"))
})

test("the language knows how to comment out a line", () => {
  const state = EditorState.create({doc: "class A { }", extensions: [csharp()]})
  const data = state.languageDataAt<{line: string}>("commentTokens", 0)[0]
  assert.equal(data.line, "//")
})
