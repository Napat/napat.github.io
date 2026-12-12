---
layout: note
section: article
note: go
---

## Installation

1. เปิด VS Code แล้วติดตั้งส่วนขยาย [Go for Visual Studio Code](https://marketplace.visualstudio.com/items?itemName=golang.go) ให้เรียบร้อย
2. เปิด Command Palette ด้วย `Cmd+Shift+P` บน macOS หรือ `Ctrl+Shift+P` บน Windows และ Linux จากนั้นเลือก `Go: Install/Update Tools` แล้วติดตั้งเครื่องมือที่ต้องการ

![รายการเครื่องมือ Go ใน VS Code](/images/vscode-gotools-install.jpg)

## Settings

สร้างไฟล์ `.vscode/settings.json` ที่รากของโปรเจกต์เพื่อกำหนดค่าเฉพาะสำหรับ workspace นี้

```text
foo/
└── .vscode/
    └── settings.json
```

ตัวอย่าง `settings.json`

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
