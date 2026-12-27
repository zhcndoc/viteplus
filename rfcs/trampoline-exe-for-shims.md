<a id="rfc-windows-trampoline-exe-for-shims"></a>

# RFC：用于 Shims 的 Windows 跳板 `.exe`

<a id="status"></a>

## 状态

已实现。

<a id="summary"></a>

## 摘要

将所有 shim 工具（`vp`、`node`、`npm`、`npx`、`vpx`、`vpr` 以及全局安装的软件包二进制文件）的 Windows `.cmd` 包装器脚本替换为轻量级的跳板 `.exe` 二进制文件。这消除了用户按下 Ctrl+C 时出现的 `Terminate batch job (Y/N)?` 提示，并提供与直接调用 `.exe` 相同的干净信号行为。

<a id="motivation"></a>

## 动机

<a id="the-problem"></a>

### 问题

在 Windows 上，vite-plus CLI 之前通过 `.cmd` 批处理包装文件暴露工具：

```
~/.vite-plus/bin/
├── vp.cmd          → 调用 current\bin\vp.exe
├── node.cmd        → 调用 vp.exe env exec node
├── npm.cmd         → 调用 vp.exe env exec npm
├── npx.cmd         → 调用 vp.exe env exec npx
└── ...
```

当用户在通过 `.cmd` 包装器运行的命令执行期间按下 Ctrl+C 时，`cmd.exe` 会拦截该信号并显示：

```
Terminate batch job (Y/N)?
```

这是 Windows 上批处理文件执行的一个根本限制。该提示：

- 打断了用户期望的正常 Ctrl+C 工作流
- 可能出现多次（链中的每个 `.cmd` 都会出现一次）
- 与 Unix 行为不同，Unix 中 Ctrl+C 会干净地终止进程
- 无法在批处理文件内部被抑制

<a id="confirmed-behavior"></a>

### 已确认的行为

