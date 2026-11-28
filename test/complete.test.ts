// Each test puts the cursor where the `|` is and asks every completion source
// the language registers what it would offer there.

import {test} from "node:test"
import assert from "node:assert"
import {EditorState} from "@codemirror/state"
import {CompletionContext} from "@codemirror/autocomplete"
import type {CompletionResult, CompletionSource} from "@codemirror/autocomplete"
import {csharp, csharpLanguage} from "../dist/index.js"

// With no word typed yet, completion runs only when the user asks for it.
function complete(code: string) {
  const pos = code.indexOf("|")
  const explicit = /\s/.test(code[pos - 1])
  const doc = code.slice(0, pos) + code.slice(pos + 1)
  const state = EditorState.create({doc, extensions: [csharp()]})
  const context = new CompletionContext(state, pos, explicit)
  const sources = state.languageDataAt<CompletionSource>("autocomplete", pos)
  const labels = new Set<string>()
  for (const source of sources) {
    const result = source(context) as CompletionResult | null
    if (result) for (const option of result.options) labels.add(option.label)
  }
  return labels
}

function offers(code: string, ...labels: string[]) {
  const found = complete(code)
  for (const label of labels) assert.ok(found.has(label), `${label} not offered at ${JSON.stringify(code)}`)
}

function withholds(code: string, ...labels: string[]) {
  const found = complete(code)
  for (const label of labels) assert.ok(!found.has(label), `${label} offered at ${JSON.stringify(code)}`)
}

const program = `using System;

public static class Calculator
{
    private static int _total;

    public static int Total { get; set; }

    public static int Add(int first, int second)
    {
        var sum = first + second;
        foreach (var digit in Digits(sum))
        {
            Console.WriteLine(digit);
            |
        }
        return sum;
    }

    private static int[] Digits(int number) => number.ToString().Select(c => c - '0').ToArray();
}

public enum Colour { Red, Green }
`

test("names declared in the file are offered where they are in scope", () => {
  offers(program, "Calculator", "Colour", "_total", "Total", "Add", "Digits", "first", "second", "sum", "digit")
})

test("names from another member's scope are not offered", () => {
  withholds(program, "number", "c", "Red")
})

test("a local declared in a nested block stays in that block", () => {
  const code = "class A\n{\n    void M()\n    {\n        {\n            var inner = 1;\n        }\n        |\n    }\n}"
  withholds(code, "inner")
  offers(code, "M", "A")
})

test("lambda, pattern and out variables are offered inside their scope", () => {
  offers("class A { void M() { var f = (int left) => le|; } }", "left")
  offers("class A { void M(object o) { if (o is int count) { co| } } }", "count")
  offers("class A { void M(string s) { int.TryParse(s, out var parsed); pa| } }", "parsed")
  offers("class A { void M() { try { } catch (Exception error) { er| } } }", "error")
})

test("a primary constructor's parameters are in scope in the type", () => {
  offers("public class Greeter(string name)\n{\n    public string Greet() => na|;\n}", "name")
})

test("enum members are in scope inside the enum", () => {
  offers("enum Flags { None = 0, Read = 1, All = No| }", "None", "Read")
})

test("keywords, built-in types and snippets are offered", () => {
  offers("class A { void M() { fo| } }", "for", "foreach", "Console", "List", "cw")
})

test("nothing is offered inside strings or comments", () => {
  for (const code of [
    'class A { string s = "fo|"; }',
    'class A { string s = @"fo|"; }',
    "class A { // fo|\n}",
    "class A { /* fo| */ }",
    "/// fo|\nclass A { }"
  ]) {
    assert.equal(complete(code).size, 0, `something offered at ${JSON.stringify(code)}`)
  }
})

test("names are offered inside an interpolation hole", () => {
  offers('class A { void M(int count) { var s = $"n: {co|}"; } }', "count")
  withholds('class A { void M(int count) { var s = $"n: co|"; } }', "count")
})

test("after a dot, members are offered and local names are not", () => {
  const code = "class A { void M(int count) { Console.Wr| } }"
  offers(code, "WriteLine", "Write")
  withholds(code, "count", "foreach", "Console")
})

test("a new name being declared gets no completion", () => {
  assert.equal(complete("class A { void M() { int tot| } }").size, 0)
})

test("the language registers completion", () => {
  const state = EditorState.create({doc: "", extensions: [csharp()]})
  assert.ok(state.languageDataAt("autocomplete", 0).length >= 3)
  assert.ok(csharpLanguage)
})

test("after this, the members of the enclosing type are offered", () => {
  const code = "class A\n{\n    private int _count;\n    public int Total { get; }\n    void Reset() { }\n    void M(int local) { this.| }\n}"
  offers(code, "_count", "Total", "Reset", "M")
  withholds(code, "local", "WriteLine", "A")
})
