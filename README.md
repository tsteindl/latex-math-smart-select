# LaTeX Math Smart Select

AST-aware **Expand Selection** for mathematics in LaTeX documents.

The extension contributes a native VS Code `SelectionRangeProvider` for the
`latex` and `tex` language IDs. It adds no command or keybinding, so the normal
`editor.action.smartSelect.expand` / `editor.action.smartSelect.shrink`
commands keep working alongside LaTeX Workshop and VS Code's word selection.

For example, placing the cursor on `c` in `$a + b \cdot c^2$` expands through:

```text
c
c^2
b \cdot c^2
a + b \cdot c^2
$a + b \cdot c^2$
```

The prototype recognizes inline and display delimiters, common math
environments, scripts, fractions, roots, macro arguments, visible delimiters,
functions, implicit application, arithmetic precedence, relations, logical
operators, alignment rows, and matrices. It also adds enclosing arbitrary
LaTeX environments and complete multiline `\caption{...}` blocks to the same
selection chain. Unknown macros remain opaque while their arguments are still
selectable.

## Development

```console
npm ci
npm run check
npm test
npm run compile
npm run package
```

Press `F5` in VS Code to launch an Extension Development Host. An installed
VS Code can also run the provider-level smoke test with `npm run test:smoke`;
use `npm run test:smoke:workshop` to repeat it with installed extensions such
as LaTeX Workshop enabled.

Runtime parsing is provided by pinned `latex-utensils@7.0.0`. The extension
indexes math regions once per document version, then lazily parses only the
smallest region containing each cursor.
