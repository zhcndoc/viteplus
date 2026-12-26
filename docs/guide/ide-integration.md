# IDE 集成

Vite+ 通过编辑器特定设置支持 VS Code、Zed 和 JetBrains IDE，`vp create` 和 `vp migrate` 可以自动将这些设置写入你的项目。

## VS Code

要获得最佳的 VS Code 体验，请安装 [Vite Plus Extension Pack](https://marketplace.visualstudio.com/items?itemName=VoidZero.vite-plus-extension-pack)。它目前包括：

- `Oxc`：通过 `vp check` 进行格式化和代码检查
- `Vitest`：通过 `vp test` 运行测试

创建或迁移项目时，Vite+ 会询问是否为 VS Code 写入编辑器配置。

你也可以手动设置 VS Code 配置：

```json [.vscode/extensions.json]
{
  "recommendations": ["VoidZero.vite-plus-extension-pack"]
}
```

```json [.vscode/settings.json]
{
  "editor.defaultFormatter": "oxc.oxc-vscode",
  "[javascript]": { "editor.defaultFormatter": "oxc.oxc-vscode" },
  "[javascriptreact]": { "editor.defaultFormatter": "oxc.oxc-vscode" },
  "[typescript]": { "editor.defaultFormatter": "oxc.oxc-vscode" },
  "[typescriptreact]": { "editor.defaultFormatter": "oxc.oxc-vscode" },
  "oxc.disableNestedConfig": true,
  "oxc.fmt.disableNestedConfig": true,
  "editor.formatOnSave": true,
  "editor.formatOnSaveMode": "file",
  "editor.codeActionsOnSave": {
    "source.fixAll.oxc": "explicit"
  }
}
```

这会为项目设置共享的默认格式化程序，并启用由 Oxc 驱动的保存时修复操作。语言特定的覆盖块（`[javascript]`、`[typescript]` 等）是必需的，因为 VS Code 会优先使用用户级别的 `[language]` 设置，而不是工作区级别的 `editor.defaultFormatter`——没有这些设置，全局 Prettier 配置会悄然接管。设置 `oxc.disableNestedConfig` 和 `oxc.fmt.disableNestedConfig` 可以防止嵌套的 Oxlint 和 Oxfmt 配置偏离根目录中的 Vite+ 配置。Vite+ 使用 `formatOnSaveMode: "file"`，因为 Oxfmt 不支持部分格式化。

如果 `vp` 位于 PATH 上，并且希望 VS Code 的 NPM Scripts 面板使用 `vp run`，请在 VS Code 设置或项目的 `.vscode/settings.json` 中指定脚本运行器：

```json [.vscode/settings.json]
{
  "npm.scriptRunner": "vp"
}
```

## Zed

要获得最佳的 Vite+ Zed 体验，请从 Zed 扩展市场安装 [oxc-zed](https://github.com/oxc-project/oxc-zed) 扩展。它通过 `vp check` 提供格式化和代码检查。

在创建或迁移项目时，Vite+ 会提示你选择是否要为 Zed 写入编辑器配置。

要更新旧版 Vite+ 设置，请运行 `vp migrate --editor zed` 并选择 **Merge**。如果 `formatter` 只列出 Oxfmt，或列出 Oxfmt 后紧跟 `source.fixAll.oxc`，Merge 会通过 `code_actions_on_format` 先运行一次 Oxlint，再运行 Oxfmt。

除非某种语言显式启用该操作，否则 Merge 会遵循项目在 `code_actions_on_format` 中全局设置的 `"source.fixAll.oxc": false`。该操作被禁用时，Merge 会保留 `formatter` 数组不变，因此其中的 Oxlint 操作仍会按原有位置执行。

Merge 会保留自定义的格式化器执行顺序。如果你的配置在 Oxfmt 之后运行 `source.fixAll.oxc`，请将它移到 Oxfmt 之前，让格式化器也能处理修复后的内容。

你也可以手动设置 Zed 配置：

```json [.zed/settings.json]
{
  "lsp": {
    "oxlint": {
      "initialization_options": {
        "settings": {
          "run": "onType",
          "fixKind": "safe_fix"
        }
      }
    },
    "oxfmt": {
      "initialization_options": {
        "settings": {
          "fmt.disableNestedConfig": true,
          "run": "onSave"
        }
      }
    }
  },
  "languages": {
    "JavaScript": {
      "format_on_save": "on",
      "prettier": { "allowed": false },
      "code_actions_on_format": { "source.fixAll.oxc": true },
      "formatter": [{ "language_server": { "name": "oxfmt" } }]
    },
    "JSX": {
      "format_on_save": "on",
      "prettier": { "allowed": false },
      "code_actions_on_format": { "source.fixAll.oxc": true },
      "formatter": [{ "language_server": { "name": "oxfmt" } }]
    },
    "TypeScript": {
      "format_on_save": "on",
      "prettier": { "allowed": false },
      "code_actions_on_format": { "source.fixAll.oxc": true },
      "formatter": [{ "language_server": { "name": "oxfmt" } }]
    },
    "TSX": {
      "format_on_save": "on",
      "prettier": { "allowed": false },
      "code_actions_on_format": { "source.fixAll.oxc": true },
      "formatter": [{ "language_server": { "name": "oxfmt" } }]
    },
    "Vue.js": {
      "format_on_save": "on",
      "prettier": { "allowed": false },
      "code_actions_on_format": { "source.fixAll.oxc": true },
      "formatter": [{ "language_server": { "name": "oxfmt" } }]
    }
  }
}
```

如果根目录的 `package.json` 中声明了 `vite-plus`，oxc-zed 就会通过 `vp lint --lsp` 和 `vp fmt --lsp` 启动语言服务器，因此保存时格式化会直接读取 `vite.config.*` 中的 `fmt` 块，无须设置 `fmt.configPath`。设置 `fmt.disableNestedConfig` 可防止嵌套的 Oxfmt 配置与根目录的 Vite+ 配置不一致。完整生成的配置还涵盖其他语言（CSS、HTML、JSON、Markdown 等），运行 `vp create` 或 `vp migrate` 可自动写入完整文件。

## JetBrains（IntelliJ、WebStorm 等）

要在 IntelliJ 和 WebStorm 等 JetBrains IDE 中获得最佳的 Vite+ 体验，请从 JetBrains 插件市场安装 [Oxc](https://plugins.jetbrains.com/plugin/27061-oxc) 插件。

创建或迁移项目时，Vite+ 会提示你选择是否为 JetBrains IDE 写入编辑器配置。

::: tip Vite+ 不会与现有配置文件合并
由于合并 XML 文件存在一些复杂性，Vite+ 目前不会在文件已存在时合并你的现有文件。系统会提供替换任何现有文件的机会，而不是进行合并
:::

你也可以手动设置 IDE 配置，使其与 Vite+ 设置保持一致：

```xml [.idea/externalDependencies.xml]
<?xml version="1.0" encoding="UTF-8"?>
<project version="4">
  <component name="ExternalDependencies">
    <plugin id="com.github.oxc.project.oxcintellijplugin" />
  </component>
</project>
```

```xml [.idea/workspace.xml]
<?xml version="1.0" encoding="UTF-8"?>
<project version="4">
  <!-- other settings... -->
  <component name="PropertiesComponent">
    <![CDATA[{
      "keyToString": {
        // other settings
        "javascript.nodejs.core.library.configured.version": "24.18.0", // Replace with your selected Node.js version
        "javascript.nodejs.core.library.typings.version": "24.13.3", // Replace with the version of @types/node that corresponds to your runtime (or omit if you don't want it)
        "javascript.preferred.runtime.type.id": "node",
        "nodejs_package_manager_path": "pnpm" // Replace with your package manager of choice
      }
    }]]>
  </component>
</project>
```

```xml [.idea/OxfmtSettings.xml]
<?xml version="1.0" encoding="UTF-8"?>
<project version="4">
  <component name="OxfmtSettings">
    <option name="preferOxfmtCodeStyleSettings" value="true" />
  </component>
</project>
```

通常，项目中的 `.idea` 文件夹会被加入 Git 忽略列表，甚至包括用于告知 IDE 工作区应使用哪些插件的 `externalDependencies.xml` 文件。

请确保将以下行添加到主 `.gitignore` 文件中，以确保该文件会被包含：

```gitignore [.gitignore]
!.idea/externalDependencies.xml
```
