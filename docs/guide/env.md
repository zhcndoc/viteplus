# 环境 {#environment}

`vp env` 管理完整的 JavaScript 环境：一个 Node.js 运行时和一个选定的包管理器。npm、pnpm、Yarn 和 Bun 是同级的包管理器系列。它属于[全局 CLI](/guide/global-cli)，不包含在项目本地的 `vite-plus` 包中。

## 概述 {#overview}

可以将项目环境视为两个独立选择的组件：

- **Node.js** 是用于执行 JavaScript 工具和脚本的运行时。每个项目都可以声明所需的 Node.js 版本。
- **包管理器** 用于安装和管理项目依赖。每个项目都可以选择 npm、pnpm、Yarn 或 Bun，并声明其版本。

例如，项目可以使用 Node.js 24 和 pnpm 10。更改 Node.js 版本不会改变其包管理器选择，从 pnpm 切换到 Yarn 也不会改变其 Node.js 版本。当你运行命令时，Vite+ 会解析这两个组件，因此你可以在项目之间切换，而无需手动切换工具。

Vite+ 通过 **shim** 将这些选择连接到你的 shell：这些 shim 是名为 `node`、`npm`、`pnpm`、`yarn` 和 `bun` 的小型启动器，以及它们的别名。在托管模式下，shim 会解析并启动当前项目所需的工具。`vp install` 等命令会使用项目选定的包管理器；直接调用 `pnpm` 始终会运行 pnpm，即使项目选择的是其他管理器。

托管模式默认开启，因此 Node.js 和已配置的包管理器 shim 会通过 Vite+ 进行解析，并为当前项目选择正确的版本。用户启用环境管理后，新安装程序会为 npm、pnpm、Yarn 和 Bun 记录托管模式。

