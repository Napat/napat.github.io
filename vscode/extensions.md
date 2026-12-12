---
redirect_from: /en/vscode/extensions.html
layout: note
section: article
note: extensions
---

Add `.vscode/extensions.json` to your repository. When someone clones the project and opens it in VS Code, the editor will suggest installing the extensions in that list.

Here’s a sample configuration you can adapt to your team’s tools.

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
