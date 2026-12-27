<a id="rfc-global--c-flag-for-working-directory-switching"></a>

# RFC：用于切换工作目录的全局 `-C` 标志

<a id="summary"></a>

## 总结

为 vp 添加全局 `-C <dir>` 标志，并利用它修复 monorepo 中的应用命令体验。所有改动都是新增的，并且向后兼容：

1. **`-C <dir>` 全局标志**（此功能）：对于每个 vp 命令，`vp -C <dir> <cmd>` 的行为与 `cd <dir> && vp <cmd>` 完全一致，遵循 `git -C` / `make -C` 的约定：这是 vp 所缺少的、一等公民的“在指定目录运行”形式。位置参数语义保持不变：`vp dev <path>` 继续遵循上游 Vite 语义（仅指定 `root`），而 `vp pack` 的位置参数仍作为 tsdown 条目处理。
2. **基于 `-C` 构建的应用命令 UX**：在工作区根目录直接运行 `vp dev` / `vp build` / `vp preview` / `vp pack` 时，不再静默地针对根目录运行，而是提示用户提供缺失的目标：在 TTY 中使用交互式模糊包选择器；对于只有一个指定目标的仓库，使用 `defaultPackage` 配置；在非交互环境中则清晰列出可选项并以退出码 1 退出。这三种方式都定义为隐式的 `-C <dir>`。

在常见流程中，用户无需输入 `-C`：在根目录直接运行 `vp dev` 时，会使用选择器或 `defaultPackage`；而在包目录内运行时，其行为与现在相同。`-C` 是底层明确且易于理解的形式。这些命令仍然是单数形式：`vp dev` 依然只会在一个目录中启动恰好一个 Vite 开发服务器。要同时在多个包中运行任务，仍然应使用 `vp run`（`-r`、`--filter`）。

<a id="motivation"></a>

## 动机

<a id="current-pain-points"></a>

### 当前痛点

**1. vp 没有一等公民形式来表达“在那个目录中运行此命令”。**

对于 `dev`/`build`/`preview`，位置参数会原样转发给 Vite 的 `[root]`，这会重新确定配置查找和 `.env` 加载的基准目录，但 Vite 进程的 `process.cwd()` 仍保持为命令调用目录。即使 `root` 指向了正确的应用，任何相对于 cwd 的读取仍会产生偏差：

```ts
// apps/admin/vite.config.ts
const cert = fs.readFileSync(path.resolve('certs/dev.pem')); // 相对于 cwd
```

```
$ cd apps/admin && vp dev          # cwd = apps/admin, cert found

  VITE+ v0.2.2

  ➜  Local:   http://localhost:5173/

$ vp dev apps/admin                # root is right, cwd is still the repo root
failed to load config from /acme/apps/admin/vite.config.ts
error when starting dev server:
Error: ENOENT: no such file or directory, open '/acme/certs/dev.pem'
```

对于 `pack`，目录完全不起作用：位置参数表示入口文件/ glob（`packages/cli/src/pack-bin.ts`），而配置始终从 `process.cwd()` 解析：

```
$ vp pack packages/ui
ℹ entry: packages/ui
ℹ Build start
error: Build failed with 1 error:

[UNRESOLVED_ENTRY] Cannot resolve entry module packages/ui.
```

因此，对所有命令都有效的唯一形式是 `cd <path> && vp <cmd>`，而 vp 没有与之等价的标志。

**2. 在 monorepo 根目录下，应用命令会悄无声息地执行错误。**

工作区根目录通常没有应用，但 `vp dev` 仍会启动一个指向该目录的服务器：

```
$ vp dev

  VITE+ v0.2.2

  ➜  Local:   http://localhost:5173/        # 打开后显示 404，此处没有 index.html
```

vp 不会输出任何错误或指导信息，并且服务器会暴露整个仓库目录树。修复方案必须引导用户提供缺失的目标，而这个目标需要有一个定义明确的原语来展开：`-C`。

上述所有问题均可通过 `vite-plus@0.2.2` 重现：https://github.com/why-reproductions-are-required/vite-plus-monorepo-app-commands-repro。

<a id="proposed-ux"></a>

## 提议的 UX

以下示例中始终使用的工作区：

