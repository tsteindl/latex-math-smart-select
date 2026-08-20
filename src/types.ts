export interface Span {
  readonly start: number
  readonly end: number
}

export type MathRegionKind = 'inline' | 'display' | 'environment'

export interface MathRegion {
  readonly kind: MathRegionKind
  readonly outer: Span
  readonly content: Span
  readonly environment?: string
  parent?: number
}

export interface LatexStructure {
  readonly kind: 'environment' | 'macro'
  readonly name: string
  readonly outer: Span
  readonly content?: Span
}

export type ExprRole = 'atom' | 'function' | 'delimited'

export interface ExprNode {
  readonly kind: 'leaf' | 'wrapper' | 'operation' | 'rows'
  readonly span: Span
  readonly children: readonly ExprNode[]
  readonly role: ExprRole
  readonly operationGroup?: string
}

export function span(start: number, end: number): Span {
  return { start, end }
}

export function spanLength(value: Span): number {
  return value.end - value.start
}

export function containsOffset(value: Span, offset: number): boolean {
  return value.start <= offset && offset <= value.end
}

export function containsSpan(outer: Span, inner: Span): boolean {
  return outer.start <= inner.start && outer.end >= inner.end
}

export function equalSpans(left: Span, right: Span): boolean {
  return left.start === right.start && left.end === right.end
}

export function mergeSpans(left: Span, right: Span): Span {
  return span(Math.min(left.start, right.start), Math.max(left.end, right.end))
}
