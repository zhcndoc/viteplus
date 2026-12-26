# RFC: `vp env` - Unified JavaScript Environment Management

## 摘要

This RFC defines system-wide, IDE-safe Node.js and package-manager management through a shim-based architecture. The environment contains one Node.js runtime and one selected package manager; npm, pnpm, Yarn, and Bun remain independently callable families.

## Breaking revision: unified environments

The original Node.js-only command model was extended as a breaking change. Bare component-wide commands now operate on Node.js and package managers together, while unqualified version arguments remain Node.js for compatibility:

```bash
vp env pin 22.0.0               # Node.js only (legacy-compatible)
vp env pin pnpm@10.18.0         # Package manager only
vp env pin 22.0.0 pnpm@10.18.0  # Both
```

Selectors are `node`, `pm`, `npm`, `pnpm`, `yarn`, and `bun`. `pm` selects every family for listing and cleanup, but the single project-selected manager for `current`, `pin`, `unpin`, `use`, and execution.

Node and package-manager modes persist independently. `nodeShimMode` stores the Node mode and accepts the legacy `shimMode` field while reading older configurations. Missing package-manager modes default to managed without inheriting Node state, and only package-manager mode commands or first-use choices persist them.

Package-manager resolution priority is explicit override, `VP_PACKAGE_MANAGER` or `.session-package-manager`, top-level `packageManager`, `devEngines.packageManager`, lockfile/config detection, `defaultPackageManager`, then the existing fallback. The resolver is non-mutating and shared by env inspection, shims, `vp install`, `use`, and `exec`.

The JSON contracts for `current`, `list`, and `list-remote` are intentionally breaking. `current` exposes `node` and `package_manager` objects. Local and remote lists expose `node` plus a `package_managers` object keyed by family. Scoped calls omit unselected fields, and multi-registry remote listing emits no partial output on failure.

## 动机

### 当前痛点

1. **IDE 集成问题**：通过图形界面启动的 IDE（如 VS Code、Cursor）通常看不到 shell 中配置的 Node 版本，因为它们继承的是系统环境中的 PATH，而不是 shell 的 rc 文件。

2. **版本管理器碎片化**：用户必须在 nvm、fnm、volta、asdf 或 mise 之间做选择——每个都有不同的安装要求和 shell 集成方式。

3. **行为不一致**：通过终端启动的应用与通过 GUI 启动的应用可能使用不同的 Node 版本，从而引发隐蔽的 bug。

4. **手动切换版本**：用户进入项目时必须记得执行 `nvm use` 或类似命令。

### 提议的解决方案

