import * as vscode from 'vscode'

function assertSubsequence(actual: readonly string[], expected: readonly string[], context = 'selection'): void {
  let actualIndex = 0
  for (const value of expected) {
    while (actualIndex < actual.length && actual[actualIndex] !== value) {
      actualIndex += 1
    }
    if (actualIndex >= actual.length) {
      throw new Error(`${context}: missing selection ${JSON.stringify(value)} in ${JSON.stringify(actual)}`)
    }
    actualIndex += 1
  }
}

async function verifyLanguage(language: 'latex' | 'tex'): Promise<void> {
  const source = String.raw`$a + b \cdot c^2$`
  const document = await vscode.workspace.openTextDocument({ language, content: source })
  const extension = vscode.extensions.getExtension('local.latex-math-smart-select')
  if (!extension) {
    throw new Error('Development extension was not discovered by VS Code.')
  }
  await extension.activate()
  if (language === 'latex' && process.env.LATEX_SMART_SELECT_EXPECT_WORKSHOP === '1') {
    const latexWorkshop = vscode.extensions.getExtension('james-yu.latex-workshop')
    if (!latexWorkshop) {
      throw new Error('LaTeX Workshop was requested but is not installed in the test host.')
    }
    await latexWorkshop.activate()
  }
  const cursor = document.positionAt(source.indexOf('c^2'))
  const result = await vscode.commands.executeCommand<vscode.SelectionRange[]>(
    'vscode.executeSelectionRangeProvider',
    document.uri,
    [cursor]
  )
  if (!result?.[0]) {
    throw new Error(`No selection ranges returned for ${language}`)
  }

  const selections: string[] = []
  let current: vscode.SelectionRange | undefined = result[0]
  while (current) {
    selections.push(document.getText(current.range))
    current = current.parent
  }
  const expected = [
    'c',
    'c^2',
    String.raw`b \cdot c^2`,
    String.raw`a + b \cdot c^2`,
    source
  ]
  assertSubsequence(selections, expected, `${language} provider hierarchy`)

  const editor = await vscode.window.showTextDocument(document)
  await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup')
  editor.selection = new vscode.Selection(cursor, cursor)
  const expanded: string[] = []
  for (let step = 0; step < 20; step += 1) {
    const before = editor.selection
    await vscode.commands.executeCommand('editor.action.smartSelect.expand')
    if (editor.selection.isEqual(before)) {
      break
    }
    expanded.push(document.getText(editor.selection))
    if (document.getText(editor.selection) === source) {
      break
    }
  }
  assertSubsequence(expanded, expected, `${language} Expand Selection command`)
  const previous = expanded.at(-2)
  await vscode.commands.executeCommand('editor.action.smartSelect.shrink')
  if (previous !== undefined && document.getText(editor.selection) !== previous) {
    throw new Error(`Shrink Selection did not restore ${JSON.stringify(previous)} for ${language}.`)
  }
}

async function selectionTexts(document: vscode.TextDocument, offset: number): Promise<string[]> {
  const result = await vscode.commands.executeCommand<vscode.SelectionRange[]>(
    'vscode.executeSelectionRangeProvider',
    document.uri,
    [document.positionAt(offset)]
  )
  if (!result?.[0]) {
    throw new Error('No structural selection ranges were returned.')
  }
  const selections: string[] = []
  let current: vscode.SelectionRange | undefined = result[0]
  while (current) {
    selections.push(document.getText(current.range))
    current = current.parent
  }
  return selections
}

async function verifyStructuralSelection(): Promise<void> {
  const textSubscript = String.raw`$N_\text{guess}$`
  const textSubscriptDocument = await vscode.workspace.openTextDocument({ language: 'latex', content: textSubscript })
  assertSubsequence(await selectionTexts(textSubscriptDocument, textSubscript.indexOf('N')), [
    'N',
    String.raw`N_\text{guess}`,
    textSubscript
  ], 'text-subscript provider hierarchy')

  const theorem = String.raw`\begin{theorem}
\begin{align}
a+b\cdot c^2
\end{align}
\end{theorem}`
  const theoremDocument = await vscode.workspace.openTextDocument({ language: 'latex', content: theorem })
  assertSubsequence(await selectionTexts(theoremDocument, theorem.indexOf('c^2')), [
    'c',
    'c^2',
    String.raw`b\cdot c^2`,
    String.raw`a+b\cdot c^2`,
    String.raw`\begin{align}
a+b\cdot c^2
\end{align}`,
    theorem
  ], 'theorem provider hierarchy')

  const figure = String.raw`\begin{figure}[htbp]
\caption{Approximate sampling distribution of $\hat\phi$,
shown for several values.}
\end{figure}`
  const figureDocument = await vscode.workspace.openTextDocument({ language: 'latex', content: figure })
  const captionContent = 'Approximate sampling distribution of $\\hat\\phi$,\nshown for several values.'
  const caption = `\\caption{${captionContent}}`
  assertSubsequence(
    await selectionTexts(figureDocument, figure.indexOf('sampling')),
    [captionContent, caption, figure],
    'caption provider hierarchy'
  )

  const editor = await vscode.window.showTextDocument(figureDocument)
  await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup')
  const cursor = figureDocument.positionAt(figure.indexOf('sampling'))
  editor.selection = new vscode.Selection(cursor, cursor)
  const expanded: string[] = []
  for (let step = 0; step < 20; step += 1) {
    const before = editor.selection
    await vscode.commands.executeCommand('editor.action.smartSelect.expand')
    if (editor.selection.isEqual(before)) {
      break
    }
    expanded.push(figureDocument.getText(editor.selection))
    if (figureDocument.getText(editor.selection) === figure) {
      break
    }
  }
  assertSubsequence(expanded, [captionContent, caption, figure], 'caption Expand Selection command')
}

export async function run(): Promise<void> {
  await verifyLanguage('latex')
  await verifyLanguage('tex')
  await verifyStructuralSelection()
  await vscode.commands.executeCommand('workbench.action.closeAllEditors')
  console.log('LaTeX Math Smart Select smoke test passed.')
}
