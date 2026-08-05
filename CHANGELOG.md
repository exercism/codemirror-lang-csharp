## 0.1.1 (2026-08-06)

The repository link, which npm renders as a link and a browser cannot follow
with `git+` in front of it.

## 0.1.0 (2026-07-31)

### First release

C# language support: a Lezer grammar covering C# 12, plus highlighting,
folding, indentation and completion.

CodeMirror has never shipped C#, and what stands in for it is the C-family
stream mode ported from CodeMirror 5, which colours a keyword list and builds
no tree. The two Lezer grammars that exist are `@replit/codemirror-lang-csharp`,
which cannot parse `class A { void M() { } }`, and `lezer-csharp-simple`, which
builds a tree out of six node names and carries no highlighting information.

The grammar was developed against 18 089 files from Avalonia, Entity Framework
Core, ILSpy, Humanizer, Json.NET and osu!, of which 97.91% parse with no error
node.
