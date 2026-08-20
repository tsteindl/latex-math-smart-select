import * as vscode from 'vscode'

import { MathSelectionEngine } from './selection-engine'
import { Span } from './types'

function toRange(document: vscode.TextDocument, value: Span): vscode.Range {
  return new vscode.Range(document.positionAt(value.start), document.positionAt(value.end))
}

function toSelectionRange(document: vscode.TextDocument, spans: readonly Span[]): vscode.SelectionRange {
  let parent: vscode.SelectionRange | undefined
  for (let index = spans.length - 1; index >= 0; index -= 1) {
    const value = spans[index]
    if (value) {
      parent = new vscode.SelectionRange(toRange(document, value), parent)
    }
  }
  return parent ?? new vscode.SelectionRange(new vscode.Range(0, 0, 0, 0))
}

export class LatexMathSelectionRangeProvider implements vscode.SelectionRangeProvider, vscode.Disposable {
  private readonly engine = new MathSelectionEngine()
  private readonly closeSubscription = vscode.workspace.onDidCloseTextDocument((document) => {
    this.engine.forget(document.uri.toString())
  })

  public provideSelectionRanges(
    document: vscode.TextDocument,
    positions: readonly vscode.Position[],
    token: vscode.CancellationToken
  ): vscode.ProviderResult<vscode.SelectionRange[]> {
    if (token.isCancellationRequested) {
      return []
    }

    const offsets = positions.map((position) => document.offsetAt(position))
    const selections = this.engine.selections(document.uri.toString(), document.getText(), document.version, offsets)
    if (token.isCancellationRequested) {
      return []
    }
    return selections.map((spans) => toSelectionRange(document, spans))
  }

  public dispose(): void {
    this.closeSubscription.dispose()
    this.engine.clear()
  }
}
