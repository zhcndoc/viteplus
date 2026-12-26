# vp dedupe

使用所选的包管理器减少重复的依赖条目。

```bash
vp dedupe
vp dedupe --check
vp dedupe --lockfile-only
vp dedupe --offline --ignore-scripts
```

## 选项

| 选项       | 说明                                         | 备注  |
| ------------------ | ------------------------------------------------------ | --------------------------------------------- |
| `--check`          | Check if deduplication would make changes.             |                                               |
| `--lockfile-only` | 更新锁文件，不安装依赖。 | 与 `--check` 同用时，锁文件保持不变。 |
| `--prefer-offline` | 优先使用缓存中的包。 | 从注册表获取缺少的包。 |
| `--offline` | 只使用缓存中已有的包。 | 优先于 `--prefer-offline`。 |
| `--ignore-scripts` | 不运行生命周期脚本。 | |
| `--silent`               | 隐藏 Vite+ 输出，并请求包管理器以静默模式输出。                              |                                                                                                      |

## 兼容性

- **npm：** `npm dedupe`。`--lockfile-only` 映射到 `--package-lock-only`。Vite+ 不允许同时使用 `--check` 和 `--lockfile-only`，因为 npm 会跳过依赖树比较。也不允许同时使用 `--check` 和 `--silent`，因为 npm 只在输出中报告更改，不会通过退出码反映。
- **pnpm：** `pnpm dedupe`。
- **经典版 Yarn：** 回退到 `yarn install`。
- **现代版 Yarn：** `yarn dedupe`。`--ignore-scripts` 映射到 `--mode skip-build`。`--lockfile-only` 映射到 `--mode update-lockfile`，两个选项同时设置时后者优先。
- **Bun：** 1.4 或更高版本使用 `bun dedupe`。较早版本会回退到 `bun install`。

| 选项       | npm | pnpm | 经典版 Yarn   | 现代版 Yarn  | Bun          | 备注  |
| ------------------ | ---------- | ------------- | ------------ | ----------- | -------------- | ----- |
| `--check` | 支持 | 支持  | 不支持        | 支持         | 1.4 或更高版本 |     |
| `--lockfile-only` | 8 或更高版本 | 8.14 或更高版本 | 不支持 | 3 或更高版本 | 1.4 或更高版本 | |
| `--prefer-offline` | 支持 | 8.14 或更高版本 | 支持 | 不支持 | 1.4.1 或更高版本 | |
| `--offline` | 支持 | 8.14 或更高版本 | 支持 | 不支持 | 1.4.1 或更高版本 | |
| `--ignore-scripts` | 支持 | 8.8 或更高版本 | 支持 | 3 或更高版本 | 支持 | |
| `--silent` | 支持 | 支持 | 支持 | 不支持 | 支持 | |

Vite+ 会在运行包管理器之前拒绝不支持的选项，即使原本会回退到 `install` 也一样。

同时向 Vite+ 传入 `--offline` 和 `--prefer-offline` 时，它只会将 `--offline` 转发给经典版 Yarn。如果 `.yarnrc` 启用了 `prefer-offline`，Yarn 仍可能从注册表获取缺失的包。

## 原生选项

原生选项请参阅 [npm dedupe](https://docs.npmjs.com/cli/v11/commands/npm-dedupe)、[pnpm dedupe](https://pnpm.io/cli/dedupe)、[Yarn dedupe](https://yarnpkg.com/cli/dedupe)、[Yarn Classic install](https://classic.yarnpkg.com/en/docs/cli/install) 和 [Bun dedupe](https://bun.com/docs/pm/cli/dedupe)。Bun 的回退行为请参阅 [Bun install](https://bun.com/docs/pm/cli/install)。要通过 Vite+ 传递这些选项，请参阅[原生命令参数](./#native-arguments)。