使用 `vp env off` 可禁用 Node.js 和包管理器的托管模式。详情以及如何切换到系统工具，请参阅下文的[环境模式](#environment-modes)。

未指定选择器时，大多数命令会同时操作两个组件。添加 `node`、`pm`、`npm`、`pnpm`、`yarn` 或 `bun` 可缩小命令范围。对于列出和清理操作，`pm` 表示全部四个系列；对于项目操作，则表示单个选定的包管理器。

未限定的版本仍表示 Node.js 版本，以保持兼容性：

```bash
vp env pin 22.0.0               # Node.js only
vp env pin pnpm@10.18.0         # pnpm only
vp env pin node@24 pnpm@12      # Both components
vp env pin 22.0.0 pnpm@10.18.0  # Also both components
```

使用 `vp env pin` 保存项目版本，使用 `vp env default` 设置回退版本，使用 `vp env use` 为当前 shell 覆盖版本。运行 `vp env current` 查看解析后的环境。

## Node.js Selection

为了选择项目的 Node.js 版本，Vite+ 会先检查当前目录，然后沿父目录向上遍历。距离最近的包含受支持声明的目录优先。在每个目录中，来源按以下顺序检查：

1. `.node-version` 文件
2. `package.json` 中的 `devEngines.runtime`（[devEngines 标准](https://docs.npmjs.com/cli/v11/configuring-npm/package-json#devengines)）
3. `engines.node` in `package.json`
4. `.nvmrc` 文件

版本为范围时，Vite+ 会使用满足范围的最高已安装版本，优先选用 LTS。只有没有匹配版本时才会下载。要获取较新的版本，请运行 `vp env install <version>`。

如果没有目录声明版本，Vite+ 会使用全局默认值（`vp env default`），再回退到最新 LTS。也可以将默认值设为[系统上的 Node.js](#system-node-js-as-the-default)。对于不支持该版本的模板，`vp create` 可以[选择其他版本](/guide/create#node-js-version-for-npm-templates)。

`lts` 别名会选择最新的 LTS 版本。`latest` 别名会选择最新的稳定版本，无论是否为 LTS，并跳过 `27.0.0-alpha.0.0.0` 等预发布版本。要使用预发布版本，请指定其确切版本。

`devEngines.runtime` 的优先级高于 `engines.node`，因为它声明的是开发环境需求，而 `engines.node` 是面向使用者的支持范围。`vp env doctor` 会在声明来源冲突时发出警告。

与 npm 和 pnpm 一样，`devEngines.runtime.version` 只接受符合语义化版本规范的版本号和范围。`lts/*` 和 `latest` 等别名可以用于 `.node-version`、`.nvmrc` 及 CLI 参数，但不能用于此字段。由该字段选择 Node.js 版本时，如果 `onFail` 为默认的 `error` 或 `download`，使用别名会导致命令失败。设为 `warn` 或 `ignore` 时，Vite+ 会跳过该条目并检查下一个来源。如果同一目录中有效的 `.node-version` 已选定版本，该字段中的别名只会触发警告。当其 `onFail` 为 `ignore` 时，连警告也不会出现。要在此处固定当前 LTS 版本，请运行 `vp env pin lts`。

::: tip 在 Vite+ 运行时管理中使用 pnpm
pnpm 也可以管理 `devEngines.runtime` 中声明的运行时。当 pnpm 和 Vite+ 同时管理 Node.js 时，它们可能分别下载相同版本或选择不同版本，导致不同命令之间的行为不一致。

如果项目使用 Vite+ 管理 Node.js 和 pnpm 版本，请将以下设置加入项目的 `pnpm-workspace.yaml`（pnpm 11+）：

```yaml
runtimeOnFail: ignore
pmOnFail: ignore
```

[`runtimeOnFail`](https://pnpm.io/settings/cli#runtimeonfail) 会禁用 pnpm 对已声明运行时的自动管理。[`pmOnFail`](https://pnpm.io/settings/cli#pmonfail) 会阻止 pnpm 切换到 `package.json` 中声明的包管理器版本。请提交这些设置，让项目使用统一的策略。

`runtimeOnFail: ignore` 也会影响其他已声明的运行时，包括 Bun 和 Deno。如果项目依赖 pnpm 管理这些运行时，请在启用此设置前考虑这一点。现有项目切换到此策略后，下次安装可能会更改 `pnpm-lock.yaml` 中的运行时条目；请检查并将这些更改与配置一同提交。
:::

### 将系统 Node.js 用作默认版本 {#system-nodejs-as-the-default}

如果要保留已有的 Node.js，例如由 Homebrew 或 mise 提供的版本，请将默认值设置为 `system`：

```bash
vp env default system
```

- 声明了版本的项目会使用托管的 Node.js。`VP_NODE_VERSION` 和 `vp env use` 也同样适用。
- 在其他目录中，运行 `node` 时会使用 `PATH` 上位于 Vite+ Shim 之后的下一个 `node`。Vite+ 不会下载。`node_modules` 中软件包的 `engines.node` 不会影响版本选择。
- 如果 `PATH` 上没有其他 `node`，Vite+ 会使用最新 LTS 版本。

npm 随选中的 Node.js 提供，除非设置了[软件包管理器版本](#package-manager-selection)。`vp exec`、`vp run` 和 `vpx` 等 `vp` 命令遵循相同规则。[全局软件包](/guide/package-management/global-packages#storage-node-js-and-npm)使用最新 LTS 版本。

请保持托管模式（`vp env on`）来使用这个默认值。`vp env off` 会在已声明版本的项目中也优先使用系统 Node.js。

如果下一个 `node` 由版本管理器提供，就由该管理器选择版本。如果它没有为当前目录选择版本，则使用 `PATH` 上在它之后的 `node`。如果某个管理器会给 `node` 添加参数，可能会不断重新启动 Vite+ Shim。此时 Shim 会报错并停止。请在该管理器中选定版本，或设置其他默认值。

## Package-Manager Selection

Package-manager selection uses this priority:

1. Explicit command override
2. `VP_PACKAGE_MANAGER`
3. 顶层 `packageManager`
4. `devEngines.packageManager`
5. 锁文件或包管理器专属配置
6. 指定包管理器的全局默认版本
7. 对应 shim 的最新版本（`npm` 使用 Node.js 捆绑的版本）

`VP_PACKAGE_MANAGER` 为 `vp install` 等命令选择管理器和版本。直接调用的包管理器 shim 会忽略此变量，并使用独立的版本覆盖：

| 变量              | Shim                        |
| ----------------- | --------------------------- |
| `VP_NPM_VERSION`  | `npm`, `npx`                |
| `VP_PNPM_VERSION` | `pnpm`, `pnpx`, `pn`, `pnx` |
| `VP_YARN_VERSION` | `yarn`, `yarnpkg`           |
| `VP_BUN_VERSION`  | `bun`, `bunx`               |

这些变量接受版本号、范围或 npm dist-tag，例如 `10.18.0`、`10`、`latest` 或 `latest-10`，并覆盖相应 shim 的项目版本和默认版本。它们不会改变 `vp install` 所选择的管理器或版本。`VP_NPM_VERSION` 还会为[全局包](/guide/package-management/global-packages#storage-node-js-and-npm)选择 npm。

`vp env use pnpm@10.20.0` 会为当前 shell 设置 `VP_PNPM_VERSION`，就像 `vp env use node@22` 会设置 `VP_NODE_VERSION` 一样。每个包管理器都有自己的覆盖，因此切换 Yarn 不会清除 pnpm 的覆盖。`vp env use` 不会设置或清除 `VP_PACKAGE_MANAGER`。

直接调用的 shim 会先从匹配的环境变量解析版本；如果没有 shell 包装器，则从匹配的会话文件解析；随后依次使用项目配置和系列默认值。`vp env current pnpm` 和 `vp env which pnpm` 会检查此 shim 选择；`vp env current pm` 会报告为 vp 命令选择的管理器。

```bash
VP_PACKAGE_MANAGER=pnpm@10.18.0 vp install
VP_PNPM_VERSION=10.20.0 pnpm --version
```

这些覆盖在托管模式下生效。包管理器也可以在 Vite+ 启动它之后自行切换版本；例如，pnpm 11+ 的 [`pmOnFail`](https://pnpm.io/settings/cli#pmonfail) 默认值为 `download`，可能会切换回 `package.json` 中的版本。若要由 Vite+ 控制 pnpm 版本，请在项目的 `pnpm-workspace.yaml` 中设置 `pmOnFail: ignore`。pnpm 10 中对应的设置是 `managePackageManagerVersions`。

当 `devEngines.packageManager` 声明了 pnpm 版本范围时，Vite+ 会选择 `pnpm-lock.yaml` 在此范围内锁定的版本，因为 pnpm 会在启动时切换到该版本。pnpm 11+ 会将其记录在锁文件开头的 env 文档中（`importers["."].packageManagerDependencies.pnpm`）。如果通过 `lockfileDir` 或 `--lockfile-dir` 移动了锁文件，Vite+ 会从相应目录读取。所用的锁文件属于 pnpm 实际执行命令的项目。例如，`pnpm --dir docs install` 会为 `docs` 中的项目选择版本，`--ignore-workspace` 则会将工作区包视为独立项目。

在以下 pnpm 不会切换版本的情况下，Vite+ 会忽略锁定版本：

- `pmOnFail` 或 `devEngines` 条目的 `onFail` 不是 `download`。
- `lockfile` 为 `false`，例如使用 `--no-lockfile` 时。
- `PNPM_CONFIG_MANAGE_PACKAGE_MANAGER_VERSIONS` is `false`.
- 所用命令会由启动它的 pnpm 版本直接执行，例如 `pnpm dlx`、全局安装，或不带 `--location project` 的 `pnpm config get`。

Vite+ 按与 pnpm 相同的来源和优先级读取 `pmOnFail`、`lockfile` 和 `lockfileDir`，依次为命令行、`PNPM_CONFIG_*` 环境变量和 `pnpm-workspace.yaml`。`pmOnFail` 还可以来自 pnpm 的全局 `config.yaml`，其优先级最低。这里的命令行可以是 `pnpm` shim 的命令行、`vp install --no-lockfile` 等 vp 命令的命令行，或 `vp env exec --node <version>` 执行的 pnpm 命令的命令行。脚本名后的选项属于脚本，因此 `pnpm build --dir ../dist` 和 `pnpm run build --dir ../dist` 使用当前项目的 pnpm。

如果没有可用的锁定版本，Vite+ 只考虑缓存中没有项目完整性哈希的 pnpm 版本。每个版本必须来自为其可执行文件配置的注册表。Vite+ 会选择符合范围的最高版本。如果缓存中没有合适的版本，Vite+ 会使用注册表元数据查找最新的匹配版本。

切换注册表后，`vp env list` 可能仍会显示来自原注册表的版本，但 Vite+ 无法离线使用这些版本。

A project selection applies only to its matching shims. For example, pnpm controls `pnpm`, `pnpx`, `pn`, and `pnx`; invoking `npm` still resolves npm independently. Without a matching project selection, a named shim uses its configured default version and otherwise uses the latest release without prompting. The npm shim falls back to Node's bundled npm. `vp env use npm` selects standalone npm's latest release for the current shell when no project version or global default is configured.

包管理器规格遵循 npm 的顺序：确切版本、semver 范围，然后是 dist-tag。`default` 是 `latest` 的别名；但对于 npm，它表示选择 `PATH` 中的 npm。

Vite+ 使用你的 [npm 注册表设置](/guide/global-cli#npm-config-registry)解析并下载受管理的包管理器。发出这些请求时会跳过项目和工作区的 `.npmrc` 文件。安装依赖时，包管理器仍会使用其常规配置。

::: details Dist-tag 缓存
解析 `latest` 或 `latest-10` 等包管理器 dist-tag 时，解析出的版本会缓存一小时。具名 shim 回退到最新发行版时也一样。若无法连接注册表，过期的缓存仍可使用。对于 `https://registry.npmjs.org` 以外且已配置凭据的注册表，每次解析都会查询，因为不同用户收到的响应可能不同。
:::

`pn` 与 `pnpm` 使用相同的托管二进制文件，`pnx` 与 `pnpx` 使用相同的托管二进制文件（`pnpm dlx`）。这些别名也适用于 v11 之前的托管 pnpm 版本。

## 环境模式 {#environment-modes}

托管模式默认开启，因此 Node.js 和已配置的包管理器 shim 会通过 Vite+ 进行解析，并为当前项目选择正确的版本。用户启用环境管理后，新安装程序会为 npm、pnpm、Yarn 和 Bun 记录托管模式。

要启用托管模式，请运行：

```bash
vp env on
```

这会为两个组件启用托管模式。也可以独立更改它们的模式，包括单个包管理器系列：

```bash
vp env on node
vp env off pm
vp env off pnpm
vp env on bun
```

如果不希望 Vite+ 首先管理 Node.js，请运行：

```bash
vp env off
```

这会将两个组件切换为系统优先模式。Vite+ 会优先使用系统工具，并在必要时回退到托管安装。混合配置可以组合使用：通过 PATH 查找 Node.js 的包管理器启动器会使用 Node.js 模式所选的运行时。

使用 `pm` 会为当前支持的所有包管理器记录所选模式，并替换它们各自的选择。不带范围的 `on` 或 `off` 也会执行相同操作，同时更改 Node.js。

## 命令 {#commands}

### 设置 {#setup}

- `vp env setup` 会在解析后的 bin 目录中创建或更新工具 shim，并写入 shell 设置脚本。
- `vp env setup --refresh` 会根据已保存的偏好重新创建 Vite+ shim 并生成 shell 设置脚本。
- `vp env on` / `vp env off` 可在 Vite+ 托管模式与系统优先模式之间切换；追加 `node`、`pm`、`npm`、`pnpm`、`yarn` 或 `bun` 可缩小更改范围。
- `vp env print` 会打印两个组件的 PATH 设置；追加选择器可只打印一个组件的设置。

升级会自动刷新设置。之后请打开新的终端，或重新加载 shell 设置脚本。

PowerShell 需要在 `vp env use` 之前，在当前 shell 中 dot-source 生成的设置脚本，才能只影响该 shell 会话：

```powershell
. "$env:APPDATA\vite-plus\env.ps1"
```

如果较旧的 Vite+ 安装使用 `%USERPROFILE%\.vite-plus`，请改为 source 该目录中的 `env.ps1` 文件。

将该行添加到 PowerShell `$PROFILE` 的末尾，可在新 shell 中自动应用。此操作不需要提升权限。

如果配置文件不存在，请创建它：

```powershell
if (-not (Test-Path $PROFILE)) { New-Item $PROFILE -Force }
```

打开配置文件进行编辑：

```powershell
Invoke-Item $PROFILE
```

Windows 命令提示符（`cmd.exe`）无法定义 `vp env use` 更新当前 shell 会话所需的包装函数。请改用生成的 `vp-use.cmd` 命令：

```batch
vp-use 20
node --version
vp-use --unset
```

只有 `vp env use` 需要使用此替代命令。其他 `vp env` 命令在命令提示符中均可正常工作。在 Windows 上，`vp env setup` 会在 bin 目录中创建 `vp-use.cmd`。

在 CI 中，`vp env use` 无需 shell 初始化即可运行。它会在解析后的状态目录中，为每个运行时或包管理器写入一个临时会话文件，例如 `.session-node-version` 或 `.session-pnpm-version`。同一任务中后续的 shim 调用会使用这些文件解析相同的环境。

#### Shell 补全 {#shell-completion}

全局 CLI 支持在 Bash、Zsh、Fish、Nushell 和 PowerShell 中使用 Tab 补全。运行 `vp env setup` 并按照打印出的 Shell 设置说明启用此功能。按 Tab 可补全命令或 `vp run` 和 `vpr` 后的[任务名称](/guide/run#overview)。任务补全会读取项目文件，无须启动 Node.js 或运行项目代码。

- **Zsh**：如果 shell 尚未初始化补全，请在加载设置脚本前运行 `autoload -Uz compinit; compinit`
- **Nushell**：补全要求 `PATH` 中存在 `fish`。请使用 Nushell 0.112.1 或更高版本；参见 [Nushell 版本](/guide/global-cli#nushell-version)。

### Manage

- `vp env default` 显示全局 Node.js 默认版本和各个已配置的包管理器版本。未限定的版本用于设置 Node.js；`pnpm@10.18.0` 等限定规格会设置相应包管理器 shim 的默认版本，而不会替换 Bun、Yarn 或 npm 的默认值。除非指定范围，否则 `--unset` 会清除所有默认值。
- `vp env default <version>` 会先安装选定版本再保存设置，因此下载失败不会更改原来的默认值。使用 `--no-install` 可以先保存默认值，首次使用时再下载。
- `vp env default <lts|latest>` 和 `pnpm@latest`、`pnpm@latest-10` 等包管理器 dist-tag 会在每次使用时重新解析，因此默认值会跟随对应标签；`latest` 也会跟随新的主版本。其他版本和范围（例如 `24` 或 `pnpm@10`）会在设置时解析为确切版本。
- `vp env default system` 会在未指定项目版本的目录使用系统上的 Node.js。请参阅[将系统 Node.js 用作默认版本](#system-node-js-as-the-default)。
- `vp env pin` 显示或写入项目固定版本。Node.js 固定版本使用当前目录。包管理器固定版本使用 workspace 根目录的 `package.json`；不在 workspace 中时则使用当前项目的 `package.json`。固定两个组件时可能会更新两个不同的文件。

  为保持兼容性，现有的 `.node-version` 和顶层 `packageManager` 字段仍会更新。如果当前目录中的 `.nvmrc` 是生效的 Node.js 来源，就会更新该文件，并保留注释及其他非版本内容；否则 Vite+ 会写入对应的 `devEngines` 条目。

  标准输入连接到终端时，Vite+ 会在更改已固定的版本前要求确认。如果标准输入不是终端或使用了 `--force`，就会直接更新固定版本，不读取回答。

  使用 `--target node-version`、`--target nvmrc`、`--target dev-engines` 或 `--target package-manager` 可显式选择固定版本来源，但不会更改项目目录。包管理器输出会显示相对于当前工作目录的文件路径和已更新字段，或在现有文件覆盖提示前显示目标。子目录中的固定操作不会修改继承的 `.nvmrc`。

- `vp env unpin` 是 `vp env pin --unpin` 的别名，默认移除两个生效的固定版本；追加选择器可只移除其中一个。Node.js 固定版本从当前目录移除。包管理器固定版本从 workspace 根清单移除；不在 workspace 中时则从当前项目清单移除。`--target` 可在此范围内选择固定版本来源。输出会指出移除的包管理器字段；若未找到匹配项，则会列出检查过的字段。较低优先级的声明不会被删除。
- `vp env use` 激活完整的项目环境。显式规格会覆盖选定的组件；除非指定范围，否则 `--unset` 会清除两者。
- `vp env install` 安装完整的解析环境、选定的组件或显式规格。

  Vite+ 按注册表分别缓存包管理器。使用默认 npm 注册表时，如果项目固定了版本和 SHA-512 哈希值，Vite+ 可以复用之前安装的 npm、pnpm 11 及更早版本或 Yarn Classic。Vite+ 会对照官方归档文件的摘要检查固定信息，并将结果保存在安装目录旁。对于 Vite+ 内置了版本和哈希的 pnpm，此检查可以离线进行。其他版本首次使用时需要注册表元数据。

  如果 Vite+ 无法确认先前的安装，就会下载并验证包管理器。如需准备离线使用，请在联网时于项目中运行 `vp env install pm`。

- `vp env uninstall` 会移除根据显式版本或选择器（如 `22` 或 `lts`）解析出的 Node.js 版本。选择器依据 Node.js 发行版索引解析，不限于已安装的版本，版本范围还会优先选择 LTS，因此建议指定确切版本。包管理器必须指定带名称的确切版本，例如 `pnpm@10.18.0`。该操作会移除各注册表和完整性哈希下该版本的所有缓存副本。
- `vp env clean` 会移除未使用的安装。可使用 `clean node`、`clean pm` 或指定具体的管理器。当前版本和配置的默认版本会保留。默认值为 `system` 时，也会保留全局包和 Vite+ 自身使用的 Node.js 版本。清理 Node.js 时还会移除安装中断留下的未完成下载。
- `vp env exec` 在解析后的环境中运行命令。使用 `--node` 和 `--package-manager`；`--npm` 是 `--package-manager npm@…` 的别名。
- `vp node` 使用解析后的 Node.js 运行时，并向子进程提供选定的包管理器路径。它会直接运行 Node.js，因此 TypeScript 文件仅使用 Node.js 的类型剥离功能；[`vpx <file>`](/guide/vpx#running-scripts) 则使用相同运行时并提供完整的 TypeScript 支持。

### 检查 {#inspect}

- `vp env current` 显示当前解析后的环境
- `vp env doctor` 运行环境诊断。追加 `node` 聚焦 Node.js，追加 `pm` 检查所有包管理器，或追加 `npm`、`pnpm`、`yarn` 或 `bun` 检查指定的包管理器
- `vp env which` 显示将使用的工具路径
- `vp env list` 显示已安装、供日常使用的受管理 Node.js 版本和包管理器，不含仅用于[全局 CLI 设置](/guide/global-cli#install)的 pnpm 副本。使用 `vp env list node` 等选择器可缩小输出范围。
- `vp env list-remote` 并发获取 Node.js 和全部四个包管理器注册表；选择器可缩小网络请求范围。`--lts` 会隐式选择 Node.js

## 项目设置 {#project-setup}

- 使用 `vp env pin` 固定项目版本
- 正常使用 `vp install`、`vp dev` 和 `vp build`
- 让 Vite+ 为项目选择正确的运行时。

## 示例 {#examples}

```bash
# Setup
vp env setup                  # Create Node.js and package-manager shims
vp env on                     # Manage Node.js and package managers
vp env off pm                 # Prefer system package managers only
vp env off pnpm               # Prefer system pnpm only
vp env print                  # Print PATH setup for both components

# Manage
vp env pin lts                # Pin Node.js only to an exact version
vp env pin node@26            # Pin Node.js 26 to an exact version
vp env pin lts pnpm@10        # Pin both project components to exact versions
vp env pin pnpm@latest-10     # Pin pnpm to the version of its latest-10 dist-tag
vp env install                # Install the complete resolved environment
vp env use 20 pnpm@10         # Override both components for this shell
vp env use --unset pnpm       # Remove only the pnpm session version
vp env use --unset pm         # Remove all package-manager session versions

# Manage (global)
vp env default lts            # Always use the latest LTS, including new majors
vp env default node@24        # Pin the Node.js default to an exact version
vp env default system         # Use the system Node.js without a project version
vp env default pnpm@10        # Pin the pnpm default to an exact version
vp env clean                  # Remove unused managed Node.js and package manager versions

# Inspect
vp env current                # Show current resolved environment
vp env current --json         # JSON output for automation
vp env which node             # Show which node binary will be used
vp env which npx              # Show pinned package-manager alias when packageManager matches
vp env list                   # Show managed Node.js and package manager versions
vp env list node              # Show only Node.js installations
vp env list-remote --lts      # List only Node.js LTS versions

# Execute
vp env exec --node lts --package-manager pnpm@10 pnpm install
vp env exec node -v           # Use shim mode with automatic version resolution
vp node script.js             # Shorthand: run a Node.js script with the resolved version
vp node -e "console.log(1+1)" # Shorthand: forward any node flag or argument
```

## JSON 输出 {#json-output}

`current`、`list` 和 `list-remote` 的 JSON 输出按组件组织。`current --json` 返回同级的 `node` 和 `package_manager` 对象：

```json
{
  "node": {
    "version": "22.0.0",
    "source": "devEngines.runtime",
    "source_path": "/project/package.json",
    "project_root": "/project",
    "bin_path": "/home/.local/share/vite-plus/js_runtime/node/22.0.0/bin/node",
    "installed": true,
    "mode": "managed"
  },
  "package_manager": {
    "name": "pnpm",
    "version": "10.18.0",
    "source": "packageManager",
    "source_path": "/project/package.json",
    "project_root": "/project",
    "bin_paths": {
      "pnpm": "/home/.local/share/vite-plus/package_manager/pnpm/.cache-v1/10.18.0/r-<key>/pnpm/bin/pnpm",
      "pnpx": "/home/.local/share/vite-plus/package_manager/pnpm/.cache-v1/10.18.0/r-<key>/pnpm/bin/pnpx"
    },
    "installed": true,
    "mode": "managed"
  }
}
```

此处的 `r-` 表示项目未指定完整性哈希。`<key>` 代表注册表指纹。项目提供完整性哈希时，新安装使用 `p-<key>`，指纹也会涵盖该哈希值。

`list --json` 和 `list-remote --json` 会按组件对版本分组。即使多个注册表都提供了某版本，也只列出一次。此例展示了全新安装后在项目之外运行 `vp env list --json` 的结果。

```json
{
  "node": [{ "version": "24.24.0", "current": false, "default": false }],
  "package_managers": {
    "bun": [],
    "npm": [],
    "pnpm": [],
    "yarn": []
  }
}
```

设置完成后，`pnpm` 数组为空是正常现象。如果运行 `vp env install pnpm@10.34.10`，之后 `vp env list` 就会在 `pnpm` 下显示 `10.34.10`。

在 `vp env list --json` 中，`current` 标记 Vite+ 在托管模式下会选择的版本。在[系统优先模式](#environment-modes)下，运行 `vp env current --json` 可查看 Vite+ 是否使用了 `PATH` 上的其他版本。`default` 标记表示配置的默认版本。列表不记录各版本的安装方式。

要检查选定的工具是否已安装，请查看 `vp env current --json` 中的 `node.installed` 和 `package_manager.installed`。如果没有选中包管理器，输出中会省略 `package_manager`。通过 `vp env current pnpm --json` 可直接检查 `pnpm` shim。

选择器会省略未选择的顶层字段或包管理器系列。注册表列表采用全有或全无模式：当任意选定的注册表请求失败时，Vite+ 不会输出部分的人类可读结果或 JSON 结果。

## 自定义 Node.js 镜像 {#custom-nodejs-mirror}

设置 `VP_NODE_DIST_MIRROR` 可使用镜像查询和下载 Node.js 版本。默认 URL 取决于当前平台。

- macOS、Windows 和基于 glibc 的 Linux 使用 `https://nodejs.org/dist`。
- 基于 musl 的 Linux 使用 `https://unofficial-builds.nodejs.org/download/release`。

```bash
# 从自定义镜像安装特定版本
VP_NODE_DIST_MIRROR=https://my-mirror.example.com/nodejs/dist vp env install 22

# 使用自定义镜像设置全局默认版本
VP_NODE_DIST_MIRROR=https://my-mirror.example.com/nodejs/dist vp env default lts

# 永久设置到你的 shell 配置文件（.bashrc、.zshrc 等）
echo 'export VP_NODE_DIST_MIRROR=https://my-mirror.example.com/nodejs/dist' >> ~/.zshrc
```

防火墙规则参见[网络主机](/guide/global-cli#network-hosts)。

## Node.js 签名验证 {#nodejs-signature-verification}

从官方 `nodejs.org` 发行版安装 Node.js 时，Vite+ 会下载带 PGP 签名的 `SHASUMS256.txt.asc`，并在信任任何校验和之前，使用随附的 Node.js 发布密钥对其进行验证。这可以防止 `SHASUMS256.txt` 被篡改并配套恶意压缩包的情况。下载的压缩包的 SHA-256 校验和随后始终会被验证。

如果 `SHASUMS256.txt.asc` 下载失败（例如被代理拦截），Vite+ 会从同一发行目录下载 `SHASUMS256.txt` 和它的分离签名 `SHASUMS256.txt.sig`，并用相同密钥验证。如果两种签名文件都下载失败，安装会停止，并逐一列出下载失败的文件及其 HTTP 状态或网络错误。请在代理规则中允许这些文件，或将 `VP_NODE_DIST_MIRROR` 设为可信镜像。签名无效会立即中止安装，Vite+ 不会尝试另一个文件，也不会回退到仅验证校验和的方式。

仅发布纯 `SHASUMS256.txt` 的自定义镜像（`VP_NODE_DIST_MIRROR`）会回退为仅校验和验证。如果镜像也发布 `.asc`，其签名仍会被验证，且无效签名会直接报错。

如果未来的密钥环或证书问题阻止下载，请设置 `VP_NODE_SKIP_SIGNATURE_VERIFY` 以临时绕过 PGP 验证。SHA-256 校验和仍会被验证，并且当跳过签名检查时，Vite+ 会打印警告：

```bash
VP_NODE_SKIP_SIGNATURE_VERIFY=1 vp env install 22
```

## 替代 nvm 或 fnm {#replacing-nvm-or-fnm}

`vp env` 可以替代 [nvm](https://github.com/nvm-sh/nvm) 和 [fnm](https://github.com/Schniz/fnm) 来管理 Node.js 版本。它能读取这些工具使用的版本文件，因此现有项目无须更改。`vp env` 命令本身不运行 Node.js，因此也支持使用 Node.js 16、18 等旧版本的项目。

### nvm 或 fnm 与 Vite+ 的共同点 {#similarities-between-nvm-or-fnm-and-vite}

- `.nvmrc` 和 `.node-version` 文件可直接使用。Vite+ 还会读取 `package.json` 中的 `engines.node` 和 `devEngines.runtime`。各来源的优先级参见 [Node.js 版本选择](#node-js-selection)。
- `.nvmrc` 文件可包含 `18.20.8` 或 `v18.20.8` 等确切版本、`18` 等主版本、`lts/*` 或 `lts/hydrogen` 等 LTS 别名，或表示最新发行版的 `node`。Vite+ 会忽略 `system`、`default` 和 `iojs`，然后检查下一个来源。
- 无须配置 `fnm env --use-on-cd` 等目录切换钩子或 nvm 自动切换脚本。`node`、`npm` 和 `npx` shim 每次运行时都会为当前目录选择版本。只要编辑器或脚本的 `PATH` 中包含 shim 目录，就能使用相同的版本。
- 如果 shim 需要尚未安装的版本，Vite+ 会安装它。要提前安装某个版本，请使用 `vp env install`。

### 对应命令 {#command-equivalents}

| 任务 | nvm | fnm | Vite+ |
| ---------------------------------- | -------------------------- | --------------------------------- | ----------------------------------- |
| 安装版本 | `nvm install 18` | `fnm install 18` | `vp env install 18` |
| 在当前 Shell 中使用某个版本 | `nvm use 18` | `fnm use 18` | `vp env use 18` |
| 设置默认版本 | `nvm alias default 18` | `fnm default 18` | `vp env default 18` |
| 默认使用系统 Node.js | `nvm alias default system` | `fnm default system` | `vp env default system` |
| 固定项目版本 | 编辑 `.nvmrc` | 编辑 `.node-version` | `vp env pin 18` |
| 显示当前版本 | `nvm current` | `fnm current` | `vp env current` |
| 列出已安装版本 | `nvm ls` | `fnm list` | `vp env list node` |
| 列出可用版本 | `nvm ls-remote` | `fnm list-remote` | `vp env list-remote node` |
| 使用指定版本运行命令 | `nvm exec 18 node app.js` | `fnm exec --using=18 node app.js` | `vp env exec --node 18 node app.js` |
| 显示 `node` 的路径 | `nvm which current` | | `vp env which node` |
| 卸载版本 | `nvm uninstall 16.20.2` | `fnm uninstall 16.20.2` | `vp env uninstall 16.20.2` |

`vp env use` 只更改当前 Shell，需要先通过 `vp env setup` 完成 Shell 设置。在命令提示符中请改用 `vp-use`。参见[设置](#setup)。

`vp env pin` 会更新现有的 `.nvmrc` 或 `.node-version` 文件。其他可写入固定版本的位置参见[管理](#manage)。

### 从 nvm 或 fnm 迁移 {#migrating-from-nvm-or-fnm}

1. 安装 Vite+ 全局 CLI。参见[全局安装 `vp`](/guide/#install-vp-globally)。
2. 确保由 Vite+ 管理 Node.js：

   ```bash
   vp env on node
   ```

3. 从 Shell 配置文件（例如 `~/.zshrc`、`~/.bashrc` 或 PowerShell 的 `$PROFILE`）中移除加载 nvm 或 fnm 的语句。这些语句会将 nvm 或 fnm 的 `node` 放到 `PATH` 上 Vite+ shim 之前。例如：

   ```bash
   # nvm
   export NVM_DIR="$HOME/.nvm"
   [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

   # fnm
   eval "$(fnm env --use-on-cd)"
   ```

4. 打开新终端并运行 `vp env doctor node`。输出的 `PATH` 部分中，`node` 一行必须显示 Vite+ shim。如果出现 `node ~/.nvm/... (not vp shim)` 等警告，则表示仍有其他 `node` 排在前面。
5. 在每个项目中运行 `node -v` 检查选中的版本。
6. 使用 [`vp install -g`](/guide/package-management/global-packages) 重新安装需要的全局命令行工具。之前在 nvm 或 fnm 下使用 `npm install -g` 安装的包仍会留在各自工具的目录中。
7. 检查完各项目后，即可卸载 nvm 或 fnm。

### Older Node.js Releases

只要 Node.js 项目为你的操作系统和 CPU 架构发布了某版本的二进制文件，`vp env` 就能安装该版本。

你运行的包管理器和其他工具仍有各自的 Node.js 版本要求。
