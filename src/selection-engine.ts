import { parseMathExpression } from './expression'
import { findMathRegions, findSmallestRegion } from './regions'
import { findLatexStructures } from './structures'
import { ExprNode, LatexStructure, MathRegion, Span, containsSpan, equalSpans, span, spanLength } from './types'

interface DocumentCache {
  readonly version: number
  readonly text: string
  readonly regions: MathRegion[]
  readonly structures: LatexStructure[]
  readonly expressions: Map<number, ExprNode | null>
}

function containsCursor(value: Span, offset: number): boolean {
  return value.start <= offset && offset <= value.end
}

function childAt(children: readonly ExprNode[], offset: number): ExprNode | undefined {
  const candidates = children.filter((child) => containsCursor(child.span, offset))
  candidates.sort((left, right) => {
    const leftStarts = left.span.start === offset ? 0 : 1
    const rightStarts = right.span.start === offset ? 0 : 1
    if (leftStarts !== rightStarts) {
      return leftStarts - rightStarts
    }
    const leftInside = left.span.start < offset && offset < left.span.end ? 0 : 1
    const rightInside = right.span.start < offset && offset < right.span.end ? 0 : 1
    return leftInside - rightInside || spanLength(left.span) - spanLength(right.span)
  })
  return candidates[0]
}

function expressionPath(root: ExprNode, offset: number): Span[] {
  if (!containsCursor(root.span, offset)) {
    return []
  }
  const child = childAt(root.children, offset)
  const nested = child ? expressionPath(child, offset) : []
  return [...nested, root.span]
}

function trimTrivia(text: string, value: Span): Span {
  let start = value.start
  let end = value.end

  while (start < end) {
    if (/\s/.test(text[start] ?? '')) {
      start += 1
      continue
    }
    if (text[start] === '%') {
      const newline = text.indexOf('\n', start + 1)
      start = newline < 0 || newline >= end ? end : newline + 1
      continue
    }
    break
  }
  while (end > start && /\s/.test(text[end - 1] ?? '')) {
    end -= 1
  }
  return span(start, end)
}

function appendNested(result: Span[], candidate: Span, cursor: number): void {
  if (!containsCursor(candidate, cursor)) {
    return
  }
  const previous = result[result.length - 1]
  if (previous && (equalSpans(previous, candidate) || !containsSpan(candidate, previous))) {
    return
  }
  result.push(candidate)
}

export class MathSelectionEngine {
  private readonly documents = new Map<string, DocumentCache>()

  public selections(documentKey: string, text: string, version: number, offsets: readonly number[]): Span[][] {
    const cache = this.getDocument(documentKey, text, version)
    return offsets.map((offset) => this.selectionAt(cache, offset))
  }

  public forget(documentKey: string): void {
    this.documents.delete(documentKey)
  }

  public clear(): void {
    this.documents.clear()
  }

  private getDocument(documentKey: string, text: string, version: number): DocumentCache {
    const existing = this.documents.get(documentKey)
    if (existing && existing.version === version && existing.text === text) {
      return existing
    }
    const cache: DocumentCache = {
      version,
      text,
      regions: findMathRegions(text),
      structures: findLatexStructures(text),
      expressions: new Map()
    }
    this.documents.set(documentKey, cache)
    return cache
  }

  private selectionAt(cache: DocumentCache, offset: number): Span[] {
    const result: Span[] = []
    const regionIndex = findSmallestRegion(cache.regions, offset)
    if (regionIndex !== undefined) {
      const region = cache.regions[regionIndex]
      if (region) {
        let expression = cache.expressions.get(regionIndex)
        if (expression === undefined) {
          try {
            expression = parseMathExpression(cache.text.slice(region.outer.start, region.outer.end), region) ?? null
          } catch {
            expression = null
          }
          cache.expressions.set(regionIndex, expression)
        }

        if (expression !== null) {
          for (const candidate of expressionPath(expression, offset)) {
            appendNested(result, candidate, offset)
          }

          let currentIndex: number | undefined = regionIndex
          while (currentIndex !== undefined) {
            const current: MathRegion | undefined = cache.regions[currentIndex]
            if (!current) {
              break
            }
            appendNested(result, trimTrivia(cache.text, current.content), offset)
            appendNested(result, current.outer, offset)
            currentIndex = current.parent
          }
        }
      }
    }

    const structuralSpans: Span[] = []
    for (const structure of cache.structures) {
      if (!containsCursor(structure.outer, offset)) {
        continue
      }
      if (structure.kind === 'macro' && structure.content && containsCursor(structure.content, offset)) {
        structuralSpans.push(trimTrivia(cache.text, structure.content))
      }
      structuralSpans.push(structure.outer)
    }
    structuralSpans.sort((left, right) => spanLength(left) - spanLength(right) || left.start - right.start)
    for (const structuralSpan of structuralSpans) {
      appendNested(result, structuralSpan, offset)
    }

    return result.length > 0 ? result : [span(offset, offset)]
  }
}
