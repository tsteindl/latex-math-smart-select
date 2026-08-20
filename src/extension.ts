import * as vscode from 'vscode'

import { LatexMathSelectionRangeProvider } from './provider'

export function activate(context: vscode.ExtensionContext): void {
  const provider = new LatexMathSelectionRangeProvider()
  const selector: vscode.DocumentSelector = [{ language: 'latex' }, { language: 'tex' }]
  context.subscriptions.push(provider, vscode.languages.registerSelectionRangeProvider(selector, provider))
}

export function deactivate(): void {
  // Subscriptions registered by activate are disposed by VS Code.
}