```
acme/
├── pnpm-workspace.yaml
├── vite.config.ts
├── apps/web          (Vite app)
├── apps/admin        (Vite app)
├── packages/ui       (library)
└── packages/utils    (library)
```

<a id="_1--c-run-any-vp-command-in-another-directory"></a>

### 1. `-C`：在其他目录中运行任意 vp 命令

以下两者执行效果完全相同，逐字节一致：

```bash
vp -C apps/admin dev
cd apps/admin && vp dev
```

每个 vp 命令都接受该参数，而不仅仅是应用命令：

```bash
vp -C apps/web test
vp -C apps/web run build
```

子命令之后的参数会原样透传：

```
$ vp -C apps/admin dev --port 4000

  VITE+ v0.2.2

  ➜  本地：   http://localhost:4000/
```

`-C` 也为 pack 补上了缺失的目录形式：

```
$ vp -C packages/ui pack
ℹ 入口：src/index.ts
ℹ 开始构建
ℹ dist/index.mjs  0.10 kB │ gzip：0.11 kB
✔ 构建完成，用时 9ms
```

`vp dev apps/admin`（位置参数）保持不变：会设置 `root`，但不会设置 cwd，因此问题 1 中的陷阱在这种形式下仍然存在（见“决策”）。

<a id="_2-vp-dev-at-the-workspace-root-interactive-terminal"></a>

### 2. 工作区根目录下的 `vp dev`（交互式终端）

外观和按键绑定与 `vp run` 任务选择器相同，但列出的是包而不是任务：

```
$ vp dev
选择要运行 dev 的包（↑/↓，Enter 执行，输入进行搜索）：

  › web         apps/web
    admin       apps/admin
    ui          packages/ui
    utils       packages/utils
```

输入内容会进行模糊过滤，并以内联方式显示查询内容：

```
选择要运行 dev 的包（↑/↓，Enter 执行，输入进行搜索）：adm

  › admin       apps/admin
```

按 Enter 确认后，会打印一次教学提示，然后以隐式 `-C` 的方式运行：

```
已选择包：admin（apps/admin）
提示：可以直接使用 `vp -C apps/admin dev` 运行

  VITE+ v0.2.2

  ➜  本地：   http://localhost:5173/
  ➜  网络：使用 --host 进行公开
```

Escape clears the search, Ctrl+C cancels with exit code 130 and runs nothing (matching the task picker). `vp build`, `vp preview`, and `vp pack` at the root look the same, with `Select a package to build` / `preview` / `pack`.

<a id="_3-non-interactive-at-the-root-ci-piped-output-scripts"></a>

### 3. 根目录下的非交互模式（CI、管道输出、脚本）

由于无法显示选择器，命令会快速失败，并显示与选择器本应显示的相同信息：

```
$ vp build
✗ 工作区根目录下的 `vp build` 需要指定目标包。

  此工作区中的包：
    web         apps/web
    admin       apps/admin
    ui          packages/ui
    utils       packages/utils

  传入目录：  vp -C apps/web build
  或运行每个包的 build 脚本：  vp run -r build

$ echo $?
1
```

<a id="_4-with-defaultpackage-configured"></a>

### 4. 配置了 `defaultPackage` 时

其目标仓库形态是一个框架单体仓库：Vite 应用位于一个根本不是 JS 工作区的仓库子目录中，例如带有 `frontend/` 目录的 Laravel、Rails 或 Go 服务：

```
shop/
├── app/               (PHP / Ruby / Go)
├── routes/
├── composer.json
├── vite.config.ts     (如下所示的根配置)
└── frontend/          (Vite 应用)
```

由于不存在 `pnpm-workspace.yaml` 或 `workspaces` 字段可供枚举，因此选择器无法服务于这种结构。`defaultPackage` 可以解决这一问题：

```ts
// vp 通过静态提取读取此键，且从不执行此文件，因此
// 即使根目录未安装 vite-plus 也没有问题。Vite 也不会加载此
// 配置；在此根目录下，它纯粹只是 vp 的指针。
export default {
  defaultPackage: './frontend',
};
```

此时，根目录下不带参数的应用命令会表现为 `vp -C ./frontend <cmd>`，并输出一行信息，让重定向过程保持可见：

