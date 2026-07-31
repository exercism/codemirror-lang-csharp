import {ExternalTokenizer, InputStream, Stack} from "@lezer/lr"
import {
  StringStart,
  StringContent,
  StringEnd,
  VerbatimStart,
  VerbatimContent,
  VerbatimEnd,
  InterpolatedStart,
  InterpolatedContent,
  InterpolatedEnd,
  VerbatimInterpolatedStart,
  VerbatimInterpolatedContent,
  VerbatimInterpolatedEnd,
  RawString,
  Escape,
  InterpolationOpen,
  FormatSpec
} from "./parser.terms.js"

const enum Ch {
  EOF = -1,
  Newline = 10,
  Return = 13,
  Tab = 9,
  Space = 32,
  Quote = 34,
  Dollar = 36,
  At = 64,
  Colon = 58,
  Backslash = 92,
  BraceL = 123,
  BraceR = 125,
  LowerU = 117,
  UpperU = 85,
  LowerX = 120
}

// ── Strings ───────────────────────────────────────────────────────────────────

// C# has five ways to write a string and they disagree about everything: what
// ends one, what an escape is, and whether `{` opens a hole holding an
// expression.
//
// | Written | Ends on | Escapes | Holes |
// | --- | --- | --- | --- |
// | `"a"` | a quote, or the line | `\n` | no |
// | `@"a"` | a quote, over any number of lines | `""` | no |
// | `$"a"` | a quote, or the line | `\n` and `{{` | yes |
// | `$@"a"` | a quote, over any number of lines | `""` and `{{` | yes |
// | `"""a"""` | as many quotes as opened it | none | read as one token |
//
// Each flavour is cut into a start, its content, and an end, so the grammar
// can parse what is between the pieces. Which piece is wanted is read off the
// parser rather than remembered here: the four content tokens are only
// shiftable inside their own kind of string, so `canShift` says where the
// tokenizer stands.
//
// Raw strings are the exception, for the same reason Swift's are. The closing
// delimiter is however many quotes opened it, and `$$"""` moves interpolation
// to `{{`, so both counts would have to be carried from the opening token to
// the closing one. They are read as a single token instead, which colours the
// whole literal and stops there. What is inside one is usually JSON or SQL,
// which is not C# anyway.
//
// Declared as a fallback tokenizer, which is what lets it run at all: Lezer
// tries the grammar's own tokenizer first and stops there if it read anything,
// and inside a string, where a run of letters looks like an identifier to
// everything that does not know better, it always does.
export const strings = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (stack.canShift(FormatSpec)) return readFormatSpec(input)
  if (stack.canShift(StringContent)) return readQuoted(input, false, false)
  if (stack.canShift(InterpolatedContent)) return readQuoted(input, false, true)
  if (stack.canShift(VerbatimContent)) return readQuoted(input, true, false)
  if (stack.canShift(VerbatimInterpolatedContent)) return readQuoted(input, true, true)

  if (input.next == Ch.At) {
    if (input.peek(1) == Ch.Quote) {
      input.advance(2)
      return input.acceptToken(VerbatimStart)
    }
    if (input.peek(1) == Ch.Dollar && input.peek(2) == Ch.Quote) {
      input.advance(3)
      return input.acceptToken(VerbatimInterpolatedStart)
    }
    return
  }

  if (input.next == Ch.Dollar) {
    let dollars = 0
    while (input.peek(dollars) == Ch.Dollar) dollars++
    const after = input.peek(dollars)
    if (after == Ch.At && input.peek(dollars + 1) == Ch.Quote) {
      input.advance(dollars + 2)
      return input.acceptToken(VerbatimInterpolatedStart)
    }
    if (after != Ch.Quote) return
    if (input.peek(dollars + 1) == Ch.Quote && input.peek(dollars + 2) == Ch.Quote) {
      return readRaw(input, dollars)
    }
    input.advance(dollars + 1)
    return input.acceptToken(InterpolatedStart)
  }

  if (input.next == Ch.Quote) {
    if (input.peek(1) == Ch.Quote && input.peek(2) == Ch.Quote) return readRaw(input, 0)
    input.advance()
    input.acceptToken(StringStart)
  }
}, {fallback: true})

