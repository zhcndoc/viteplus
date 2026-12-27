# 提交钩子 {#commit-hooks}

使用 `vp hooks` 管理 Git 钩子分发器，使用 `vp config` 进行项目设置（钩子 + 代理集成），并使用 `vp staged` 检查暂存文件。

## 概述 {#overview}

Vite+ 支持提交钩子和暂存文件检查，无需额外工具。

使用：

- `vp hooks enable` / `disable` / `status` 管理生成的钩子分发器
- `vp config` 安装分发器（未禁用时）并更新代理集成
- `vp staged` 检查当前在 Git 中暂存的文件

如果使用 [`vp create`](/guide/create) 或 [`vp migrate`](/guide/migrate)，Vite+ 会提示你自动为项目完成设置。当 `prepare` 和 `postinstall` 都没有运行 `vp config` 时，Vite+ 会在私有 Yarn 2+ 项目的 `postinstall` 中添加 `vp config || true`，其他项目则在 `prepare` 中添加 `vp config`。

### 快速开始 {#quick-start}

```bash
# Install or refresh the dispatcher
vp hooks enable

# Check what is active in this clone
vp hooks status

# Turn hooks off in this clone (survives dependency installs)
vp hooks disable

# Turn them back on
vp hooks enable
```

## 命令 {#commands}

### `vp hooks`

管理当前仓库的 Vite+ Git 钩子分发器：

```bash
vp hooks enable
vp hooks enable --hooks-dir .custom-hooks
vp hooks disable
vp hooks status
```

| 命令      | 行为                                                                                                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `enable`  | 在 `<hooks-dir>/_` 下安装或刷新生成的分发器，并设置 `core.hooksPath`。清除之前的禁用偏好设置。                                                                                  |
| `disable` | 拆除分发器（当 `core.hooksPath` 指向 Vite+ 时取消设置，移除 `<hooks-dir>/_`），并将禁用决定持久化到本地 git 配置中，以便 `vp config` / 生命周期脚本不再重新安装它。 |
| `status`  | 显示偏好设置、`core.hooksPath`、分发器是否存在以及项目自有的钩子脚本。                                                                                                                            |

默认情况下，项目钩子位于 `.vite-hooks` 中。传递 `--hooks-dir` 可使用其他子目录。首次成功启用后，该目录会记忆在本地 git 配置中，供此克隆中的后续 `enable` / `disable` / `status` / `vp config` 调用使用。

`status` 将偏好设置报告为：

- `not set` — 此克隆中未设置禁用偏好，也未曾启用
- `enabled` — 已运行启用操作（或当前由分发器负责）
- `disabled (local)` — 执行 `vp hooks disable` 后

检查 `Dispatcher` 和 `core.hooksPath` 行，以确认钩子是否实际处于活动状态。

`disable` / `enable` **不会**删除项目自有的钩子脚本（例如 `.vite-hooks/pre-commit`）、`vite.config.ts` 中的 `staged` 配置块，或调用 `vp config` 的生命周期脚本。

`.vite-hooks/` 下支持的项目钩子包括 `pre-commit`、`commit-msg`、`prepare-commit-msg`、`post-commit`、`pre-push`、`pre-merge-commit`、`pre-rebase`、`post-checkout`、`post-merge` 和 `post-rewrite`。每个钩子脚本都通过 `sh -e` 运行，并接收 Git 传递的所有钩子参数（`$1`、`"$@"`），因此 Husky v9 的 `commit-msg` 等钩子可原样迁移。

### `vp config`

`vp config` 为当前项目配置 Vite+。它会安装生成的 Git 钩子分发器（除非已使用 `vp hooks disable` 禁用钩子），还可以处理相关的项目集成，例如代理设置。钩子目录默认为 `.vite-hooks`，或者是此克隆中上次由 `vp hooks` / `vp config` 使用的目录：

```bash
vp config
vp config --hooks-dir .vite-hooks
vp config --no-hooks
vp config --no-agent
```

当你希望 `vp config` 保持 Git 钩子分发器不变时，使用 `--no-hooks`。当你希望跳过对现有代码代理指令文件的更新时，使用 `--no-agent`。如果你希望 `vp config` 跳过这两个设置步骤，可以同时传递这两个标志。在执行 `vp hooks disable` 后，`vp config` 会跳过重新安装分发器，并引导你使用 `vp hooks enable`，而不是再次提示。

如果 `core.hooksPath` 指向其他钩子目录，`vp config` 会跳过调度器安装，以保留现有设置。运行 `vp hooks status` 检查当前配置。

从 Husky 迁移后，已有克隆的本地 `core.hooksPath` 可能仍指向 `.husky` 或 `.husky/_`。满足以下所有条件时，`vp config` 和 `vp hooks enable` 会自动替换这一过时设置：

