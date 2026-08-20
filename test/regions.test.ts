import { describe, expect, it } from 'vitest'

import { findMathRegions } from '../src/regions'

function selected(source: string): string[] {
  return findMathRegions(source).map((region) => source.slice(region.outer.start, region.outer.end))
}

describe('math region detection', () => {
  it('finds all supported delimiter forms across lines', () => {
    const source = '$a$ and $$b\n+c$$ and \\(d\\) and \\[e\n+f\\]'
    expect(selected(source)).toEqual(['$a$', '\\(d\\)', '$$b\n+c$$', '\\[e\n+f\\]'])
  })

  it('ignores comments, escaped dollars, and verb commands', () => {
    const source = String.raw`\$not-math % $comment$
\verb|$also-not$| $yes$`
    expect(selected(source)).toEqual(['$yes$'])
  })

  it('ignores verbatim-like environments', () => {
    const source = String.raw`\begin{verbatim}
$no$
\end{verbatim}
\begin{minted}{tex}
$still-no$
\end{minted}
$yes$`
    expect(selected(source)).toEqual(['$yes$'])
  })

  it('recognizes starred environments and assigns nested parents', () => {
    const source = String.raw`\begin{align*}
A=\begin{pmatrix}a&b\\c&d\end{pmatrix}
\end{align*}`
    const regions = findMathRegions(source)
    expect(regions).toHaveLength(2)
    expect(source.slice(regions[0]?.outer.start, regions[0]?.outer.end)).toContain('pmatrix')
    expect(regions[0]?.parent).toBe(1)
    expect(source.slice(regions[1]?.outer.start, regions[1]?.outer.end)).toContain('align*')
  })

  it('does not treat escaped closing delimiters as closers', () => {
    const source = String.raw`$a\$b$ \(c\\)d\)`
    expect(selected(source)).toEqual([String.raw`$a\$b$`, String.raw`\(c\\)d\)`])
  })
})