```
$ vp dev
vp dev：正在使用 ./frontend（vite.config.ts 中的 defaultPackage）

  VITE+ v0.2.2

  ➜  本地：   http://localhost:5173/
```

显式指定的 `-C` 仍具有优先级：`vp -C apps/admin dev` 会忽略 `defaultPackage`。

<a id="_5-inside-a-sub-package-nothing-changes"></a>

### 5. 在子包内部：不发生任何变化

```
$ cd apps/web
$ vp dev

  VITE+ v0.2.2

  ➜  本地：   http://localhost:5173/
```

根目录以下不会显示选择器。

<a id="command-syntax"></a>

## 命令语法

```
vp [-C <dir>] <command> [args...]
```

<a id="the--c-global-flag"></a>

### `-C <dir>` 全局标志

- vp 全局标志，在子命令之前解析，类似于 `git -C` / `make -C`，绝不会转发给底层工具。它适用于所有 vp 命令。
- 语义：完全按照在 `<dir>` 中调用命令的方式运行。目录将基于调用时的 cwd 解析；目录不存在时将报错 `directory not found`。
- 名称遵循 pnpm：其全局 `-C <path>` 的文档描述为“就像 pnpm 是在 `<path>` 而不是当前工作目录中启动的一样运行”，这与该标志的语义完全一致。v1 中仅提供短格式（git 风格）；如果需要，之后可以兼容地添加 pnpm 的 `--dir` 长格式别名。
- 由于它位于子命令之前，因此不会与 Vite 或 tsdown 当前或未来的标志冲突。子命令本身不增加任何标志。

<a id="positionals-and-forwarded-args-unchanged"></a>

### 位置参数和转发参数：保持不变

子命令之后的所有内容都会原样转发，与现在完全一致。`vp dev <path>` 保持上游 Vite 语义（位置参数 = `root` 选项），`vp pack` 的位置参数仍然是 tsdown 的入口，且相对选项值仍然基于进程 cwd（调用目录，或 `-C` 下的 `<dir>`）解析。任何地方都不会进行目录与入口之间的消歧。

已否决的替代方案：将 app 命令的位置参数重新定义为“在那里运行”（会破坏 Vite CLI 的一致性；参见 Decisions）、强制使用 picker 的单命令标志，以及 `-F` 风格的名称过滤器（`-F` 在 `pack` 和 `run`/`exec` 中已有其他含义）。

<a id="behavior"></a>

## 行为

<a id="target-directory-resolution"></a>

### 目标目录解析

An app command is **bare** only when the user does not specify `-C` and does not pass arguments to the subcommand. Before bare-command resolution, Vite+ applies these rules:

1. An explicit `-C <dir>` runs the command in `<dir>`.
2. Any argument passed to the subcommand is explicit command intent. Vite+ forwards it and runs the command in the current directory.

Vite+ does not parse Vite or tsdown options for target selection. For an exact bare `vp dev` / `build` / `preview` / `pack`, Vite+ uses this order:

1. Apply **`defaultPackage`** in the directory that contains the root config. This directory can be a workspace root or a non-workspace repo root. Run with an implicit `-C` and print a one-line note.
2. Run directly when the workspace root has a root intent signal.
3. At another workspace root, show the interactive picker or the non-interactive list. Put the `.` fallback last.
4. Anywhere else, run in the current directory.

This feature protects exact bare invocations only. Commands such as `vp dev --host` and `vp build --watch` do not use workspace target selection.

“工作区根目录”是指当前目录中的包为工作区根包，由 `vt_workspace::find_workspace_root` 确定（该函数已在 `packages/cli/binding/src/cli/mod.rs` 的每次调用中执行）。

<a id="equivalence-invariant"></a>

### 等价性不变量

对于每个 vp 命令：

```
vp -C <dir> <cmd> [args...]  ===  cd <dir> && vp <cmd> [args...]
```

