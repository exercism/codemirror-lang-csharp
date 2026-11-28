# @codincod/codemirror-lang-csharp [![NPM version](https://img.shields.io/npm/v/@codincod/codemirror-lang-csharp.svg)](https://www.npmjs.org/package/@codincod/codemirror-lang-csharp)

[ [**CHANGELOG**](https://codeberg.org/reeven/codemirror-lang-csharp/src/branch/master/CHANGELOG.md) ]

This package implements C# language support for the
[CodeMirror](https://codemirror.net/) code editor, using a
[Lezer](https://lezer.codemirror.net/) grammar written for this package.

CodeMirror 6 has never shipped C#. What gets used in its place is the C-family
stream mode ported from CodeMirror 5, which colours a list of keywords and
builds no tree, so nothing above it can fold a method, indent a switch or ask
what the word under the cursor is. Two Lezer grammars for C# exist; one cannot
parse `class A { void M() { } }`, and the other builds a tree out of six node
names and carries no highlighting information at all.

Written in part for [CodinCod](https://codincod.com/), a competitive coding
platform, where it colours the editor people solve puzzles in.

This code is released under an
[MIT license](https://codeberg.org/reeven/codemirror-lang-csharp/src/branch/master/LICENSE).

## Exercism's fork

This is Exercism's fork of
[@codincod/codemirror-lang-csharp](https://codeberg.org/reeven/codemirror-lang-csharp),
written by CodinCod. Exercism uses it for the C# editor on
[exercism.org](https://exercism.org). It is published as
`@exercism/codemirror-lang-csharp`, and our changes live on the `exercism`
branch so that upstream's work can be merged in.

The fork adds:

- Completion of the names declared in the file. A name is offered only where it
  is in scope: types, the members of the enclosing type, parameters, locals,
  pattern and `out` variables, lambda parameters and query variables.
- Snippets for common constructs, named after the shortcuts Visual Studio uses
  (`class`, `ctor`, `prop`, `method`, `if`, `for`, `foreach`, `switch`, `try`,
  `cw` and more).
- Members of the enclosing type after `this.`, and common base class library
  members after any other dot.
- No completion inside strings, comments or a name being declared.
- Parsing of constant expressions in patterns (`256 - 8 or 4`,
  `float.PositiveInfinity`), `x is T ? a : b`, `var (a, b) = ...`, digit
  separators straight after `0x` and `0b`, and a byte order mark.

## Usage

```javascript
import {EditorView, basicSetup} from "codemirror"
import {csharp} from "@exercism/codemirror-lang-csharp"

const view = new EditorView({
  parent: document.body,
  doc: `class Greeter(string name)
{
    public void Greet() => Console.WriteLine($"Hello, {name}!");
}
`,
  extensions: [basicSetup, csharp()]
})
```

## Coverage

C# 12. Records, primary constructors, file scoped namespaces, top level
statements, pattern matching in all of its forms, switch expressions, LINQ
query expressions, lambdas with and without types, local functions, tuples and
deconstruction, ranges and indices, collection expressions, nullable types,
`unsafe` pointers, explicit interface implementations, and all five ways C#
writes a string.

Measured against 18 089 C# files from six open source projects (Avalonia,
Entity Framework Core, ILSpy, Humanizer, Json.NET and osu!), which is 146 MiB
of code.

## What the grammar cannot say

Four things about C# are settled in `src/tokens.ts` rather than in the grammar.

**A string is five different languages.** `"a"`, `@"a"`, `$"a"`, `$@"a"` and
`"""a"""` disagree about what ends a string, what an escape is, and whether a
brace opens a hole holding an expression. The tokenizer cuts each one into a
start, its content and an end, and the grammar parses the expressions between
the pieces. A raw string is read as a single token, because its closing
delimiter is however many quotes opened it.

**A format specifier is not C#.** `{value:F2}` puts a format string where an
expression would go, which is why the language asks anybody who wants a
conditional in a hole to parenthesise it.

Two more are settled in the grammar, and are worth knowing about.

**Casing decides what is a type.** `Foo bar` is a declaration and `foo.Bar()`
is a call, and after one identifier no amount of lookahead separates them, so
the parser follows the convention every C# codebase keeps: a word that starts
with a capital is read as a type first and an ordinary name second, and a word
that starts with a lower case letter the other way round. Both readings stay
alive and the one that fits wins. The trick is [@lezer/java](https://github.com/lezer-parser/java)'s,
and C# keeps the same convention Java does.

**A preprocessor directive is skipped, not parsed.** `#if`, `#region` and
`#pragma` are read as one token each and thrown away with the whitespace. Real
code puts them in the middle of a declaration and closes them somewhere else
entirely, so anything that tried to parse what they wrap would spend its time
being wrong about code that compiles. The cost is that a file which declares
one namespace in an `#if` and another in its `#else` has two namespace headers
as far as this parser is concerned.

## Testing

```
npm test                       # the parse specs, then highlighting and indentation
npm run corpus -- path/to/code # error nodes over a directory of real C# files
```

No corpus ships with the package, because none of that code is ours to
redistribute. `npm run corpus` takes a directory and reports the share of files
that parse with no error node, grouped by directory so that a project which
drags the total down names itself.
