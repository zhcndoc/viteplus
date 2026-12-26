# RFC：`devEngines` 支持运行时和包管理器选择。

## 摘要

将 `package.json#devEngines` 作为 Vite+ 中 Node.js 运行时选择和包管理器选择的一级来源，遵循 [OpenJS devEngines 字段提案](https://github.com/openjs-foundation/package-metadata-interoperability-working-group/blob/main/devengines-field-proposal.md)，并采用**兼容性优先**规则：

- **现有项目**：写入时仍以当前事实来源为准。已有的 `.node-version` 会继续被 `vp env pin` 更新；已有的顶层 `packageManager` 会继续被包管理器锁定逻辑更新（Corepack 兼容）。
- **新项目**：`devEngines.runtime` 和 `devEngines.packageManager` 成为推荐且默认的清单字段。
- **冲突**：冲突声明由 `vp env doctor` 以 semver 感知方式提示，绝不静默解决。

本 RFC 实现了在 [#864](https://github.com/voidzero-dev/vite-plus/issues/864) 中达成一致的方案，并吸收了该讨论串中的评审意见（semver 感知冲突检测、`devEngines.packageManager` 的范围保留、处理规范定义的全部字段形态）。

## 动机

`devEngines` 是声明开发环境需求的跨工具标准，npm（v10.9+）、pnpm（`devEngines.runtime` 用于 Node 管理）以及 Corepack 已支持。Vite+ 目前：

- 读取 `devEngines.runtime` 以解析 Node，但其项目文件优先级最低，且不遵循 `onFail`。
- 完全忽略 `devEngines.packageManager`（`crates/vp_pm_cli/src/package_manager.rs:288` 中的 TODO）。更糟糕的是，在一个有意使用 `devEngines.packageManager` 加锁文件的项目中，如今的自动固定版本会向 `package.json` 写入冗余的顶层 `packageManager` 字段，与用户选择的清单配置产生冲突。
- 目前只会写入 `.node-version`（`vp env pin`）和 `packageManager`（自动固定版本、`vp create`、`vp migrate`），因此采用 `devEngines` 作为统一标准的用户无法获得写入路径支持。

#864 中的社区反馈要求 Vite+ 未来把 `devEngines` 作为标准，同时不破坏已有的 `.node-version` / `packageManager` 工作流。

## 背景

### devEngines 规范

根据 [OpenJS 提案](https://github.com/openjs-foundation/package-metadata-interoperability-working-group/blob/main/devengines-field-proposal.md)：

```typescript
interface DevEngines {
  os?: DevEngineDependency | DevEngineDependency[];
  cpu?: DevEngineDependency | DevEngineDependency[];
  libc?: DevEngineDependency | DevEngineDependency[];
  runtime?: DevEngineDependency | DevEngineDependency[];
  packageManager?: DevEngineDependency | DevEngineDependency[];
}

interface DevEngineDependency {
  name: string; // 必需
  version?: string; // semver 范围，与 engines.node 语法相同；缺省 = 任意
  onFail?: 'ignore' | 'warn' | 'error' | 'download'; // 默认：error
}
```

与本 RFC 相关的规范语义：

- `version` 是**可选**的；缺省表示任意版本都满足。
- `version` 使用 **semver 范围语法**（类似 `engines.node`）。LTS 别名（`lts/*`、`lts/iron`）不是有效值。
- `onFail` 默认为 `error`。在**数组形式**下，使用第一个可接受选项；前面的元素默认 `ignore`，只有最后一个元素默认 `error`。
- 每个子字段都接受单个对象或对象数组。

### 当前 Vite+ 行为

目录占位符遵循 [`VpDirs` 类别映射](./directory-layout.md#category-mapping)。

**Node.js 解析链** (`crates/vp_global_cli/src/commands/env/config.rs`, `crates/vp_js_runtime/src/runtime.rs`):

1. `VP_NODE_VERSION` 环境变量（会话级）
2. `<STATE>/.session-node-version`（会话）
3. `.node-version`（向上遍历）
4. `package.json#engines.node`（向上遍历）
5. `package.json#devEngines.runtime[name="node"]`（向上遍历）
6. 用户默认值（`<CONFIG>/config.json`）
7. 最新 LTS 版本

**包管理器检测链** (`crates/vp_pm_cli/src/package_manager.rs`; [rfcs/package-manager-detection.md](./package-manager-detection.md) 已随本 RFC 更新，并记录了新链路):

1. `packageManager` 字段（精确版本，可选 hash）
2. 锁文件（`pnpm-workspace.yaml`、`pnpm-lock.yaml`、`yarn.lock` 等），版本为 `latest`
3. 配置文件（`.pnpmfile.cjs`、`bunfig.toml` 等），版本为 `latest`
4. 显式默认值 / 交互式选择

**当前写入路径**：

- `vp env pin` 仅写入 `.node-version`（`crates/vp_global_cli/src/commands/env/pin.rs`）。
- 下载从 `latest` 解析出的包管理器后，`PackageManagerBuilder::build()` 会自动将精确版本写入 `packageManager` 字段（`set_package_manager_field()`）。
- `vp create` / `vp migrate` 在 `packageManager` 缺失时写入该字段（`packages/cli/src/migration/migrator.ts#setPackageManager`）。
- `vp migrate` 将 `.nvmrc` / Volta 固定版本转换为 `.node-version`。

**现有解析逻辑** (`crates/vp_shared/src/package_json.rs`)：`DevEngines` 仅包含 `runtime`；`RuntimeEngine { name, version, on_fail }` 的所有字段默认都为空字符串；`on_fail` 会被解析，但未被使用。

## 指导原则：兼容性优先

> 现有 `.node-version` 在 Node.js 上优先。现有 `packageManager` 在包管理器上优先。新项目使用 `devEngines.runtime` 和 `devEngines.packageManager`。冲突声明由 `vp env doctor` 提示，而不是静默解决。

下面的每个设计决策都源于这条规则。

## 详细设计

### 1. 共享解析：符合规范的 `DevEngines`

泛化 `crates/vp_shared/src/package_json.rs`：

```rust
/// 一条 devEngines 依赖项（规范：DevEngineDependency）。
pub struct DevEngineDependency {
    pub name: Str,                  // 规范要求必填
    pub version: Option<Str>,       // 可选；None = 满足任意版本
    pub on_fail: Option<OnFail>,    // 可选；有效默认值取决于位置
}

pub enum OnFail { Ignore, Warn, Error, Download }

/// 单个对象或数组（规范允许每个子字段两者皆可）。
pub enum DevEngineField {
    Single(DevEngineDependency),
    Multiple(Vec<DevEngineDependency>),
}

pub struct DevEngines {
    pub runtime: Option<DevEngineField>,
    pub package_manager: Option<DevEngineField>,
    // os / cpu / libc：暂不解析；超出范围（见非目标）
}
```

解析规则：

- **读取时宽容**：格式错误的条目（缺少 `name`、未知的 `onFail` 值、单个条目的 JSON 形状无效）会被跳过并发出警告；它绝不会中断解析，也不会影响无关命令。这与现有的 `normalize_version`“警告并忽略”行为一致。
- **有效 `onFail`**：单个对象默认 `error`；数组中除最后一个元素外都默认 `ignore`，最后一个默认 `error`（符合规范）。
- **`version` 缺失或为空**：视为“任意版本都满足”。就解析而言，该条目不施加版本约束。
- **未知的 `onFail` 字符串**：按位置默认值处理，并给出警告。

`RuntimeEngineConfig` / `RuntimeEngine` 会被新通用类型替代（或别名化），让 runtime 和 packageManager 共用一套实现，正如 #864 中所建议的那样（一次性处理“每个字段的不同形状”）。

### 2. Node.js 运行时

#### 2.1 读取优先级

建议链路（变更已标出）：

1. `VP_NODE_VERSION` 环境变量（会话级）
2. `.session-node-version`（会话级）
3. `.node-version`（向上查找）
4. **`package.json#devEngines.runtime[name="node"]`（向上查找）**（已移至 `engines.node` 之上）
5. `package.json#engines.node`（向上查找）
6. 用户默认值
7. 最新 LTS 版本

交换第 4 和第 5 的理由：`engines.node` 是面向使用者的支持范围（通常较宽，例如 `>=18`），而 `devEngines.runtime` 按定义是开发环境需求，也是 npm/pnpm 对开发工具实际生效的字段。当二者并存时，开发专用字段应该驱动开发运行时。这个问题在 #864 中被提出，也与 pnpm 的行为一致。

决定：此次 RFC 同步落地这一重排。兼容性影响：只有同时声明**两个字段**且解析结果**不一致**的项目会改变行为，而 `vp env doctor` 会恰好标记这些项目。

向上查找算法保持不变：在向父目录移动前，每一层目录都会按上述顺序检查各来源。

#### 2.2 数组形式和非 node 运行时

- 按数组顺序评估条目；使用第一个 `name == "node"` 的条目（与 Vite+ 管理的运行时所适用的规范“第一个可接受选项”一致）。
- 对于 Vite+ 不管理的运行时（`deno`、`bun` 等），会跳过解析。`vp env doctor` 会将其列为信息提示（“声明的运行时 `deno` 不由 Vite+ 管理”）。
- 如果不存在 `node` 条目，则链路回退到 `engines.node`。

#### 2.3 `onFail` 语义

> **状态：** 仅当 `devEngines.runtime.version` 无效时才会执行 `runtime.onFail` 指定的操作（见第 2.4 节的规则）。其他情况下，**目前只解析和保留该值，尚未执行对应操作**：托管模式始终解析并下载请求的版本（相当于 `onFail: "download"`），无论声明了什么 `onFail`，解析或下载失败都会报错。下表为预期的未来行为，进度见[推迟的工作 / 后续工作](#deferred--future-work)。

实现后预期语义：管理模式已经实现了最强补救措施（`download`），因此 `onFail` 主要在无法补救或处于系统优先模式（`vp env off`）时才有意义：

| `onFail`          | 管理模式（`vp env on`，默认）                                          | 系统优先模式（`vp env off`）                                                  |
| ----------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `ignore`          | 跳过该条目继续解析                                                         | 跳过该条目；使用系统 Node                                                   |
| `warn`            | 正常解析并下载；若失败则警告并继续链路                                     | 若系统 Node 不满足范围：警告，然后仍然使用系统 Node                          |
| `error`（默认）   | 正常解析并下载；若失败则以错误退出                                         | 若系统 Node 不满足范围：以错误退出                                            |
| `download`        | 解析并下载（Vite+ 默认行为）                                                | 若系统 Node 不满足范围：回退到管理下载                                       |

说明：

- “若失败”包括：上游不存在该版本/范围，或下载失败（网络、平台）。
- 当前默认的管理模式体验不变：普通 `{ "name": "node", "version": "^24.0.0" }` 的行为与今天完全一致（解析并下载）。

#### 2.4 `vp env pin` 的写入目标

`vp env pin <version>` 会在当前目录中选择写入目标：

| 当前工作目录状态                                                         | 写入目标                                                              |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `.node-version` exists                                                   | Update `.node-version` (unchanged behavior)                           |
| `.nvmrc` is the effective Node source in cwd                             | Update its version token, preserving comments and other content       |
| No `.node-version`; `package.json` has a `devEngines.runtime` node entry | Update that entry's `version` (preserve `onFail`, sibling entries)    |
| No `.node-version`; `package.json` exists without a node runtime entry   | Add `devEngines.runtime` node entry with `onFail: "download"`         |
| No `package.json` in cwd                                                 | Create `.node-version` (unchanged behavior; nothing else to write to) |

- `engines.node` is **never** a pin target: it is a consumer-facing constraint, and rewriting it would change the published package contract. More broadly, no Vite+ write path (pin, unpin, create, migrate) ever deletes or modifies an existing `engines.node`; it is always kept unchanged.
- When updating an existing node entry in array form, only that entry's `version` changes; other runtimes and `onFail` values are preserved.
- An explicit `--target` flag overrides the selection: `vp env pin 24 --target node-version`, `--target nvmrc`, or `--target dev-engines`. The flag always wins: `--target dev-engines` writes `devEngines.runtime` even when `.node-version` exists, with a note that `.node-version` still takes resolution precedence until removed. Likewise, an explicit `.nvmrc` target warns when a higher-priority source shadows it. The default `.nvmrc` selection uses local resolution only and does not change the priority of `.node-version`, `devEngines.runtime`, or `engines.node`.

值语义（与已实现的 `vp env pin` 行为一致，即在 pin 时将所有输入解析为精确版本；两种目标完全相同）：

| 输入              | 写入目标（`.node-version` 或 `devEngines.runtime.version`）                            |
| ----------------- | ------------------------------------------------------------------------------ |
| `24.11.1`（精确） | `24.11.1`（已针对注册表验证）                                                         |
| `24`（部分）      | 在 pin 时解析为精确版本（例如 `24.11.1`）                                                |
| `^24.0.0`（范围） | 在 pin 时解析为精确版本                                                                  |
| `lts` / `latest`  | 在 pin 时解析为精确版本                                                                  |

pin 始终写入精确版本（“pin”就是锁定；这也是当前 `.node-version` 的行为，并会保留给两个目标）。偏好在 `devEngines.runtime` 中保留范围的团队可以直接编辑 `package.json`；Vite+ 会读取并保留范围，只是不通过 `vp env pin` 代写它们。第 5.2 节中的 alias 到 semver 转换表适用于 `vp migrate`（它会保留 `.nvmrc` 值的浮动意图），不适用于 pin。

规则：与 npm 和 pnpm 一样，无论读取还是写入，`devEngines.runtime.version` 都只接受 semver 精确版本和版本范围。Vite+ 不会在这个字段中解析 Node.js 别名（`lts`、`lts/*`、`lts/iron`、`lts/-1`、`latest`）。`vp env pin lts` 等 CLI 输入仍接受别名，并写入解析出的精确版本。`.node-version` 和 `.nvmrc` 仍支持别名。

如果本应由无效版本（别名或其他非 semver 值）决定要使用的 Node.js 版本，则应用该条目的有效 `onFail` 策略：

| `onFail` | `devEngines.runtime.version` 无效时的行为 |
| ----------------- | ------------------------------------------------------------------------------------------------------ |
| `error`（默认） | 失败：`devEngines.runtime.version "lts/*" in <path> is not a valid semver range (see devEngines spec)` |
| `download` | 与 `error` 一样失败：没有可下载的版本（这种情况下 npm 也将 `download` 视为 `error`） |
| `warn` | 将同一条消息作为警告打印，然后继续检查优先级较低的来源 |
| `ignore` | 继续检查优先级较低的来源，不输出消息 |

如果同一目录中的有效 `.node-version` 决定了所用版本，`devEngines.runtime` 就只用作兼容性约束。此时，和版本不满足约束的情况一样，无效值只会触发警告（除非 `onFail` 为 `ignore`），不会导致失败。两种情况下 `vp env doctor` 都会报告无效值。

当 `.node-version` 是写入目标，且同时存在 `devEngines.runtime` 的 node 条目时：

- 如果新的 pin 版本**满足**声明的范围，则不会改动其他内容（该范围仍然是可信的）。
- 如果**不满足**：在交互式终端中，`vp env pin` 会提示同步（`devEngines.runtime ("^24.0.0") is no longer satisfied. Update it to match? [Y/n]`），与 pin 现有的覆盖确认一致。在非交互环境中，它会发出警告并指向 `vp env doctor`。它绝不会在没有确认的情况下重写另一来源。

#### 2.5 `vp env pin`（显示）和 `vp env unpin`

- `vp env pin` with no argument reports the active pin and its source, including an effective `.nvmrc`. Inherited pins from parent directories are reported in the same order: `.node-version`, the `devEngines.runtime` node entry, then an effective `.nvmrc`. A nearer `engines.node` stops the search and is displayed as a runtime constraint rather than inheriting a more distant pin.
- `vp env unpin` / `vp env pin --unpin` removes the pin from the same target that `vp env pin` would write: delete `.node-version` if present, delete an effective `.nvmrc` in cwd, or remove the node entry from `devEngines.runtime` (removing the `devEngines.runtime` key entirely if it becomes empty, and `devEngines` if it becomes empty). An explicit `--target nvmrc` removes that file even if another source shadows it. Parent-directory files are never removed.

### 3. 包管理器

#### 3.1 检测优先级

新的链路（插入处已标出）：

1. `packageManager` 字段（精确版本，可选 hash；不变）
2. **`devEngines.packageManager`（新增）**
3. Lockfile（不变）
4. 配置文件（不变）
5. 显式默认值 / 交互选择（不变）

当 **`packageManager`** 和 **`devEngines.packageManager`** 同时存在时：

- `packageManager` 字段驱动选择（它是精确且可通过 hash 验证的，也符合 Corepack 的优先级）。
- 如果该字段的名称或版本不满足 `devEngines.packageManager` 约束，命令会输出一行警告，`vp env doctor` 会报告细节。警告会说明这将在未来版本中变为硬错误（先警告、后报错的过渡）。npm 在这种情况下已经会报错，因此由 npm 驱动的项目今天就能得到强制检查。

<a id="32-resolving-a-devenginespackagemanager-entry"></a>

#### 3.2 解析 `devEngines.packageManager` 条目

- `name` 必须是 `pnpm`、`yarn`、`npm`、`bun` 之一。对于其他名称（规范没有限定命名空间）：如果使用数组形式，则跳至下一条；如果没有剩余可用条目，则应用最后一条的有效 `onFail` 策略（`error` → 运行包管理器的命令会失败并给出明确消息，shim 和 `vp env` 不选择任何包管理器，但 `vp env install pm`、`vp env use pm` 和 `vp env print pm` 仍会报错；`ignore`/`warn` → 继续后续检测）。对不支持的包管理器使用 `download` 会报错。
- `version` 可以是精确值、范围或缺失：
  - 精确值（`11.5.1`）：直接使用（与 `packageManager` 字段路径相同，只是没有 hash）。
  - 范围（`^11.0.0`）或缺失（= 任意）：
    1. 对于 pnpm 版本范围，如果 `pnpm-lock.yaml` 的 env 文档锁定的版本（`importers["."].packageManagerDependencies.pnpm.version`）满足范围，则使用该版本。pnpm 11+ 将此文档写在锁文件开头，采用 `download` 策略时，无论启动它的是哪个版本，都会在启动时切换到锁定的版本。启动其他版本会使 pnpm 重新下载锁定的版本，离线时则依赖它自己的缓存（#3790）。与 pnpm 一样，Vite+ 仅在文件以 `---` 行开头时读取 env 文档，并在下一个 `---` 行停止，因此不会读取依赖图。没有指定版本仍表示“任意版本”：未声明版本时 pnpm 不会切换。
       - Vite+ 会预判 pnpm 在运行命令前会做出的决定，无需为此启动 pnpm 进程。它按照 pnpm 的优先级顺序，从 pnpm 的配置源读取三项设置：命令行（`--pm-on-fail`、`--lockfile`/`--no-lockfile`、`--lockfile-dir` 及其 `--config.<key>=<value>` 形式）、`PNPM_CONFIG_*` 环境变量（优先使用大写名称，空值视为未设置），最后是 `pnpm-workspace.yaml`。`pmOnFail` 还会读取 pnpm 全局 `config.yaml` 中的值，优先级最低。该文件依次在 `PNPM_CONFIG_HOME`、`$XDG_CONFIG_HOME/pnpm` 或平台默认位置（`~/Library/Preferences/pnpm`、`%LOCALAPPDATA%\pnpm\config`、`~/.config/pnpm`）中查找。为做出这一决定，pnpm 不会从全局文件读取 `lockfile` 或 `lockfileDir`。
       - pnpm 不会切换版本时，Vite+ 会跳过锁定版本：`pmOnFail` 或条目的 `onFail` 不为 `download`；`lockfile` 为 `false`；某个 `MANAGE_PACKAGE_MANAGER_VERSIONS` 环境变量为 `false`；命令是全局命令（`-g`）；命令属于 pnpm 免于处理版本的命令（`dlx`、`store`、`env`、`setup` 等）；或者命令读取 pnpm 的全局配置（`config`、`get`、`set`）。`--location project` 会让配置命令和全局命令重新作用于项目，因此锁定版本会再次生效。仅 `add` 包管理器或仅对引擎执行 `update` 或 `outdated` 时，pnpm 也会保留当前版本。扫描逻辑未模拟这两种情况：Vite+ 会在这些情况下启动锁定的版本，pnpm 会使用该版本运行命令。
       - 锁定版本属于 pnpm 运行命令所在的项目。`--dir`（`-C`、`--prefix`）指定该目录；未指定时，pnpm 从工作目录开始向上查找最近的、包含项目标记（`package.json`、`node_modules`、`pnpm-workspace.yaml` 等）的目录。pnpm 从该目录所属工作区根目录的清单中读取版本：如果上方最近的 `pnpm-workspace.yaml` 的 `packages` 包含该项目，或此目录没有清单，则使用该工作区；也可以使用 `*_CONFIG_WORKSPACE_DIR` 环境变量指定的目录。`packages` 之外的项目视为独立项目，使用 `--ignore-workspace` 时所有项目也都视为独立项目，并且不再读取 `pnpm-workspace.yaml` 的设置。如果这份清单与 Vite+ 用于解析版本范围的清单不同，则不会根据锁文件选择版本。
       - pnpm shim 和 `vp env exec` 从 `--dir` 指定的目录查找项目。子进程保留原工作目录和参数，因此 pnpm 只会应用一次相对 `--dir` 路径。
       - 如果配置源设置了 `lockfileDir`，锁文件就在该目录中，否则位于工作区根目录。命令行或环境中提供的相对值以 pnpm 运行命令的目录为基准解析，`pnpm-workspace.yaml` 中的相对值则以工作区根目录为基准。如果该目录中没有可用的锁定信息，工作区根目录中的过期锁文件不会参与选择版本。
       - 此处的命令行来自 pnpm shim、vp 命令解析出的 pnpm 命令（`vp install --no-lockfile` 会运行 `pnpm install --no-lockfile`）或 `vp env exec --node <version>` 运行的 pnpm 命令。显式指定的 `--package-manager` 优先于锁文件，且不会读取命令行。`--` 后的参数及 `pnpm run`、`pnpm exec` 和 `pnpm create` 中脚本名或命令名之后的参数都属于子进程，不计入其中。如果第一个单词不属于 pnpm 命令，pnpm 也会将其作为脚本运行，因此 `pnpm build --dir ../dist` 等同于 `pnpm run build --dir ../dist`，`--dir` 会传给脚本。为了识别这样的单词，扫描逻辑保存了 pnpm 12.28.0 的命令名称和别名，并跳过前面的 `recursive` 和 `pm` 前缀。Vite+ 在设置 `PATH` 前读取命令行，以便环境设置和命令分派选择相同的版本。没有 pnpm 命令行的命令（`vp env`、`vp run` 和 `vp exec` 的 `PATH` 设置）会选择直接运行 `pnpm install` 时使用的版本。
    2. 使用满足条件的最高版本，该版本必须有针对已配置注册表的[完整 `.cache-v1/<version>/r-<key>/` 安装](./package-manager-detection.md#installs-without-an-integrity-hash)。此步骤支持离线执行。
    3. 否则，从 npm 注册表获取精简的元数据文档（`Accept: application/vnd.npm.install-v1+json`，大小为数 KB，而完整的 packument 有数 MB），解析满足条件的最新版本并下载。
  - 覆盖设置（`VP_PNPM_VERSION`、会话默认值、命令中显式指定的规格）仍拥有最高优先级，绝不查询锁文件。
  - 预发布版本会被排除在范围解析之外，除非需求本身包含预发布标记（例如 `^12.0.0-0`），且没有稳定版本满足它。
- `onFail`（当前 PR）：**只有在数组中没有任何条目命名受支持的包管理器时**才会生效（上面的那一项）——`ignore`/`warn` 继续沿检测链向下，`error`/`download` 失败。一旦选中了受支持条目，就**尚未**查询其 `onFail`：后续无法解析的范围或下载/安装失败会直接作为错误暴露，而不是回退到下一项。按条目回退（按顺序尝试每个受支持条目，在失败时应用其有效 `onFail`）记录在 [Deferred / Future Work](#deferred--future-work) 中。

#### 3.3 Non-mutating package-manager resolution

Package-manager detection and download never rewrite `package.json`, regardless of whether selection came from a manifest field, lockfile, config file, or interactive choice. This avoids turning an environment lookup into an implicit project edit.

A `devEngines.packageManager` range stays as the user's source of truth. Lockfile, config, and interactive detection resolve a managed version for the current command without recording it in the manifest. Projects that need an explicit deterministic declaration use `vp env pin <package-manager>@<version>`.

Dependency-mutating commands such as `vp install` and `vp add` require an existing `package.json`; they never create one as a side effect.

#### 3.4 暴露来源

- `vp env --current --json` 在 `package_manager` 块里新增可能值 `"source": "devEngines.packageManager"`（与已有的 `"packageManager"` 并列）。
- `vp env which pnpm` 及相关命令会像 Node 一样报告解析来源。

### 4. `vp env doctor` 冲突检测

所有检查都**感知 semver**：满足声明范围的精确版本不算冲突（`.node-version: 24.11.1` 与 `devEngines.runtime.version: ^24.0.0` 兼容；#864 评审意见）。

`.node-version` 与 `devEngines.runtime` 的兼容共存**不会**被标记（甚至不会提示）。这两者是合法的互操作模式，而不是需要清理的冗余：`.node-version` 被 fnm/nvm/asdf/Netlify/`actions/setup-node` 读取，而 `devEngines.runtime` 是 npm/pnpm 标准，因此项目通常会有意同时保留两者。只有当二者实际分歧（真正冲突）时，doctor 才会警告；这也能捕捉后续漂移，例如 `.node-version` 被升级到超出声明范围。

每条检查所查看的 `package.json` 与其诊断对象相匹配：

- **运行时检查** 使用“最近优先”的向上查找语义，类似 Node.js 解析。`.node-version` 与 `devEngines.runtime` 的冲突检查会在两侧都遵循解析路径：只有当 `.node-version` 实际赢得解析、且在祖先清单中也找到了 `devEngines.runtime` 声明时才触发（被更近位置的 `devEngines.runtime` 覆盖的父级 `.node-version` 不算冲突）。
- **包管理器检查** 检查 **工作区根目录** 的 `package.json`：这就是 `vp install` 读取 `packageManager` / `devEngines.packageManager` 的文件，在 monorepo 中它可能不是最近的那个 `package.json`，而是更高层文件。

新增检查：

| 检查                                                                       | 严重级别 | 示例消息                                                                                   |
| --------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------- |
| `.node-version` 不满足 `devEngines.runtime[node].version`                 | 警告     | `.node-version (22.13.0) 不满足 devEngines.runtime "^24.0.0"`                             |
| 解析到的 Node 版本不满足 `engines.node`                                    | 警告     | （扩展现有的 `check_version_compatibility` 警告）                                          |
| `packageManager` 名称与 `devEngines.packageManager` 名称不同              | 警告     | `packageManager 是 "npm@11.4.0"，但 devEngines.packageManager 要求使用 "pnpm"`            |
| `packageManager` 版本不满足 `devEngines.packageManager` 范围              | 警告     | `packageManager pnpm@10.9.0 不满足 devEngines.packageManager "^11.0.0"`                    |
| `devEngines.runtime.version` 不是有效的 semver 范围（例如 `lts/*`）       | 警告     | `devEngines.runtime.version "lts/*" 不是有效的 semver 范围（请参阅 devEngines 规范）`     |
| 格式错误的 `devEngines` 条目（缺少 `name`、未知 `onFail`）                | 警告     | `devEngines.packageManager 条目缺少 "name"，已忽略`                                       |
| Vite+ 不管理的运行时条目（`deno` 等）                                      | 信息     | `devEngines.runtime 声明了 "deno"，但 Vite+ 不管理该运行时`                               |
| 不支持的 `devEngines.packageManager` 名称                                 | 警告     | `不支持 devEngines.packageManager "vlt"（支持的名称：pnpm、yarn、npm、bun）`               |

Doctor 从不自动修复；它只会解释在优先级规则下哪个来源获胜，以及应当修改什么。

### 5. `vp create` 和 `vp migrate`

#### 5.1 `vp create`（新项目）

- 模板（`packages/cli/templates/*/package.json`）会新增 `devEngines` 块；当项目两个字段都不声明时，`setPackageManager()` 会写入 `devEngines.packageManager`（而不是 `packageManager` 字段）：

```json
{
  "devEngines": {
    "runtime": {
      "name": "node",
      "version": "^24.0.0",
      "onFail": "download"
    },
    "packageManager": {
      "name": "pnpm",
      "version": "11.5.1",
      "onFail": "download"
    }
  }
}
```

- 决定（评审后修订）：模板保留其现有的 `engines.node` 条目（`>=22.12.0`）**不变**，并在旁边新增 `devEngines` 块。`engines.node` 继续作为广泛理解的面向使用者的下限（CI 镜像、Renovate、Netlify、pnpm 强制检查）；`devEngines.runtime` 承载开发要求（例如上面示例中的当前 LTS 主版本 `^24.0.0`）。doctor 会防止两者漂移。
- 在现有工作区内创建时，仍遵守该工作区现有事实来源（沿用 [rfcs/package-manager-detection.md](./package-manager-detection.md) 中不变的优先级）。

#### 5.2 `vp migrate`（现有项目）

与 `vp env pin` 相同的优先级规则：

- 项目已经有 `.node-version`：保留它（今天的行为）。
- 项目已经有 `packageManager`：继续更新该字段（今天的行为）。
- `.nvmrc` / Volta 迁移目标为 `devEngines.runtime`；提示会明确目的地（“将 .nvmrc 迁移到 devEngines.runtime？”）。有效 semver 值原样迁移；别名值会在迁移时转换为 semver（评审决定）：

| 源值（`.nvmrc`）           | 写入 `devEngines.runtime.version`           | 说明                                                                 |
| --------------------------- | ------------------------------------------- | -------------------------------------------------------------------- |
| `20.18.0` / `v20.18.0`     | `20.18.0`                                   | 精确值，原样保留（去掉 `v` 前缀）                                     |
| `20` / `20.18` / `^20.0.0` | 原样                                        | 本来就是有效 semver 范围                                             |
| `lts/iron`（代号）         | `^20.0.0`（该代号对应的主线）               | 同一发布线，忠实转换                                                 |
| `lts/*`                    | `^<当前 LTS 主版本>.0.0`（例如 `^24.0.0`） | 会丢失未来 LTS 线的浮动；迁移输出会注明这一点                         |
| `lts/-1`、`lts/-2`（偏移） | `^<解析后的主版本>.0.0`                     | 偏移在迁移时解析                                                     |
| `latest` / `node`          | 迁移时解析出的精确版本                      | “始终最新”没有对应的 semver；迁移输出会注明这一点                    |

- Volta 的 `volta.node` 始终是精确值，因此会原样迁移。

### 6. JSON 编辑保真度

对 `package.json` 的写入必须尽量局部化：

- 保留键顺序（`set_package_manager_field` 已启用 serde_json 的 `preserve_order`）。
- 检测并保留文件现有缩进风格（2 空格、4 空格、tab）和末尾换行风格，而不是无条件 `to_string_pretty`。
- 添加 `devEngines` 时，如存在 `engines`，则紧邻其后放置；否则追加到末尾。
- TypeScript 侧复用现有的 `editJsonFile` 辅助函数。

A small shared Rust helper (in `vp_shared`) will own "edit one field in package.json, preserving formatting", used by pin and unpin.

## 规范符合性矩阵

| 规范特性                                              | 本 RFC 之后的 Vite+ 支持情况                                                                                                                                                              |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime`（单个 + 数组）                              | 支持，针对 `name: "node"`；其他 runtime 由 doctor 暴露，不负责管理                                                                                                                        |
| `packageManager`（单个 + 数组）                       | 支持，适用于 pnpm / yarn / npm / bun                                                                                                                                                      |
| `version` 可选，使用 semver 范围语法 | 是。`runtime`：仅接受 semver，无效值遵循 `onFail`（第 2.4 节）。`packageManager`：宽松读取（无效范围按任意版本处理，并发出警告），严格写入 |
| `onFail`（`ignore` / `warn` / `error` / `download`） | 部分支持：决定 `packageManager` 名称不受支持时的回退方式及 `runtime` 版本无效时的处理方式；其他情况下仅解析并保留，尚未执行对应操作（见第 2.3 节和[推迟的工作 / 后续工作](#deferred--future-work)） |
| 数组 `onFail` 默认值（前者 `ignore`，最后者 `error`） | 支持                                                                                                                                                                                      |
| `os` / `cpu` / `libc`                                 | 不在范围内（未来可能作为 doctor 检查）                                                                                                                                                    |
| 完整性哈希                                            | 不属于该规范；`packageManager` 字段哈希仍然受支持                                                                                                                                         |

## 非目标

- Managing non-Node runtimes (`deno`, `bun` as a runtime) via `devEngines.runtime`.
- Validating `devEngines.os` / `cpu` / `libc`.
- Acting as a general enforcement layer for arbitrary package manager names beyond pnpm / yarn / npm / bun.
- Node session override behavior remains compatible; unified environments additionally support `VP_PACKAGE_MANAGER` and `.session-package-manager`.

## 延后 / 未来工作

`onFail` 会被解析、保留并校验（`vp env doctor` 会标记未知值），但本 PR 中**尚未实现**完整的行为矩阵。当前会与不会生效的内容如下：

| 字段             | 当前的 `onFail` 行为                                                                                                                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime` | 仅在 `devEngines.runtime.version` 无效时执行（第 2.4 节）。其他情况下，托管模式始终解析并下载（相当于 `download`），失败时无论 `onFail` 如何设置都会报错。第 2.3 节的矩阵属于后续工作。 |
| `packageManager` | 仅在数组中没有任何条目命中受支持的包管理器时才生效：`ignore` / `warn` 会继续检测链，`error` / `download` 会失败。后续解析/下载失败时，不会再检查已选中（受支持）条目的 `onFail`。 |

延后行为按优先级排序如下：

1. **逐条目 `packageManager` 回退。** 按顺序尝试每个受支持的数组条目；当某个条目的范围无法解析，或其版本下载/安装失败时，应用该条目生效后的 `onFail`（`ignore` / `warn` 前进到下一个条目或继续检测链；`error` 失败）。在检查该条目的 `onFail` 之前，总会先尝试该受支持条目（即 `onFail` 不会预先跳过某个条目）。
2. **Runtime `onFail` 矩阵**（第 2.3 节）：在 `devEngines.runtime` 的受管模式和 system-first 模式下，以及在 shim 分发和 `vp env use` 中，区分 `ignore` / `warn` / `error` / `download`。

这两项都刻意与本 PR 分离：逐条目回退会把 `onFail` 贯穿到异步下载路径，而 runtime 矩阵会触及版本解析和 shim 分发的热路径。在它们落地之前，上面的文档仅描述已实现的子集。

## 兼容性影响摘要

| Scenario                                                               | Before                                                    | After                                                        |
| ---------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------ |
| Project with `.node-version`                                           | `.node-version` wins; pin updates it                      | Unchanged                                                    |
| Project with `packageManager` field                                    | Field wins; no auto-write                                 | Unchanged (plus consistency warning if devEngines conflicts) |
| Project with `devEngines.packageManager` + lockfile                    | devEngines ignored; auto-pin **injects** `packageManager` | devEngines drives selection; no injected field               |
| Project with lockfile only (neither field)                             | Auto-pin writes `packageManager` exact                    | Detection does not modify `package.json`                     |
| Project with both `engines.node` and `devEngines.runtime`, disagreeing | `engines.node` wins                                       | `devEngines.runtime` wins; doctor warns                      |
| `vp env pin` in a dir with `package.json`, no `.node-version`          | Creates `.node-version`                                   | Writes `devEngines.runtime`                                  |
| `vp migrate` of `.nvmrc` / Volta pins                                  | Creates `.node-version`                                   | Writes `devEngines.runtime` (aliases converted to semver)    |

## 实施计划

### 阶段 1：共享解析与 JSON 编辑

1. 将 `crates/vp_shared/src/package_json.rs` 中的类型泛化为符合规范的 `DevEngineDependency` / `DevEngineField` / `OnFail` 类型；向 `DevEngines` 添加 `package_manager`；添加宽松解析规则；计算有效的 `onFail`；为规范中的每种形态（单个、数组、缺少版本、缺少 onFail、格式错误的条目）添加单元测试。
2. 向 `vp_shared` 添加保留格式的 package.json 编辑辅助工具。

### 阶段 2：包管理器检测

1. Insert `devEngines.packageManager` into `get_package_manager_type_and_version()` (replacing the TODO at `crates/vp_pm_cli/src/package_manager.rs:288`); name validation; array handling; `onFail` handling.
2. Range resolution against downloaded versions, with registry fallback via the npm abbreviated metadata document.
3. Remove implicit package-manager writes for every detection source; explicit `vp env pin` remains the package-manager pinning path.
4. Consistency warning when `packageManager` and `devEngines.packageManager` disagree (warn-now, error-later transition messaging).
5. Expose the new source through the NAPI binding and `vp env --current --json`.

### 阶段 3：`vp env` 命令

1. 实现 `vp env pin` 的目标选择、`--target` 标志、值规则、同步提示（TTY）/警告（非交互）；`vp env unpin` 对称地移除设置。
2. 调整运行时读取的优先级顺序。
3. ~~用于 shim 分发和 `vp env use` / 优先使用系统路径的 `onFail` 矩阵。~~ 延后：运行时会解析 `onFail`，但尚未执行该策略（参见[延后 / 未来工作](#延后--未来工作)）。
4. 添加所有新的 `vp env doctor` 检查。

### 阶段 4：创建 / 迁移

1. 模板化 `devEngines` 块（同时保留现有的 `engines.node`，其内容保持不变）；重定向 `setPackageManager()`。
2. 将 `.nvmrc` / Volta 迁移到 `devEngines.runtime`，包括将别名转换为 semver。

### 阶段 5：文档与测试

1. 根据需要更新 `docs/guide/env.md`、`docs/guide/package-management.md`、`docs/config/*`。
2. ~~更新 [rfcs/package-manager-detection.md](./package-manager-detection.md)（将 `devEngines.packageManager` 从未来增强功能移入算法）以及 [rfcs/env-command.md](./env-command.md)（解析链）。~~ 已与本 RFC 一并完成，同时也包括 [rfcs/js-runtime.md](./js-runtime.md) 和 [rfcs/migration-command.md](./migration-command.md)。
3. 添加快照测试（本地和全局），覆盖：固定到 devEngines、在已有 `.node-version` 的情况下固定、从 devEngines 取消固定、使用 `devEngines.packageManager` 安装（精确值、范围、数组、不支持的名称、与 `packageManager` 字段冲突）、doctor 冲突输出、create/migrate 输出。
4. 在 `package_manager.rs` 和 `package_json.rs` 中现有测试套件旁添加 Rust 单元测试。

阶段 1 至 3 是核心内容；阶段 4 和 5 可以在后续 PR 中合并。

## 已解决的问题

RFC 评审中的决定（2026-06-04）：

| #   | Question                                                          | Decision                                                                                                                                 |
| --- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `devEngines.runtime` vs `engines.node` read priority              | Move `devEngines.runtime` above `engines.node`, landing with this RFC; doctor flags the projects where behavior changes                  |
| 2   | Package-manager behavior when neither field exists                | Resolve without modifying `package.json`; write only through an explicit `vp env pin`                                                    |
| 3   | Pin when both `.node-version` and `devEngines.runtime` exist      | Update `.node-version`; if the devEngines range is broken, prompt to sync in interactive terminals, warn in non-interactive environments |
| 4   | Pin override flag                                                 | `--target node-version` / `--target dev-engines`; an explicit flag always wins, even when the other source exists                        |
| 5   | Unsupported `devEngines.packageManager` names                     | `onFail`-driven: `ignore`/`warn` continue down the detection chain; `error` (the default) and `download` fail with a clear message       |
| 6   | Template `engines.node`                                           | Revised: existing `engines.node` is never deleted or modified anywhere; templates keep it unchanged and add `devEngines` alongside it    |
| 7   | Migration target for `.nvmrc` / Volta                             | `devEngines.runtime`; alias values are converted to semver at migration time (see the conversion table in section 5.2)                   |
| 8   | `packageManager` vs `devEngines.packageManager` conflict severity | Warn now with a notice that it becomes an error in a future release, then flip to hard error                                             |

## 参考资料

- 问题： [voidzero-dev/vite-plus#864](https://github.com/voidzero-dev/vite-plus/issues/864)（计划： [评论](https://github.com/voidzero-dev/vite-plus/issues/864#issuecomment-4582332165)，来自 @TheAlexLichter 的审查说明）
- 规范： [OpenJS devEngines 字段提案](https://github.com/openjs-foundation/package-metadata-interoperability-working-group/blob/main/devengines-field-proposal.md)，[讨论 #15](https://github.com/openjs-foundation/package-metadata-interoperability-working-group/issues/15)
- npm： [package.json devEngines 文档](https://docs.npmjs.com/cli/v11/configuring-npm/package-json#devengines)
- pnpm： [devEngines.runtime 支持](https://github.com/pnpm/pnpm/issues/8153)
- 相关 RFC： [package-manager-detection.md](./package-manager-detection.md)，[env-command.md](./env-command.md)，[js-runtime.md](./js-runtime.md)。