- 旧目录已经不存在或为空，或者 `core.hooksPath` 为 `.husky/_`，且该目录中只有 Husky 9.1.3 至 9.1.7 生成的、未被修改的文件。Husky 会在 Git 中忽略这些文件，因此已有克隆拉取迁移提交后仍会保留它们。
- `.husky/` 中没有其他文件。
- Vite+ 钩子目录中包含至少一个钩子脚本。
- 仓库及其父级软件包清单不再声明 Husky 依赖、配置或脚本。

如果还留有其他旧文件，例如钩子脚本、改动过或重命名的 Husky 文件，或更早 Husky 版本生成的文件，这两个命令会保留配置，并提示已迁移的 Vite+ 钩子没有运行。`vp hooks enable --replace-husky` 要求先从 `package.json` 移除 `husky` 的依赖、配置和脚本，并在 `.vite-hooks/` 中至少有一个受支持的钩子文件，否则会跳过处理，保留 `core.hooksPath`。满足这些前置条件后，即可显式切换当前克隆：

```bash
vp hooks enable --replace-husky
# If your migrated hooks use a custom directory:
vp hooks enable --replace-husky --hooks-dir .custom-hooks
```

该显式选项会更改 `core.hooksPath` 并保留旧文件。**切换后，旧目录中的钩子将不再运行。**替换提示会说明这一变化。请勿将 `--replace-husky` 添加到 `prepare` 或其他生命周期脚本中，这是仅针对当前克隆的一次性选择。

自动替换和显式替换都会保留全局和工作树范围的钩子设置，并拒绝不安全的路径。如果注册了多个工作树，则会跳过替换，因为本地 Git 配置由它们共享，另一个检出副本可能仍在使用 Husky。同一克隆的多个分支也共用此配置。切换后，仍使用 Husky 的分支不会再运行 Husky 钩子，直到该分支的安装流程再次运行 Husky。`VP_GIT_HOOKS=0` 和 `HUSKY=0` 等环境变量禁用设置在使用 `--replace-husky` 时仍然生效。

你还可以设置 `VP_GIT_HOOKS=0`，以禁止从 `prepare` 或 `postinstall` 等生命周期脚本中安装钩子。

如果未安装 Git，例如在 Alpine 或 `node:*-slim` 容器镜像中，`vp config` 会打印 `skip install (git command not found)`，跳过分发器并以状态码 0 退出，从而避免 `prepare` 脚本导致安装失败。在此情况下，`vp hooks enable`、`vp hooks disable` 和 `vp hooks status` 会以状态码 1 退出。

项目自有的钩子脚本（例如 `.vite-hooks/pre-commit`）应提交到仓库中。`.vite-hooks/_` 下生成的分发器和 shim 会被忽略，并由 `vp config` 或 `vp hooks enable` 重新创建。这两个命令都不会创建或修改项目钩子脚本或暂存文件配置。

### `vp staged`

`vp staged` 使用 `vite.config.ts` 中的 `staged` 配置运行暂存文件检查。它捆绑了 `lint-staged` 17，并要求满足以下条件：

- Node.js `22.x` 系列的 `22.22.1` 或更高版本，或 `24.11.0` 或更高版本
- Git `2.32.0` 或更高版本