工具的当前工作目录为 `<dir>`，因此配置查找、`.env` 加载、配置和插件读取 `process.cwd()`，以及 CLI 相对路径参数都与用户执行 `cd` 后一致。POSIX 的 `PWD` 环境变量也会刷新（两个入口以及交互选择后重定向的工具都会处理），因此读取 `process.env.PWD` 与 `cd` 形式的结果一致。两个入口都在启动时切换自身进程的工作目录来应用 `-C`，先于参数规范化、选择器和命令逻辑，这与直接从 `<dir>` 启动完全一致。全局二进制文件在 `main` 开始时就消费这个标志（因此命令别名、无命令选择器以及读取进程工作目录的进程内辅助函数都能覆盖），项目本地的 `vp` 可执行文件也在分派前执行相同操作。

全局二进制文件也会从 `<dir>` 解析本地安装的 `vite-plus`，与 `cd` 的行为完全一致；通过包自带的 `vp` 可执行文件运行时，要执行的 CLI 已经选定，因此此时这一约定假定每个工作区只使用一个 Vite+ 版本（受支持的 monorepo 模型）。`vp run` 对任务脚本也遵守这一约定：无论是否带有 `-C <dir>`，任务内置命令都会在 `<dir>` 或任务目录解析出的 `vite-plus` 中运行，即使 pnpm 为使用其他对等依赖版本的包单独安装了一个实例也是如此。随后两种写法都会在子进程 `vp` 中运行命令，因此任务 `PATH` 中的全局 CLI 也会为 `<dir>` 选择 Node.js 运行时。例外是从根目录选择目标的不带参数的应用命令，下文会介绍。隐式 `-C` 形式（选择器、自动选择、`defaultPackage`）通过全局二进制文件获得相同的解析结果。它先选择目标，再选择本地安装的 `vite-plus`、托管的 Node.js 运行时和工具路径，然后按 `vp -C <dir> <cmd>` 的方式运行命令。通过包自带的 `vp` 可执行文件时，所选工具会获得目标的当前工作目录和 `PWD`，但仍在先前选定的 CLI 和运行时中运行，即使是 `vp run` 为 `"dev": "vp dev"` 这样的根脚本启动该可执行文件也是如此。

<a id="entry-points-and-version-assumption"></a>

### 入口点和版本假设

- 全局二进制文件和本地可执行文件都会解析 `-C`。两者都通过 `crates/vp_app_target` 实现选择器和 `defaultPackage`。对于没有 `-C` 的无参数应用命令，全局二进制文件自行选择目标，并在委托时设置 `VP_EXPLICIT_CHDIR=1`，本地 CLI 就不会再次选择。运行包自带的 `vp` 可执行文件时，例如从根目录的 `"dev": "vp dev"` 脚本运行时，由本地 CLI 的 NAPI 绑定（`execute_direct_subcommand`）选择目标。

<a id="picker-contents"></a>

### 选择器内容

- One row per workspace member: name plus relative path. Nothing is filtered out. Likely-runnable members rank first, then by path.
- If the workspace root has no root intent signal, a `.` row appears after all member rows. This row is a fallback. It does not count when Vite+ checks for one likely-runnable member to auto-select. Selecting it runs the command in the original workspace root. The non-interactive list also shows this row last.
- Fuzzy search over name and path via `vt_select::fuzzy_match`, paging identical to the task picker.
- A workspace root with a root intent signal never elicits. The command runs in place, with or without a TTY.
- With exactly one likely-runnable member, the picker auto-selects it, printing only the `Selected package:` line and the tip.
- An explicit `-C` always runs in the selected directory. Target classification does not run again after either CLI entry point consumes the option.

### Root intent signals and member ranking

Vite+ uses root intent signals to select the workspace root. A signal identifies the intended target. It does not prove that the command will succeed.

For `pack`, the root has an intent signal when `src/index.ts` exists or the root config declares `pack`.

The `dev`, `build`, and `preview` commands use the same root intent signals. The config can declare `root`, `build`, `input`, `environments`, or `appType`. A source `index.html` is also sufficient. Vite+ does not validate declared values. Vite reports invalid values after the command starts.

Member-package signals are used only for ranking and single-member auto-select. They never hide a member. Vite+ checks each member directory. It does not execute the config, and parent directories do not count.

