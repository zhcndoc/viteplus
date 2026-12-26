# RFC: `vp check` 命令

## 概要

添加 `vp check` 作为内置命令，在一次调用中运行格式校验、lint（代码检查）和类型检查。它为 CI 和本地开发提供一个统一的“快速检查”命令，区别于诸如测试套件之类的“慢检查”。

## 动机

目前，执行完整的代码质量检查需要串联多个命令：

```bash
# 来自单体仓库模板的“ready”脚本：
vp fmt && vp lint --type-aware && vp run -r test && vp run -r build
```

痛点：

- **缺少单一命令** 来满足最常见的 pre-commit/CI 检查：“我的代码是否正确？”
- 用户需要记住在 lint 时传入 `--type-aware` 和 `--type-check`
- `&&` 串联模式脆弱且冗长
- 各项目之间缺少标准化的“check”工作流

### 快速 vs 慢速检查

- **快速检查**（秒）：类型检查 + lint + 格式校验——静态分析，不执行代码
- **慢速检查**（分钟）：测试套件（Vitest）——会执行代码

`vp check` 面向 **快速检查** 这一类别。明确不包含测试——请使用 `vp test` 来完成。

## 命令语法

```bash
# Run all fast checks (fmt --check + lint --type-aware --type-check)
vp check

# Auto-fix format and lint issues
vp check --fix
vp check --fix --no-lint    # Skip lint rules; configured type checks still run

# Disable specific checks
vp check --no-fmt
vp check --no-lint
```

### 选项

| 标志                               | 默认值 | 描述                                             |
| --------------------------------- | ------- | --------------------------------------------------------- |
| `--fix` | 关闭 | 自动修复格式和 lint 问题 |
| `--no-fmt` | 关闭 | 跳过格式化 |
| `--no-lint` | 关闭 | 跳过 lint 规则，保留已配置的 TypeScript 诊断 |
| `--quiet` | 关闭 | 仅报告错误，不报告警告 |
| `--deny-warnings` | 关闭 | 将 lint 警告视为错误 |
| `--no-error-on-unmatched-pattern` | 关闭 | 没有匹配的文件时不报错 |

类型感知规则和 TypeScript 诊断遵循 `vite.config.ts` 中的 `lint.options`。`vp create` 和 `vp migrate` 默认启用这两项设置：

```ts
export default {
  lint: {
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
};
```

`typeAware` 启用需要类型信息的规则，例如 `typescript/no-floating-promises`。`typeCheck` 还会启用 TypeScript 编译器诊断。可在配置中将任一选项设为 `false` 来禁用它。`vp check` 不提供 `--no-type-aware` 或 `--no-type-check` 标志。

### 文件路径参数

`vp check` 接受可选的尾随文件路径，这些路径会原样传递给 `fmt` 和 `lint`：

```bash
# 仅检查特定文件
vp check --fix src/index.ts src/utils.ts
```

当提供文件路径时：

- 这些路径会同时追加到 `fmt` 和 `lint` 子命令
- 在 `--fix` 模式下，会隐式启用 `--no-error-on-unmatched-pattern`，用于 `fmt` 和 `lint`，当所有提供的路径都被 ignorePatterns 排除时可避免错误。这是常见的 lint-staged 用例：暂存文件可能不会匹配工具特定的模式。
- 不带 `--fix` 时，未匹配的模式会被当作错误报告，除非显式传入 `--no-error-on-unmatched-pattern`。oxfmt 和 oxlint 都原生支持该标志。

这使得 lint-staged 能够无缝集成：

```json
"lint-staged": {
  "*.@(js|ts|tsx)": "vp check --fix"
}
```

lint-staged 会自动追加暂存的文件路径，因此 `vp check --fix` 例如会变成：`vp check --fix src/a.ts src/b.ts`。

## 行为

命令将 **按顺序** 运行，并采用 fail-fast 语义：

```
1. vp fmt --check                          (verify formatting, don't auto-fix)
2. vp lint                               (lint + configured type checking)
```

任一步骤失败，`vp check` 都会立即以非零退出码退出。

## CLI 输出

`vp check` 只应为**成功的阶段**打印**完成摘要**：

```text
pass: 所有 989 个文件都已正确格式化（423ms，16 个线程）
pass: 在 150 个文件中未发现警告、lint 错误或类型错误（452ms，16 个线程）
```

输出规则：