暂存检查不再支持 Node.js `20.x`。在 pre-commit 钩子中运行 `vp staged` 时也必须满足这些要求。使用此命令前，请升级项目的 Node.js 运行时，以及开发者机器和 CI runner 上的 Git。上游变更详情请参阅 [lint-staged 17 发行说明](https://github.com/lint-staged/lint-staged/releases/tag/v17.0.0)。

要在每次提交前运行它，请将其添加到项目自有的 pre-commit 钩子中：

```bash
vp staged
vp staged --verbose
vp staged --fail-on-changes
```

```sh [.vite-hooks/pre-commit]
vp staged
```

钩子在 Git 仓库根目录中运行。如果项目根目录是 `web/` 之类的子目录，请先切换到该目录：

```sh [.vite-hooks/pre-commit]
cd web
vp staged
```

在只有 `web/` 定义了 `staged` 的工作区中，请改用 `vp staged --cwd web`。

#### 在不提交的情况下测试钩子 {#testing-hooks-without-committing}

```bash
vp staged                                # test staged-file rules directly
git hook run pre-commit                  # run the installed pre-commit hook
git hook run commit-msg -- /tmp/msg.txt  # run commit-msg against a message file
```

## 配置 {#configuration}

在 `vite.config.ts` 的 `staged` 块中定义暂存文件检查：

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  staged: {
    '*': 'vp check --fix',
  },
});
```

如果在 `vp create` 期间选择启用钩子，Vite+ 会生成此配置及对应的 pre-commit 钩子。`vp migrate` 仅在项目没有现有钩子策略时才添加默认设置。

如果你[从 Husky 迁移](./migrate.md#git-hook-tools)，请将 `lint-staged` 的规则复制到 `staged` 中，并将 pre-commit 钩子改为 `vp staged`。确认 `vp hooks status` 报告的是新钩子目录，并且 `git hook run pre-commit` 和其他迁移后的钩子都能通过。然后移除 `.husky/`、`lint-staged` 依赖及其旧配置（`.lintstagedrc*`、`lint-staged.config.*` 或 `package.json` 中的 `lint-staged` 字段）。

`vp staged` 会尽可能在不对配置求值的情况下读取字面量命令。对于动态规则，它会运行配置函数，并将任务函数传给 `lint-staged`。两种情况下都会跳过 Vite 插件钩子。如果规则由插件提供，请将其移到导出的 [`staged` 块](/config/staged)中。设置 `VP_SKIP_STATIC_CONFIG=1` 可强制对配置求值，但不会启用插件钩子。

## 在特定环境中禁用钩子 {#disabling-hooks-in-specific-environments}

已安装的钩子会在每次运行时检查环境，因此你可以按机器或进程禁用它们，而无需卸载任何内容。当提交发生在开发环境之外时（例如通过扁平文件 CMS 或其他进程），这会非常有用。

### 环境变量 {#environment-variable}

在运行 `git commit` 的进程环境中设置 `VP_GIT_HOOKS=0`，每个 Vite+ 钩子都会立即退出，而不会运行：

```bash
VP_GIT_HOOKS=0 git commit -m "content update"
```

出于生态系统工具兼容性的考虑，也会以相同方式遵循 `HUSKY=0`。在环境中设置 `VP_GIT_HOOKS=0` 后，当生命周期脚本（例如 `prepare`）运行时，`vp config` / `vp hooks enable` 也不会在该环境中重新安装钩子。

### 初始化脚本 {#init-script}

在检查环境变量之前，每个钩子都会加载一个初始化脚本（如果存在）：

1. `$XDG_CONFIG_HOME/vite-plus/hooks-init.sh`（默认为 `~/.config/vite-plus/hooks-init.sh`）
2. `$XDG_CONFIG_HOME/husky/init.sh` 作为备用选项

要为整台机器禁用钩子，请创建初始化脚本，并在其中导出该变量：

```sh [~/.config/vite-plus/hooks-init.sh]
export VP_GIT_HOOKS=0
```

由于钩子本身会读取此文件，即使执行提交的进程没有继承你的 shell 环境，它也能正常工作，例如由守护进程或 Web 服务器执行提交时。

初始化脚本也可以通过加载 Vite+ 环境文件设置 `PATH`。如果 Node.js 仅由 Vite+ 提供，且你从不加载 Shell 配置的图形化 Git 客户端或编辑器提交代码，缺少这项设置会使钩子找不到 `node`：

```sh [~/.config/vite-plus/hooks-init.sh]
if [ -f "$HOME/.config/vite-plus/env" ]; then
  . "$HOME/.config/vite-plus/env"
fi
```

如果已设置 XDG_CONFIG_HOME 变量，`env` 文件位于 `$XDG_CONFIG_HOME/vite-plus` 中。如果安装在 `<VP_HOME>` 或 `~/.vite-plus` 下，该文件就在相应目录中。

## 移除提交钩子 {#removing-commit-hooks}

要在当前克隆中停用 Vite+ 钩子分发器（并阻止 `vp config` 重新安装它）：

```bash
vp hooks disable
# 或者，如果你使用了自定义目录：
vp hooks disable --hooks-dir .custom-hooks
```

此操作会：

1. 当 `core.hooksPath` 指向 Vite+ 分发器时，取消设置它
2. 移除生成的 `<hooks-dir>/_` 目录
3. 记录一个**本地**禁用偏好设置，使生命周期脚本跳过重新安装，直到你再次运行 `vp hooks enable`

重新启用：

```bash
vp hooks enable
```

如果你完全不再希望项目使用钩子（与团队成员共享），还应从 `package.json` 的 `prepare` 或 `postinstall` 脚本中移除 `vp config`。

### 手动等效操作 {#manual-equivalent}

如果你更愿意手动操作：

```bash
git config --unset core.hooksPath
rm -rf .vite-hooks/_
# optional: prevent vp config from reinstalling in this clone
git config --local vp.hooks.disabled true
# optional: remembered hooks directory (set by enable/disable)
# git config --local vp.hooks.dir .vite-hooks
```

项目自有脚本（例如 `.vite-hooks/pre-commit`）以及 `vite.config.ts` 中的 `staged` 块可以保留以供日后使用；如果项目不再需要它们，也可以单独移除。`vp hooks disable` **不会**删除这些项目自有文件。