| 命令                     | 当包满足以下条件时，认为其可能可运行                                                                                                                                                                                                            |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dev` / `build` / `preview` | 其目录直接包含 Vite 的某个配置文件名（`vite.config.{js,mjs,ts,cjs,mts,cts}`，即 Vite 探测的完整列表），**或**包根目录存在 `index.html`（Vite 的默认应用入口）                                   |
| `pack`                      | 其 `vite.config.*` 显式声明了 `pack` 块（通过静态提取读取；没有 `pack` 的配置，以及仅可能通过展开运算符包含它的配置，都不计入），**或**存在 `src/index.ts`（tsdown 唯一的默认入口） |

这两个基于文件的信号都来自上游默认行为，而非 vp 的自定义规则：项目根目录中的 `index.html` 是 Vite 的入口（[index.html 和项目根目录](https://vite.dev/guide/#index-html-and-project-root)），配置文件名称是 Vite 解析的列表（[配置 Vite](https://vite.dev/config/)，由 `vp_static_config::CONFIG_FILE_NAMES` 镜像实现，并附有上游源码链接），而 `src/index.ts` 是未配置入口时 tsdown 的默认入口（[tsdown 入口](https://tsdown.dev/options/entry)；tsdown 中的 `src/features/entry.ts` 正是解析这一唯一路径）。

"Exactly one likely-runnable package" means that the first row is likely runnable and the second row is not after sorting. Auto-select also requires an interactive terminal.

以下权衡是可以接受的，因为该信号不会隐藏任何内容，错误的自动选择也会立即可见（`Selected package:` 行，以及显示显式 `-C` 形式的 `Tip:` 行）：

- A library whose `vite.config.*` exists only for Vitest or lint settings ranks as likely runnable for `dev`/`build`/`preview`. A refinement could demote configs whose only top-level keys are tool blocks, via the same static extraction; deferred until it bites in practice.
- Static extraction cannot see values that a plugin adds. If no other root intent signal exists, a bare command starts package selection. The workspace-root fallback row keeps the root selectable.

<a id="defaultpackage-config"></a>

### `defaultPackage` 配置

```ts
export default defineConfig({
  // 相对于配置文件所在目录。与此配置相邻进行裸调用时，
  // 供 vp dev/build/preview/pack 使用：隐式执行 -C。
  defaultPackage: './frontend',
});
```

- 类型：`string`（四个命令共用一个目录）或按命令分别配置的对象（`{ dev: './apps/web', pack: './packages/ui' }`，根据评审要求新增）。对象中未列出的命令将继续使用选择器/列表解析。
- 当在包含根配置的目录中执行裸应用命令时使用：该目录可以是工作区根目录，也可以是非工作区仓库的根目录。非工作区结构没有包列表，因此 `defaultPackage` 是覆盖该场景的唯一机制。显式指定的 `-C` 始终优先。
- 目录不存在时报告错误：`defaultPackage points to a missing directory: ./frontend`。
- 通过静态提取读取（`vp_static_config` 加上 `packages/cli/binding/src/cli/handler.rs` 中的加载器），方式与 `run` 配置相同。在非工作区根目录中没有可用于执行配置的安装，因此该文件必须在不执行的情况下也能工作：使用带有静态字符串值的普通 default-export 对象。
- 只有显式声明的 `defaultPackage` 才会改变行为。已声明但不是静态值的配置（例如 `process.env.DIR`）会报错；无法分析的配置，或通过展开运算符隐藏字段的配置，会被视为未声明该键，并继续使用选择器或当前目录解析，因此特殊配置永远不会破坏无关的裸调用。
- 仅在调用根目录处读取（工作区根目录、独立包根目录，或不存在 `package.json` 祖先目录的目录）。在工作区根目录以下，当前目录已经确定了目标，因此成员包自身的配置不会重定向目标。

<a id="decisions"></a>

## 决策

<a id="vite-cli-parity-preserved--c-carries-the-cd-semantics"></a>

### 保持 Vite CLI 的兼容性；由 `-C` 承载 `cd` 语义

The core tension: parity with `vite <path>` (positional sets `root` only, cwd untouched) and parity with `cd <path> && vp dev` cannot both hold on the same positional. An earlier draft repurposed the positional and accepted a permanent divergence from the upstream CLI. This RFC keeps the positional Vite-compatible and puts the `cd` semantics on a new, explicitly named channel instead. Nothing existing changes meaning, pack needs no directory-vs-entry heuristic, and the primitive generalizes to every vp command instead of four.

所接受的代价是：传递目录时存在两种语义不同的方式。缓解措施是：用户很少需要手动输入这两种方式（裸用 `vp dev` 加选择器，或使用 `defaultPackage`，已经覆盖了常见流程），并且所有提示、错误和文档都只介绍 `-C`。

实现机制：项目本地应用命令在启动器进程中运行工具。NAPI 绑定会返回工具入口点和工作目录（`packages/cli/binding/src/cli/execution.rs`），而 `packages/cli/src/bin.ts` 会调用 `process.chdir()` 再导入入口点。调用之后启动器不再执行自己的命令逻辑，因此新工作目录只影响工具。Worker 不能更改自己的工作目录，因此绑定会在那里以指定目录启动子进程。两种形式都无需上游改动。

<a id="root-only-interactivity"></a>

### 仅在根目录进行交互

在根目录以下，cwd 已经能够标识项目，因此提示用户只会造成干扰。在根目录中，命令目前存在歧义，并且可能静默地执行错误；这正是提示有价值的地方。与裸用 `vp run` 时的信息性列表不同，在非交互模式下，应用命令会以 1 退出，因为构建或服务于错误目录的后果比直接明确失败更糟糕。

<a id="elicitation-scope"></a>

### 询问范围

`-C` 是全局选项，可用于每个命令。询问行为（选择器、`defaultPackage`、根目录错误）仅适用于单目标应用命令，因为只有这些命令在根目录下存在歧义。树范围命令（`test`、`lint`、`fmt`、`check`）在此处表示“整个仓库”，这正是它们所需的行为。工作区状态命令（`install`、`add`、`outdated` 等）以根目录作为其自然工作目录。编排器（`run`、`exec`）拥有自己的选择模型，仍然是跨多个包运行单个任务的方式。未来的命令只有在其操作对象是某个包目录时，才会加入询问集合。

<a id="implementation-architecture"></a>

## 实现架构

No upstream Vite or tsdown changes are required.

- `crates/vp_global_cli/src/main.rs` / `cli.rs`: parse the global `-C <dir>`, resolve the local install from `<dir>`, and delegate with `<dir>` as the effective cwd. Preserve an explicit-target marker for the local CLI.
- `packages/cli/src/bin.ts`: parse `-C` for direct local invocations and pass the explicit-target marker to the binding.
- `crates/vp_app_target`：对不带任何参数的命令应用相应的解析顺序。全局 CLI（`crates/vp_global_cli/src/commands/delegate.rs`）和绑定（`packages/cli/binding/src/cli/mod.rs`）会调用它，在存在 `-C` 或子命令参数时跳过目标选择。
- `packages/cli/binding/src/cli/execution.rs`：向启动器返回工具的入口点和目标目录，或以该工作目录启动子进程。
- Picker: reuse `vt_select` and `vt_workspace`, both already dependencies via the `vt` crates.
- `defaultPackage`: extend the `VitePlusConfigLoader` static extraction the same way `run` config is loaded, and add `defaultPackage?: string` to `packages/cli/src/define-config.ts`.
- `packages/cli/src/pack-bin.ts` needs no change: positional handling is untouched and `-C` never reaches it.
- Docs: a `-C` entry in the global CLI docs, `docs/guide/monorepo.md` "App Commands", and a `docs/config/` page for the new key.

<a id="compatibility"></a>

## 兼容性

The behavior change applies to an exact bare app command at a workspace root. A root intent signal makes the command run in place. Otherwise, Vite+ shows the picker or a clear non-interactive error. The workspace root is the last fallback target. Use `vp -C . <command>` or `defaultPackage: '.'` to select it directly.

<a id="snap-tests"></a>

## Snap 测试

Snapshot cases cover:

- `vp -C <dir> build` / `vp -C <dir> pack` / `vp -C <dir> run <task>`, plus `-C` with a missing directory.
- Parity regression: `vp dev <dir>` still forwards the positional as Vite `root` with cwd untouched.
- Bare app commands at a workspace root without a TTY: package listing and exit code.
- Workspace-root fallback: last picker and listing row, direct selection, and explicit `vp -C . build`.
- Vite root intent signals: declared `root`, build inputs, custom app type, and the `preview` command.
- Explicit arguments: `build --ssr <entry>` and pack `--root` bypass target selection.
- `defaultPackage`: happy path and missing-directory error.
- Equivalence checks: `vp -C <dir> build` and `cd <dir> && vp build` produce the same output in a fixture whose config reads `process.cwd()`.

如果选择器最终接近 `vt_select`，交互式选择器将按照 `vt` 仓库的风格（`task_select` 测试夹具）通过 pty 快照覆盖；否则将通过 tmux 驱动的交互式运行进行手动验证。

<a id="open-questions"></a>

## 待解决问题

1. Does ranking plus search suffice, or is filtering of lower-ranked packages ever wanted?
2. Add a `VP_DEFAULT_PACKAGE` env override later? Env companions are an established pattern (`NX_DEFAULT_PROJECT`); deferred from v1.
3. Should `vp test` join the elicitation set? Probably not: Vitest already has first-class `projects` semantics at the root (`-C` works with it regardless).
4. Exact non-interactive gate: the `vp run` picker's TTY check plus the `CI` check used by the global command picker?
5. Resolved during review: any subcommand argument bypasses target selection. Vite+ does not add positional-path guidance.

<a id="appendix-naming-survey-for-defaultpackage"></a>

## 附录：`defaultPackage` 命名调研

类似工具如何命名“当未指定目标时，根级命令所针对的成员”：

| 工具                       | 字段                                | 备注                                                |
| -------------------------- | ------------------------------------ | ---------------------------------------------------- |
| Ionic CLI                  | `defaultProject`                     | 当前使用中；根配置中包含一个 `projects` 映射            |
| Nx                         | `defaultProject`                     | 已弃用，建议改用 `NX_DEFAULT_PROJECT` 环境变量  |
| Angular CLI                | `defaultProject`                     | 已弃用，建议改用基于当前工作目录的推断                 |
| Cargo                      | `workspace.default-members`          | 复数形式：根级 `cargo build` 会构建所有列出的成员 |
| Salesforce DX              | 成员上的 `default: true`        | 标记模式；需要枚举成员             |
| Vercel / Netlify / Amplify | `rootDirectory` / `base` / `appRoot` | 每个应用的部署配置，而不是多个应用中的默认项      |
| GitHub Actions             | `defaults.run.working-directory`     | 直接命名了该机制（当前工作目录）                            |

其模式是将 `default` 与工具自身对该单元的称谓组合起来：Angular、Nx 和 Ionic 使用 “project”，Cargo 使用 “members”，Salesforce 使用 “package directories”。vp 使用的称谓是 “package”（选择器、`vp run` 文档、`vt_workspace`、pnpm 词汇均如此），因此采用 `defaultPackage`。

排除的选项：`defaultProject`（与 Vitest 的 `test.projects` 冲突，并且选择器使用的是“package”），`defaultWorkspace`（在 vp/pnpm 词汇中，“workspace”表示整个 monorepo），`defaultMembers`（复数形式，暗示要在多个 package 中运行；没有 workspace 时没有意义），`appRoot`/`rootDirectory`/`base`（与 Vite 的 `root`/`base` 选项冲突），成员标记（需要枚举成员，而没有 workspace 元数据时无法实现）。Angular 和 Nx 的弃用情况不适用于此处：当前工作目录推断已内置于解析顺序中，而每个环境的灵活性属于问题 2 的待决事项。

`-C` 方案不会改变这一结论。采用 `-C` 风格标志的工具（git、make、tar、ninja、terraform、pnpm、yarn、bun）提供该标志时，完全没有配置文件级默认值；而确实提供目录配置的工具，会按照该机制命名它，正是因为它适用于它们运行的所有内容（just 的 `set working-directory`、GitHub Actions 的 `defaults.run.working-directory`、vp 自身 `run.tasks` 中按任务设置的 `cwd`）。`defaultPackage` 两者都不是：它选择一个成员，仅适用于应用命令，并且只在根目录下未指定成员时生效。像 `defaultCwd` 或 `defaultDir` 这样的机制名称，会让人以为它对 vp 的全部功能都生效，但实际并非如此；成员选择名称与其成员选择的适用范围相匹配。
