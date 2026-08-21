import { LatexStructure, span, spanLength } from './types'
import {
  VERBATIM_ENVIRONMENTS,
  readEnvironmentCommand,
  skipControlSequence,
  skipVerbCommand
} from './regions'

interface OpenEnvironment {
  readonly name: string
  readonly start: number
  readonly contentStart: number
}

interface BalancedArgument {
  readonly outerEnd: number
  readonly contentStart: number
  readonly contentEnd: number
}

const KEY_ARGUMENT_COMMANDS = new Set(['autoref', 'cref', 'eqref', 'label', 'ref'])

function skipComment(text: string, offset: number): number {
  const newline = text.indexOf('\n', offset + 1)
  return newline < 0 ? text.length : newline + 1
}

function skipTrivia(text: string, offset: number): number {
  let cursor = offset
  while (cursor < text.length) {
    if (/\s/.test(text[cursor] ?? '')) {
      cursor += 1
      continue
    }
    if (text[cursor] === '%') {
      cursor = skipComment(text, cursor)
      continue
    }
    break
  }
  return cursor
}

function readBalancedArgument(text: string, offset: number, opening: '{' | '['): BalancedArgument | undefined {
  const closing = opening === '{' ? '}' : ']'
  if (text[offset] !== opening) {
    return undefined
  }

  let depth = 1
  let braceDepth = 0
  let cursor = offset + 1
  while (cursor < text.length) {
    const character = text[cursor]
    if (character === '%') {
      cursor = skipComment(text, cursor)
      continue
    }
    if (character === '\\') {
      const verbEnd = skipVerbCommand(text, cursor)
      cursor = verbEnd ?? skipControlSequence(text, cursor)
      continue
    }

    if (opening === '[') {
      if (character === '{') {
        braceDepth += 1
      } else if (character === '}' && braceDepth > 0) {
        braceDepth -= 1
      } else if (braceDepth === 0 && character === '[') {
        depth += 1
      } else if (braceDepth === 0 && character === closing) {
        depth -= 1
      }
    } else if (character === opening) {
      depth += 1
    } else if (character === closing) {
      depth -= 1
    }

    if (depth === 0) {
      return {
        outerEnd: cursor + 1,
        contentStart: offset + 1,
        contentEnd: cursor
      }
    }
    cursor += 1
  }
  return undefined
}

function readCaption(text: string, offset: number): LatexStructure | undefined {
  const commandEnd = skipControlSequence(text, offset)
  const command = text.slice(offset + 1, commandEnd)
  if (command !== 'caption' && command !== 'caption*') {
    return undefined
  }

  let argumentOffset = skipTrivia(text, commandEnd)
  if (text[argumentOffset] === '[') {
    const optional = readBalancedArgument(text, argumentOffset, '[')
    if (!optional) {
      return undefined
    }
    argumentOffset = skipTrivia(text, optional.outerEnd)
  }

  const caption = readBalancedArgument(text, argumentOffset, '{')
  if (!caption) {
    return undefined
  }
  return {
    kind: 'macro',
    name: command,
    outer: span(offset, caption.outerEnd),
    content: span(caption.contentStart, caption.contentEnd)
  }
}

function readKeyArgumentMacro(text: string, offset: number): LatexStructure | undefined {
  const commandEnd = skipControlSequence(text, offset)
  const command = text.slice(offset + 1, commandEnd)
  if (!KEY_ARGUMENT_COMMANDS.has(command)) {
    return undefined
  }

  const argumentOffset = skipTrivia(text, commandEnd)
  const argument = readBalancedArgument(text, argumentOffset, '{')
  if (!argument) {
    return undefined
  }
  return {
    kind: 'macro',
    name: command,
    outer: span(offset, argument.outerEnd),
    content: span(argument.contentStart, argument.contentEnd)
  }
}

export function findLatexStructures(text: string): LatexStructure[] {
  const structures: LatexStructure[] = []
  const environmentStack: OpenEnvironment[] = []
  let offset = 0

  while (offset < text.length) {
    const character = text[offset]
    if (character === '%') {
      offset = skipComment(text, offset)
      continue
    }
    if (character !== '\\') {
      offset += 1
      continue
    }

    const environment = readEnvironmentCommand(text, offset)
    if (environment) {
      if (environment.command === 'begin' && VERBATIM_ENVIRONMENTS.has(environment.name.toLowerCase())) {
        const closing = `\\end{${environment.name}}`
        const closingOffset = text.indexOf(closing, environment.end)
        offset = closingOffset < 0 ? text.length : closingOffset + closing.length
        continue
      }

      if (environment.command === 'begin') {
        environmentStack.push({
          name: environment.name,
          start: offset,
          contentStart: environment.end
        })
      } else {
        let matchIndex = environmentStack.length - 1
        while (matchIndex >= 0 && environmentStack[matchIndex]?.name !== environment.name) {
          matchIndex -= 1
        }
        if (matchIndex >= 0) {
          const opening = environmentStack[matchIndex]
          environmentStack.splice(matchIndex)
          if (opening && opening.name.toLowerCase() !== 'document') {
            structures.push({
              kind: 'environment',
              name: opening.name,
              outer: span(opening.start, environment.end),
              content: span(opening.contentStart, offset)
            })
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

    const caption = readCaption(text, offset)
    if (caption) {
      structures.push(caption)
    }
    const keyArgument = readKeyArgumentMacro(text, offset)
    if (keyArgument) {
      structures.push(keyArgument)
    }
    offset = skipControlSequence(text, offset)
  }

  structures.sort((left, right) => {
    return spanLength(left.outer) - spanLength(right.outer) || left.outer.start - right.outer.start
  })
  return structures
}