- 不要打印被委托的命令，例如 `vp fmt --check` 或 `vp lint --type-aware --type-check`
- 每个阶段在成功完成后只打印一行 `pass:`
- 仅在启用 `lint.options.typeCheck` 时，才在 lint 成功信息中提及类型检查
- 失败时，先打印可读的 `error:` 行，然后输出原始诊断信息，再输出一个空行，最后给出一句最终的总结句
- 使用 `--no-fmt --no-lint` 时，仅运行已配置的 TypeScript 诊断。如果没有任何检查处于启用状态，则报告错误。

示例失败输出：

```text
error: 检测到格式问题
src/index.js
steps.json

在 2 个文件中发现格式问题（105ms，16 个线程）。运行 `vp check --fix` 进行修复。
```

```text
error: 检测到 lint 或类型问题
...diagnostics...

在 2 个文件中发现 3 个错误和 1 个警告（452ms，16 个线程）
```

## 决策

### 双模式：校验与修复

默认情况下，`vp check` 是一个**只读的验证命令**。它永远不会修改文件：

- `vp fmt --check` 报告未格式化的文件（不自动格式化）
- `vp lint --type-aware --type-check` 报告问题（不自动修复）

这让 `vp check` 对 CI 来说是安全的、对本地开发来说行为可预测。

当传入 `--fix` 时，`vp check` 切换到**自动修复**模式：

- `vp fmt` 会自动格式化文件
- `vp lint --fix --type-aware --type-check` 会自动修复 lint 问题

这用一条命令替代了手动工作流 `vp fmt && vp lint --fix`。

### 不运行测试

`vp check` **不会**运行 Vitest。区分是有意为之：

- `vp check` = 快速静态分析（秒级）
- `vp test` = 测试执行（分钟级）。

## 实现架构

### Rust 全局 CLI

在 `crates/vp_global_cli/src/cli.rs` 的 `Commands` 枚举中添加 `Check` 变体：

```rust
#[command(disable_help_flag = true)]
Check {
    #[arg(trailing_var_arg = true, allow_hyphen_values = true)]
    args: Vec<String>,
},
```

通过委托路由：

```rust
Commands::Check { args } => commands::delegate::execute(cwd, "check", &args).await,
```

### NAPI 绑定

`packages/cli/binding/src/cli/types.rs` 的 `SynthesizableSubcommand` 中定义了 `Check` 变体。check 命令的编排逻辑位于独立模块 `packages/cli/binding/src/check/` 中，沿用 `exec/` 每个命令一个目录的模式：

- `check/mod.rs` — `execute_check()` 编排（按顺序运行 fmt + lint，处理 `--fix` 重新格式化）
- `check/analysis.rs` — 输出分析类型（`CheckSummary`、`LintMessageKind` 等）、解析器与格式化辅助函数

check 模块复用 `cli/resolver.rs` 和 `cli/execution.rs` 中的 `SubcommandResolver` 和 `resolve_and_capture_output` 来解析并运行底层 fmt/lint 命令。

### TypeScript 侧

`vp check` 复用 `resolve-lint.ts` 和 `resolve-fmt.ts`。

<a id="type-aware-backend"></a>

### 类型感知后端

有关设计理由、依赖变更和兼容性考量，请参阅[后端替换 RFC](./tsrs-lint-backend.md)。

Vite+ 内置 `tsrs`，它是 TypeScript 7 编译器的 Rust 移植版。`resolve-lint.ts` 选择内置的 `tsrs` 包，并通过 `OXLINT_TSGOLINT_PATH` 将其 `bin/tsrs-lint` 启动器传给 Oxlint。`vp lint` 和 `vp check` 使用同一个解析器。用户无需为默认后端设置环境变量。

启用 TypeScript 诊断后，此版本仅针对应用路径和忽略模式后由 Oxlint 选中的文件报告文件级错误。程序中的其他文件仍提供类型信息。对于不属于已发现的任何 tsconfig 的选中文件，则使用带有后备编译器选项的推断程序。

显式设置的 `OXLINT_TSGOLINT_PATH` 优先于解析器的默认值。由于 Oxlint 使用该环境变量选择类型感知后端，因此保留原名。

锁定的 tsrs 版本为 Vite+ 支持的所有平台提供了原生包，包括 Windows ARM64。所有平台都无需回退到 Go 实现。

切换后端时会保留现有的格式化阶段、lint 配置和失败处理方式。

### 关键文件

1. `crates/vp_global_cli/src/cli.rs` — `Check` 命令变体及路由
2. `packages/cli/binding/src/cli/types.rs` — 定义 `SynthesizableSubcommand::Check`，委托给 `check` 模块
3. `packages/cli/binding/src/check/mod.rs` — Check 命令编排（`execute_check`）
4. `packages/cli/binding/src/check/analysis.rs` — 输出解析与分析类型

