import { containsSpan, MathRegion, span, spanLength } from './types'

const MATH_ENVIRONMENTS = new Set([
  'math',
  'displaymath',
  'equation',
  'align',
  'alignat',
  'aligned',
  'alignedat',
  'gather',
  'gathered',
  'multline',
  'flalign',
  'eqnarray',
  'split',
  'cases',
  'dcases',
  'array',
  'matrix',
  'pmatrix',
  'bmatrix',
  'vmatrix',
  'smallmatrix',
  'subarray'
])

export const VERBATIM_ENVIRONMENTS = new Set([
  'verbatim',
  'verbatim*',
  'lstlisting',
  'minted',
  'filecontents',
  'filecontents*'
])

interface OpenDelimiter {
  readonly delimiter: '$' | '$$' | '\\(' | '\\['
  readonly start: number
  readonly contentStart: number
}

interface OpenEnvironment {
  readonly name: string
  readonly normalizedName: string
  readonly start: number
  readonly contentStart: number
}

export interface EnvironmentCommand {
  readonly command: 'begin' | 'end'
  readonly name: string
  readonly end: number
}

export function normalizeEnvironment(name: string): string {
  return name.toLowerCase().replace(/\*$/, '')
}

function isMathEnvironment(name: string): boolean {
  return MATH_ENVIRONMENTS.has(normalizeEnvironment(name))
}

export function readEnvironmentCommand(text: string, offset: number): EnvironmentCommand | undefined {
  const match = /^\\(begin|end)\s*\{([^{}\r\n]+)\}/.exec(text.slice(offset))
  if (!match || !match[1] || !match[2]) {
    return undefined
  }
  return {
    command: match[1] as 'begin' | 'end',
    name: match[2].trim(),
    end: offset + match[0].length
  }
}

export function skipControlSequence(text: string, offset: number): number {
  const next = text[offset + 1]
  if (next === undefined) {
    return offset + 1
  }
  if (/[A-Za-z@]/.test(next)) {
    let end = offset + 2
    while (end < text.length && /[A-Za-z@]/.test(text[end] ?? '')) {
      end += 1
    }
    if (text[end] === '*') {
      end += 1
    }
    return end
  }
  return offset + 2
}

export function skipVerbCommand(text: string, offset: number): number | undefined {
  const match = /^\\verb\*?/.exec(text.slice(offset))
  if (!match) {
    return undefined
  }
  const delimiterOffset = offset + match[0].length
  const delimiter = text[delimiterOffset]
  if (!delimiter || /\s/.test(delimiter)) {
    return delimiterOffset
  }
  const close = text.indexOf(delimiter, delimiterOffset + 1)
  return close < 0 ? text.length : close + 1
}

function closingDelimiter(open: OpenDelimiter): string {
  switch (open.delimiter) {
    case '$':
      return '$'
    case '$$':
      return '$$'
    case '\\(':
      return '\\)'
    case '\\[':
      return '\\]'
  }
}

function delimiterKind(delimiter: OpenDelimiter['delimiter']): MathRegion['kind'] {
  return delimiter === '$' || delimiter === '\\(' ? 'inline' : 'display'
}

function assignParents(regions: MathRegion[]): MathRegion[] {
  regions.sort((left, right) => {
    const lengthDifference = spanLength(left.outer) - spanLength(right.outer)
    return lengthDifference || left.outer.start - right.outer.start
  })

  for (let childIndex = 0; childIndex < regions.length; childIndex += 1) {
    const child = regions[childIndex]
    if (!child) {
      continue
    }
    for (let parentIndex = childIndex + 1; parentIndex < regions.length; parentIndex += 1) {
      const parent = regions[parentIndex]
      if (parent && containsSpan(parent.outer, child.outer)) {
        child.parent = parentIndex
        break
      }
    }
  }
  return regions
}

export function findMathRegions(text: string): MathRegion[] {
  const regions: MathRegion[] = []
  const environmentStack: OpenEnvironment[] = []
  let delimiter: OpenDelimiter | undefined
  let offset = 0

  while (offset < text.length) {
    const character = text[offset]

    if (character === '%') {
      const newline = text.indexOf('\n', offset + 1)
      offset = newline < 0 ? text.length : newline + 1
      continue
    }

    if (character === '\\') {
      const environment = readEnvironmentCommand(text, offset)
      if (environment) {
        const normalizedName = normalizeEnvironment(environment.name)
        if (environment.command === 'begin' && VERBATIM_ENVIRONMENTS.has(environment.name.toLowerCase())) {
          const closing = `\\end{${environment.name}}`
          const closingOffset = text.indexOf(closing, environment.end)
          offset = closingOffset < 0 ? text.length : closingOffset + closing.length
          continue
        }

        if (isMathEnvironment(environment.name)) {
          if (environment.command === 'begin') {
            environmentStack.push({
              name: environment.name,
              normalizedName,
              start: offset,
              contentStart: environment.end
            })
          } else {
            let matchIndex = environmentStack.length - 1
            while (matchIndex >= 0 && environmentStack[matchIndex]?.normalizedName !== normalizedName) {
              matchIndex -= 1
            }
            if (matchIndex >= 0) {
              const opening = environmentStack[matchIndex]
              environmentStack.splice(matchIndex)
              if (opening) {
                regions.push({
                  kind: 'environment',
                  environment: opening.name,
                  outer: span(opening.start, environment.end),
                  content: span(opening.contentStart, offset)
                })
              }
            }
          }
        }
        offset = environment.end
        continue
      }

      const verbEnd = skipVerbCommand(text, offset)
      if (verbEnd !== undefined) {
        offset = verbEnd
        continue
      }

      const pair = text.slice(offset, offset + 2)
      if ((pair === '\\(' || pair === '\\[') && delimiter === undefined && environmentStack.length === 0) {
        delimiter = {
          delimiter: pair as '\\(' | '\\[',
          start: offset,
          contentStart: offset + 2
        }
        offset += 2
        continue
      }
      if (delimiter && pair === closingDelimiter(delimiter) && environmentStack.length === 0) {
        regions.push({
          kind: delimiterKind(delimiter.delimiter),
          outer: span(delimiter.start, offset + 2),
          content: span(delimiter.contentStart, offset)
        })
        delimiter = undefined
        offset += 2
        continue
      }

      offset = skipControlSequence(text, offset)
      continue
    }

    if (character === '$' && environmentStack.length === 0) {
      const candidate = text[offset + 1] === '$' ? '$$' : '$'
      if (!delimiter) {
        delimiter = {
          delimiter: candidate,
          start: offset,
          contentStart: offset + candidate.length
        }
        offset += candidate.length
        continue
      }
      if (delimiter.delimiter === candidate) {
        regions.push({
          kind: delimiterKind(delimiter.delimiter),
          outer: span(delimiter.start, offset + candidate.length),
          content: span(delimiter.contentStart, offset)
        })
        delimiter = undefined
        offset += candidate.length
        continue
      }
    }

    offset += 1
  }

  return assignParents(regions)
}

export function findSmallestRegion(regions: readonly MathRegion[], offset: number): number | undefined {
  const candidates = regions
    .map((region, index) => ({ region, index }))
    .filter(({ region }) => region.outer.start <= offset && offset <= region.outer.end)
  candidates.sort((left, right) => {
    const leftStarts = left.region.outer.start === offset ? 0 : 1
    const rightStarts = right.region.outer.start === offset ? 0 : 1
    return leftStarts - rightStarts || spanLength(left.region.outer) - spanLength(right.region.outer)
  })
  return candidates[0]?.index
}
