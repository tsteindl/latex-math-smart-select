import { describe, expect, it } from 'vitest'

import { MathSelectionEngine } from '../src/selection-engine'
import { Span } from '../src/types'

function spansAt(engine: MathSelectionEngine, source: string, offset: number, version = 1, key = 'test'): Span[] {
  return engine.selections(key, source, version, [offset])[0] ?? []
}

function textChain(source: string, needle: string, delta = 0): string[] {
  const offset = source.indexOf(needle)
  if (offset < 0) {
    throw new Error(`Missing test needle: ${needle}`)
  }
  const engine = new MathSelectionEngine()
  return spansAt(engine, source, offset + delta).map((value) => source.slice(value.start, value.end))
}

describe('LaTeX math selection chains', () => {
  it('applies mathematical precedence to the motivating example', () => {
    const source = String.raw`$a + b \cdot c^2$`
    expect(textChain(source, 'c^2')).toEqual([
      'c',
      'c^2',
      String.raw`b \cdot c^2`,
      String.raw`a + b \cdot c^2`,
      source
    ])
  })

  it('flattens associative chains', () => {
    const source = '$a+b+c$'
    expect(textChain(source, 'b')).toEqual(['b', 'a+b+c', source])
  })

  it('selects fraction arguments and scripted denominators', () => {
    const source = String.raw`$\frac{a+b}{c_d}$`
    expect(textChain(source, 'a+b')).toEqual(['a', 'a+b', String.raw`\frac{a+b}{c_d}`, source])
    expect(textChain(source, 'd}')).toEqual(['d', 'c_d', String.raw`\frac{a+b}{c_d}`, source])
  })

  it('handles combined scripts without brace-only argument steps', () => {
    const source = '$x_i^2$'
    expect(textChain(source, 'x')).toEqual(['x', 'x_i', 'x_i^2', source])
    expect(textChain(source, 'i')).toEqual(['i', 'x_i', 'x_i^2', source])
  })

  it('selects a text subscript before the enclosing math delimiters', () => {
    const source = String.raw`$N_\text{guess}$`
    expect(textChain(source, 'N')).toEqual(['N', String.raw`N_\text{guess}`, source])
    expect(textChain(source, 'guess')).toEqual(['guess', String.raw`\text{guess}`, String.raw`N_\text{guess}`, source])

    const escaped = String.raw`$N\_\text{guess}$`
    expect(textChain(escaped, 'N')).toEqual(['N', escaped.slice(1, -1), escaped])
    expect(textChain(escaped, 'guess')).toEqual(['guess', String.raw`\text{guess}`, escaped.slice(1, -1), escaped])
  })

  it('handles roots and nested macro arguments', () => {
    const root = String.raw`$\sqrt{x+1}$`
    expect(textChain(root, 'x')).toEqual(['x', 'x+1', String.raw`\sqrt{x+1}`, root])

    const nested = String.raw`$\mathbf{\frac{x}{y}}$`
    expect(textChain(nested, 'x')).toEqual([
      'x',
      String.raw`\frac{x}{y}`,
      String.raw`\mathbf{\frac{x}{y}}`,
      nested
    ])
  })

  it('recognizes function application and visible delimiters', () => {
    const named = String.raw`$\sin^2(x)+y$`
    expect(textChain(named, 'x')).toEqual([
      'x',
      '(x)',
      String.raw`\sin^2(x)`,
      String.raw`\sin^2(x)+y`,
      named
    ])

    const ordinary = '$f(a+b)$'
    expect(textChain(ordinary, 'a')).toEqual(['a', 'a+b', '(a+b)', 'f(a+b)', ordinary])
  })

  it('recognizes left/right delimiters', () => {
    const source = String.raw`$z+\left(a+b\right)$`
    expect(textChain(source, 'a')).toEqual([
      'a',
      'a+b',
      String.raw`\left(a+b\right)`,
      String.raw`z+\left(a+b\right)`,
      source
    ])
  })

  it('recognizes bracketed and absolute-value delimiters', () => {
    const bracketed = '$[a+b]$'
    expect(textChain(bracketed, 'a')).toEqual(['a', 'a+b', '[a+b]', bracketed])

    const absolute = '$|a+b|$'
    expect(textChain(absolute, 'a')).toEqual(['a', 'a+b', '|a+b|', absolute])
  })

  it('handles binomials, accents, font wrappers, and optional arguments', () => {
    const binomial = String.raw`$\binom{n}{k}$`
    expect(textChain(binomial, '{n', 1)).toEqual(['n', String.raw`\binom{n}{k}`, binomial])

    const accent = String.raw`$\hat{x+y}$`
    expect(textChain(accent, 'x')).toEqual(['x', 'x+y', String.raw`\hat{x+y}`, accent])

    const root = String.raw`$\sqrt[3]{x}$`
    expect(textChain(root, '3')).toEqual(['3', '[3]', String.raw`\sqrt[3]{x}`, root])
  })

  it('handles unary signs, relations, and logical operators', () => {
    const unary = '$-x+y$'
    expect(textChain(unary, 'x')).toEqual(['x', '-x', '-x+y', unary])

    const source = String.raw`$a+b=c\land d$`
    expect(textChain(source, 'c')).toEqual(['c', 'a+b=c', String.raw`a+b=c\land d`, source])
  })

  it('applies precedence on both sides of literal and command relations', () => {
    const literal = String.raw`$a+b<c\cdot d$`
    expect(textChain(literal, 'a')).toEqual(['a', 'a+b', String.raw`a+b<c\cdot d`, literal])
    expect(textChain(literal, 'c')).toEqual(['c', String.raw`c\cdot d`, String.raw`a+b<c\cdot d`, literal])

    const command = String.raw`$x_i\leq y+z$`
    expect(textChain(command, 'i')).toEqual(['i', 'x_i', String.raw`x_i\leq y+z`, command])
    expect(textChain(command, 'y')).toEqual(['y', 'y+z', String.raw`x_i\leq y+z`, command])
  })

  it('keeps comparisons selectable on each side of a conditional mid', () => {
    const source = String.raw`$|a-b|<\epsilon\mid N\phi<\pi/2$`
    expect(textChain(source, 'N')).toEqual([
      'N',
      String.raw`N\phi`,
      String.raw`N\phi<\pi/2`,
      String.raw`|a-b|<\epsilon\mid N\phi<\pi/2`,
      source
    ])
  })

  it('selects label and reference keys without their braces', () => {
    const source = String.raw`\begin{align} \label{eq:proba-safeguard}
\mathbb{P}\!\left(\hat\phi_\text{acc} \leq \phi_1\right) = \alpha.
\end{align}`
    const chain = textChain(source, 'eq:proba-safeguard')
    expect(chain[0]).toBe('eq:proba-safeguard')
    expect(chain[1]).toBe(String.raw`\label{eq:proba-safeguard}`)
    expect(chain.at(-1)).toBe(source)

    const outsideMath = String.raw`See \eqref{eq:proba-safeguard}.`
    expect(textChain(outsideMath, 'eq:proba-safeguard').slice(0, 2)).toEqual([
      'eq:proba-safeguard',
      String.raw`\eqref{eq:proba-safeguard}`
    ])
  })

  it('keeps unknown macros opaque while selecting their arguments', () => {
    const source = String.raw`$\mystery{a+b}$`
    expect(textChain(source, 'a')).toEqual(['a', 'a+b', String.raw`\mystery{a+b}`, source])
  })

  it('trims edge trivia and preserves UTF-16 offsets', () => {
    const spaced = '$  a+b  $'
    expect(textChain(spaced, 'b')).toEqual(['b', 'a+b', spaced])

    const unicode = '$\u03b1+\ud83d\ude00$'
    expect(textChain(unicode, '\ud83d\ude00')).toEqual(['\ud83d\ude00', '\u03b1+\ud83d\ude00', unicode])
  })

  it('provides useful ranges on operators and token boundaries', () => {
    const source = '$a+b$'
    expect(textChain(source, '+')).toEqual(['+', 'a+b', source])
    expect(textChain(source, 'b')).toEqual(['b', 'a+b', source])
  })

  it('adds row, matrix, content, and environment ranges', () => {
    const align = String.raw`\begin{align}a&=b+c\\d&=e\end{align}`
    const alignChain = textChain(align, 'c')
    expect(alignChain.slice(0, 3)).toEqual(['c', 'b+c', 'a&=b+c'])
    expect(alignChain.at(-1)).toBe(align)

    const matrix = String.raw`\begin{pmatrix}a&b\\c&d\end{pmatrix}`
    const matrixChain = textChain(matrix, '&b', 1)
    expect(matrixChain[0]).toBe('b')
    expect(matrixChain).toContain('a&b')
    expect(matrixChain.at(-1)).toBe(matrix)
  })

  it('supports multiple cursors in one request', () => {
    const source = '$a+b$ and $c_d$'
    const engine = new MathSelectionEngine()
    const result = engine.selections('multi', source, 1, [source.indexOf('a'), source.lastIndexOf('d')])
    expect(result[0]?.map((value) => source.slice(value.start, value.end))).toEqual(['a', 'a+b', '$a+b$'])
    expect(result[1]?.map((value) => source.slice(value.start, value.end))).toEqual(['d', 'c_d', '$c_d$'])
  })

  it('invalidates cached regions and expressions when the version changes', () => {
    const engine = new MathSelectionEngine()
    const first = '$a+b$'
    const second = '$a+b\\cdot c$'
    expect(spansAt(engine, first, first.indexOf('b'), 1, 'same').map((value) => first.slice(value.start, value.end))).toEqual([
      'b',
      'a+b',
      first
    ])
    expect(spansAt(engine, second, second.lastIndexOf('c'), 2, 'same').map((value) => second.slice(value.start, value.end))).toEqual([
      'c',
      String.raw`b\cdot c`,
      String.raw`a+b\cdot c`,
      second
    ])
  })

  it('falls back to a point outside math and on parser failure', () => {
    const outside = 'text $a$ tail'
    const outsideSpan = spansAt(new MathSelectionEngine(), outside, 1)[0]
    expect(outsideSpan).toEqual({ start: 1, end: 1 })

    const malformed = '$a+{$'
    const chain = textChain(malformed, 'a')
    expect(chain.length).toBeGreaterThan(0)
    expect(chain.at(-1)).toBe(malformed)
  })

  it('expands from a nested equation to its theorem environment', () => {
    const source = String.raw`\begin{theorem}\label{thm:test}
Text before.
\begin{align}
a + b \cdot c^2
\end{align}
Text after.
\end{theorem}`
    const chain = textChain(source, 'c^2')
    expect(chain.slice(0, 4)).toEqual(['c', 'c^2', String.raw`b \cdot c^2`, String.raw`a + b \cdot c^2`])
    expect(chain.at(-2)).toBe(String.raw`\begin{align}
a + b \cdot c^2
\end{align}`)
    expect(chain.at(-1)).toBe(source)
  })

  it('expands through algorithmic to the complete algorithm', () => {
    const source = String.raw`\begin{algorithm}
\caption{Simulate $\hat\phi$}
\begin{algorithmic}
\State Return $\hat\phi$
\end{algorithmic}
\end{algorithm}`
    const cursor = source.lastIndexOf('phi')
    const chain = spansAt(new MathSelectionEngine(), source, cursor).map((value) => source.slice(value.start, value.end))
    expect(chain).toContain(String.raw`$\hat\phi$`)
    expect(chain.at(-2)).toBe(String.raw`\begin{algorithmic}
\State Return $\hat\phi$
\end{algorithmic}`)
    expect(chain.at(-1)).toBe(source)
  })

  it('selects a multiline caption block before its figure', () => {
    const source = String.raw`\begin{figure}[htbp]
\centering
\includegraphics{plot.pdf}
\caption{Approximate sampling distribution of $\hat\phi$ for fixed $N$,
shown for several values and numbers of shots.}
\label{fig:test}
\end{figure}`
    const cursor = source.indexOf('sampling')
    const chain = spansAt(new MathSelectionEngine(), source, cursor).map((value) => source.slice(value.start, value.end))
    expect(chain).toEqual([
      'Approximate sampling distribution of $\\hat\\phi$ for fixed $N$,\nshown for several values and numbers of shots.',
      '\\caption{Approximate sampling distribution of $\\hat\\phi$ for fixed $N$,\nshown for several values and numbers of shots.}',
      source
    ])
  })

  it('places caption and figure ranges after an inline math chain', () => {
    const source = String.raw`\begin{figure}
\caption{Estimate $a+b\cdot c^2$ under the protocol.}
\end{figure}`
    const chain = textChain(source, 'c^2')
    expect(chain.slice(0, 4)).toEqual(['c', 'c^2', String.raw`b\cdot c^2`, String.raw`a+b\cdot c^2`])
    expect(chain.at(-3)).toBe('Estimate $a+b\\cdot c^2$ under the protocol.')
    expect(chain.at(-2)).toBe('\\caption{Estimate $a+b\\cdot c^2$ under the protocol.}')
    expect(chain.at(-1)).toBe(source)
  })
})
