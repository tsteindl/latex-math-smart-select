import { describe, expect, it } from 'vitest'

import { findLatexStructures } from '../src/structures'

function structureTexts(source: string): string[] {
  return findLatexStructures(source).map((structure) => source.slice(structure.outer.start, structure.outer.end))
}

describe('general LaTeX structure detection', () => {
  it('indexes arbitrary nested environments but omits the document wrapper', () => {
    const source = String.raw`\begin{document}
\begin{theorem}
Text.
\begin{align}a=b\end{align}
\end{theorem}
\end{document}`
    const structures = findLatexStructures(source)
    expect(structures.map((structure) => structure.name)).toEqual(['align', 'theorem'])
    expect(structureTexts(source)[1]).toContain(String.raw`\begin{theorem}`)
  })

  it('indexes algorithmic inside algorithm', () => {
    const source = String.raw`\begin{algorithm}
\caption{Simulate $x$}
\begin{algorithmic}
\State Return $x$
\end{algorithmic}
\end{algorithm}`
    const structures = findLatexStructures(source)
    expect(structures.map((structure) => structure.name)).toEqual(['caption', 'algorithmic', 'algorithm'])
  })

  it('captures multiline captions with optional arguments and nested braces', () => {
    const source = String.raw`\begin{figure}[htbp]
\caption[Short caption]{A long caption with \textbf{nested {content}}
and mathematics $a+b$.}
\end{figure}`
    const structures = findLatexStructures(source)
    const caption = structures.find((structure) => structure.name === 'caption')
    expect(caption).toBeDefined()
    expect(source.slice(caption?.outer.start, caption?.outer.end)).toBe(String.raw`\caption[Short caption]{A long caption with \textbf{nested {content}}
and mathematics $a+b$.}`)
    expect(source.slice(caption?.content?.start, caption?.content?.end)).toBe(String.raw`A long caption with \textbf{nested {content}}
and mathematics $a+b$.`)
  })

  it('ignores fake structures in comments and verbatim-like environments', () => {
    const source = String.raw`% \begin{theorem}\caption{no}\end{theorem}
\begin{verbatim}
\begin{figure}\caption{still no}\end{figure}
\end{verbatim}
\begin{figure}\caption{yes}\end{figure}`
    expect(findLatexStructures(source).map((structure) => structure.name)).toEqual(['caption', 'figure'])
  })

  it('recovers useful outer structures from mismatched inner input', () => {
    const source = String.raw`\begin{theorem}\begin{broken}Text\end{theorem}`
    expect(findLatexStructures(source).map((structure) => structure.name)).toEqual(['theorem'])
  })
})