[`VpDirs`](./directory-layout.md#category-mapping) 负责解析本 RFC 中使用的目录。配置 shell 时，请使用 `vp env setup` 打印的路径。

- shell 配置会将 `<BIN>` 放在 `PATH` 开头，并在末尾追加 `<DATA>/fallback-bin`。
- `<BIN>` 包含 `vp` 启动器和托管模式的 shim。系统优先模式的 shim 位于后备目录，以便优先使用系统工具。
- Unix 使用符号链接，Windows 使用跳板可执行文件，将调用分派给 `vp`。
- CLI 通过 `vp_js_runtime` 解析并安装 Node.js。

## 命令用法

### 设置命令

```bash
# Initial setup - creates shims and shows PATH configuration instructions
vp env setup

# Force refresh shims (after vp binary upgrade)
vp env setup --refresh

# Set the global default Node.js version (used when no project version file exists)
vp env default 20.18.0
vp env default lts        # Use latest LTS version
vp env default latest     # Use latest version (not recommended for stability)

# Show current default version
vp env default

# Control shim mode
vp env on             # Enable managed mode (shims always use vite-plus Node.js)
vp env off            # Enable system-first mode (shims prefer system Node.js)
```

### 诊断命令

```bash
# Comprehensive system diagnostics
vp env doctor

# Show which node binary would be executed in current directory
vp env which node
vp env which npm
vp env which pnpm

# Output current environment info as JSON
vp env current --json
# Output includes Node.js and the selected package manager, if any.

# Print shell snippet for current session (fallback for special environments)
vp env --print
```

### 版本管理命令

```bash
# Pin a specific version in current directory (creates .node-version)
vp env pin 20.18.0

# Pin using version aliases (resolved to exact version)
vp env pin lts        # Resolves and pins current LTS (e.g., 22.13.0)
vp env pin latest     # Resolves and pins latest version

# Pin using semver ranges
vp env pin "^20.0.0"

# Show current pinned version
vp env pin

# Remove pin (delete .node-version file)
vp env pin --unpin
vp env unpin          # Alternative syntax

# Skip pre-downloading the pinned version
vp env pin 20.18.0 --no-install

# List installed Node.js and package-manager versions
vp env list
vp env ls             # Alias

# List Node.js and package-manager versions from their registries
vp env list-remote
vp env list-remote --lts     # Show only LTS versions
vp env list-remote 20        # Show versions matching pattern
```

### 会话版本覆盖

```bash
# 为当前 shell 会话使用特定 Node.js 版本
vp env use 24          # 切换到 Node 24.x
vp env use lts         # 切换到最新 LTS
vp env use             # 安装并激活项目配置的版本
vp env use --unset     # 移除会话覆盖

# 选项
vp env use --no-install           # 如果版本不存在则跳过自动安装
vp env use --silent-if-unchanged  # 如果版本已激活则抑制输出
```

**其工作方式：**

1. `<CONFIG>/env` 包含一个 `vp()` shell 函数，用于拦截 `vp env use` 调用
2. 该包装器在调用 `command vp env use ...` 之前设置 `VP_ENV_USE_EVAL_ENABLE=1`
3. 当该环境变量存在（包装器激活）时，`vp env use` 会将 shell 命令输出到 stdout 供 eval 使用
4. 在 CI 中缺少该环境变量时，`vp env use` 会改为写入会话文件（`<STATE>/.session-node-version`）
5. shims 的分发会在解析链中先检查 `VP_NODE_VERSION` 环境变量，然后再检查会话文件

在 PowerShell 中，使用点源运算符加载 `<CONFIG>/env.ps1`，使所选版本在当前 shell 中生效。对于 Windows 默认的分离式布局，请使用以下命令。

```powershell
. "$env:APPDATA\vite-plus\env.ps1"
```

对于自定义安装或现有的单根目录安装，请使用 `vp env setup` 给出的脚本路径。

将对应的命令添加到 PowerShell `$PROFILE` 末尾，让它在新 shell 中自动生效：

```powershell
if (-not (Test-Path $PROFILE)) { New-Item $PROFILE -Force }
Invoke-Item $PROFILE
```

**自动会话文件（用于 CI）：**

当 `vp env use` 检测到 CI 环境且未启用 shell eval 包装器（即未设置 `VP_ENV_USE_EVAL_ENABLE`）时，会自动将解析出的版本写入 `<STATE>/.session-node-version`。shim 直接从磁盘读取该文件，因此 CI 作业无需配置 shell 即可继续使用 `vp env use`。如果设置了环境变量，仍优先使用它，因此 shell 包装器的使用体验保持不变。

```bash
# GitHub Actions 示例（没有 shell 包装器，会自动写入会话文件）
- run: vp env use 20
- run: node --version   # 通过读取会话文件的 shim 使用 v20.x
- run: vp env use --unset  # 清理
```

**特定 shell 的输出：**

| Shell            | 设置                                 | 取消设置                              |
| ---------------- | ---------------------------------- | ------------------------------------- |
| POSIX (bash/zsh) | `export VP_NODE_VERSION=20.18.1`   | `unset VP_NODE_VERSION`               |
| Fish             | `set -gx VP_NODE_VERSION 20.18.1`  | `set -e VP_NODE_VERSION`              |
| PowerShell       | `$env:VP_NODE_VERSION = "20.18.1"` | `Remove-Item Env:VP_NODE_VERSION ...` |
| cmd.exe          | `set VP_NODE_VERSION=20.18.1`      | `set VP_NODE_VERSION=`                |

**shell 函数包装器** 包含在 `vp env setup` 创建的 env 文件中：

- `<CONFIG>/env`（POSIX - bash/zsh）：`vp()` 函数
- `<CONFIG>/env.fish`（fish）：`function vp`
- `<CONFIG>/env.ps1`（PowerShell）：`function vp`
- `<BIN>/vp-use.cmd`（cmd.exe）：由于 cmd.exe 缺少 shell 函数，因此使用专用包装器

### Node.js 版本管理

```bash
# 安装一个 Node.js 版本
vp env install 20.18.0
vp env install lts
vp env install latest

# 卸载一个 Node.js 版本
vp env uninstall 20.18.0

# 清理未使用的托管缓存
vp env clean
```

`vp env clean` 会保留 Node.js 和各包管理器的当前版本及配置的默认版本，并删除所有未使用版本的缓存副本。详情请参阅[清理命令](#clean-command)。

### 全局包命令

```bash
# 安装全局包
vp install -g typescript
vp install -g typescript@5.0.0

# 使用特定的 Node.js 版本安装
vp install -g --node 22 typescript
vp install -g --node lts typescript

# 强制安装（自动卸载冲突包）
vp install -g --force eslint-v9    # 如果 'eslint' 提供相同的二进制文件，则移除它

# 列出已安装的全局包
vp list -g
vp list -g --json

# 示例输出（带有彩色包名的表格格式）：
# 包                Node 版本       二进制文件
# ---                ---            ---
# pnpm@10.28.2      22.22.0        pnpm, pnpx
# serve@14.2.5      22.22.0        serve
# typescript@5.9.3  22.22.0        tsc, tsserver

# 卸载全局包
vp remove -g typescript

# 更新全局包
vp update -g              # 更新所有全局包
vp update -g typescript   # 更新指定包
```

### 日常使用（设置后）

```bash
# These commands are intercepted by shims automatically
node -v           # Uses project-specific version
npm install       # Uses packageManager npm@<version> when explicitly configured, otherwise Node-bundled npm
npx vitest        # Uses packageManager npm@<version> when explicitly configured, otherwise Node-bundled npx
```

包管理器 shim 仅在调用的命令与已配置的管理器或其生成的别名之一匹配时才使用 `packageManager`。例如，`packageManager: "npm@11.14.0"` 会让 `npm` 和 `npx` shims 运行 npm 11.14.0，而 `packageManager: "pnpm@10.19.0"` 不会把 `npm install` 变成 `pnpm install`；`npm` 会回退到已解析的 Node.js 运行时所提供的 npm。别名遵循包管理器下载布局：`npm`/`npx`、`pnpm`/`pnpx`、`yarn`/`yarnpkg` 和 `bun`/`bunx`。

## 架构概览。

### 单二进制多角色设计

`vp` 二进制会根据 `argv[0]` 承担双重职责：

```
argv[0] = "vp"        → Normal CLI mode (vp env, vp build, etc.)
argv[0] = "node"      → Shim mode: resolve version, exec node
argv[0] = "npm"       → Shim mode: resolve version, exec npm
argv[0] = "npx"       → Shim mode: resolve version, exec npx
```

### shim 的分派和存储

例如，当 shell 在托管模式下运行 `node app.js` 时，在 Unix 上会找到 `<BIN>/node`，在 Windows 上会找到 `<BIN>/node.exe`。shim 将调用分派给 `vp`，由它[解析 Node.js 版本](#version-resolution-priority)，确保已安装运行时，并将 `app.js` 传给选中的二进制文件来运行它。

[目录布局](./directory-layout.md#resolution-chain)同时支持分离式安装和单根目录安装。将 `VP_HOME` 设为绝对路径可选择单根目录。已有 `~/.vite-plus/current` 的安装也会保留单根目录。仅存在 `~/.vite-plus` 并不足以判定布局。

### config.json 格式

```json
// <CONFIG>/config.json

{
  // Default Node.js version when no project version file is found
  // Set via: vp env default <version>
  "defaultNodeVersion": "20.18.0",

  // Alternatively, use aliases:
  // "defaultNodeVersion": "lts"     // Always use latest LTS
  // "defaultNodeVersion": "latest"  // Always use latest (not recommended)

  // Node.js mode: controls how all vp commands and shims resolve Node.js
  // Set via: vp env on (managed) or vp env off (system_first)
  // - "managed" (default): All vp commands and shims use vite-plus managed Node.js
  // - "system_first": All vp commands and shims prefer system Node.js, fallback to managed if not found
  "nodeShimMode": "managed",

  // `shimMode` is accepted as the legacy Node.js field name but is no longer written.
  "packageManagerShimModes": {
    "pnpm": "managed"
  }
}
```

## 版本规范

本节文档说明了 `.node-version` 文件、`package.json` engines 和 CLI 命令支持的版本格式。

### 支持的版本格式

vite-plus 支持以下版本规范格式，兼容 nvm、fnm 和 actions/setup-node：

| 格式                 | 示例                              | 解析方式                       | 缓存过期时间       |
| ------------------- | --------------------------------- | ------------------------------ | ------------------- |
| **精确版本**         | `20.18.0`, `v20.18.0`             | 直接使用                       | 基于 mtime        |
| **部分版本**         | `20`, `20.18`                     | 取最高匹配（优先 LTS）         | 基于时间（1 小时） |
| **Semver 范围**      | `^20.0.0`, `~20.18.0`, `>=20 <22` | 取最高匹配（优先 LTS）         | 基于时间（1 小时） |
| **最新 LTS**         | `lts/*`                           | 最高 LTS 版本                 | 基于时间（1 小时） |
| **LTS 代号**          | `lts/iron`, `lts/jod`             | LTS 线上最高版本              | 基于时间（1 小时） |
| **LTS 偏移**          | `lts/-1`, `lts/-2`                | 第 n 高的 LTS 线              | 基于时间（1 小时） |
| **通配符**           | `*`                               | 取最高匹配（优先 LTS）         | 基于时间（1 小时） |
| **最新版本**         | `latest`                          | 绝对最新版本                  | 基于时间（1 小时） |

当项目声明版本范围时，已安装且匹配的发行版优先于发行版索引中的更新版本。

### 精确版本

精确的三段式版本会直接使用，不需要网络解析：

```
20.18.0      → 20.18.0
v20.18.0     → 20.18.0 (v 前缀被去除)
22.13.1      → 22.13.1
```

### 部分版本

部分版本（major 或 major.minor）会在运行时解析为最高匹配版本。LTS 版本优先于非 LTS 版本：

```
20           → 20.19.0 (最高的 20.x LTS)
20.18        → 20.18.3 (最高的 20.18.x)
22           → 22.13.0 (最高的 22.x LTS)
```

### Semver 范围

支持标准的 npm/node-semver 范围语法。匹配范围内会优先选择 LTS 版本：

```
^20.0.0      → 20.19.0 (最高的 20.x.x LTS)
~20.18.0     → 20.18.3 (最高的 20.18.x)
>=20 <22     → 20.19.0 (范围内最高，优先 LTS)
18 || 20     → 20.19.0 (任一范围内最高的 LTS)
18.x         → 18.20.5 (最高的 18.x)
```

### LTS 别名

LTS（长期支持）版本可以使用特殊别名来指定，遵循 nvm 和 actions/setup-node 的模式：

**`lts/*`** - 解析为最新（版本号最高）的 LTS 版本：

```
lts/*        → 22.13.0 (截至 2025 年的最新 LTS)
```

**`lts/<codename>`** - 解析为某条特定 LTS 线中的最高版本：

```
lts/iron     → 20.19.0 (最高的 v20.x)
lts/jod      → 22.13.0 (最高的 v22.x)
lts/hydrogen → 18.20.5 (最高的 v18.x)
lts/krypton  → 24.x.x (可用时)
```

代号不区分大小写（`lts/Iron` 和 `lts/iron` 都可以）。

**`lts/-n`** - 解析为第 n 高的 LTS 线（适合针对旧的受支持版本进行测试）：

```
lts/-1       → 20.19.0 (第二高的 LTS，当最新版本是 22.x 时)
lts/-2       → 18.20.5 (第三高的 LTS)
```

### LTS 代号参考

| 代号 | 主版本号 | LTS 状态                   |
| -------- | ------------- | ---------------------------- |
| Hydrogen | 18.x          | 维护到 2025-04-30 |
| Iron     | 20.x          | 活跃 LTS，支持到 2026-04-30  |
| Jod      | 22.x          | 活跃 LTS，支持到 2027-04-30  |
| Krypton  | 24.x          | 将于 2025-10 起成为 LTS |

新的 LTS 代号会根据 Node.js 发布计划动态添加。vite-plus 会从 nodejs.org 获取版本索引来解析代号，确保新 LTS 版本能够自动获得支持。

<a id="version-resolution-priority"></a>

### 版本解析优先级

解析要使用的 Node.js 版本时，vite-plus 按顺序检查下列来源。从当前目录向上遍历至文件系统根目录，逐个目录检查第 2–5 项，优先采用首个包含其中任意一项的目录。仅在均未找到时才应用第 6–7 项。全局包命令跳过第 2–5 项：

0. **`VP_NODE_VERSION` 环境变量** (会话覆盖，最高优先级)
   - 由 `vp env use` 通过 shell wrapper eval 设置
   - 覆盖所有基于文件的解析

1. **`.session-node-version`** 文件（会话覆盖）
   - 在 CI 中由 `vp env use` 写入 `<STATE>/.session-node-version`
   - 在不使用 wrapper 的 CI 场景中保持行为一致，同时不会将 Windows 交互式 shell 设为全局
   - 通过 `vp env use --unset` 删除

2. **`.node-version`** 文件
   - 简单格式：每个文件一行一个版本

3. **`package.json#devEngines.runtime`**
   - 开发环境需求字段（见 [RFC: devEngines 支持](./dev-engines.md)）

4. **`package.json#engines.node`**
   - 面向消费者的 npm 约束字段

5. **`.nvmrc`** 文件
   - 兼容 nvm 的版本文件

6. **用户默认值**（`<CONFIG>/config.json`）
   - 通过 `vp env default <version>` 设置

7. **系统默认值**（最新 LTS）
   - 当找不到任何版本来源时作为回退

### `vp create` 中 npm 模板的 Node.js 版本选择

`vp create` 使用解析出的版本运行 npm 模板，但有一个例外。如果该版本来自第 6 或第 7 个来源，且不在模板的 `engines.node` 范围内，`vp create` 就会选择模板和 `vite-plus` 均支持的发行版。优先使用已安装的发行版，其次是最新的 LTS，最后是最高版本。

是否需要重新选择版本取决于注册表为该标签返回的模板版本所声明的范围。包管理器可能运行其他版本的模板：它可能复用缓存版本，也可能因最低发布时间限制而暂不使用新版本。因此，如果该范围排除了解析出的 Node.js 版本，`vp create` 会通过 `vp add --save-exact --lockfile-only` 向包管理器查询它将使用的版本。此命令在临时目录中运行，采用 `vp dlx` 应用的项目设置，不运行安装脚本。然后 `vp create` 会根据该版本的范围选择 Node.js，并将精确版本传给 `vp dlx`。如果包管理器没有返回精确版本，`vp create` 就会使用注册表中的范围。

没有系统 npm 时，对于 Yarn Classic 以及执行 `vp env off npm` 后的 npm，均由选中 Node.js 发行版自带的 npm 运行模板。此时 `vp create` 也会查询该 npm。旧版 npm 会忽略 `min-release-age` 等较新的设置，因此两者可能选中不同版本。

执行 `vp env off npm` 后，PATH 中的系统 npm 优先于各 Node.js 发行版自带的 npm。无论新项目使用哪个包管理器，切换到选中的发行版后都会保留这一优先级。新建的 npm 项目会使用该系统 npm 的版本。

第 0 到第 5 个来源代表会话或项目的选择，因此 `vp create` 会保留这些选择。在现有 monorepo 中，或者找不到、无法下载或无法启动匹配的发行版时，也会保留解析出的版本。如果包管理器选中的模板版本没有可用的 Node.js 发行版，`vp create` 会将原始版本说明符传给 `vp dlx`。对于未指定版本的模板，npm 此时可以选择支持已解析 Node.js 版本的旧版模板。

这一选择不会更改用户默认值，也不会将 Node.js 版本写入新项目。若项目未声明版本，摘要会建议使用 `vp env pin` 命令。执行 `vp env off npm` 后，如果没有上述系统 npm，新项目会使用安装它的 Node.js 发行版自带的 npm 版本，即使 `VP_PACKAGE_MANAGER` 指定了其他版本也是如此。使用 `--keep-existing` 时，目标中已有的版本文件可以决定使用哪个发行版。若无法下载该发行版，`vp create` 会声明使用 npm 但不指定版本，以便后续安装时接受当时的 npm。

执行 `vp env off npm` 后，如果没有上述系统 npm，模板可能在 `devEngines.packageManager` 中声明一个排除了所选发行版自带 npm 的版本。如果最初解析出的发行版自带的 npm 满足条件，`vp create` 只会在选中的发行版上运行模板。之后由最初解析出的版本安装和格式化项目，摘要也不会建议固定版本。

### 缓存行为

版本解析结果会被缓存以提升性能：

- **精确版本**：缓存直到源文件的 mtime 变化
- **范围版本**（部分版本、semver、LTS 别名）：缓存有效期为 1 小时，或直到符合项目版本范围的已安装发行版发生变化

这可以确保：

- 精确版本锁定快速且可预测
- LTS 别名会自动使用更新的补丁版本

### 文件格式兼容性

`.node-version` 文件格式刻意保持简单，并兼容其他工具：

```
# 支持的内容（每个文件一项）：
20.18.0
v20.18.0
20
lts/*
lts/iron
^20.0.0

# 不支持注释
# 会裁剪首尾空白字符
# 只使用第一行
```

**兼容性矩阵：**

| 工具               | `.node-version` | `.nvmrc` | LTS 别名 | Semver 范围 |
| ------------------ | --------------- | -------- | ----------- | ------------- |
| vite-plus          | ✅              | ✅       | ✅          | ✅            |
| nvm                | ❌              | ✅       | ✅          | ✅            |
| fnm                | ✅              | ✅       | ✅          | ✅            |
| volta              | ✅              | ❌       | ❌          | ❌            |
| actions/setup-node | ✅              | ✅       | ✅          | ✅            |
| asdf               | ✅              | ❌       | ❌          | ❌            |

有关已安装 Node.js 版本和版本索引的位置，请参阅[运行时目录结构](./js-runtime.md#runtime-directory-structure)。

## 实现架构

### 文件结构

```
crates/vp_global_cli/
├── src/
│   ├── main.rs                       # Entry point with shim detection
│   ├── cli.rs                        # Add Env command
│   ├── shim/
│   │   ├── mod.rs                    # Shim module root
│   │   ├── dispatch.rs               # Main shim dispatch logic
│   │   ├── exec.rs                   # Platform-specific execution
│   │   └── cache.rs                  # Resolution cache
│   └── commands/
│       └── env/
│           ├── mod.rs                # Env command module
│           ├── config.rs             # Configuration and version resolution
│           ├── setup.rs              # setup subcommand implementation
│           ├── doctor.rs             # doctor subcommand implementation
│           ├── which.rs              # which subcommand implementation
│           ├── current.rs            # current implementation
│           ├── default.rs            # default subcommand implementation
│           ├── on.rs                 # on subcommand implementation
│           ├── off.rs                # off subcommand implementation
│           ├── pin.rs                # pin subcommand implementation
│           ├── unpin.rs              # unpin subcommand implementation
│           ├── list.rs               # list subcommand implementation
│           └── use.rs                # use subcommand implementation
```

### Shim 分发流程

1. Check `VP_PATH_INJECTED_TOOLS` for the invoked tool. If present, find its real binary in PATH, excluding Vite+ shims.
2. Check `VP_BYPASS` and the configured managed/system-first mode.
3. Resolve and install the requested runtime or package manager when needed.
4. Prepare child PATH through the shared tool-path helper, recording each supplied tool and its aliases.
5. Execute the real binary with both PATH and `VP_PATH_INJECTED_TOOLS`.

### Injected Tool Tracking

`VP_PATH_INJECTED_TOOLS` is a comma-separated set such as `node,npm,npx,pnpm,pnpx`.
It records tools whose real binary directories Vite+ has prepared in PATH, rather
than whether any ancestor has run a shim. A tool missing from the set goes through
normal resolution. A recorded tool uses PATH lookup with the existing self/shim
exclusions, preventing recursive execution of Vite+ itself.

The shared helper constructs PATH and the tool set together. Injection of another
manager adds its tools without discarding the inherited set. Explicit
`vp env exec --node` and `--package-manager` selections prepend the requested
versions and update the child environment. Ordinary Unix shims, Windows
trampolines, and `vp env exec` shim mode share the same dispatch behavior.

安装的包管理器会报告其 bin 目录中可用的可执行文件；系统安装可能缺少某些别名。内置 npm 随所选 Node 运行时而定，独立选定的 npm 则将自己的 bin 目录置于运行时内置 npm 之前。在系统优先模式下，无论项目选择哪个包管理器，PATH 中的系统 npm 都保留其位置：内置 npm 和项目固定的 npm 都不会排在它前面。对于托管运行时，PATH 首位会放置一个只包含所选 `node` 的目录。运行时的 bin 目录放在最后，以便仍可使用 Corepack 等其他工具。shim、`vp install` 和 `vp dlx` 等包管理器命令、`vp run` 和 `vp exec` 等以 JavaScript 运行的命令，以及 `vp env exec` 都遵循这一规则。`vp env exec` 参数中的 npm 版本优先于系统 npm。

系统 npm 在选中的 `node` 上运行。有些 npm 安装会改为启动固定的 Node.js：在 Windows 上，启动器优先使用同目录的 `node.exe`，Fedora 则会将某个 Node.js 的路径写入 `npm-cli.js`。对于这些情况，会将 `<CACHE>/npm-launcher` 下的一个目录放到系统 npm 所在目录之前。该目录中的 `npm` 和 `npx` 使用 PATH 中的 `node` 启动同一个 npm，从而使 `devEngines.runtime` 和 `npm_node_execpath` 与所选 Node.js 保持一致。

JS 委托会保留 PATH 上已有目录的顺序。显式选择版本则会将所选目录提前；二者均使用共享辅助函数已有的 `PrependOptions` 策略。

`VP_BYPASS` remains a separate PATH-style list of Vite+ directories to exclude.
It prevents loops between multiple installations in system-first mode and is
preserved through `vp env exec`.

## 设计决策

### 1. 使用单一二进制并通过 argv[0] 检测

**决策**：使用一个单一的 `vp` 二进制，通过 `argv[0]` 检测 shim 模式。

**理由**：

- 简化升级流程（更新一个二进制，刷新 shims）
- 与分别维护多个二进制相比，减少磁盘占用
- 所有工具行为保持一致
- 已被验证的模式（fnm、volta 都在使用）

### 2. 在 Unix 上为 Shims 使用符号链接

**决策**：在 Unix 上所有 shims 都使用指向 vp 二进制的符号链接。

**理由**：

- 符号链接会保留 argv[0] - 执行符号链接时，argv[0] 会被设置为符号链接路径，而不是目标路径
- Volta 已成功验证的模式
- 单个二进制文件处理所有托管的 shim
- 不会产生二进制堆积问题（符号链接只是文件系统指针）

### 3. 在 Windows 上使用 Trampoline 可执行文件

**决策**：在 Windows 上使用轻量级 trampoline `.exe` 文件，而不是 `.cmd` 包装器。每个 trampoline 会从自身文件名中检测工具名称，设置 `VP_SHIM_TOOL`，并启动 `vp.exe`。参见 [RFC: 用于 Shims 的 Trampoline EXE](./trampoline-exe-for-shims.md)。

**理由**：

- `.cmd` 包装器在 Ctrl+C 时会出现“Terminate batch job (Y/N)?” 提示
- `.exe` 文件可在所有 shell 中使用（cmd.exe、PowerShell、Git Bash），无需单独的包装器
- 单个 trampoline 二进制（约 100-150KB）按工具复制——无需 `.cmd` + shell 脚本配对
- 通过 `SetConsoleCtrlHandler` 可干净地处理 Ctrl+C

### 4. Unix 使用 execve，Windows 使用 spawn

**决策**：在 Unix 上使用 `execve`（进程替换），在 Windows 上使用 `spawn`。

**理由**：

- `execve` 在 Unix 上会保留 PID、信号和进程层级关系
- Windows 不支持 `execve` 风格的进程替换
- 在 Windows 上使用 `spawn` 并正确传递退出码是标准做法

### 5. 将已安装的工具与可丢弃的缓存分开

托管的运行时和包管理器位于 `<DATA>` 下，因此清空 `<CACHE>` 后仍可使用已安装的工具。请参阅[目录布局](./directory-layout.md#category-mapping)。

### 6. 基于 mtime 的缓存失效

**决策**：当版本文件的 mtime 变化时，使解析缓存失效。

**理由**：

- 快速的 O(1) 校验（stat 调用）
- 无需在每次调用时重新解析文件
- 内容变更会触发 mtime 更新
- 简单且可靠。

## 错误处理

### 未找到版本文件（默认回退）

当未找到版本文件时，vite-plus 会使用配置的默认版本：

```bash
$ node -v
v20.18.0  # 使用用户配置的默认版本（通过 'vp env default 20.18.0' 设置）

# 如果未配置默认版本，则使用最新 LTS
$ node -v
v22.13.0  # 回退到最新 LTS
```

解析顺序如下。第 2–5 项会从当前目录逐级向上检查到文件系统根目录，并使用第一个包含任一声明的目录；只有都未找到时才会使用第 6–7 项：

0. `VP_NODE_VERSION` 环境变量（会话覆盖）
1. `.session-node-version` 文件（会话覆盖）
2. `.node-version`
3. `package.json#devEngines.runtime`
4. `package.json#engines.node`
5. `.nvmrc`
6. **用户默认值**：通过 `vp env default <version>` 配置（存储在 `<CONFIG>/config.json` 中）
7. **系统默认值**：最新 LTS 版本

### 安装失败

```bash
$ node -v
vp: 安装 Node 20.18.0 失败：网络错误：连接被拒绝
vp: 请检查你的网络连接，然后重试
vp: 或设置 VP_BYPASS=1 以使用系统 Node
```

### 未找到工具

```bash
$ npx vitest
vp: 在 Node 14.0.0 安装中未找到工具 'npx'
vp: npx 在 Node 5.2.0+ 中可用
```

### PATH 配置错误

运行 `vp env doctor`，检查 shell 能找到哪些二进制文件。在托管模式下，shim 目录应位于系统工具之前。在系统优先模式下，后备目录应位于系统工具之后。

## 用户体验

### 通过安装脚本进行首次设置

[安装程序](./directory-layout.md#installers)负责设置全局启动器。[shell 配置](../crates/vp_global_cli/src/commands/env/setup.rs)将环境脚本写入 `<CONFIG>`，并根据所选模式放置 shim。即使 `<BIN>` 位于 `<DATA>` 之外，脚本也会使用解析出的路径。

### 手动设置

运行 `vp env setup` 并按照为你的 shell 提供的说明操作。更改配置后，运行 `vp env setup --refresh` 重新生成脚本和 shim。重启终端和 IDE，然后运行 `vp env doctor` 验证结果。

### Doctor 输出

**带会话覆盖的 Doctor 输出：**

```bash
$ vp env doctor
...

Configuration
  ✓ Node.js           managed mode
  ✓ IDE integration   env sourced in ~/.zshenv
  ⚠ Session override  VP_NODE_VERSION=20.18.0
                      Overrides all file-based resolution.
                      Run 'vp env use --unset' to remove.
  ⚠ Session override (file)  .session-node-version=20.18.0
                      Written by 'vp env use'. Run 'vp env use --unset' to remove.

...

⚠ Some warnings found.
```

警告描述仍可正常工作的设置，因此退出码仍为 0。错误优先级更高：同时出现警告和错误时，摘要为 `✗ Some issues found.`，退出码为 1。

**系统优先模式下的 Doctor 输出：**

```bash
$ vp env doctor
...

Configuration
  ✓ Node.js           system-first mode
    System Node.js    /usr/local/bin/node
  ✓ IDE integration   env sourced in ~/.zshenv

...

版本解析
    目录         /Users/user/projects/my-app
    来源            系统 PATH
    版本           v22.22.0
  ✓ Node 二进制文件       /usr/local/bin/node

...
```

**系统优先模式下的 Doctor 输出（无系统 Node）：**

```bash
$ vp env doctor
...

Configuration
  ✓ Node.js           system-first mode
  ⚠ System Node.js    not found (will fall back to managed)

...
```

如果 shell 找不到 `vp` 或托管的 shim，请检查配置文件是否加载了为该 shell 生成的脚本。请参阅[排查 PATH 问题](#troubleshooting-path-issues)。

## Shell 配置参考

本节记录用于 PATH 设置和故障排查的 shell 配置文件行为。

### Zsh 配置文件

| 文件         | 加载时机                                                             | 使用场景                     |
| ----------- | ------------------------------------------------------------------------ | ---------------------------------- |
| `.zshenv`    | **始终** - 每个 zsh 实例（登录、交互式、脚本、子 shell）            | PATH 和环境变量              |
| `.zprofile`  | 仅登录 shell                                                        | 登录时初始化                 |
| `.zshrc`     | 仅交互式 shell                                                      | 别名、函数、提示符           |
| `.zlogin`    | 登录 shell，且在 `.zshrc` 之后                                      | 完整初始化后的命令           |

**加载顺序（登录交互式 shell）：**

```
1. /etc/zshenv     → 系统环境
2. ~/.zshenv       → 用户环境（始终加载）
3. /etc/zprofile   → 系统登录设置
4. ~/.zprofile     → 用户登录设置
5. /etc/zshrc      → 系统交互式设置
6. ~/.zshrc        → 用户交互式设置
7. /etc/zlogin     → 系统登录收尾
8. ~/.zlogin       → 用户登录收尾
```

**关键点：** `.zshenv` 是进行 PATH 配置的**最可靠**位置，因为：

- 对所有 zsh 实例都会加载，包括 IDE 启动的进程
- 即使是非交互式脚本和子 shell 也会加载

### Bash 配置文件

| 文件            | 加载时机                     | 使用场景                                        |
| --------------- | ---------------------------- | ----------------------------------------------- |
| `.bash_profile` | 仅登录 shell                | macOS Terminal、SSH 会话                        |
| `.bash_login`   | 仅登录 shell（回退）         | 当 `.bash_profile` 不存在时使用                  |
| `.profile`      | 仅登录 shell（回退）         | 如果前者都不存在则使用；`sh` 也会读取           |
| `.bashrc`       | 交互式非登录 shell          | Linux 终端模拟器、子 shell                      |

**加载顺序（登录 shell）：**

```
1. /etc/profile           → 系统配置文件
2. 首先找到的以下之一：     → 用户配置文件（只加载其中一个）
   - ~/.bash_profile
   - ~/.bash_login
   - ~/.profile
3. ~/.bashrc              → 仅当上面显式 source 时才会加载
```

**关键行为：**

- Bash 只读取找到的**第一个**配置文件（`.bash_profile` > `.bash_login` > `.profile`）
- 登录 shell 中**不会自动**加载 `.bashrc` - 必须由配置文件手动 source
- 标准模式：`.bash_profile` 应包含 `source ~/.bashrc`

### Fish 配置文件

Fish shell 的配置模型比 bash/zsh 更简单。

| 文件                              | 加载时机                                                    | 使用场景                         |
| --------------------------------- | -------------------------------------------------------------- | -------------------------------- |
| `~/.config/fish/config.fish`      | **始终** - 每个 fish 实例（登录、交互式、脚本）           | 包括 PATH 在内的所有配置         |
| `~/.config/fish/conf.d/*.fish`    | **始终** - 在 config.fish 之前                              | 模块化配置片段                   |
| `~/.config/fish/functions/*.fish` | 按需加载，在函数被调用时                                     | 自动加载的函数定义              |

**关键点：**

- Fish 对配置没有登录 shell 与非登录 shell 的区分
- `config.fish` 总是会加载，类似于 zsh 的 `.zshenv`
- 这使得 Fish 在 IDE 集成方面比 bash 更可靠
- 全局变量（`set -U`）可在会话间持久化，无需配置文件

Fish 使用 `source` 加载生成的 `<CONFIG>/env.fish` 脚本。

### 配置文件可能不会加载的情况

| 场景                     | Zsh 行为        | Bash 行为                         | Fish 行为            |
| ------------------------ | --------------- | ----------------------------------- | -------------------- |
| 非交互式脚本            | 仅 `.zshenv`    | **什么都不加载**（除非设置 `BASH_ENV`） | 加载 `config.fish`   |
| IDE 启动的进程          | 仅 `.zshenv`    | **什么都不加载**（关键缺口）      | 加载 `config.fish`   |
| SSH 会话                | 所有登录文件    | 仅 `.bash_profile`               | 加载 `config.fish`   |
| 子 shell                | 仅 `.zshenv`    | `.bashrc`（交互式）或什么都不加载 | 加载 `config.fish`   |
| macOS Terminal.app      | 所有登录文件    | `.bash_profile` → `.bashrc`      | 加载 `config.fish`   |
| Linux 终端模拟器        | `.zshrc`        | 仅 `.bashrc`                      | 加载 `config.fish`   |

### IDE 集成挑战

GUI 启动的 IDE（VS Code、Cursor、JetBrains）在 PATH 继承方面有特殊问题：

**macOS：**

- GUI 应用继承自 `launchd` 的环境，而不是 shell rc 文件
- IDE 终端可能会启动登录或非登录 shell（取决于 IDE 设置）
- 解决方案：zsh 使用 `.zshenv`；bash 需要同时配置 `.bash_profile` 和 `.bashrc`

**Linux：**

- GUI 应用继承自显示管理器会话
- `~/.profile` 往往会被显示管理器（GDM、SDDM 等）source
- 非登录终端只读取 `.bashrc`

**Windows：**

- PATH 是系统/用户环境变量
- 没有 shell rc 文件的复杂性

### 安装脚本的 Shell 配置

生成的脚本会配置两个 shim 目录以及用于 `vp env use` 的 shell 包装器。各 shell 的具体说明见[设置](../docs/guide/env.md#setup)。

<a id="troubleshooting-path-issues"></a>

### PATH 问题排查

**症状：安装后找不到 `vp`**

1. 检查你正在使用哪个 shell：

   ```bash
   echo $SHELL
   ```

2. 验证是否已添加 PATH 条目：

   ```bash
   # 对于 zsh
   grep "vite-plus" ~/.zshenv ~/.zshrc

   # 对于 bash
   grep "vite-plus" ~/.bash_profile ~/.bashrc ~/.profile

   # 对于 fish
   grep "vite-plus" ~/.config/fish/config.fish
   ```

3. 如果缺少该条目，请使用安装时打印的 shell 配置说明。对于 zsh 或 bash，配置文件应加载 `<CONFIG>/env`，对于 fish 则应加载 `<CONFIG>/env.fish`。

4. source 该文件或重启终端：
   ```bash
   source ~/.zshrc  # 或 ~/.bashrc
   # 对于 fish：source ~/.config/fish/config.fish
   ```

**症状：IDE 终端看不到 `vp` 或 `node`**

1. 对于 VS Code，检查终端配置文件设置（建议使用登录 shell）
2. 确保 `~/.zshenv` 包含 PATH 条目（对 zsh 最可靠）
3. 对于 bash 用户：可能需要配置 IDE 使用登录 shell（`bash -l`）
4. Fish 用户：`config.fish` 总会加载，因此 PATH 在 IDE 中应当有效
5. 运行 `vp env doctor` 诊断 PATH 配置

**症状：Shell 脚本找不到 `node`**

对于 bash 脚本，非交互式执行不会加载 rc 文件。可选方案：

- 使用 `#!/usr/bin/env bash` 并设置 `BASH_ENV`
- 显式 source rc 文件：`source ~/.bashrc`
- 在托管模式下，使用 `<BIN>/node` shim 的绝对路径

注意：Fish 脚本（`#!/usr/bin/env fish`）总是会加载 `config.fish`，因此不适用此问题。

### 默认版本命令

```bash
# Show current default version
$ vp env default
Default Node.js version: 20.18.0
  Set via: <CONFIG>/config.json

# Set a specific version as default
$ vp env default 22.13.0
✓ Default Node.js version set to 22.13.0

# Set to latest LTS
$ vp env default lts
✓ Default Node.js version set to lts (currently 22.13.0)

# When no default is configured
$ vp env default
No default version configured. Using latest LTS (22.13.0).
  Run 'vp env default <version>' to set a default.
```

### Node.js 模式命令

Node.js 模式控制所有 vp 命令和 shims 如何解析 Node.js：

| 模式                | 描述                                                                              |
| ------------------- | --------------------------------------------------------------------------------- |
| `managed`（默认）   | 所有 vp 命令和 shims 使用 vite-plus 管理的 Node.js                                |
| `system_first`      | 所有 vp 命令和 shims 优先使用系统 Node.js，若未找到则回退到 managed                |

```bash
# 启用 managed 模式（始终使用 vite-plus 的 Node.js）
$ vp env on
✓ Node.js 管理已设为 managed。

所有 vp 命令和 shims 现在都会始终使用 Vite+ 管理的 Node.js。
如需优先使用系统 Node.js，请运行 'vp env off'。

# 启用 system-first 模式（优先使用系统 Node.js）
$ vp env off
✓ Node.js 管理已设为 system-first。

所有 vp 命令和 shims 现在都会优先使用系统 Node.js，若未找到则回退到 managed。
如需始终使用 Vite+ 管理的 Node.js，请运行 'vp env on'。

# 如果已经处于请求的模式
$ vp env on
Node.js 管理已是 managed。
所有 vp 命令和 shims 将始终使用 Vite+ 管理的 Node.js。
```

**system-first 模式（`vp env off`）的使用场景**：

- NixOS / GNU Guix：下载的二进制通常是动态链接的，可能无法运行
- 无法联网下载 Node.js 的隔离环境
- 已经安装好 Node.js 的容器镜像
- 使用其他工具管理 Node.js 的用户（mise、nvm、fnm 等）
- 通过对比系统 Node.js 与 managed Node.js 来调试版本相关问题

### Which 命令

显示将要执行的工具二进制路径。第一行始终是裸路径（便于管道处理和复制粘贴）。

**核心工具** - 显示解析后的 Node.js 二进制路径，以及版本和解析来源：

```bash
$ vp env which node
<DATA>/js_runtime/node/20.18.0/bin/node
  Version:    20.18.0
  Source:     /Users/user/projects/my-app/.node-version

$ vp env which npm
<DATA>/js_runtime/node/20.18.0/bin/npm
  Version:    20.18.0
  Source:     /Users/user/projects/my-app/.node-version
```

使用会话覆盖时：

```bash
$ vp env which node
<DATA>/js_runtime/node/18.20.0/bin/node
  Version:    18.20.0
  Source:     VP_NODE_VERSION (session)
```

**全局包** - 显示二进制路径以及包元数据：

```bash
$ vp env which tsc
<DATA>/packages/typescript/<install-id>/lib/node_modules/typescript/bin/tsc
  Package:    typescript@5.7.0
  Binaries:   tsc, tsserver
  Node:       20.18.0
  Installed:  2024-01-15

$ vp env which eslint
<DATA>/packages/eslint/<install-id>/lib/node_modules/eslint/bin/eslint.js
  Package:    eslint@9.0.0
  Binaries:   eslint
  Node:       22.13.0
  Installed:  2024-02-20
```

| 工具类型         | 解析方式                          | 输出                                                         |
| ---------------- | ----------------------------------- | -------------------------------------------------------------- |
| 核心工具         | 来自项目配置的 Node.js 版本        | 二进制路径 + 版本 + 来源                                    |
| 包管理器         | 匹配 `packageManager` 字段         | 二进制路径 + 包版本 + 来源                                  |
| 全局包           | 包元数据查询                      | 二进制路径 + 包版本 + Node.js 版本 + 安装日期               |

**错误情况：**

```bash
# 未知工具（既不是核心工具，也不属于任何全局包）
$ vp env which unknown-tool
error: tool 'unknown-tool' not found
Not a core tool (node, npm, npx) or installed global package.
Run 'vp list -g' to see installed packages.

# Node.js 版本未安装
$ vp env which node
error: node not found
Node.js 20.18.0 is not installed.
Run 'vp env install 20.18.0' to install it.

# 全局包二进制缺失
$ vp env which tsc
error: binary 'tsc' not found
Package typescript may need to be reinstalled.
Run 'vp install -g typescript' to reinstall.
```

## Pin 命令

`vp env pin` 命令提供按目录固定 Node.js 版本的功能。写入目标遵循来自 [RFC: devEngines 支持](./dev-engines.md) 的兼容性优先规则：如果已存在 `.node-version`，就继续更新它；如果当前目录中的 `.nvmrc` 是生效的 Node.js 来源，也会更新该文件；否则会将固定版本写入 `package.json#devEngines.runtime`（缺少时会创建 `node` 条目并设置 `onFail: "download"`）；只有当目录没有 `package.json` 时，才会创建 `.node-version`。显式的 `--target node-version`、`--target nvmrc` 或 `--target dev-engines` 标志会覆盖默认选择。

### 行为

**固定一个版本：**

```bash
$ vp env pin 20.18.0
✓ 已将 Node.js 版本固定为 20.18.0
  在 /Users/user/projects/my-app 中创建了 .node-version
✓ Node.js 20.18.0 已安装
  Updated .node-version in /Users/user/projects/my-app
```

**使用别名固定：**

别名（`lts`、`latest`）会在固定时解析为确切版本，以保证可复现性：

```bash
$ vp env pin lts
✓ 已将 Node.js 版本固定为 22.13.0（由 lts 解析）
  在 /Users/user/projects/my-app 中创建了 .node-version
✓ Node.js 22.13.0 已安装
```

**显示当前固定版本：**

```bash
$ vp env pin
Pinned version: 20.18.0
  Source: /Users/user/projects/my-app/.node-version

# Pinned via devEngines.runtime in the current directory's package.json
$ vp env pin
Pinned version: 24.1.0
  Source: /Users/user/projects/my-app/package.json (devEngines.runtime)

# If no pin in current directory but found in a parent (.node-version or
# devEngines.runtime, checked in resolution order per directory)
$ vp env pin
No version pinned in current directory.
  Inherited: 22.13.0 from /Users/user/projects/.node-version

$ vp env pin
No version pinned in current directory.
  Inherited: ^24.0.0 from /Users/user/projects/package.json (devEngines.runtime)

# If no pin anywhere
$ vp env pin
No version pinned.
  Using default: 20.18.0 (from <CONFIG>/config.json)
```

**移除固定：**

```bash
$ vp env pin --unpin
✓ 已从 /Users/user/projects/my-app 移除 .node-version

# 另一种语法
$ vp env unpin
✓ 已从 /Users/user/projects/my-app 移除 .node-version
```

`vp env unpin` 会从 `vp env pin` 原本会写入的同一来源中移除固定：如果存在 `.node-version` 就删除它；否则，如果当前目录中的 `.nvmrc` 是生效来源，就删除 `.nvmrc`；否则会从 `package.json#devEngines.runtime` 中移除 `node` 条目。

### 版本格式支持

| 输入      | 写入目标的内容       | 行为                                         |
| --------- | --------------------- | ---------------------------------------------- |
| `20.18.0` | `20.18.0`            | 精确版本（会对注册表进行验证）               |
| `20.18`   | 例如 `20.18.3`       | 在固定时解析为精确版本                       |
| `20`      | 例如 `20.19.0`       | 在固定时解析为精确版本                       |
| `lts`     | 例如 `22.13.0`       | 在固定时解析为精确版本                       |
| `latest`  | 例如 `24.0.0`        | 在固定时解析为精确版本                       |
| `^20.0.0` | 例如 `20.19.0`       | 在固定时解析为精确版本                       |

两种写入目标都会获得相同的、已解析出的精确版本；devEngines 规范只允许在 `devEngines.runtime.version` 中使用 semver 范围语法，而精确版本也满足该要求。参见 [RFC: devEngines 支持](./dev-engines.md)。

### 标志

| 标志                                   | 描述                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `--unpin`                              | 从其当前来源移除固定（`.node-version`、`.nvmrc` 或 `devEngines.runtime`）        |
| `--no-install`                         | 跳过预下载已固定的版本                                                            |
| `--force`                              | 无需确认即可覆盖现有固定                                                            |
| `--target <node-version\|nvmrc\|dev-engines>` | 显式选择写入目标（覆盖默认选择）                                           |

### 预下载行为

默认情况下，`vp env pin` 会在固定后立即下载 Node.js 版本。使用 `--no-install` 可跳过：

```bash
$ vp env pin 20.18.0 --no-install
✓ 已将 Node.js 版本固定为 20.18.0
  在 /Users/user/projects/my-app 中创建了 .node-version
  注意：该版本将在首次使用时下载。
```

### 覆盖确认

当 `.node-version` 文件已存在时：

```bash
$ vp env pin 22.13.0
.node-version 已存在，当前版本为 20.18.0
是否用 22.13.0 覆盖？（y/n）：y
✓ 已将 Node.js 版本固定为 22.13.0
```

使用 `--force` 可跳过确认：

```bash
$ vp env pin 22.13.0 --force
✓ 已将 Node.js 版本固定为 22.13.0
  Updated .node-version in /Users/user/projects/my-app
```

当目标已经固定为相同版本时，命令不会执行任何操作（无论是否带 `--force`）：

```bash
$ vp env pin 22.13.0
已固定到 22.13.0
```

### 错误处理

```bash
# 无效的版本格式
$ vp env pin invalid
错误：无效的 Node.js 版本：invalid
  请使用精确版本（20.18.0）、部分版本（20）或 semver 范围（^20.0.0）

# 版本不存在
$ vp env pin 99.0.0
错误：Node.js 版本 99.0.0 不存在
  运行 'vp env list-remote' 查看可用版本

# 别名解析期间发生网络错误
$ vp env pin lts
错误：解析 'lts' 失败：网络错误
  请检查网络连接后重试
```

## 全局包管理

vite-plus 提供跨 Node 版本的全局包管理，通过 `vp install -g`、`vp remove -g` 和 `vp update -g` 实现。与 `npm install -g` 不同，后者会安装到特定 Node 版本的目录中，而 vite-plus 会独立管理全局包，使其在 Node.js 版本切换后仍然保留。

注意：`npm install -g` 会透传给真实的 npm（与 Node 版本相关）。请使用 `vp install -g` 来管理 vite-plus 的全局包。

<a id="how-it-works"></a>

### 工作方式

全局包命令按[全局包指南](../docs/guide/package-management/global-packages.md)中列出的顺序解析 Node.js 和 npm。然后，[全局包安装器](../crates/vp_global_cli/src/commands/global/install.rs)会逐一检查请求的包。复用已有安装可以避免重新解析和解压依赖，以及再次运行生命周期脚本。

<a id="installation-flow"></a>

### 安装流程

1. 比较版本前先检查 npm 的全局设置。如果 `before`、`min-release-age` 或 `engine-strict` 生效，则始终运行 `npm install -g`。即使精确指定了版本，也可能无法通过这些检查。对于这些安装以及 npm 阻止了脚本执行的安装，均不设置 `registryInstall`。
2. 将 `typescript@5.7.3` 这样的精确版本直接与已安装版本比较。对于裸包名、标签或范围，先查询目标版本。更新的发行版也可能满足同一范围。
3. 只有在注册表、包、解析出的版本、Node.js 版本和脚本设置均匹配时，才复用当前生效的安装。检查已安装的 `package.json`、可选的平台包、二进制入口点、`<DATA>/bins/` 中的归属记录以及 `<BIN>` 中的 shim。
4. 复用时，即使只有标签或范围发生了变化，也要记录新的版本说明供 `vp update -g` 使用。保留安装 ID 和时间戳。
5. 否则，使用 `<DATA>/packages/typescript/<install-id>/` 等新前缀运行 `npm install -g`。通过包元数据启用新副本，更新 shim，然后清理旧副本。

查询使用与安装时相同的 npm，并查询 npm 别名所指向的目标。对于版本范围，npm 优先选择范围内兼容且未弃用的 `latest`，其次是兼容且未弃用的最高版本。显式标签会选中该标签所指向的发行版。如果查询失败、耗时超过五秒或没有明确的匹配结果，则将原始请求传给 `npm install`。查询在二进制文件锁之外执行。复用包前，Vite+ 会获取该锁并确认同一安装 ID 仍然生效。

即使离线缓存中缺少原生绑定，npm 也可能报告成功。对于平台后缀匹配的直接可选依赖，例如 Apple 芯片上的 `@oxlint/binding-darwin-arm64`，Vite+ 会检查已安装依赖的 `package.json`。缺少其他平台的包不会阻止复用。该检查并不涵盖所有文件或传递依赖。

本地路径和 tarball 始终执行安装，因为即使不提升版本号，其内容也可能改变。两个命令都接受 `--force`，用于跳过复用并重新解析传递依赖。现有的[二进制文件冲突规则](#binary-conflict-handling)仍然适用。

### 包配置文件

对于来自注册表的包，`registryInstall.ignoreScripts` 会记录安装时是否使用了 `--ignore-scripts`。`configHash` 涵盖包的注册表和 npm 脚本设置，不存储注册表 URL 或凭据。如果缺少 `registryInstall`，例如旧安装和来自其他来源的包，Vite+ 无法验证是否匹配，因此会重新安装该包。

`<DATA>/packages/typescript.json`:

```json
{
  "name": "typescript",
  "version": "5.7.0",
  "installId": "ca03050d-c093-458c-9627-944bb57a0011",
  "registryInstall": {
    "ignoreScripts": false,
    "configHash": "60487d452e1b0e4274f880515cc3541146ad175939545a9a6abb844228f54e33"
  },
  "platform": {
    "node": "20.18.0",
    "npm": "10.8.0"
  },
  "bins": ["tsc", "tsserver"],
  "jsBins": ["tsc", "tsserver"],
  "manager": "npm",
  "installedAt": "2024-01-15T10:30:00Z"
}
```

### 二进制执行

运行 `tsc` 时：

1. shim 读取 `<DATA>/packages/typescript.json`
2. 加载固定的平台（Node 20.18.0）
3. 使用该 Node 版本的 bin 目录构造 PATH
4. 设置 NODE_PATH 以包含共享包
5. 运行当前生效的 TypeScript 安装中的 `tsc` 入口点

### 使用指定 Node.js 版本安装

```bash
# Install a global package
vp install -g typescript

# Install with a specific Node.js version
vp install -g --node 22 typescript
vp install -g --node 20.18.0 typescript
vp install -g --node lts typescript

# Install multiple packages
vp install -g typescript eslint prettier
```

`--node` 标志允许你指定安装时使用的 Node.js 版本。未提供时，则按[工作原理](#how-it-works)中所列的顺序处理。

### 升级与卸载

```bash
# 升级会替换现有包
vp update -g typescript
vp install -g typescript@latest

# 更新所有全局包
vp update -g

# 卸载会移除包和 shims
vp remove -g typescript
```

`vp update -g` 根据安装时记录的版本说明（包元数据中的 `versionSpec`，缺省为 `latest`）解析各包，并精确安装解析出的版本。常规更新（未使用 `--latest` 且未显式指定版本说明）会在解析出的发行版未被弃用且其 `engines.node` 接受更新所用的 Node.js 版本时安装该发行版。否则，会在高于已安装版本且不高于解析出版本的范围内，选择符合条件的最新发行版。如果没有符合条件的候选版本，就保留已安装版本，并打印警告说明原因。由于常规更新遵循记录的标签或范围，发布者将标签移回旧版本时，它会安装对应的旧版本。`--latest` 和 `typescript@6` 这样的显式版本说明会安装请求解析到的发行版，如果该发行版已弃用或其 `engines.node` 排除了所用的 Node.js 版本，则会发出警告。

如果包来自目录、tarball、Git 或 URL，其元数据会以 `sourceSpec` 记录来源。`vp update -g` 和 `vp outdated -g` 会跳过这类包，因为注册表中同名的包可能与它无关。显式指定来源（例如 `vp update -g ./my-tool`）会重新安装该包。旧版 Vite+ 写入的元数据没有 `sourceSpec`：此时，从 `node_modules` 指向安装目录外部文件夹的链接仍可表明该包是从文件夹安装的，但通过 tarball、Git 或 URL 安装的包看起来与从注册表安装的包相同，会从注册表更新。

<a id="binary-conflict-handling"></a>

### 二进制冲突处理

当两个包提供相同的二进制名称时（例如 `eslint` 和 `eslint-v9` 都提供 `eslint` 二进制），vite-plus 采用 **Volta 风格的硬失败** 方式：

#### 冲突检测

每个二进制都有一个按二进制划分的配置文件，用于跟踪哪个包拥有它：

```
<DATA>/
  packages/
    typescript.json      # Package metadata
    eslint.json
  bins/                  # Per-binary config files
    tsc.json             # { "package": "typescript", ... }
    tsserver.json
    eslint.json          # { "package": "eslint", ... }
```

**二进制文件配置格式**（`<DATA>/bins/tsc.json`）：

```json
{
  "name": "tsc",
  "package": "typescript",
  "version": "5.7.0",
  "nodeVersion": "20.18.0"
}
```

#### 默认行为：硬失败

当安装一个提供已被其他包拥有的二进制的包时，安装会**失败并给出清晰的错误**：

```bash
$ vp install -g eslint-v9
正在全局安装 eslint-v9...

error: 可执行文件 'eslint' 已被 eslint 安装

请先移除 eslint，再安装 eslint-v9，或使用 --force 自动替换
```

这种方式：

- 防止二进制被静默遮蔽
- 让冲突显式且可见
- 需要用户有意采取操作来解决

#### 强制模式：自动卸载

`--force` 标志会在安装新包之前自动卸载冲突包：

```bash
$ vp install -g --force eslint-v9
正在全局安装 eslint-v9...
正在卸载 eslint（与 eslint-v9 冲突）...
已卸载 eslint
已安装 eslint-v9 v9.0.0
二进制：eslint
```

**重要**：`--force` 会完全移除冲突包（不仅仅是二进制）。这确保了没有孤立文件的干净状态。

#### 两阶段卸载

卸载使用一种更稳健的两阶段方案（受 Volta 启发）：

1. **阶段 1**：尝试使用 `PackageMetadata` 获取二进制名称
2. **阶段 2**：如果元数据缺失，则扫描 `bins/` 目录中的孤立二进制配置

即使包元数据损坏或被手动删除，也能恢复。

```bash
# 正常卸载
$ vp remove -g typescript
正在卸载 typescript...
已卸载 typescript

# 恢复模式（如果 typescript.json 缺失）
$ vp remove -g typescript
正在卸载 typescript...
注意：未找到包元数据，正在扫描孤立二进制...
已卸载 typescript
```

#### 确定性的二进制解析

二进制执行使用按二进制划分的配置进行确定性查找：

1. 检查 `<DATA>/bins/{binary}.json` 以确定所属包
2. 加载包元数据以获取 Node.js 版本和二进制路径
3. 如果未找到，则说明该二进制未安装（不进行回退扫描）

这消除了文件系统迭代顺序带来的非确定性行为。

### npm 全局安装指引

当 npm shim 检测到 `npm install -g <packages>` 时，它会正常运行真实的 npm，但使用 `spawn+wait`（而不是 `exec`），以便在安装后执行检查。npm 成功完成后，它会检查已安装的二进制是否可从 `$PATH` 访问，并在不可访问时打印提示。

#### 为什么需要这样

例如，`npm install -g codex` 可能将可执行文件放入 `<DATA>/js_runtime/node/20.18.0/bin/`，而 shell 只能看到 shim 目录。npm 成功退出后，shim 会对照原始 `PATH` 检查 npm 全局前缀。如果无法找到该可执行文件，shim 可以询问是否将其链接到 `<BIN>`。

**与 `vp install -g` 的 shim 冲突**：如果二进制文件已存在于 `<BIN>/` 中，且有 BinConfig 文件（`<DATA>/bins/{name}.json`），则它由 `vp install -g` 管理。shim 会向用户发出警告，不会静默跳过：

```
'codex' 已由 `vp install -g` 管理。请先运行 `vp uninstall -g` 再进行替换。
```

**交互模式**（stdin 是 TTY）：

```
'codex' is not available on your PATH.
Create a link in <BIN>/ to make it available? [Y/n]
```

如果用户确认（Y 或回车）：

- 创建符号链接：`<BIN>/codex` → `<DATA>/js_runtime/node/20.18.0/bin/codex`
- 打印：`Linked 'codex' to <BIN>/codex`

**非交互模式**（管道/CI）：

- 直接创建符号链接（无需提示）
- 打印：`Linked 'codex' to <BIN>/codex`
- 打印相同的提示

#### 调用流程：普通 `npm install react` — 不受影响

```
用户运行：npm install react
         │
         ▼
┌───────────────────────────────────────────────────┐
│  dispatch("npm", ["install", "react"])              │
│                                                     │
│  ... 版本解析、PATH 设置 ...                        │
│                                                     │
│  parse_npm_global_install(args)                      │
│    → 没有 "-g" 或 "--global" 标志                   │
│    → 返回 None                                      │
│                                                     │
│  （继续执行普通的 exec_tool）                       │
│    → exec_tool(npm_path, args)                      │
│       └─ 用真实的 npm 替换进程（Unix exec）         │
└───────────────────────────────────────────────────┘
```

#### `npm uninstall -g` 链接清理

检测到 `npm uninstall -g` 时，shim 使用 `spawn_tool()`（与安装时相同），以便在 npm 结束后保留控制权。在运行 npm 之前，它会从包的 `package.json`（将由 npm 删除）中收集二进制文件名。卸载成功后，它会从 `<BIN>/` 删除相应的符号链接。

**通过 BinConfig 跟踪链接**：当 `npm install -g` 在 `<BIN>/` 中创建链接时，会将带有 `source: "npm"` 的 `BinConfig` 写入 `<DATA>/bins/{name}.json`。由此可将 npm 创建的链接与 `vp install -g` 管理的 shim（`source: "vp"`）及用户自己的二进制文件（没有 BinConfig）区分开来。

**安全的卸载清理**：`npm uninstall -g` 只会移除那些具有 `source: "npm"` 的 BinConfig，并且其 `package` 字段与正在卸载的包匹配的链接。这样可以防止删除后来被另一个提供相同 bin 名称的包覆盖的链接。用户拥有的二进制和 `vp install -g` 管理的 shims 永远不会被触碰。

**`--prefix` 支持**：当 `npm install -g` 或 `npm uninstall -g` 传入 `--prefix <dir>` 时，shim 会使用该前缀进行 package.json 查找和 bin 目录解析，而不是运行 `npm config get prefix`。同时支持绝对路径和相对路径——相对路径（例如 `./custom`、`../foo`）会相对于当前工作目录解析。

**Windows 本地路径支持**：`resolve_package_name()` 会将带驱动器字母的路径（`C:\...`）视为本地路径。

#### 设计决策：spawn vs exec

在 Unix 上，`exec_tool()` 使用 `exec()`，它会替换当前进程——之后不会再执行任何代码。对于 `npm install -g` 和 `npm uninstall -g`，我们特意使用 `spawn_tool()`（spawn + wait）来在 npm 完成后保留控制权，从而实现安装后提示和卸载后的链接清理。其他所有 npm 命令仍然使用 `exec_tool()`，以获得零额外开销。

## Exec Command

`vp env exec` 命令使用特定的 Node.js 版本执行一个命令。它有两种模式：

1. **显式版本模式**：当提供 `--node` 时，使用指定版本运行
2. **Shim 模式**：当未提供 `--node` 且命令是 shim 工具（node/npm/npx 或全局包）时，使用与 Unix 符号链接相同的版本解析方式

这适用于：

- 在不同的 Node 版本下测试代码
- 无需更改项目配置即可运行一次性命令
- 需要显式版本控制的 CI/CD 脚本
- 旧版 Windows `.cmd` 包装器（已弃用，改用 trampoline `.exe` shims）

### 使用方法

```bash
# Shim 模式：版本自动解析（与 Unix 符号链接相同）
vp env exec node --version        # 核心工具 - 从 .node-version/package.json 解析
vp env exec npm install           # 核心工具
vp env exec npx vitest            # 核心工具
vp env exec tsc --version         # 全局包 - 使用安装时的 Node.js

# 显式版本模式：使用特定 Node 版本运行
vp env exec --node 20.18.0 node app.js

# 使用特定 Node 和 npm 版本运行
vp env exec --node 22.13.0 --npm 10.8.0 npm install

# 版本可以是 semver 范围（运行时解析）
vp env exec --node "^20.0.0" node -v

# 运行 npm 脚本
vp env exec --node 18.20.0 npm test

# 向命令传递参数
vp env exec --node 20 -- node --inspect app.js

# 错误：非 shim 命令且未提供 --node
vp env exec python --version      # 失败：非 shim 工具需要 --node
```

### 标志

| 标志               | 描述                                                                       |
| ------------------ | ----------------------------------------------------------------------------- |
| `--node <version>` | 要使用的 Node.js 版本（对 shim 工具可选，对其他命令必需）                   |
| `--npm <version>`  | 要使用的 npm 版本（尚未实现，使用内置 npm）                                 |

### Shim 模式行为

当未提供 `--node` 且第一个命令是 shim 工具时：

- **核心工具（node、npm、npx）**：版本从 `.node-version`、`package.json#engines.node` 或默认值中解析
- **匹配的包管理器工具（npm/npx、pnpm/pnpx、yarn/yarnpkg、bun/bunx）**：如果 `packageManager` 明确声明了同一工具家族，shim 会下载/运行该包管理器版本，同时将项目解析出的 Node.js 运行时保留在 PATH 上。不匹配的工具不会被翻译。
- **全局包（tsc、eslint 等）**：使用 `vp install -g` 时所使用的 Node.js 版本

两者都使用与 Unix 符号链接完全相同的代码路径（`shim::dispatch()`），确保在不同平台上行为一致。在 Windows 上，trampoline `.exe` shims 会设置 `VP_SHIM_TOOL` 以进入 shim 分发模式。

`VP_PATH_INJECTED_TOOLS` is preserved through shim dispatch. Marked tools use PATH passthrough only when a real executable remains available, excluding Vite+ symlinks and trampolines from any installation. If a child replaces PATH and removes that executable, normal tool resolution resumes. Bundled npm and npx can be recovered beside the selected Node executable, following Node symlinks to their installation.

A direct `vp env exec` starts a fresh tool selection, honoring the target directory and environment overrides. Shim wrappers instead inherit the parent's selections. Choosing a system-first package manager preserves an already selected Node runtime and the existing PATH order.

### 显式版本模式行为

当提供 `--node` 时：

1. **Version Resolution**: Specified versions are resolved to exact versions
2. **Auto-Install**: If the version isn't installed, it's downloaded automatically
3. **PATH Construction**: Constructs PATH with specified version's bin directory
   - 在系统优先模式下，系统 npm 仍优先于该版本内置的 npm，即使项目选择了其他包管理器也是如此。此时，PATH 中最前面是只包含指定 `node` 的目录，最后是该版本的 bin 目录。
   - `--npm` 和 `--package-manager npm@<version>` 优先于系统优先模式下的 npm。
4. **Tool Tracking**: Records the supplied tools in `VP_PATH_INJECTED_TOOLS`, together with the new PATH

### 示例

```bash
# Shim 模式：与 Unix 符号链接相同行为
vp env exec node -v               # 使用项目配置中的版本
vp env exec npm install           # 使用相同版本
vp env exec tsc --version         # 全局包

# 在 CI 中测试多个 Node 版本
for version in 18 20 22; do
  vp env exec --node $version npm test
done

# 使用精确版本运行
vp env exec --node 20.18.0 node -e "console.log(process.version)"
# 输出: v20.18.0

# 使用特定 Node 版本进行调试
vp env exec --node 22 -- node --inspect-brk app.js
```

### 在脚本中使用

```bash
#!/bin/bash
# test-matrix.sh

VERSIONS="18.20.0 20.18.0 22.13.0"

for v in $VERSIONS; do
  echo "使用 Node $v 测试..."
  vp env exec --node "$v" npm test || exit 1
done

echo "所有测试都通过了！"
```

## 列表命令（本地）

`vp env list`（别名 `ls`）命令列出托管的 Node.js 和包管理器版本。即使同一版本来自多个注册表，也只会列出一次。更改注册表后，列出的版本可能无法离线使用。

这份清单包含完整的 `.cache-v1` 安装和[已确认的 `.verified-v1` 安装](./package-manager-detection.md#when-vite-verifies-a-pin)。它不包含仅用于初始化的 pnpm 副本。下例假设项目选择了单独安装的 `pnpm@10.18.0`。

### 使用方法

```bash
$ vp env list node
Node.js
  * v18.20.0
  * v20.18.0 default
  * v22.13.0 current
```

- 当前版本所在行以蓝色高亮显示
- `current` 和 `default` 标记以变暗文本显示

### 标志

| 标志     | 描述    |
| -------- | -------------- |
| `--json` | 以 JSON 输出 |

### JSON 输出

```bash
$ vp env list --json
{
  "node": [
    {"version": "18.20.0", "current": false, "default": false},
    {"version": "20.18.0", "current": false, "default": true},
    {"version": "22.13.0", "current": true, "default": false}
  ],
  "package_managers": {
    "bun": [],
    "npm": [],
    "pnpm": [{"version": "10.18.0", "current": true, "default": false}],
    "yarn": []
  }
}
```

### 空状态

```bash
$ vp env list node
Node.js
  No versions installed.
```

## List-Remote 命令

`vp env list-remote`（别名 `ls-remote`）命令列出来自所选注册表的 Node.js 和包管理器发行版。`installed` 标志使用与 `vp env list` 相同的清单。

### 使用方法

```bash
# List recent versions (default: last 10 major versions, ascending order)
$ vp env list-remote

# List only Node.js releases
$ vp env list-remote node

# List only LTS versions
$ vp env list-remote --lts

# Filter by major version
$ vp env list-remote 20

# Show all versions
$ vp env list-remote --all

# Sort newest first
$ vp env list-remote --sort desc
```

### 标志

| 标志                 | 描述                         |
| -------------------- | ----------------------------------- |
| `--lts`              | 仅显示 LTS 版本              |
| `--all`              | 显示所有版本（不只是最近的） |
| `--json`             | 以 JSON 输出                 |
| `--sort <asc\|desc>` | 排序顺序（默认：asc）        |

### JSON 输出

```bash
$ vp env list-remote pnpm 10.18.0 --json
{
  "package_managers": {
    "pnpm": [
      {"version": "10.18.0", "latest": false, "installed": true, "current": true, "default": false}
    ]
  }
}
```

<a id="clean-command"></a>

## 清理命令

`vp env clean` 命令会回收由受管理的运行时和包管理器下载内容所占用的空间。

### 行为

- Preserves the Node.js version currently resolved for the working directory.
- Preserves the configured global default Node.js version, when one is set.
- 删除其他托管的 Node.js 版本和废弃的下载。
- 保留每个包管理器配置的默认版本，以及 `vp` 和它的 shim 选中的版本。这些版本可能不同。如果 Vite+ 无法解析这些版本，就跳过该包管理器。
- 删除所有注册表和固定完整性值对应的未使用包管理器版本副本。每个删除的版本只计数一次。

### 示例

```bash
$ vp env clean
✓ Removed 2 Node.js runtimes
✓ Removed 4 package manager installs
```

## Current 命令（JSON）

`vp env current --json` 报告选定的工具及其可执行文件路径。此示例中，项目指定了一个不带完整性哈希的 npm 版本。`r-<key>` 目录标识提供 npm 的注册表。

如果项目指定了完整性哈希，新安装会改用 `p-<key>`。该键同时包含哈希和注册表选择信息。Vite+ 在[为托管的包管理器选择注册表](./package-manager-detection.md#registry-selection)时会忽略项目和工作区的 `.npmrc` 文件。

```json
{
  "node": {
    "version": "20.18.0",
    "source": ".node-version",
    "source_path": "/Users/user/projects/my-app/.node-version",
    "project_root": "/Users/user/projects/my-app",
    "bin_path": "<DATA>/js_runtime/node/20.18.0/bin/node",
    "installed": true,
    "mode": "managed"
  },
  "package_manager": {
    "name": "npm",
    "version": "11.14.0",
    "source": "packageManager",
    "source_path": "/Users/user/projects/my-app/package.json",
    "project_root": "/Users/user/projects/my-app",
    "bin_paths": {
      "npm": "<DATA>/package_manager/npm/.cache-v1/11.14.0/r-<key>/npm/bin/npm",
      "npx": "<DATA>/package_manager/npm/.cache-v1/11.14.0/r-<key>/npm/bin/npx"
    },
    "installed": true,
    "mode": "managed"
  }
}
```

## 环境变量

| Variable                 | Description                                                                                     | Default |
| ------------------------ | ----------------------------------------------------------------------------------------------- | ------- |
| `VP_HOME` | 用于选择单根目录布局的绝对路径 | 未设置 |
| `VP_NODE_VERSION`        | Session override for Node.js version (set by `vp env use`)                                      | unset   |
| `VP_LOG`                 | Log level: debug, info, warn, error                                                             | `warn`  |
| `VP_DEBUG_SHIM`          | Enable extra shim diagnostics                                                                   | unset   |
| `VP_BYPASS`              | PATH-style list of bin dirs to skip when finding system tools; set `=1` to bypass shim entirely | unset   |
| `VP_PATH_INJECTED_TOOLS` | **Internal**: Records tools with real binary directories injected into PATH                     | unset   |
| `VP_ENV_USE_EVAL_ENABLE` | **Internal**: Set by shell wrappers to signal that `vp env use` output will be eval'd           | unset   |

## Unix 特定注意事项

`<BIN>/node` 处托管的 Node.js shim 是一个指向 CLI 的符号链接。Unix 会将调用名称保留在 `argv[0]` 中，因此同一个二进制文件就能分派对 `node` 或 `npm` 的调用。[Unix 设置代码](../crates/vp_global_cli/src/commands/env/setup/unix.rs)使用解析出的安装路径。

## Windows 特定注意事项

Windows 使用[跳板可执行文件](./trampoline-exe-for-shims.md)。例如，`<BIN>/npm.exe` 从文件名识别工具，设置 `VP_SHIM_TOOL=npm` 并启动 `vp.exe`。即使 `<BIN>` 与 `<DATA>` 相互独立，跳板程序也能借助配套文件定位当前生效的 CLI。

## 测试策略

### 单元测试

- 从 argv[0] 提取工具名称
- 基于 mtime 的缓存失效
- PATH 操作
- shim 模式加载

### 集成测试

- 带版本解析的 shim 分发
- 并发安装处理
- doctor 诊断输出

### Snap 测试

在 `packages/global/snap-tests/` 中添加 snap 测试：

```
env-setup/
├── package.json
├── steps.json      # [{"command": "vp env setup"}]
└── snap.txt

env-doctor/
├── package.json
├── .node-version   # "20.18.0"
├── steps.json      # [{"command": "vp env doctor"}]
└── snap.txt
```

### CI 矩阵

- ubuntu-latest：完整集成测试
- macos-latest：完整集成测试
- windows-latest：带 trampoline `.exe` shim 验证的完整集成测试。

## 安全考虑

1. **路径校验**：对照解析出的安装目录检查托管的二进制文件
2. **避免路径遍历**：在构造路径之前清理版本字符串
3. **原子安装**：使用临时目录 + 重命名模式（已实现）
4. **日志清理**：不要记录敏感的环境变量。

## 实现计划

### 第一阶段：核心基础设施（P0）

1. Add `vp env` command structure to CLI
2. Implement argv[0] detection in main.rs
3. Implement shim dispatch logic for `node`
4. Implement `vp env setup` (Unix symlinks, Windows trampoline `.exe` shims)
5. Implement `vp env doctor` basic diagnostics
6. Add resolution cache (persists across upgrades with version field)
7. Implement `vp env default [version]` to set/show global default Node.js version
8. Implement `vp env on` and `vp env off` for shim mode control
9. Implement `vp env pin [version]` for per-directory version pinning
10. Implement `vp env unpin` as alias for `pin --unpin`
11. Implement `vp env list` (local) and `vp env list-remote` (remote) to show versions
12. Implement `vp env clean` to remove unused managed runtime and package-manager caches
13. Implement injected-tool tracking (`VP_PATH_INJECTED_TOOLS`)
14. Implement `vp env exec --node <version>` command

### 第二阶段：完整工具支持（P1）

1. 为 `npm`、`npx` 添加 shim
2. 实现 `vp env which`
3. 实现 `vp env current --json`
4. 增强 doctor，加入冲突检测
5. 为受管全局包实现 `vp install -g` / `vp remove -g` / `vp update -g`
6. 实现包元数据存储
7. 实现按包二进制文件的 shim
8. 实现 `vp list -g` / `vp pm list -g` 来列出已安装的全局包
9. 实现 `vp env install <VERSION>` 以安装 Node.js 版本
10. 实现 `vp env uninstall <VERSION>` 以卸载 Node.js 版本
11. 实现按二进制文件的配置文件（`bins/`）用于冲突检测
12. 实现二进制冲突检测（默认直接失败）
13. 实现 `--force` 标志，用于在冲突时自动卸载
14. 实现带孤儿恢复的两阶段卸载

### 第三阶段：完善体验（P2）

1. 实现 `vp env --print`，用于仅当前会话的环境
2. 添加 VP_BYPASS 逃生口
3. 改进错误消息
4. 添加 IDE 特定的设置指南
5. 文档

### 第四阶段：未来增强（P3）

1. 为共享包解析设置 NODE_PATH

## Backward Compatibility

这是一个新功能，不会影响现有功能。直接调用时，`vp` 二进制文件仍可正常工作。

## 未来增强

1. **多运行时支持**：将 shim 架构扩展到其他运行时（Bun、Deno）
2. **SQLite 缓存**：用 SQLite 替换 JSON 缓存，以便在大规模场景下获得更好性能
3. **Shell 集成**：提供 shell hooks，用于在提示符中显示版本。

## 设计决策摘要

已做出以下决策：

1. **目录布局**：分离式安装和单根目录安装均使用 [`VpDirs`](./directory-layout.md)。

2. **Windows Shim 策略**：使用会设置 `VP_SHIM_TOOL` 并启动 `vp.exe` 的 Trampoline `.exe` 文件 - 避免出现“Terminate batch job?”提示，可在所有 shell 中工作。参见 [RFC：用于 Shim 的 Trampoline EXE](./trampoline-exe-for-shims.md)。

3. **Cache Persistence**: Persist across upgrades - Better performance, with cache format versioning for compatibility.

## 结论

`vp env` 命令提供：

- ✅ 通过 shims 进行系统范围的 Node 版本管理
- ✅ IDE 安全运行（适用于 GUI 启动的应用）
- ✅ 零日常摩擦（自动版本切换）
- ✅ 跨平台支持（Windows、macOS、Linux）
- ✅ 完整诊断（`doctor`）
- ✅ 灵活的 shim 模式控制（`on`/`off`，用于受管优先与系统优先）
- ✅ 轻松的按项目版本固定（`pin`/`unpin`）
- ✅ 使用 `list` 命令进行版本发现
- ✅ 利用现有的版本解析和安装基础设施。
