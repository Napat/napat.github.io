---
layout: note
section: article
note: extensions
---

เพิ่มไฟล์ `.vscode/extensions.json` ใน repository เพื่อแนะนำส่วนขยายที่ทีมใช้ เมื่อเพื่อนร่วมทีม clone โปรเจกต์แล้วเปิดใน VS Code โปรแกรมจะแนะนำให้ติดตั้งส่วนขยายตามรายการที่กำหนดไว้

ตัวอย่างไฟล์ `.vscode/extensions.json`

```json
{
    "recommendations": [
        "golang.go",
        "mhutchie.git-graph",
        "humao.rest-client",
        "redhat.vscode-yaml",
        "tabnine.tabnine-vscode",
        "bierner.markdown-mermaid",
        "aykutsarac.jsoncrack-vscode",
        "naumovs.color-highlight",
        "ms-azuretools.vscode-docker",
        "ritwickdey.liveserver",
        "davidanson.vscode-markdownlint",
        "quicktype.quicktype",
        "ms-vscode-remote.remote-containers"
    ],
    "unwantedRecommendations": []
}
```

## References

- [Workspace recommended extensions](https://code.visualstudio.com/docs/editor/extension-marketplace#_workspace-recommended-extensions)
