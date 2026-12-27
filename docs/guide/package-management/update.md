# vp update

使用所选包管理器的更新规则更新项目依赖。别名：`vp up`。

```bash
vp update
vp update react
vp update --latest
vp update -g
```

## 选项 {#options}

| 选项                         | 说明                                                                             | 备注                                                                           |
| --------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `-L, --latest` | 忽略版本范围，更新到最新版本。 | 全局模式会清除已记录的版本范围。 |
| `-g, --global`              | 更新全局软件包。                                                                 | 需要全局 CLI。使用[全局软件包存储区](./global-packages)。                     |
| `--concurrency <number>` | 并行更新全局包的数量。 | 需要 --global。必须为正整数。默认为 5。 |
| `--reinstall-node-mismatch` | Reinstall up-to-date global packages installed with a different Node.js version. | Requires --global.                                                           |
| `--ignore-node-mismatch`    | Skip up-to-date global packages installed with a different Node.js version.      | Requires --global.                                                           |
| `-r, --recursive`           | 递归更新所有 workspace 软件包。                                                 |                                                                              |
| `--filter <pattern>`        | 按模式选择 workspace。                                                         | 可重复使用。                                                                 |
| `-w, --workspace-root`      | 包含 workspace 根目录。                                                        |                                                                              |
| `-D, --dev`                 | 选择开发依赖。                                                                 |                                                                              |
| `-P, --prod`                | 选择生产依赖。                                                                 |                                                                              |
| `-i, --interactive`         | 交互模式。                                                                     |                                                                              |
| `--no-optional`             | 排除可选依赖。                                                                 |                                                                              |
| `--no-save` | 不更新 `package.json` 中的依赖版本范围。 | |
| `--workspace`               | 仅更新 workspace 中可用的依赖。                                                |                                                                              |

## 兼容性 {#compatibility}

以下命令介绍项目操作。全局模式请参见[选项](#options)。

- **npm:** `npm update`.
- **pnpm:** `pnpm update`.
- **经典版 Yarn：** `yarn upgrade` 或 `yarn upgrade-interactive`。
- **现代版 Yarn：** `yarn up`。
- **Bun:** `bun update`.

| 选项                         | npm              | pnpm | 经典版 Yarn   | 现代版 Yarn                   | Bun          | 备注  |
| --------------------------- | ---------------- | ---- | ------------ | ---------------------------- | ------------ | ----- |
| `-L, --latest`              | 仅全局模式支持   | 支持 | 支持          | 支持                          | 支持         |       |
| `-g, --global`              | 支持              | 支持 | 支持          | 支持                          | 支持         |       |
| `--concurrency <number>`    | 支持              | 支持 | 支持          | 支持                          | 支持         |       |
| `--reinstall-node-mismatch` | 支持              | 支持 | 支持          | 支持                          | 支持         |       |
| `--ignore-node-mismatch`    | 支持              | 支持 | 支持          | 支持                          | 支持         |       |
| `-r, --recursive`           | 8.1.0 或更高版本  | 支持 | 不支持        | 支持                          | 1.4 或更高版本 |      |
| `--filter <pattern>`        | 7.14.0 或更高版本 | 支持 | 单一过滤条件  | 不支持                        | 1.4 或更高版本 |      |
| `-w, --workspace-root`      | 8.1.0 或更高版本  | 支持 | 不支持        | 不支持                        | 不支持        |       |
| `-D, --dev`                 | 支持              | 支持 | 不支持        | 不支持                        | 1.4 或更高版本 |      |
| `-P, --prod`                | 7 或更高版本      | 支持 | 支持          | 不支持                        | 1.4 或更高版本 |      |
| `-i, --interactive`         | 不支持            | 支持 | 支持          | 支持                          | 支持         |       |
| `--no-optional`             | 支持              | 支持 | 支持          | 不支持                        | 1.4 或更高版本 |      |
| `--no-save`                 | 支持              | 支持 | 不支持        | 不使用 --latest 的 --recursive | 支持       |       |
| `--workspace`               | 不支持            | 支持 | 不支持        | 不支持                        | 不支持        |       |

使用 npm 时，要更改依赖声明的版本范围，请用 [add](./add) 指定新范围。Yarn Modern 遵循整个项目的更新语义。递归模式未带 `--latest` 时，会重新解析现有范围，保留清单不变；同时传入 `--latest` 与软件包名称则会使用常规的 `yarn up`。

在 Yarn 3 及更高版本中，不带参数运行 `vp update` 与执行 `vp update -r` 的效果相同。在 `--` 后传入原生参数会禁用此默认行为。

使用 Yarn Modern 时，请同时指定软件包名称和 `--latest` 或 `--interactive`，例如 `vp update react --latest`。如果在 `--` 之后传入原生参数，`vp` 会跳过此检查。Yarn 仍可以替换匹配依赖中的 `catalog:` 引用。

## 原生选项 {#native-options}

原生选项请参阅 [npm update](https://docs.npmjs.com/cli/v11/commands/npm-update)、[pnpm update](https://pnpm.io/cli/update)、[Yarn up](https://yarnpkg.com/cli/up)、[Yarn Classic upgrade](https://classic.yarnpkg.com/en/docs/cli/upgrade)、[Yarn Classic upgrade-interactive](https://classic.yarnpkg.com/en/docs/cli/upgrade-interactive) 和 [Bun update](https://bun.com/docs/pm/cli/update)。要通过 Vite+ 传递这些选项，请参阅[原生命令参数](./#native-arguments)。