如 [issue #835](https://github.com/voidzero-dev/vite-plus/issues/835) 所示：

1. 运行 `vp dev`（通过 `vp.cmd`）时，按下 Ctrl+C 会显示 `Terminate batch job (Y/N)?`
2. 直接运行 `<DATA>/current/bin/vp.exe dev` 时**不会**显示该提示
3. 运行 `npm.cmd run dev` 时会显示该提示；运行 `npm.ps1 run dev` 时不会
4. 当 `.cmd` 包装器相互链式调用时（例如 `vp.cmd` → `npm.cmd`），该提示可能出现多次

<a id="why-ps1-scripts-are-not-sufficient"></a>

### 为什么 `.ps1` 脚本不够用

PowerShell `.ps1` 脚本可以避免 Ctrl+C 问题，但有关键限制：

- `where.exe` 和 `which` 不会将 `.ps1` 文件识别为可执行文件
- 只能在 PowerShell 中工作，不能在 `cmd.exe`、Git Bash 或其他 shell 中工作
- 不能作为通用 shim 使用

<a id="architecture"></a>

## 架构

本 RFC 使用[目录布局 RFC](./directory-layout.md)中的 `<BIN>`、`<DATA>` 和 `<CACHE>` 根目录。

<a id="unix-symlink-based-unchanged"></a>

### Unix（基于符号链接——不变）

在 Unix 上，shims 是指向 `vp` 二进制文件的符号链接。二进制文件通过 `argv[0]` 检测工具名称：

```
<BIN>/
├── vp       → <DATA>/current/bin/vp     (symlink)
├── node     → <DATA>/current/bin/vp     (symlink)
├── npm      → <DATA>/current/bin/vp     (symlink)
├── npx      → <DATA>/current/bin/vp     (symlink)
├── vpx      → <DATA>/current/bin/vp     (symlink)
└── vpr      → <DATA>/current/bin/vp     (symlink)
```

<a id="windows-trampoline-exe-files"></a>

### Windows（跳板 `.exe` 文件）

```
<BIN>/
├── vp.exe       # Trampoline executable
├── vp.shim      # Directory-layout sidecar for vp.exe
├── node.exe     # Trampoline executable
├── node.shim    # Directory-layout sidecar for node.exe
├── npm.exe      # Trampoline executable
├── npm.shim     # Directory-layout sidecar for npm.exe
└── ...

<DATA>/current/bin/
├── vp.exe       # Main CLI binary
└── vp-shim.exe  # Trampoline template
```

每个跳板都是 `vp-shim.exe` 的副本。每个副本都有一个与其文件主名相同的 sidecar。例如，`node.exe` 会读取 `node.shim`。工具名称不会存储在 sidecar 中。

拆分布局的 sidecar 格式如下：

```text
vite-plus-shim-v1
layout=split
data=C:\Users\alice\AppData\Local\vite-plus\data
cache=C:\Users\alice\AppData\Local\vite-plus\cache
```

使用 `VP_HOME=C:\Tools\vite-plus` 的安装采用单根布局：

```text
vite-plus-shim-v1
layout=single-root
data=C:\Tools\vite-plus
cache=C:\Tools\vite-plus\cache
```

必须使用准确的 `vite-plus-shim-v1` 标头。跳板和所有权检查会拒绝未版本化的 sidecar。sidecar 是布局的事实来源，同时也记录相邻的可执行文件由 Vite+ 所有。

**注意**：通过 `npm install -g` 安装的包仍然使用 `.cmd` 包装器，因为它们缺少 `PackageMetadata`，并且需要直接指向 npm 生成的脚本。

<a id="implementation"></a>

## 实现

<a id="crate-structure"></a>

### Crate 结构

```
crates/vp_trampoline/
├── Cargo.toml           # Package settings
└── src/
    ├── main.rs          # Runtime selection and portable implementation
    ├── win.rs           # Raw Win32 implementation
    ├── win/startup.rs   # MSVC entry point, allocator, and panic handler
    └── cmdline.rs       # Portable parsers and tests
```

Vite+ 会为每个工具复制一份 shim。为了让每个副本保持小巧，[工作区](../Cargo.toml)为 `vp_trampoline` 设置了 `opt-level = "z"`，并在发布构建中使用 `lto = "fat"`、`codegen-units = 1`、`strip = "symbols"` 和 `panic = "abort"`。

在 Windows 上，使用稳定版 Rust 从工作区根目录构建 shim。

```bash
cargo build --release -p vp_trampoline
```

<a id="trampoline-binary"></a>

### 跳板二进制文件

跳板程序没有 Cargo 依赖。它使用 `extern "system"` 声明所需的 KERNEL32 中的 Win32 函数。诊断信息使用 `WriteFile` 和一个小型十进制格式化器。

在 Windows 上，`win::run` 执行以下步骤。

1. `GetModuleFileNameW` 返回 shim 路径和工具名称。代码将 `.exe` 扩展名替换为 `.shim`，以查找 sidecar。
2. `CreateFileW` 和 `ReadFile` 读取 UTF-8 sidecar。`GetFullPathNameW` 将长路径转换为绝对路径。随后代码添加 `\\?\` 驱动器前缀或 `\\?\UNC\` 网络前缀。解析器要求存在版本化标头，并接受 `single-root` 和 `split` 布局。
3. `SetEnvironmentVariableW` 设置目录布局。单根指针会设置 `VP_HOME`。拆分指针会移除 `VP_HOME`。代码会设置 `VP_DATA_DIR`、`VP_BIN_DIR` 和 `VP_CACHE_DIR`。工具 shim 还会设置 `VP_SHIM_TOOL`。它们会保留 `VP_PATH_INJECTED_TOOLS`，以便复用特定工具的 PATH。
4. 子命令行以 `"<DATA>\current\bin\vp.exe"` 开始。代码会将原始的 `GetCommandLineW` 文本追加到程序参数之后。它使用 MSVC 的 `argv[0]` 规则。引号会开始或结束引用模式。反斜杠不会转义字符。这样可以保留调用方传入的完整 UTF-16 参数文本。
5. `SetConsoleCtrlHandler` 安装一个忽略 Ctrl+C 和 Ctrl+Break 的处理器。子进程会处理这些事件。
6. `CreateProcessW` 使用继承的句柄和启动信息启动子进程。负载和 sidecar 路径使用相同的扩展长度规范化。如果父进程重定向标准 I/O，代码会使标准句柄可继承。它会在 `CreateProcessW` 之前执行此操作，与 uv-trampoline 和 distlib 的做法一致。
7. `AssignProcessToJobObject` 会将子进程绑定到跳板进程，使两者一同结束。参阅[终止进程](#termination)。
8. `WaitForSingleObject` 等待子进程。`GetExitCodeProcess` 读取其退出码。`ExitProcess` 原样返回该退出码。

对于关键的启动失败，跳板会报告失败的操作和适用的路径。如果 Windows 提供了错误代码，它也会包含该错误代码。如果缺少 `vp.exe`，它会提示用户重新安装 Vite+ 或运行 `vp env setup`。

非 Windows 实现使用 `std::process::Command`。可移植测试使用相同的 sidecar 解析器。Unix shims 是符号链接，不使用此二进制文件。解析器会拒绝缺失、格式错误和未版本化的 sidecar。它不会根据目录路径推断布局。

<a id="windows-release-runtime"></a>

### Windows 发布版运行时

即使使用 `panic = "abort"`，Rust 的[默认 panic 钩子](https://doc.rust-lang.org/std/panic/fn.set_hook.html)也包含格式化和回溯支持。为了让每个 shim 都省去这部分代码，Windows MSVC 发布构建使用 `#![no_std]` 和 `#![no_main]`，搭配稳定版 Rust 预编译的 `core` 和 `alloc` crate。无需使用 nightly 特性或 `build-std`。

[`win/startup.rs`](../crates/vp_trampoline/src/win/startup.rs) 实现了 shim 所需的运行时功能。

- **启动。** `mainCRTStartup` 在调用 `win::run` 前初始化 [MSVC 安全 Cookie](https://learn.microsoft.com/en-us/cpp/c-runtime-library/reference/security-init-cookie)。shim 链接 `vcruntime` 和 `ucrt`，以支持编译器生成的 `memcpy`、`memcmp` 和 `wcslen` 等调用。
- **分配。** `HeapAlloc` 和 `HeapFree` 让 shim 可以在 Windows 进程堆上扩展 `Vec<u8>` 和 `Vec<u16>` 缓冲区。
- **panic 处理。** 发生 panic 或分配失败时，shim 会在不分配内存的情况下写入固定消息，并以状态码 1 退出。普通启动错误保留详细的诊断信息。

此运行时要求使用 `panic = "abort"` 和动态 MSVC C 运行时（CRT）。测试、默认调试构建和静态 CRT 构建使用 `std`。

<a id="environment-variables"></a>

### 环境变量

sidecar 控制由 `vp.exe` 继承的目录环境：

| 变量                     | 适用情况               | 跳板操作                                         |
| ------------------------ | ----------------------- | ------------------------------------------------------ |
| `VP_HOME`                | 单根布局               | 从 sidecar 数据根目录设置所有 Vite+ 目录         |
| `VP_HOME`                | 拆分布局               | 移除该值，使其无法覆盖单独的根目录               |
| `VP_DATA_DIR`            | 拆分布局               | 设置负载和状态根目录                             |
| `VP_BIN_DIR`             | 拆分布局               | 设置包含 shim 的目录                             |
| `VP_CACHE_DIR`           | 拆分布局               | 设置缓存根目录                                   |
| `VP_SHIM_TOOL`           | 工具 shim，`vp` 除外   | 选择用于 shim 分派的指定工具                     |
| `VP_PATH_INJECTED_TOOLS` | 工具 shim               | 保留已经注入 PATH 的工具                         |

<a id="ctrlc-handling"></a>

### Ctrl+C 处理

trampoline 安装一个返回 `TRUE`（1）的控制台控制处理器：

1. 当按下 Ctrl+C 时，Windows 会向**同一控制台组中的所有进程**发送 `CTRL_C_EVENT`
2. trampoline 的处理器返回 1（TRUE）→ trampoline 保持存活
3. 子进程（`vp.exe` → Node.js）接收到**同样的**事件
4. 子进程决定如何处理它（通常会优雅退出）
5. trampoline 检测到子进程退出并传播其退出码

**不会出现 “Terminate batch job?” 提示**，因为这里没有使用批处理文件。

<a id="termination"></a>

### 终止进程

进程管理器只会停止自身启动的进程。Windows 不会停止该进程的子进程，因此如果不做额外处理，`vp.exe` 和工具会继续运行（[#4170](https://github.com/voidzero-dev/vite-plus/issues/4170)）。

跳板进程和 `vp.exe` 都会将各自的直接子进程放入一个[作业对象](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects)，并持有唯一的句柄。进程结束时，即使是通过 `TerminateProcess` 终止，Windows 也会关闭该句柄。作业对象有两项限制：

- `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` 会在关闭句柄时结束子进程。跳板进程结束会结束 `vp.exe`，而 `vp.exe` 结束会终止工具。
- `JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK` 允许子进程自行启动的进程留在作业对象之外。`vp implode` 的辅助程序、后台更新检查以及工具启动的守护进程，可以在命令结束后继续运行。

[uv](https://github.com/astral-sh/uv/blob/6e3fabd5a85bd9b977fcc6a13ca1ccd61e37ffcc/crates/uv-windows/src/job.rs#L127-L128) 和 Node.js 使用的 [libuv](https://github.com/libuv/libuv/blob/v1.52.1/src/win/process.c#L92-L96) 设置了相同的限制。Windows 如果拒绝创建作业，命令会继续运行，不依赖作业对象。

`vp.exe` 会在工具 Shim 以及通过 Node.js 运行的命令（例如 `vp dev`）中采用这种处理。软件包管理命令（例如 `vp install`）、带 `--node` 或 `--package-manager` 的 `vp env exec`，以及打包后的 `vp sync-versions` 不使用这种处理。

工具会立即终止，类似 Unix 上的 `SIGKILL`，因此无法自行清理。工具稍晚于启动进程结束，所以端口可能还会被短暂占用。

Ctrl+C 和关闭控制台窗口不依赖此作业对象。两个进程都会忽略 Ctrl+C。关闭窗口时，控制台宿主会[先通知最新的进程](https://github.com/microsoft/terminal/blob/v1.24.10921.0/src/server/ProcessList.cpp#L214-L216)，并给它留出结束时间，以便工具能在启动器结束前清理资源。

<a id="integration-with-shim-detection"></a>

### 与 Shim 检测的集成

`shim/mod.rs` 中的 `detect_shim_tool()` 会先检查 `VP_SHIM_TOOL`，然后才检查 `argv[0]`：

```
Trampoline (node.exe + node.shim)
  → loads the recorded directory layout
  → sets VP_SHIM_TOOL=node and the directory variables
  → preserves VP_PATH_INJECTED_TOOLS
  → spawns <DATA>/current/bin/vp.exe with the original argument tail
    → detect_shim_tool() reads env var → "node"
    → dispatch("node", args)
    → 解析 Node.js 版本，执行真实的 node
```

<a id="running-exe-overwrite"></a>

### 运行中的 exe 覆盖

当通过 trampoline（`<BIN>/vp.exe`）调用 `vp env setup --refresh` 时，trampoline 仍在运行。Windows 不允许覆盖正在运行的 `.exe`。解决方案：

1. 将现有的 `vp.exe` 重命名为 `vp.exe.<unix_timestamp>.old`
2. 将新的 trampoline 复制为 `vp.exe`
3. 尽力清理 bin 目录中所有 `*.old` 文件

<a id="upgrade-refresh"></a>

### 升级刷新

在 `vp upgrade` 期间，在 `current` 链接切换到新版本后，会调用 `vp env setup --refresh` 来重新生成所有 trampoline `.exe` 文件。这样可确保当版本之间的 trampoline 二进制文件（`vp-shim.exe`）发生变化时，所有 shims 都能获取到新版本：

1. **Core shims**（`vp.exe`、`node.exe`、`npm.exe`、`npx.exe`、`vpx.exe`、`vpr.exe`）由标准的 `--refresh` 逻辑刷新。
2. **Package shims**（例如通过 `vp install -g` 安装的 `tsc.exe`、`eslint.exe`）会通过扫描 `<DATA>/bins/`，查找 `source: Vp` 的 `BinConfig` 条目来发现，并将每个 `.exe` 替换为新的 trampoline。

通过 npm 拦截安装的包 shims（`source: Npm`）使用的是 `.cmd` 包装器，而不是 trampoline `.exe` 文件，因此不受此刷新影响。

此外，重新安装全局包（`vp install -g <pkg>`）时总会重新复制当前 trampoline，因此即使没有完整升级，shim 也能保持最新。

<a id="distribution"></a>

### 分发

trampoline 二进制文件（`vp-shim.exe`）与 `vp.exe` 一起分发：

```
<DATA>/current/bin/
├── vp.exe          # Main CLI binary
└── vp-shim.exe     # Trampoline template (copied as shims)
```

包含于：

- 平台 npm 包（`@voidzero-dev/vite-plus-cli-win32-x64-msvc`）
- 发布工件（`.github/workflows/release.yml`）
- `install.ps1` 和 `install.sh`（本地开发与下载路径均包括）
- 升级路径中的 `extract_platform_package()`

### Pre-Trampoline Release Fallback

在安装一个不含 trampoline 的旧版本（包中没有 `vp-shim.exe`）时：

- `install.ps1` 会回退为创建 `.cmd` + shell 脚本包装器
- 会移除较新安装中残留的 trampoline `.exe` shims（在 Windows PATH 上，`.exe` 优先于 `.cmd`）

<a id="comparison-with-other-windows-launchers"></a>

## 与其他 Windows 启动器的比较

与 Posy 一样，Vite+ 使用 Windows 进程堆来存储可增长的缓冲区。与 Bun 一样，Vite+ 会在 CI 中检查可执行文件的大小。

| 启动器 | 实现方式 | 对 Vite+ 的启示 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| [Hermetic Launcher][hermetic] | 在[稳定版 Rust][hermetic-build] 上通过[固定大小的内存区][hermetic-allocator]使用 `no_std`、`no_main` 和 `alloc`。 | 进程堆允许缓冲区增长，不受固定内存区的大小限制。 |
| [Posy][posy] | 使用 `no_std`、进程堆和自定义 panic 处理程序。其[构建说明][posy-build]使用 nightly。 | 相同的堆 API 可与稳定版 Rust 预编译的 `core` 和 `alloc` 配合使用。 |
| [uv][uv] | 脚本启动器内嵌 Python 代码。uv 在 nightly 上启用[立即中止][uv-profile]并[重新构建 `std`][uv-build]。 | 两者都使用自定义入口点，将 Ctrl+C 留给子进程处理，并转发其退出码。Vite+ 提供自己的 panic 处理程序。 |
| [Bun][bun] | 避免堆分配，并在 nightly 上重新构建 `core` 和编译器内置函数。[CI][bun-ci] 检查导入并强制执行 16 KiB 的大小上限。 | Vite+ 保留 `Vec`，用于处理变长路径、配套文件和 UTF-16 命令行。 |
| [Scoop Shim][scoop] | 从相邻的 `.shim` 文件读取目标，并[针对体积优化 Rust 构建][scoop-profile]。 | Vite+ 在配套文件中记录目录布局，因此同一个模板可以在升级过程中跟随 `current`。 |
| [pnpm][pnpm] | 在配套文件旁创建原生 CLI 的硬链接或副本。 | 硬链接可以节省同一卷上的磁盘空间。可执行文件大小保持不变，升级时需要刷新链接。 |

[uv 控制台启动器](#size-measurements)[uv-binaries]在 x64 上为 43.5 KiB，在 ARM64 上为 44 KiB。[Bun 的 CI][bun-ci] 报告约为 8 KiB。[Scoop][scoop] 报告其 Rust 版在 x64 上为 138 KB，在 ARM64 上为 134 KB。这些启动器的功能和工具链各有不同。[Vite+ 的测量结果]单独考察了运行时和启动方式选择的影响。

[hermetic]: https://github.com/hermeticbuild/hermetic-launcher/blob/binaries-20261215/runfiles-stub/src/main.rs
[hermetic-build]: https://github.com/hermeticbuild/hermetic-launcher/blob/binaries-20261215/MODULE.bazel
[hermetic-allocator]: https://github.com/hermeticbuild/hermetic-launcher/blob/binaries-20261215/runfiles-stub/src/allocator.rs
[posy]: https://github.com/njsmith/posy/blob/dda22e6f90f5fefa339b869dd2bbe107f5b48448/src/trampolines/windows-trampolines/posy-trampoline/src/runtime.rs
[posy-build]: https://github.com/njsmith/posy/blob/dda22e6f90f5fefa339b869dd2bbe107f5b48448/src/trampolines/windows-trampolines/posy-trampoline/README.md#L70-L95
[uv]: https://github.com/astral-sh/uv/blob/6e3fabd5a85bd9b977fcc6a13ca1ccd61e37ffcc/crates/uv-trampoline/README.md
[uv-build]: https://github.com/astral-sh/uv/blob/6e3fabd5a85bd9b977fcc6a13ca1ccd61e37ffcc/crates/uv-trampoline/.cargo/config.toml
[uv-profile]: https://github.com/astral-sh/uv/blob/6e3fabd5a85bd9b977fcc6a13ca1ccd61e37ffcc/crates/uv-trampoline/Cargo.toml
[uv-binaries]: https://github.com/astral-sh/uv/tree/6e3fabd5a85bd9b977fcc6a13ca1ccd61e37ffcc/crates/uv-trampoline-builder/trampolines
[bun]: https://github.com/oven-sh/bun/blob/c5362f7e84a001401b7ea9a993a094796add624b/scripts/build/rust.ts#L657-L744
[bun-ci]: https://github.com/oven-sh/bun/blob/c5362f7e84a001401b7ea9a993a094796add624b/scripts/build/binary-expectations.ts#L418-L445
[scoop]: https://github.com/ScoopInstaller/Shim/blob/eb3dbfa234af6d6771958327237a7405cc76883a/README.md
[scoop-profile]: https://github.com/ScoopInstaller/Shim/blob/eb3dbfa234af6d6771958327237a7405cc76883a/rust/Cargo.toml
[pnpm]: https://github.com/pnpm/pnpm/blob/2e89d8e18d36461a6f660321b2eabe14a56f8a46/pnpm/crates/cli/src/shim_dispatch/native_shim.rs#L1-L8

<a id="alternatives-considered"></a>

## 备选方案

<a id="_1-ntfs-hardlinks-rejected"></a>

### 1. NTFS 硬链接（已拒绝）

当 `vp upgrade` 切换 `current` 后，指向特定版本 `vp.exe` 的硬链接仍指向旧文件。如果仅对跳板程序模板建立硬链接，`<BIN>` 和 `<DATA>` 位于不同卷时仍需要回退到复制文件。

<a id="_2-windows-symbolic-links-rejected"></a>

### 2. Windows 符号链接（已拒绝）

需要管理员权限或开发者模式。对所有用户都不可靠。

<a id="_3-powershell-ps1-scripts-rejected"></a>

### 3. PowerShell `.ps1` 脚本（已拒绝）

`where.exe` 和 `which` 无法找到 `.ps1` 文件。只在 PowerShell 中可用。

<a id="_4-copy-vpexe-as-each-shim-rejected"></a>

### 4. 将 `vp.exe` 复制为每个 shim（已拒绝）

每个副本需要数 MB。跳板程序每个副本只需 14 KiB。

<a id="_5-windows-crate-for-ffi-rejected"></a>

### 5. 用 `windows` crate 做 FFI（已拒绝）

shim 已声明所需的 Win32 函数，包括 `SetConsoleCtrlHandler`。保留这些声明可以避免新增 Cargo 依赖。

## Size Measurements

[#3896](https://github.com/voidzero-dev/vite-plus/pull/3896) 移除了单独重新编译标准库的 nightly 构建。我们比较了[调整后的 Win32 启动器](https://github.com/voidzero-dev/vite-plus/tree/078d574f88ad3b6e4cabeedbdc714979e30cfbba/crates/vp_trampoline)的五种构建，它们都使用相同的配套文件解析器和启动诊断。我们使用稳定版 Rust 1.100.1、LLD 和[工作区发布设置](../Cargo.toml)交叉编译到 Windows MSVC 目标。每个大小都是打包前单个未压缩 `vp-shim.exe` 的长度。

| Rust 运行时 | 启动方式和 C 运行时（CRT） | x64 | ARM64 |
| ---------------------- | ------------------------------------------------ | -----------: | -----------: |
| `std` | Rust `main`，动态 CRT（基线） | 112,640 B | 108,544 B |
| `std` | 自定义入口点，动态 CRT | 101,376 B | 97,792 B |
| `std` | Rust `main`，静态 CRT（`+crt-static`） | 207,872 B | 194,560 B |
| `no_std` + `alloc` | Microsoft CRT 启动时调用 `extern "C" fn main` | 19,968 B | 19,456 B |
| **`no_std` + `alloc`** | **自定义 `mainCRTStartup`，动态 CRT** | **14,336 B** | **14,336 B** |

体积缩减主要来自移除 `std`。在 x64 上，仅更改入口点就能节省 11 KiB。改用 `no_std` 同时保留 Microsoft CRT 启动可节省 90.5 KiB。在此基础上，自定义入口点在 x64 上又节省了 5.5 KiB，在 ARM64 上又节省了 5 KiB。使用 Rust 1.92.0 时两个目标生成的文件也都是 14 KiB。

CI 会[检查 `vp-shim.exe` 的大小](../.github/scripts/check-trampoline-size.sh)，超过 **20 KiB（20,480 字节）**时失败。预留 6 KiB 的余量以应对编译器和链接器的差异。[原生 Windows x64 构建](https://github.com/voidzero-dev/vite-plus/actions/runs/49730636821/job/153195657957)生成的文件为 14,848 字节（14.5 KiB）。

如果将来某个依赖需要[完整的 CRT 初始化](https://learn.microsoft.com/en-us/cpp/build/reference/entry-entry-point-symbol?view=msvc-170)，我们可以保留 `no_std` 并让 CRT 调用 `extern "C" fn main`。这样由 CRT 负责安全 Cookie 初始化，在 x64 上距离 20 KiB 上限只剩 512 字节的余量。

较早的 x64 实现使用 `std::process::Command` 时为 221,696 字节，使用原始 Win32 调用和固定目录布局时为 105,984 字节。这些版本的启动行为有所不同。

<a id="remaining-options"></a>

### 剩余选项

- 提交可复现构建的跳板程序二进制文件。uv 使用 `/Brepro` 构建，并[在 CI 中逐字节比较二进制文件](https://github.com/astral-sh/uv/blob/6e3fabd5a85bd9b977fcc6a13ca1ccd61e37ffcc/.github/workflows/test-windows-trampolines.yml#L55-L60)。这样在代码审查时就能看到随项目分发的二进制文件发生了哪些变化。

<a id="references"></a>

## 参考

- [Issue #835](https://github.com/voidzero-dev/vite-plus/issues/835)：包含视频复现的原始功能请求
- [RFC：env-command](./env-command.md)：Shim 架构文档
- [RFC：upgrade-command](./upgrade-command.md)：升级／回滚流程
