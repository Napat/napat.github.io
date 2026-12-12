---
redirect_from: /en/vscode/golang.html
layout: note
section: article
note: go
---

## Installation

1. Install [Go for Visual Studio Code](https://marketplace.visualstudio.com/items?itemName=golang.go).
2. Open the Command Palette with `Cmd+Shift+P` on macOS or `Ctrl+Shift+P` on Linux and Windows. Run `Go: Install/Update Tools` and select the tools you need.

![List of Go tools in VS Code](/images/vscode-gotools-install.jpg)

## Settings

Create `.vscode/settings.json` in the project root to keep these preferences local to this workspace.

```text
foo/
└── .vscode/
    └── settings.json
```

This example uses gofumpt for formatting and shows test coverage in the gutter when you save or run a test.

```jsonc
{
    // Formatter: gofumpt
    "editor.formatOnSave": true,
    "editor.tabSize": 2, // default tab size
    "editor.insertSpaces": true, // default: insert spaces instead of tabs
    // "editor.detectIndentation": false,
    "[go]": {
        "editor.defaultFormatter": "golang.go",
        "editor.tabSize": 4, // Go tab = 4 spaces
        "editor.insertSpaces": false, // https://pkg.go.dev/cmd/gofmt -> uses tabs for indentation
    },
    "go.useLanguageServer": true,
    "gopls": {
        "ui.semanticTokens": true,
        "formatting.gofumpt": true
    },

    // Unit Test
    "go.coverOnSave": true,
    "go.coverOnSingleTest": true,
    "go.coverageDecorator": {
        "type": "gutter",
        "coveredBorderColor": "rgba(64,128,128,0.5)",
        "uncoveredBorderColor": "rgba(128,64,64,0.25)",
        "coveredHighlightColor": "rgba(64,128,128,0.5)",
        "uncoveredHighlightColor": "rgba(128,64,64,0.25)",
        "coveredGutterStyle": "blockgreen",
        "uncoveredGutterStyle": "blockred"
    },
    "go.coverageOptions": "showBothCoveredAndUncoveredCode",
}
```

## References

- [How to setup Golang with Vscode](https://dev.to/ko31/how-to-setup-golang-with-vscode-1i4i)
- [Go intellisense](https://code.visualstudio.com/docs/languages/go#_intellisense)
- [gofumpt](https://github.com/mvdan/gofumpt)
- [VS Code test configuration](https://github.com/golang/vscode-go/blob/master/docs/settings.md#gocoveragedecorator)