## CLI 帮助输出

```
Run format, lint, and type checks

Usage: vp check [OPTIONS] [PATHS]...

Options:
      --fix              Auto-fix format and lint issues
      --quiet            Report errors without warnings
      --deny-warnings    Treat lint warnings as errors
      --no-fmt           Skip format check
      --no-lint          Skip lint rules; retain configured type checks
      --no-error-on-unmatched-pattern  Do not exit with error when no files match
  -h, --help             Print help
```

## 与现有命令的关系

| 命令                             | 用途                                          | 速度    |
| ----------------------------------- | ------------------------------------------------ | -------- |
| `vp fmt`                            | 格式化代码（自动修复）                           | 快速     |
| `vp fmt --check`                    | 校验格式                                | 快速     |
| `vp lint`                           | lint 代码                                        | 快速     |
| `vp lint --type-aware --type-check` | lint + 完整类型检查                        | 快速     |
| `vp test`                           | 运行测试套件                                   | 慢速     |
| `vp build`                          | 构建项目                                    | 慢速     |
| **`vp check`**                      | **fmt --check + lint --type-aware --type-check** | **快速** |
| **`vp check --fix`**                | **fmt + lint --fix --type-aware --type-check**   | **快速** |

使用 `vp check` 后，单体仓库模板的“ready”脚本将简化为：

```json
"ready": "vp check && vp run -r test && vp run -r build"
```

## 缓存

当 `vp check` 被用作 package.json 脚本（例如 `"check": "vp check"`）并通过 `vp run check` 执行时，它会像其他已合成的命令（`vp build`、`vp lint`、`vp fmt`）一样支持任务运行器缓存。

### 配置

在 `vite.config.ts` 中启用缓存：

```ts
export default {
  run: {
    cache: true,
  },
};
```

启用缓存后，第二次 `vp run check` 在输入未变化时会重放缓存输出：

```
$ vp check ◉ cache hit, replaying
pass: 所有 4 个文件都已正确格式化（105ms，16 个线程）
pass: 在 2 个文件中未发现警告或 lint 错误（452ms，16 个线程）
```

### 缓存键

检查命令的缓存指纹包含：

- **环境变量：** `OXLINT_TSGOLINT_PATH`（显式覆盖后端会影响 lint 行为）
- **输入文件：** 通过 fspy 自动跟踪，排除：
  - `node_modules/.vite/task-cache/**` — 每次运行后会变化的任务运行器状态文件

这些排除项由 `packages/cli/binding/src/cli/resolver.rs` 中的 `check_cache_inputs()` 定义。

### 与 `vp fmt` / `vp lint` 的不同点

任务脚本中出现 `vp fmt` 或 `vp lint` 时，命令处理程序会将其解析为底层二进制文件（例如 `node path/to/oxfmt.mjs`）。`vp check` 命令有所不同，它是一个在内部编排 fmt 和 lint 的复合命令，因此会以完整的 `vp check` 子进程运行。这意味着 fspy 会跟踪 `vp` CLI 进程本身，因此需要排除 `.vite/task-cache`。

## 与其他工具的对比

| 工具              | 范围                              |
| ----------------- | ---------------------------------- |
| `cargo check`     | 仅进行类型检查                 |
| `cargo clippy`    | 仅进行 lint                          |
| **`biome check`** | **格式化 + lint（最接近的对应）** |
| `deno check`      | 仅进行类型检查                 |

## 快照测试

CLI 用例位于 `crates/vp_cli_snapshots/tests/cli_snapshots/fixtures/` 中。每个用例都使用 `snapshots.toml` 和一份已记录的 Markdown 快照。

| 测试夹具 | 覆盖范围 |
| ------------------------- | ------------------------------------------------------ |
| `check_pass_typecheck` | 格式化、lint 和已配置的类型检查 |
| `check_fmt_fail` | 格式化失败时停止执行命令 |
| `check_no_fmt` | 仅运行 lint，不进行格式化 |
| `check_no_lint_typecheck` | 仅检查类型，不运行 lint 规则 |
| `check_oxlint_env` | 显式指定的后端路径覆盖内置默认值 |
| `check_cache_enabled` | 第二次运行 `vp run check` 时重放缓存的输出 |
| `oxlint_typeaware` | 类型感知任务缓存会跟踪导入的类型文件 |

按照[快照运行器说明](../crates/vp_cli_snapshots/tests/cli_snapshots/README.md)运行或更新这些用例。
