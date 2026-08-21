import { latexParser } from 'latex-utensils'

import { ExprNode, ExprRole, MathRegion, Span, mergeSpans, span } from './types'

type LatexNode = latexParser.Node

interface OperatorToken {
  readonly kind: 'operator'
  readonly name: string
  readonly group: string
  readonly precedence: number
  readonly span: Span
  readonly node?: ExprNode
  readonly unary: boolean
}

interface ExpressionToken {
  readonly kind: 'expression'
  readonly node: ExprNode
}

type ExpressionItem = OperatorToken | ExpressionToken

const MATRIX_ENVIRONMENTS = new Set([
  'array',
  'bmatrix',
  'cases',
  'dcases',
  'matrix',
  'pmatrix',
  'vmatrix',
  'smallmatrix',
  'subarray'
])

const FUNCTION_COMMANDS = new Set([
  'arccos',
  'arcsin',
  'arctan',
  'arg',
  'cos',
  'cosh',
  'cot',
  'coth',
  'csc',
  'deg',
  'det',
  'dim',
  'exp',
  'gcd',
  'hom',
  'inf',
  'ker',
  'lg',
  'lim',
  'liminf',
  'limsup',
  'ln',
  'log',
  'max',
  'min',
  'operatorname',
  'Pr',
  'sec',
  'sin',
  'sinh',
  'sup',
  'tan',
  'tanh'
])

const SPACING_COMMANDS = new Set([
  ',',
  ':',
  ';',
  '!',
  'enspace',
  'hfill',
  'hspace',
  'hspace*',
  'kern',
  'mkern',
  'negmedspace',
  'negthickspace',
  'negthinspace',
  'quad',
  'qquad',
  'space',
  'thinspace'
])

const MULTIPLICATIVE_COMMANDS = new Set([
  'ast',
  'bullet',
  'cdot',
  'circ',
  'div',
  'divideontimes',
  'dot',
  'mod',
  'otimes',
  'star',
  'times'
])

const ADDITIVE_COMMANDS = new Set(['amalg', 'minus', 'mp', 'oplus', 'oslash', 'plus', 'pm'])

const RELATION_COMMANDS = new Set([
  'approx',
  'asymp',
  'bowtie',
  'cong',
  'dashv',
  'equiv',
  'ge',
  'geq',
  'gg',
  'in',
  'le',
  'leq',
  'll',
  'models',
  'ne',
  'neq',
  'ni',
  'notin',
  'parallel',
  'perp',
  'prec',
  'preceq',
  'propto',
  'sim',
  'simeq',
  'sqsubset',
  'sqsubseteq',
  'sqsupset',
  'sqsupseteq',
  'subset',
  'subseteq',
  'succ',
  'succeq',
  'supset',
  'supseteq',
  'vdash'
])

const LOGICAL_COMMANDS = new Set([
  'implies',
  'iff',
  'land',
  'leftarrow',
  'leftrightarrow',
  'longleftarrow',
  'longleftrightarrow',
  'longrightarrow',
  'lor',
  'mid',
  'rightarrow',
  'vee',
  'wedge'
])

const UNARY_COMMANDS = new Set(['lnot', 'neg'])

function leaf(value: Span, role: ExprRole = 'atom'): ExprNode {
  return { kind: 'leaf', span: value, children: [], role }
}

function expression(node: ExprNode): ExpressionToken {
  return { kind: 'expression', node }
}

function normalizeCommand(name: string): string {
  return name.startsWith('\\') ? name.slice(1) : name
}

function operatorInfo(name: string, value: Span, node?: ExprNode): OperatorToken | undefined {
  const normalized = normalizeCommand(name)
  if (normalized === ',' || normalized === ';') {
    return { kind: 'operator', name: normalized, group: 'separator', precedence: 1, span: value, node, unary: false }
  }
  if (LOGICAL_COMMANDS.has(normalized)) {
    return { kind: 'operator', name: normalized, group: 'logical', precedence: 2, span: value, node, unary: false }
  }
  if (RELATION_COMMANDS.has(normalized) || ['=', '<', '>', '\u2264', '\u2265', '\u2260', '\u2248', '\u2208', '\u2209'].includes(normalized)) {
    return { kind: 'operator', name: normalized, group: 'relation', precedence: 3, span: value, node, unary: false }
  }
  if (ADDITIVE_COMMANDS.has(normalized) || normalized === '+' || normalized === '-') {
    return { kind: 'operator', name: normalized, group: 'additive', precedence: 4, span: value, node, unary: true }
  }
  if (MULTIPLICATIVE_COMMANDS.has(normalized) || normalized === '*' || normalized === '/') {
    return { kind: 'operator', name: normalized, group: 'multiplicative', precedence: 5, span: value, node, unary: false }
  }
  if (UNARY_COMMANDS.has(normalized)) {
    return { kind: 'operator', name: normalized, group: 'unary', precedence: 6, span: value, node, unary: true }
  }
  return undefined
}