const enders = [
  [StringEnd, InterpolatedEnd],
  [VerbatimEnd, VerbatimInterpolatedEnd]
]

const contents = [
  [StringContent, InterpolatedContent],
  [VerbatimContent, VerbatimInterpolatedContent]
]

/// One step through a quoted string: the closing quote, an escape, the brace
/// that opens a hole, or the run of ordinary characters up to whichever of
/// those comes first.
function readQuoted(input: InputStream, verbatim: boolean, interpolated: boolean) {
  const end = enders[verbatim ? 1 : 0][interpolated ? 1 : 0]
  const content = contents[verbatim ? 1 : 0][interpolated ? 1 : 0]

  if (input.next == Ch.Quote) {
    // In a verbatim string a doubled quote is how a quote is written, and the
    // literal carries on past it.
    if (verbatim && input.peek(1) == Ch.Quote) {
      input.advance(2)
      return input.acceptToken(Escape)
    }
    input.advance()
    return input.acceptToken(end)
  }

  if (!verbatim && input.next == Ch.Backslash) return readEscape(input)

  if (interpolated) {
    if (input.next == Ch.BraceL) {
      if (input.peek(1) == Ch.BraceL) {
        input.advance(2)
        return input.acceptToken(Escape)
      }
      input.advance()
      return input.acceptToken(InterpolationOpen)
    }
    if (input.next == Ch.BraceR && input.peek(1) == Ch.BraceR) {
      input.advance(2)
      return input.acceptToken(Escape)
    }
  }

  let read = 0
  while (input.next != Ch.EOF && input.next != Ch.Quote) {
    if (!verbatim && (input.next == Ch.Backslash || input.next == Ch.Newline)) break
    if (interpolated && (input.next == Ch.BraceL || input.next == Ch.BraceR)) break
    input.advance()
    read++
  }
  if (read) input.acceptToken(content)
}

/// `\n`, and the numbered forms that run on: `\x41`, `A`, `\U00000041`.
function readEscape(input: InputStream) {
  input.advance()
  const kind = input.next
  if (kind == Ch.EOF || kind == Ch.Newline) return
  input.advance()
  if (kind == Ch.LowerX || kind == Ch.LowerU || kind == Ch.UpperU) {
    while (isHex(input.next)) input.advance()
  }
  input.acceptToken(Escape)
}

function isHex(ch: number) {
  return (ch >= 48 && ch <= 57) || (ch >= 97 && ch <= 102) || (ch >= 65 && ch <= 70)
}

/// What follows the colon in `{value:F2}` or `{date:yyyy-MM-dd}` is a format
/// string rather than more C#, which is why the language tells anybody who
/// wants a conditional in a hole to parenthesise it. Everything up to the brace
/// that closes the hole is read as one token.
function readFormatSpec(input: InputStream) {
  let read = 0
  while (input.next != Ch.EOF && input.next != Ch.BraceR && input.next != Ch.Newline) {
    input.advance()
    read++
  }
  if (read) input.acceptToken(FormatSpec)
}

/// A raw string opens on three or more quotes and closes on the same number.
/// `dollars` is how many `$` stood in front, which is how many braces would
/// open a hole; nothing here parses holes, so it only has to be stepped over.
function readRaw(input: InputStream, dollars: number) {
  let quotes = 0
  while (input.peek(dollars + quotes) == Ch.Quote) quotes++
  input.advance(dollars + quotes)

  for (;;) {
    if (input.next == Ch.EOF) break
    if (input.next == Ch.Quote) {
      let run = 0
      while (input.peek(run) == Ch.Quote) run++
      if (run >= quotes) {
        input.advance(run)
        break
      }
      input.advance(run)
      continue
    }
    input.advance()
  }
  input.acceptToken(RawString)
}