function nodeWithChildren(
  kind: ExprNode['kind'],
  value: Span,
  children: readonly ExprNode[],
  role: ExprRole = 'atom',
  operationGroup?: string
): ExprNode {
  return operationGroup === undefined
    ? { kind, span: value, children, role }
    : { kind, span: value, children, role, operationGroup }
}

class ExpressionBuilder {
  public constructor(
    private readonly source: string,
    private readonly baseOffset: number
  ) {}

  public buildRows(nodes: readonly LatexNode[], matrix = false): ExprNode | undefined {
    const rows: LatexNode[][] = [[]]
    const rowBreaks: ExprNode[] = []

    for (const node of nodes) {
      if (node.kind === 'linebreak') {
        const breakSpan = this.locationSpan(node.location)
        if (breakSpan) {
          rowBreaks.push(leaf(breakSpan))
        }
        rows.push([])
      } else {
        rows[rows.length - 1]?.push(node)
      }
    }

    const builtRows = rows
      .map((row) => this.buildRow(row, matrix))
      .filter((node): node is ExprNode => node !== undefined)

    if (builtRows.length === 0) {
      return rowBreaks.length === 0 ? undefined : this.wrapChildren('rows', rowBreaks)
    }
    if (builtRows.length === 1 && rowBreaks.length === 0) {
      return builtRows[0]
    }
    return this.wrapChildren('rows', [...builtRows, ...rowBreaks])
  }

  private buildRow(nodes: readonly LatexNode[], matrix: boolean): ExprNode | undefined {
    if (!matrix) {
      const markers: ExprNode[] = []
      const expressionNodes = nodes.filter((node) => {
        if (node.kind !== 'alignmentTab') {
          return true
        }
        const markerSpan = this.locationSpan(node.location)
        if (markerSpan) {
          markers.push(leaf(markerSpan))
        }
        return false
      })
      const result = this.buildSequence(expressionNodes)
      if (markers.length === 0) {
        return result
      }
      return this.wrapChildren('rows', result ? [result, ...markers] : markers)
    }

    const cells: LatexNode[][] = [[]]
    const markers: ExprNode[] = []
    for (const node of nodes) {
      if (node.kind === 'alignmentTab') {
        const markerSpan = this.locationSpan(node.location)
        if (markerSpan) {
          markers.push(leaf(markerSpan))
        }
        cells.push([])
      } else {
        cells[cells.length - 1]?.push(node)
      }
    }
    const children = cells
      .map((cell) => this.buildSequence(cell))
      .filter((node): node is ExprNode => node !== undefined)
    children.push(...markers)
    return this.wrapChildren('rows', children)
  }

  private buildSequence(nodes: readonly LatexNode[]): ExprNode | undefined {
    const rawItems: ExpressionItem[] = []

    for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex += 1) {
      const node = nodes[nodeIndex]
      if (!node) {
        continue
      }
      if (node.kind === 'math.character' && node.content === '|') {
        const absoluteValue = this.buildAbsoluteValue(nodes, nodeIndex)
        if (absoluteValue) {
          rawItems.push(expression(absoluteValue.node))
          nodeIndex = absoluteValue.endIndex
          continue
        }
      }

      if (node.kind === 'space' || node.kind === 'softbreak' || node.kind === 'ignore' || node.kind === 'parbreak') {
        continue
      }

      if (node.kind === 'superscript' || node.kind === 'subscript') {
        this.attachScript(rawItems, node)
        continue
      }

      const converted = this.convertNode(node)
      if (!converted) {
        continue
      }

      if (
        converted.kind === 'operator' &&
        (converted.name === '!' || converted.name === "'") &&
        rawItems[rawItems.length - 1]?.kind === 'expression'
      ) {
        const previous = rawItems.pop() as ExpressionToken
        const postfixNode = converted.node ?? leaf(converted.span)
        rawItems.push(expression(nodeWithChildren('wrapper', mergeSpans(previous.node.span, converted.span), [previous.node, postfixNode], previous.node.role)))
        continue
      }

      rawItems.push(converted)
    }

    const items = this.insertImplicitOperators(this.mergeSurrogatePairs(rawItems))
    if (items.length === 0) {
      return undefined
    }

    const state = { index: 0 }
    const parsed = this.parseExpression(items, state, 1)
    if (!parsed) {
      return this.wrapChildren(
        'rows',
        items.map((item) => item.kind === 'expression' ? item.node : item.node ?? leaf(item.span))
      )
    }
    if (state.index === items.length) {
      return parsed
    }

    const leftovers: ExprNode[] = [parsed]
    for (let index = state.index; index < items.length; index += 1) {
      const item = items[index]
      if (item) {
        leftovers.push(item.kind === 'expression' ? item.node : item.node ?? leaf(item.span))
      }
    }
    return this.wrapChildren('rows', leftovers)
  }

  private buildAbsoluteValue(nodes: readonly LatexNode[], startIndex: number): { node: ExprNode; endIndex: number } | undefined {
    const opening = nodes[startIndex]
    if (opening?.kind !== 'math.character') {
      return undefined
    }
    const openingSpan = this.locationSpan(opening.location)
    if (!openingSpan) {
      return undefined
    }
    for (let endIndex = startIndex + 1; endIndex < nodes.length; endIndex += 1) {
      const closing = nodes[endIndex]
      if (closing?.kind !== 'math.character' || closing.content !== '|') {
        continue
      }
      const closingSpan = this.locationSpan(closing.location)
      if (!closingSpan) {
        continue
      }
      const inner = this.buildSequence(nodes.slice(startIndex + 1, endIndex))
      return {
        node: nodeWithChildren('wrapper', mergeSpans(openingSpan, closingSpan), inner ? [inner] : [], 'delimited'),
        endIndex
      }
    }
    return undefined
  }

  private mergeSurrogatePairs(items: readonly ExpressionItem[]): ExpressionItem[] {
    const result: ExpressionItem[] = []
    for (const item of items) {
      const previous = result[result.length - 1]
      if (
        previous?.kind === 'expression' &&
        item.kind === 'expression' &&
        previous.node.kind === 'leaf' &&
        item.node.kind === 'leaf' &&
        previous.node.span.end === item.node.span.start
      ) {
        const left = this.source.charCodeAt(previous.node.span.start - this.baseOffset)
        const right = this.source.charCodeAt(item.node.span.start - this.baseOffset)
        if (left >= 0xd800 && left <= 0xdbff && right >= 0xdc00 && right <= 0xdfff) {
          result.pop()
          result.push(expression(leaf(mergeSpans(previous.node.span, item.node.span))))
          continue
        }
      }
      result.push(item)
    }
    return result
  }

  private insertImplicitOperators(items: readonly ExpressionItem[]): ExpressionItem[] {
    const result: ExpressionItem[] = []
    for (const item of items) {
      const previous = result[result.length - 1]
      if (previous?.kind === 'expression' && item.kind === 'expression') {
        const application = item.node.role === 'delimited' && (previous.node.role === 'function' || this.isSimpleFunction(previous.node))
        result.push({
          kind: 'operator',
          name: application ? 'application' : 'adjacency',
          group: application ? 'application' : 'adjacency',
          precedence: 6,
          span: span(previous.node.span.end, item.node.span.start),
          unary: false
        })
      }
      result.push(item)
    }
    return result
  }

  private isSimpleFunction(node: ExprNode): boolean {
    const text = this.source.slice(node.span.start - this.baseOffset, node.span.end - this.baseOffset)
    return /^[A-Za-z]$/.test(text)
  }

  private parseExpression(items: readonly ExpressionItem[], state: { index: number }, minimumPrecedence: number): ExprNode | undefined {
    let left = this.parsePrefix(items, state)
    if (!left) {
      return undefined
    }

    while (state.index < items.length) {
      const item = items[state.index]
      if (!item || item.kind !== 'operator' || item.precedence < minimumPrecedence) {
        break
      }
      state.index += 1
      const right = this.parseExpression(items, state, item.precedence + 1)
      if (!right) {
        state.index -= 1
        break
      }

      const operatorChildren = item.node ? [item.node] : []
      const children = left.kind === 'operation' && left.operationGroup === item.group && item.group !== 'relation'
        ? [...left.children, ...operatorChildren, right]
        : [left, ...operatorChildren, right]
      left = nodeWithChildren('operation', mergeSpans(left.span, right.span), children, 'atom', item.group)
    }
    return left
  }

  private parsePrefix(items: readonly ExpressionItem[], state: { index: number }): ExprNode | undefined {
    const item = items[state.index]
    if (!item) {
      return undefined
    }
    if (item.kind === 'expression') {
      state.index += 1
      return item.node
    }

    state.index += 1
    if (item.unary) {
      const operand = this.parseExpression(items, state, 6)
      if (operand) {
        const operatorNode = item.node ?? leaf(item.span)
        return nodeWithChildren('operation', mergeSpans(item.span, operand.span), [operatorNode, operand], 'atom', 'unary')
      }
    }
    return item.node ?? leaf(item.span)
  }

  private attachScript(items: ExpressionItem[], scriptNode: latexParser.Superscript | latexParser.Subscript): void {
    const scriptSpan = this.locationSpan(scriptNode.location)
    if (!scriptSpan) {
      return
    }
    const previous = items[items.length - 1]
    if (!previous || previous.kind !== 'expression') {
      items.push(expression(leaf(scriptSpan)))
      return
    }

    items.pop()
    const argument = scriptNode.arg ? this.convertOperand(scriptNode.arg) : undefined
    const markerEnd = argument ? Math.min(argument.span.start, scriptSpan.end) : scriptSpan.end
    const marker = leaf(span(scriptSpan.start, markerEnd))
    const children = argument ? [previous.node, marker, argument] : [previous.node, marker]
    items.push(expression(nodeWithChildren('wrapper', mergeSpans(previous.node.span, scriptSpan), children, previous.node.role)))
  }

  private convertOperand(node: LatexNode): ExprNode | undefined {
    if (node.kind === 'arg.group' || node.kind === 'arg.optional') {
      return this.buildArgument(node, false)
    }
    const converted = this.convertNode(node)
    return converted?.kind === 'expression' ? converted.node : converted?.node ?? (converted ? leaf(converted.span) : undefined)
  }

  private convertNode(node: LatexNode): ExpressionItem | undefined {
    const location = 'location' in node ? this.locationSpan(node.location) : undefined

    switch (node.kind) {
      case 'math.character': {
        if (!location) {
          return undefined
        }
        if (node.content === '!' || node.content === "'") {
          return { kind: 'operator', name: node.content, group: 'postfix', precedence: 7, span: location, node: leaf(location), unary: false }
        }
        const operator = operatorInfo(node.content, location, leaf(location))
        return operator ?? expression(leaf(location))
      }
      case 'text.string':
      case 'activeCharacter':
      case 'commandParameter':
      case 'verb':
      case 'env.verbatim':
        return location ? expression(leaf(location)) : undefined
      case 'command': {
        if (!location) {
          return undefined
        }
        const commandName = normalizeCommand(node.name)
        if (SPACING_COMMANDS.has(commandName)) {
          return undefined
        }
        const tokenSpan = this.commandTokenSpan(location)
        const commandLeaf = leaf(tokenSpan, FUNCTION_COMMANDS.has(commandName) ? 'function' : 'atom')
        const operator = operatorInfo(commandName, tokenSpan, commandLeaf)
        if (operator && node.args.length === 0) {
          return operator
        }
        const argumentNodes = node.args
          .map((argument) => this.buildArgument(argument, true))
          .filter((argument): argument is ExprNode => argument !== undefined)
        const role: ExprRole = FUNCTION_COMMANDS.has(commandName) ? 'function' : 'atom'
        return expression(nodeWithChildren('wrapper', location, [commandLeaf, ...argumentNodes], role))
      }
      case 'command.text': {
        if (!location) {
          return undefined
        }
        const argument = this.buildArgument(node.arg, true)
        return expression(nodeWithChildren('wrapper', location, argument ? [argument] : [], 'atom'))
      }
      case 'command.label': {
        if (!location) {
          return undefined
        }
        const key = this.commandArgumentContentSpan(location)
        return expression(nodeWithChildren('wrapper', location, key ? [leaf(key)] : [], 'atom'))
      }
      case 'arg.group':
      case 'arg.optional': {
        const argument = this.buildArgument(node, false)
        return argument ? expression(argument) : undefined
      }
      case 'math.math_delimiters':
      case 'math.matching_delimiters': {
        if (!location) {
          return undefined
        }
        const inner = this.buildRows(node.content)
        return expression(nodeWithChildren('wrapper', location, inner ? [inner] : [], 'delimited'))
      }
      case 'env':
      case 'env.math.align':
      case 'env.math.aligned': {
        if (!location) {
          return undefined
        }
        const name = node.name.toLowerCase().replace(/\*$/, '')
        const body = this.buildRows(node.content, MATRIX_ENVIRONMENTS.has(name))
        const arguments_ = node.args
          .map((argument) => this.buildArgument(argument, true))
          .filter((argument): argument is ExprNode => argument !== undefined)
        return expression(nodeWithChildren('wrapper', location, [...arguments_, ...(body ? [body] : [])], 'delimited'))
      }
      case 'inlineMath':
      case 'displayMath': {
        if (!location) {
          return undefined
        }
        const inner = this.buildRows(node.content)
        return expression(nodeWithChildren('wrapper', location, inner ? [inner] : [], 'delimited'))
      }
      case 'linebreak':
      case 'alignmentTab':
      case 'superscript':
      case 'subscript':
        return location ? expression(leaf(location)) : undefined
      case 'command.def':
      case 'command.href':
      case 'command.url':
      case 'env.lstlisting':
      case 'env.minted':
        return location ? expression(leaf(location)) : undefined
      case 'ignore':
      case 'parbreak':
      case 'softbreak':
      case 'space':
        return undefined
    }
  }

  private buildArgument(argument: latexParser.Group | latexParser.OptionalArg, macroArgument: boolean): ExprNode | undefined {
    const location = this.locationSpan(argument.location)
    if (!location) {
      return undefined
    }
    const inner = this.buildRows(argument.content)
    if (macroArgument && argument.kind === 'arg.group') {
      return inner
    }
    return nodeWithChildren('wrapper', location, inner ? [inner] : [], argument.kind === 'arg.optional' ? 'delimited' : 'atom')
  }

  private commandTokenSpan(location: Span): Span {
    const localStart = location.start - this.baseOffset
    const match = /^\\(?:[A-Za-z@]+\*?|[^\r\n])/.exec(this.source.slice(localStart))
    return span(location.start, Math.min(location.end, location.start + (match?.[0].length ?? 1)))
  }

  private commandArgumentContentSpan(location: Span): Span | undefined {
    const localStart = location.start - this.baseOffset
    const localEnd = location.end - this.baseOffset
    const source = this.source.slice(localStart, localEnd)
    const opening = source.indexOf('{')
    const closing = source.lastIndexOf('}')
    if (opening < 0 || closing <= opening) {
      return undefined
    }

    let start = location.start + opening + 1
    let end = location.start + closing
    while (start < end && /\s/.test(this.source[start - this.baseOffset] ?? '')) {
      start += 1
    }
    while (end > start && /\s/.test(this.source[end - this.baseOffset - 1] ?? '')) {
      end -= 1
    }
    return span(start, end)
  }

  private locationSpan(location: latexParser.Location | undefined): Span | undefined {
    return location ? span(this.baseOffset + location.start.offset, this.baseOffset + location.end.offset) : undefined
  }

  private wrapChildren(kind: 'rows' | 'wrapper', children: readonly ExprNode[]): ExprNode | undefined {
    if (children.length === 0) {
      return undefined
    }
    if (children.length === 1) {
      return children[0]
    }
    let value = children[0]?.span
    if (!value) {
      return undefined
    }
    for (const child of children.slice(1)) {
      value = mergeSpans(value, child.span)
    }
    return nodeWithChildren(kind, value, children)
  }
}

function topLevelMathNodes(ast: latexParser.LatexAst): { nodes: readonly LatexNode[]; matrix: boolean } | undefined {
  const top = ast.content[0]
  if (!top) {
    return undefined
  }
  if (top.kind === 'inlineMath' || top.kind === 'displayMath') {
    return { nodes: top.content, matrix: false }
  }
  if (top.kind === 'env.math.align' || top.kind === 'env.math.aligned' || top.kind === 'env') {
    const name = top.name.toLowerCase().replace(/\*$/, '')
    return { nodes: top.content, matrix: MATRIX_ENVIRONMENTS.has(name) }
  }
  return { nodes: ast.content, matrix: false }
}

export function parseMathExpression(regionSource: string, region: MathRegion): ExprNode | undefined {
  const ast = latexParser.parse(regionSource, { enableMathCharacterLocation: true })
  const math = topLevelMathNodes(ast)
  if (!math) {
    return undefined
  }
  return new ExpressionBuilder(regionSource, region.outer.start).buildRows(math.nodes, math.matrix)
}
