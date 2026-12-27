# RFC: Run TypeScript Scripts with `vpx`

- 状态：已在 [#2936](https://github.com/voidzero-dev/vite-plus/pull/2936) 实现；CI 覆盖 Linux、macOS 和 Windows 上的 Node.js 22、24 和 26。[通配导入](#glob-imports)于 [#3566](https://github.com/voidzero-dev/vite-plus/pull/3566) 实现
- Related: [`vpx` command](./vpx-command.md), [JavaScript runtime management](./js-runtime.md), [CLI bundling](../packages/cli/BUNDLING.md), [Core binding resolution](./core-binding-resolution.md)
- Upstream: [oxc-node](https://github.com/oxc-project/oxc-node) at the revision in [the upstream pins](../packages/tools/.upstream-versions.json), vendored and compiled into the Vite+ native binding, as Rolldown is
- Prior art: [tsx](https://github.com/privatenumber/tsx) 4.23.15

## Summary

`vpx` runs a script file directly:

```bash
vpx ./scripts/seed.ts --dry-run
```

When the command names a script, `vpx` runs it on the project's managed Node.js with the oxc-node loader preloaded, instead of resolving a package binary:

```
vpx ./seed.ts args  ──►  node --require …/vite-plus/dist/script-preload.cjs
                              --import file:///…/vite-plus/dist/script-register.js ./seed.ts args
```

加载器的原生部分编译进 Vite+ 绑定，JavaScript 部分随 `vite-plus/dist` 发布。Node.js 无法剥离的 TypeScript 语法（枚举、命名空间、参数属性、装饰器、`accessor` 字段和 JSX）无需依赖 `tsx` 即可使用，tsconfig `paths`、`.js` → `.ts` 导入、TypeScript 依赖以及 ESM/CJS 互操作也是如此。软件包二进制文件的执行方式（`vpx eslint .`）保持原样。项目本地的 `vpx` 可执行文件可以让 `package.json` 脚本在没有全局 CLI 的情况下运行。

## Motivation

Repositories use `tsx` to run `scripts/*.ts`. Vite+ manages the Node.js version and ships the rest of the toolchain, but running a TypeScript file meant adding `tsx` (esbuild, two processes), downloading it through `vpx tsx`, or settling for `vp node` and Node.js type stripping, which only erases syntax: no enums, decorators, JSX, tsconfig `paths`, or TypeScript in `node_modules`. VoidZero maintains oxc-node, an Oxc-based loader that this repository and Rolldown already use for their own scripts. Exposing it through `vpx` gives users a tsx equivalent with no extra dependency, on the project-pinned Node.js.

## Goals

1. `vpx <script>` runs `.ts .mts .cts .tsx .js .mjs .cjs .jsx` files with full TypeScript syntax, tsconfig `paths`, `.js` → `.ts` imports, and both module systems.
2. Scripts run on the Node.js that `vp node` would select; the project-local bin runs them on the Node.js that started it.
3. On Unix, one process: exit codes, signals, stdio, and `process.ppid` behave as with `node`.
4. Node.js options (`--watch`, `--inspect`, `--env-file=`, `--test`, `--import`) are forwarded.
5. `#!/usr/bin/env vpx` works for files that keep a script extension.
6. The loader ships inside `vite-plus`: no new npm package, no user dependency.
7. `vpx <script>` works from a project-local `vite-plus` without the global CLI.
8. Package-binary behavior of the global `vpx` is unchanged.
9. 脚本可以使用 Vite 的 `import.meta.glob` 配合相对模式。当匹配文件被创建或删除时，`vpx --watch` 会重新运行脚本（[通配导入](#glob-imports)）。

## Non-Goals

Type checking (`vp check`); a TypeScript REPL or TypeScript in `-e`/`-p` or `--check`; a programmatic API (see [Future Enhancements](#future-enhancements)); an on-disk transform cache; `target` downleveling; Bun and Deno. The public `node --import vite-plus/register` entry is specified in the [preload RFC](./script-import-loader.md).

## Command Syntax

```bash
vpx [VPX_OPTIONS] [NODE_OPTIONS] <script> [args...]
```

- `VPX_OPTIONS`: the existing `vpx` options plus `--tsconfig <path>` and `-v/--version`. `-p/--package` and `-c/--shell-mode` select package mode, so combining them with a script is an error. `-s/--silent` is accepted; script mode prints no Vite+ output either way.
- `NODE_OPTIONS`: tokens starting with `-` between the `vpx` options and the script, forwarded to Node.js verbatim, except two that `vpx` takes out: `--tsconfig` (`vpx --inspect --tsconfig x.json ./a.ts`) and `--watch` (see [Watch Mode](#watch-mode)).
- `<script>` and `[args...]`: passed to Node.js unchanged. Tokens after the script, including `--`, belong to the script.

`vpx` options are parsed first, so `-p`, `-c`, `-h`, and `-v` keep their `vpx` meaning; Node.js has the long forms, and `vp node --version` prints the Node.js version. `vpx --version` prints the same report as `vp --version`.

When the first positional token starts with `-` and no script follows, `vpx` forwards the arguments to Node.js with the loader: `--eval`, `--print`, `--check ./a.ts`, `-` (stdin), `--inspect` (REPL). The loader does not transform eval or REPL input, and Node.js reads a `--check` file without it, as with tsx. The help text lives in `VPX_HELP` in `crates/vp_global_cli/src/commands/vpx.rs` and the `command_vpx_pnpm*` snapshots.

`--watch` among the Node.js options runs oxc-node's watcher instead of Node.js' own watch mode (see [Watch Mode](#watch-mode)). Its options are oxc-node's (`--include`, `--exclude`, `--clear-screen`, `--kill-signal`, `--kill-timeout`, `--rerun-on-enter`, `--poll`), which also accept `tsx watch`'s `--ignore` and `--no-cache` and the Node.js watch mode options `--watch-preserve-output` and `--watch-kill-signal`, and `vpx --watch --help` prints them. They go among the Node.js options, and detection knows which of them take a value (`watchOptionsWithValue` in the shared table), so `vpx --watch --exclude ./gen.ts ./main.ts` runs `main.ts`. `vpx watch` stays package mode, so it still runs the npm package `watch`.

## Script Detection

由于脚本路径可能包含 `@`，检测会先于软件包说明符解析。检测决定运行模式和用于检查缺失文件的参数；只会移除 `--tsconfig` 与 `--watch`，以及为[监视器](#watch-mode)合并参数值，其他参数保持原样。

```text
after parsing vpx options, let T = positional[0]

if T starts with '-':                      # Node.js invocation; a leading option never named a package bin
    script = first token after the Node.js options (the token after `--`, or `-` for stdin),
             skipping the value of options that take one (every `--option=...` that
             `node --help` lists on 22, 24, and 26: --import, --require, --env-file, -r, …,
             the hidden --security-revert, and the watcher's --include, --exclude, --ignore,
             --kill-signal, --kill-timeout; not --config-file, which takes a path only after `=`)
    a bare --experimental-config-file takes the next token only when it ends in .json:
             older releases take a separate config path, and 24.19, 26.1, and later read
             the bare flag as node.config.json; a .json file cannot be the script
    after -e, --eval, -p, -pe, --print, --run, --test, --bench, or --vfs-load, no token
             is a script: Node.js runs that code, package script, or mount, or takes test
             or benchmark files and globs
    option names match with `_` for `-` (--redirect_warnings), as Node.js accepts
    script is a missing explicit path with a script extension → error
    --watch or --watch-path among the options → the watcher (--watch removed)
    otherwise → forward to Node.js as-is
elif is_script(T):
    script = T
else:
    package mode (existing lookup chain, unchanged)

is_script(token):
    explicit = token starts with ./ ../ / (Windows: .\ ..\ X:\ \\)
    ext      = token ends with .ts .mts .cts .tsx .js .mjs .cjs .jsx
    ext && cwd/token is a regular file   → script
    ext && (explicit || TS extension)    → error (never a package)
    explicit && cwd/token does not exist → error "Script not found"
    explicit && regular file whose shebang line invokes vpx → script
    otherwise                            → not a script

an error is "Script is a directory" when cwd/token is a directory, else "Script not found"
```

After Node.js options, only a missing explicit path is an error: a bare name may be the value of an option the skip list lacks, and that position never falls back to a package, so a wrong guess only moves the check to Node.js. Both CLIs declare the same lists and run the shared cases in `crates/vp_global_cli/src/commands/vpx_script_cases.json`.

| Invocation                                 | Mode    | Reason                                                     |
| ------------------------------------------ | ------- | ---------------------------------------------------------- |
| `vpx ./scripts/seed.ts`                    | script  | Explicit path with a script extension                      |
| `vpx scripts/seed.ts`                      | script  | The file exists                                            |
| `vpx seed.ts` (no such file)               | error   | TypeScript extension; never a package name                 |
| `vpx ./bin/missing` (no such path)         | error   | Explicit path, even without an extension                   |
| `vpx ./tools.ts` (a directory)             | error   | "Script is a directory"                                    |
| `vpx highlight.js` (no such file)          | package | Bare name with a JS extension and no file                  |
| `vpx ./@scope/tool.ts`                     | script  | Detection runs before `@version` parsing                   |
| `vpx --import ./setup.ts ./main.ts`        | script  | `./setup.ts` is the value of `--import`                    |
| `vpx --eval 'console.log(1)'`              | node    | No script token; forwarded with the loader                 |
| `vpx --eval '…' ./missing.ts`              | node    | After `--eval`, `./missing.ts` is an argument              |
| `vpx /abs/bin/tool` (`#!/usr/bin/env vpx`) | script  | Shebang guard; otherwise `vpx` would exec itself in a loop |
| `vpx ./deploy.sh`                          | package | No script extension; runs as a program, without the loader |
| `vpx --watch ./server.ts`                  | watcher | `--watch` runs oxc-node's watcher, not Node.js' watch mode |
| `vpx watch ./server.ts`                    | package | `watch` is the npm package of that name                    |

## Execution Model

```text
vpx ./scripts/seed.ts --dry-run
 ├─ parse vpx options (--tsconfig, -s, -v, -h; -p/-c select package mode)
 ├─ detect script ── package ──► existing chain: node_modules/.bin → global → PATH → dlx
 ├─ resolve loader: <project vite-plus>/dist, else <global vite-plus>/dist
 ├─ env: prepend every node_modules/.bin (cwd → root); set or clear VP_SCRIPT_TSCONFIG
 └─ core `node` shim dispatch (same runtime selection as `vp node`)
        └─ execve: node --require <dist/script-preload.cjs> --import <file URL of dist/script-register.js>
                        [NODE_OPTIONS] ./scripts/seed.ts --dry-run
```

### Runtime and Process

Script mode hands the argv to the core `node` shim path (`crates/vp_global_cli/src/shim/dispatch.rs`), which `vp node` also uses: project version resolution, `VP_BYPASS`, and inherited runtimes inside `vp run`. In system-first mode it first repeats the shell's PATH lookup, as `vp node` does, and runs the system Node.js found before any Vite+ shim.

On Unix, `exec_tool` replaces the `vpx` process with `node` through `execve`; no parent remains, so no IPC, signal relay, or exit-code translation is needed. On Windows, the `vpx.exe` trampoline starts `vp.exe`, which spawns `node` and waits, as for every shim; exit codes and Ctrl+C follow the existing `node` shim behavior.

### Loader Entries

Two entries in `vite-plus/dist`, passed together:

1. `--require <dist/script-preload.cjs>`（CommonJS，来自 `packages/cli/src/script-preload.ts`）。它在所有用户的 `--require` 或 `--import` 之前运行，因此可以用 `--require ./setup.ts` 预加载。它会检查 Node.js 版本，若不满足 `^22.18.0 || ^24.11.0 || >=26.0.0`（`engines.node` 范围），便报 Vite+ 错误并退出。随后通过 `packages/cli/binding/index.cjs` 加载原生绑定，调用 `initializeLoader()` 与 `setTransformDeps('typescript')`，启用源码映射，安装 oxc-node 的 CommonJS 解析器和 pirates CommonJS 钩子，并在 Node.js 22.22.3+、24.11.1+ 和 26 上使用 `module.registerHooks()` 注册线程内 ESM 钩子。
2. `--import <file URL of dist/script-register.js>` (ESM). On older 22.x and 24.x it registers the off-thread hooks (`dist/script-esm-hooks.js`) with `module.register()`, which Node.js 22 cannot call while a `--require` is loading. On every version, an `--import` also routes the entry point through the ESM loader, where the hooks decide each file's module format.

The in-thread hooks start about twice as fast as a hooks thread, and Node.js 25.9+ deprecates `module.register()` (DEP0205). They need nodejs/node#59011 (22.19, 24.5) and nodejs/node#59929 (22.22.3, 24.11.1); tsx switches at the same releases. Upstream oxc-node waits for 26.2 for nodejs/node#62920, which only affects load hooks that return CommonJS source; these hooks do that only when another hook supplied it (see [Known Limitations](#known-limitations)).

### CLI/Loader Contract

The contract is the two flags plus the `VP_SCRIPT_TSCONFIG` environment variable, and `node <dist/script-watch.js> <watcher args>` for `--watch`. The global `vp` may be newer or older than the project's `vite-plus`, so it stays stable: new behavior goes into the loader entries, not into new argv. A contract change gets new entry file names, so a `vp` that does not know them falls back to the global loader, as it does for a project too old to ship them. `vpx_script.rs` points readers here for this.

The loader is resolved from the project's `vite-plus` first (`JsExecutor::resolve_local_vite_plus_package_dir`), when its `dist/` has both entries (all three for `--watch`), and from the global install second (`JsExecutor::get_scripts_dir()`), following the global CLI's JS-entry delegation. Teams and CI then run the loader and binding pinned in their lockfile. A project `vite-plus` from before the watcher keeps running `vpx <script>` itself and takes the watcher and its loader from the global install.

### Watch Mode

`vpx --watch <script>` 不会使用 Node.js 自带的监视模式。检测会从 Node.js 选项中移除 `--watch` 并标记该调用，两个 CLI 随后都用余下的参数运行 `dist/script-watch.js`（由 `packages/cli/src/script-watch.ts` 构建）。它将引入的 `oxc-node/packages/cli/src/watch` 中的 oxc-node 监视器（来自 `@oxc-node/cli/watch` 的 `runWatch`）捆绑起来，并调用 `runWatch(process.argv.slice(2), { name: 'vpx --watch', loaderArgs, ignoreDirs, globMatcher })`。`loaderArgs` 是当前 `dist/` 中的两个加载器标志，让监视器和加载器始终来自同一份 `vite-plus`。`ignoreDirs` 就是这份 `vite-plus` 包，因为它的加载器文件和绑定会出现在模块图中。`globMatcher` 用来测试文件是否匹配 `import.meta.glob` 模式（见[监视模式下的重启](#restarts-in-watch-mode)）。名称用于帮助、错误和 `[vpx]` 日志。vpx 侧修改后，oxc-node 监视器仍按发布时的方式运行。

- The global `vpx` runs `node <dist>/script-watch.js <args>` through the same `node` shim path as a script, so the watcher gets the Node.js `vp node` selects and, on Unix, the PID of `vpx`. The project-local bin imports the entry in its own process, after putting `node_modules/.bin` first on `PATH`. Either way the watcher process starts the script with `process.execPath`, so there is one process above the script, as Node.js' watch mode had.
- `--tsconfig` works as for a script: the CLIs set or clear `VP_SCRIPT_TSCONFIG` before the watcher starts, the runs inherit it, and the preload passes it to `initializeLoader()`, which wins over a `TS_NODE_PROJECT` or `OXC_TSCONFIG_PATH` that an `--env-file` sets. The loader reports the config it read, so the watcher reruns on an edit to it.
- 监视器维护自己的带值选项列表。如果列表少了一个选项，监视器会把单独传入的值当作脚本，从而不读取后续选项，也就不会监视稍后 `--env-file` 指定的文件。因此检测会将长选项原本单独传入的值以 `--name=value` 形式交给监视器，不依赖该列表，也适用于任何 `vite-plus` 的监视器。如果 Node.js 只接受独立值或会以其他方式读取 `=`，则保持值分开，包括短选项、`--experimental-config-file`，以及空值或以 `-` 开头的值。
- `--watch-path`, which would start Node.js' watch mode, also selects the watcher, which rejects it with a hint to use `--include`. So do `--test`, `--eval`, and the other options that run no file.
- The watcher sets `WATCH_REPORT_DEPENDENCIES` and an IPC channel, so the loader sends its reports, and its own folder watcher sees files created later on every platform and Node.js version. It owns `SIGINT`, `SIGTERM`, `SIGHUP`, stdin (Return reruns), and the IPC channel until it stops, and exits with the script's code.
- [通配导入](#restarts-in-watch-mode)使 oxc-node 额外报告每个 `import.meta.glob` 调用的匹配模式和列出的文件。这样创建或删除匹配文件时也会重跑脚本。
- Ctrl+C from a terminal reaches the script through the process group, so the watcher does not forward it. When the watcher is not the terminal's foreground job (a pipe, `vp run`, a tool), it forwards a `SIGINT` unless the script acks one within 50 ms on the `OXNODE_SIGNAL_ACK` socket, which the preload's `installSignalAck()` does while the script listens for `SIGINT` itself. A `SIGINT` sent to the watcher's PID alone still reaches the script.

### Environment

- Every `node_modules/.bin` from the cwd up is prepended to `PATH` (`prepend_node_modules_bin_to_path`), as for local binaries, so scripts can spawn project tools by name.
- `--tsconfig <path>` is resolved against the cwd and must exist. `vpx` passes it as `VP_SCRIPT_TSCONFIG` and clears an inherited value when the flag is absent. The loader selects the first nonempty value from `VP_SCRIPT_TSCONFIG`, `TSX_TSCONFIG_PATH`, `TS_NODE_PROJECT`, and `OXC_TSCONFIG_PATH`, in that order. An explicit selection applies to every file; otherwise each file uses the nearest tsconfig that includes it, as tsc does. Selection is captured independently in each application thread; later environment changes do not replace it. See the [configuration contract](./script-import-loader.md#configuration-and-compatibility) for registration and freezing. A missing environment-selected file, or a tsconfig that fails to parse, prints a warning instead of being skipped silently. The [guide](../docs/guide/vpx.md#tsconfig) lists the defaults when no tsconfig applies.
- The loader goes in argv, not `NODE_OPTIONS`: `process.execArgv` carries it into `child_process.fork('./worker.ts')` and `new Worker('./worker.ts')`, while unrelated processes the script spawns (`vp build`, `npm`) do not load it.
- Project `--loader` chains can compose with the public registration entry under the [custom-loader contract](./script-import-loader.md#custom-loader-chains). Competing TypeScript loaders remain unsupported: a `NODE_OPTIONS=--import tsx` or user `--import tsx` registers another transformer, and the result depends on which one claims each file.

## Project-Local `vpx` Bin

`vite-plus` ships `"vpx": "./bin/vpx"` next to `vp` and `vpr` (`packages/cli/src/vpx-bin.ts`, `vpx-script.ts`). Package managers and `vp run` put `node_modules/.bin` first on `PATH`, so this bin runs in `package.json` scripts. Without it, `"seed": "vpx ./scripts/seed.ts"` would work on a developer machine and fail in CI that only runs `npm i -D vite-plus`; tsx has no such gap, and `vp migrate` can only rewrite `tsx` to `vpx` if the result works wherever `tsx` did.

- **Script mode**: the same detection rules, then Node.js with `['--require', preload, '--import', registerUrl, ...nodeArgs]`. On Unix, the bin execs it in place with `process.execve()`, as the global `vpx` does, so the PID its caller holds, every signal sent to it, and the exit status belong to the script. The new process starts as a spawned child would: the bin restores the default `SIGPIPE` and `SIGXFSZ` dispositions, which Node.js ignores, and blocking stdio, which `process.execve()` leaves non-blocking once Node.js has opened a pipe (nodejs/node#66824).
- On Windows, and when the bin itself has an IPC channel, as when a tool `fork()`s it, the bin spawns the script instead, since exec would close the channel. It ignores `SIGINT`, which reaches the child through the process group, forwards `SIGTERM` and `SIGHUP`, and exits the way the child did (re-raising its signal on Unix, so callers see `128 + signal`). With an IPC channel, it opens one to the script and relays messages both ways, as tsx does, and exits with the script's code once the script has exited and the channel has closed, whichever side closed it. The global `vpx` passes the channel on through exec. On Windows, only a `fork()` of the bin file carries a channel; a `.cmd` shim cannot.
- **Package mode never hands off to the global `vpx`**, so delegation stays one-directional: the global CLI delegates to the project's `vite-plus`, never the reverse. An earlier design forwarded to the global `vpx` on `PATH`, and two copies of the local bin on `PATH` spawned each other forever.
- The nearest `node_modules/.bin/<name>` from the cwd up runs directly, with every `node_modules/.bin` first on `PATH`, like the global CLI. On Unix, the bin execs it in place: directly when it is a native binary or a script whose `#!` interpreter is one, and otherwise through `/bin/sh -c 'exec "$0" "$@"'`, because a failed `process.execve()` aborts most supported Node.js versions and sh reports a file it cannot run as a terminal does. On Windows, `cross-spawn` runs it, including `.cmd` shims. So does an explicit path to an existing executable file (`./deploy.sh`). It does not use `vp exec`, which needs a `package.json` above the cwd and installs the project's runtime first.
- `pkg@version`, `--package`, `--shell-mode`, and a package directory go to this package's `vp dlx` in-process, by importing `dist/bin.js` with the argv rewritten, as `vpr` does. Only that path loads the CLI bundle and the native binding.
- Global packages and `PATH` are never searched. A binary that is not installed is an error with a hint (add it to `devDependencies`, or run `vp dlx`), never a download. An installed binary without an executable bit is an error with a hint to reinstall.
- In both CLIs, an explicit path to a non-executable file, or to a directory without a `package.json`, is an error (`check_explicit_program`, `checkExplicitProgram`) instead of a `vp dlx` failure.
- `--help` prints the local bin's own help; `--version` prints `vite-plus v<version>`.
- Both CLIs run the shared case table `vpx_script_cases.json`: detection `cases`, `packageSpecs`, and `explicitPrograms`. A unit test checks that their extension, value-taking-option, and no-entry-option lists are identical.

For a script, the local bin and the global shim resolve the same loader and Node.js; the difference is the local bin's own Node.js startup before it execs the script, about 23–30 ms against the global shim's 5–10 ms ([Performance](#performance)).

## Migration from tsx

`vp migrate` rewrites tsx commands to `vpx` as an optional migration, like Prettier and tsup: always on a fresh project, and with `--full` on one already using Vite+ (`packages/cli/src/migration/migrator/tsx.ts`; behavior in [Migration Rules](../docs/guide/migrate-rules.md#tsx-to-vpx)).

The [preload RFC](./script-import-loader.md#migration) extends this with a direct
replacement of `node --import tsx` and literal `NODE_OPTIONS` imports. These keep
Node.js as the executable and replace the preload with `vite-plus/register`.
The `vpx` command restrictions below apply to CLI migrations, not that preload path.

- It reads commands with the same literal-command parser as the other script rewrites and finds the script the way `vpx` does, with the shared value-taking option lists. Commands it cannot read, and forms `vpx` cannot run (eval, `--check`, the REPL, `--test` without files or in watch mode, an entry without an extension), keep tsx with a warning.
- It has no Node.js check of its own: `vpx` needs the `engines.node` range of `vite-plus` (`SUPPORTED_NODE_RANGE` in `script-hooks.ts`, which a unit test keeps equal), and migration already upgrades incompatible runtime pins to that range for Vite+ itself.
- The `tsx` devDependency goes only when no scripts, imports (including build output and `package.json#imports` aliases), shebangs, tool settings such as `--import=tsx`, CI workflows, git hooks, or shell scripts use tsx anymore, including in nested packages that can resolve it. A package that lists tsx in `dependencies`, `optionalDependencies`, or `peerDependencies` keeps it, since `vpx` comes from a devDependency.
- 它读取命令执行的脚本及其本地预加载项。如果某个文件尚不存在（例如由更早的命令生成），或 `vpx` 无法运行它，就会保留 tsx：使用 `import` 或 `export` 的 `.cts` 或 `.cjs` 文件；在没有 `"type": "module"` 的软件包中，混用 `import` 和 `__dirname`、`__filename`、`require()` 或 `module.exports` 的文件；或同一类软件包中在 `esnext` 等 ES tsconfig `module` 下使用了这些全局变量之一的 `.ts` 或 `.tsx` 文件。tsx 会将这三类文件都作为 CommonJS 运行，而 `vpx` 会拒绝第一类，并以 ES 模块形式运行其余两类。如果 `.mts` 文件，或 `"type": "module"` 软件包中的 `.ts`、`.tsx` 或 `.jsx` 文件使用了 `module`、`exports` 或 `export =`，也会保留 tsx：esbuild 会把这类文件包装在具有这两个参数的函数中，除非其中还有其他 `export`、`import.meta` 或顶层 `await`。迁移不会查找这里的 `await`，因此也会保留 tsx。ts-node 没有这个包装函数，因此迁移时会跳过该规则。规则还涵盖脚本通过 `import`、`export ... from`、`import()` 或 `require()` 加载的项目文件，以及这些文件所加载的文件。迁移会按照加载器的顺序查找：对于 TypeScript 或 JSX 文件，优先取源码（`./helper.cjs` 对应 `helper.cts`，`./config` 对应 `config.ts`）；JavaScript 文件中的 `require()` 取 Node.js 找到的文件，`import` 则取它指定的文件。编译器以 `__esModule` 标记的 `.js` 文件遵循 `import` 的规则。对于不是路径的请求，先按加载器为该文件选定的 tsconfig 中的 `paths` 和 `baseUrl` 查找，再通过 package.json 的 `imports`、`exports` 和 `node_modules` 解析，并使用命令中及字面量 `NODE_OPTIONS` 中的 `--conditions`；真实路径不属于 `node_modules` 时，例如工作区包，迁移会检查该文件。在被加载器编译为 CommonJS 的文件中，静态 `import` 匹配 `require` 条件，但 Node.js 22.18.0 至 22.22.2 上匹配的是 `import`。迁移会检查两种条件下的文件。只有 `require` 条件可达的文件也可以编译为 CommonJS，因此具备 CommonJS 全局变量。迁移会跳过转换阶段删除的导入，即只含类型的导入，或名称没有在代码中使用的导入，除非 `verbatimModuleSyntax` 或装饰器元数据会保留它。对于 `require()` 加载的文件，第二条规则适用于所有软件包。tsx 会将编译为 CommonJS 的文件中的静态 `import` 转换为 `require()`，并在这种情况下将 `.mts`、`.mjs` 和 `"type": "module"` 文件也编译成 CommonJS；`vpx` 会将它们作为 ES 模块运行，所以当其中一个文件使用 CommonJS 全局变量时，迁移会保留 tsx。在 ES tsconfig `module` 下，`require()` 也会以 CommonJS 形式运行 `.ts` 或 `.tsx` 文件，除非文件导入或导出类型；因此仅在后一种情况下才会读取对应文件的 tsconfig。迁移会跳过通配模式以及 Shell 状态更改后的脚本，不会对 `node_modules` 中的已安装文件应用这些规则，也不会检查默认 JSX 运行时等其他编译器差异。
- 如果 tsx 编译为 CommonJS 的文件导入了另一个文件未针对 ES 模块提供的名称，迁移会保留 tsx。此名称在 CommonJS 中为 `undefined` 或直到运行时才出现；在 ES 模块中，Node.js 会链接失败，或在命名空间中找不到该属性。规则涵盖命名导入、`export { x } from`、文件重新导出的导入，以及通过 CommonJS 模块的 `import * as ns` 读取的属性。迁移按以下方式查找导出：
  - 对于 CommonJS，使用 Node.js 静态分析基于的 `cjs-module-lexer`。迁移会将磁盘源码传给词法分析器，因为 Node.js 读取的是 `.ts` 源码而不是转换结果，所以不会找到 `export =` 或 `(module.exports as any).x`。只有目标为 `.js` 或 `.cjs` 文件时，Node.js 才会追踪 `module.exports = require('./x')`，因为加载器会在 `Module._extensions` 注册其他扩展名。如果预加载项为 `.cjs` 扩展名注册了处理器，也不会追踪这样的文件。迁移会在命令、字面量 `NODE_OPTIONS` 以及本地预加载项加载的项目文件中查找 `@babel/register`、`esbuild-runner`、`@swc-node/register` 和 `@oxc-node/core/register` 的入口。Node.js 无法从自身模块的重新导出中找到名称，例如 `module.exports = require('node:fs')`。
  - 对于 ES 模块，会从语法树读取导出，并区分值和类型。仅代表类型的名称需要在导入或导出中加 `type`。
  - 对于已安装的软件包，会读取入口文件及其重新导出的文件，并在整次 `vp migrate` 运行期间保留结果。
  - 迁移无法找到或解析文件（或其重新导出的文件）时，名称视为未知，不会因此保留 tsx。这适用于未安装的软件包以及缺失的构建产物。JSON 文件和插件也视为未知。
  - 迁移只会在有 `verbatimModuleSyntax` 时检查代码未使用的 TypeScript 导入。它看不到通过值传递的命名空间、计算属性、两个相互冲突的 `export *`，或者被 `emitDecoratorMetadata` 保留为值的接口。
  - `"type": "commonjs"` 软件包的结果也相同，因为 Node.js 22.18.0 至 22.22.2 会将其文件作为 ES 模块运行。
  - ts-node 迁移会在对入口文件进行自己的检查后使用相同规则。

## Native Side

oxc-node is vendored the way Rolldown is:

- `packages/tools/.upstream-versions.json` pins the oxc-node commit, including the worker loader isolation from [oxc-node#888](https://github.com/oxc-project/oxc-node/pull/888). The daily `upgrade-deps` workflow advances it to stable tags that contain the pinned commit.
- `sync-remote` clones it into the gitignored `oxc-node/` and runs `packages/tools/src/patch-oxc-node.ts`. CI checks it out in the shared clone action and the security workflow and runs the script before any cargo command, because `Cargo.lock` records the rewritten manifest.
- `patch-oxc-node.ts` 将 oxc-node 的 `oxc`、`oxc_sourcemap` 和 `globstar` 依赖指向工作区版本，并调整一个 AST 谓词，以便编译绑定时每个依赖只使用一份。上游将冻结的 tsconfig API 暴露给嵌入方，同时保持其 NAPI 注册处于禁用状态。
- The root `Cargo.toml` adds `oxc-node = { path = "./oxc-node", default-features = false, features = ["yarn_pnp"] }` and excludes `oxc-node/` from the workspace lints. `yarn_pnp` matches the `oxc_resolver` feature the workspace enables, which changes oxc-node's file system signature. Without its `napi` feature, oxc-node links as a plain library with no NAPI exports and no global allocator, so nothing collides with the `transform` export that `rolldown_binding` links.
- The binding's `oxc-node` feature compiles `packages/cli/binding/src/oxc_node.rs`; `build.ts` enables `rolldown,oxc-node` for every build, so dev builds compile it too, at no extra crate cost.

`oxc_node.rs` 在 `oxcNode` 命名空间下转发加载器使用的接口：`createResolve`、`load`、`OxcTransformer`（返回普通的 `{ source, sourceMap }`）、`initializeLoader`、`freezeTsconfig`、`freezeTransformDeps`、`setTsconfigPath`、`setTransformDeps`、`transformsDep`、`setImportGlob`、`GlobMatcher` 及监视报告相关接口 `enableWatchReport`、`takeWatchDependencies` 和 `takeWatchGlobs`。其 `module_exports` 钩子会调用 `init_tracing()`（以支持 `OXC_LOG`；否则保持订阅者关闭，始终不会替换 `VP_LOG` 的订阅者）和 `detect_runtime_syntax()`（让 `using` 在 Node.js 24+ 上保留原生实现）。oxc-node 启用 `napi` 功能时也会在自己的模块钩子执行同样的操作。上游函数签名变化会导致转发器编译失败。

此项工作发现的问题已在上游修复，包括 v0.1.5 至 v0.1.7 中的 `napi` 功能、`setTsconfigPath()`、`setTransformDeps("typescript")` 及 CommonJS 只转换一次的加载行为；此后还在 `main` 中处理了与 tsx 进行端到端对比时发现的所有问题（[oxc-node#835](https://github.com/oxc-project/oxc-node/issues/835)、[#837](https://github.com/oxc-project/oxc-node/issues/837)、[#839](https://github.com/oxc-project/oxc-node/issues/839) 至 [#846](https://github.com/oxc-project/oxc-node/issues/846)，以及 [#856](https://github.com/oxc-project/oxc-node/issues/856)），以及最后一轮的 [#862](https://github.com/oxc-project/oxc-node/issues/862)（以 `/` 结尾的父级 URL 是 Node.js 解析入口点和 `--import` 所用的工作目录，却被解析成了文件）。公开预加载使用了 [oxc-node#888](https://github.com/oxc-project/oxc-node/pull/888)，以支持[独立的 Worker 配置](./script-import-loader.md#configuration-and-compatibility)。

## Loader JavaScript

Files: `packages/cli/src/script-preload.ts`, `script-register.ts`, `script-esm-hooks.ts`, `script-hooks.ts`.

- The entries are adapted from oxc-node's `register.mjs` and `esm.mjs`, using `oxcNode` from the binding. `script-preload.ts` has its own tsdown block: one CommonJS file with `import.meta.url` shimmed and the binding never bundled. `pirates` is a devDependency bundled into `dist`. The off-thread hooks `require()` the binding; importing it would make the hooks thread translate the CommonJS binding for ESM (5–13 ms).
- **辅助模块映射。**降级后的代码会导入运行时辅助函数。加载器会将自己的辅助模块名称 `@vite-plus/oxc-node` 传给 oxc-node，因此只会重定向该钩子生成的辅助函数。它将 `@vite-plus/oxc-node/helpers/<name>` 映射到 `@oxc-project/runtime/helpers/<name>`，并从 `vite-plus` 自身解析：`nextResolve(helper, { parentURL: <vite-plus dist URL> })`。`@oxc-project/runtime` 是 `vite-plus` 的依赖，因此在 pnpm 等严格布局下也能解析。`upgrade-deps` 将其目录版本保持为最新的 oxc 版本，始终不低于绑定执行转换时使用的 oxc 版本，确保转换器生成的每项辅助函数都存在。名称不能被解析成 URL，因为对于用 `require()` 加载的 ES 模块，Node.js 22 和 24.11.0 会在调用解析钩子前检查带方案的导入是否属于 `file:`、`node:` 或 `data:` URL。
- **在 CommonJS 中 `require` 辅助函数。**不含 `import`/`export` 的输出用 `require("@vite-plus/oxc-node/helpers/…")` 加载辅助函数，因此永远不会进入线程外钩子；`registerHooks()` 的解析钩子也会将每个 `require()` 原样交给 Node.js 的 CommonJS 解析。后者以发起 require 的文件为起点，忽略 `parentURL`。预加载会像上游的 `register.mjs` 一样包装两条路径都会经过的 `Module._resolveFilename`，从 `vite-plus` 解析这些说明符，使无法直接访问 `@oxc-project/runtime` 的项目（如 pnpm 项目或任何项目之外的脚本）也能找到这些辅助函数。
- **CommonJS 解析。**`Module._resolveFilename` 外层使用的是 oxc-node 的 `@oxc-node/core/cjs-resolve`，从引入的源码捆绑而成。它让 `require()` 使用 `import` 解析规则：`./lib.js` 会找到 `lib.ts`，TypeScript 导入者会先使用源码再考虑同目录的编译产物，tsconfig 的 `paths` 和 `baseUrl` 先于 `node_modules` 生效。如果 `"type": "commonjs"` 软件包的 tsconfig `module` 为 `commonjs` 或 `node*`，oxc-node 会把 ES 模块语法编译为 CommonJS。输出中的 `require()` 仍沿用导入说明符，因此需要这些规则。解析器将绑定作为参数，`oxc_node.rs` 会为其导出 `tsconfigPathCandidates()`。辅助函数映射会优先在解析器所包装的函数上运行，以防 `paths` 模式匹配到辅助函数。
- `require()` 请求（上下文中不含 `importAttributes`）会通过解析钩子交给此解析器和 pirates 钩子。对于 oxc-node 留给 CommonJS 加载器的 CommonJS 文件，线程内加载钩子会返回空源码，使文件中的 `require()` 能在所有运行时正常工作。
- The CommonJS hook gives oxc-node's error for `require()` of an ES module with top-level await Node.js's `ERR_REQUIRE_ASYNC_MODULE` code, which the binding cannot set, as upstream's `register.mjs` does.
- `setTransformDeps('typescript')` transforms `.ts .mts .cts .tsx` under `node_modules`, which Node.js refuses to strip, and leaves other dependencies as published; `transformsDep()` gives the pirates matcher the same answer. `OXC_TRANSFORM_ALL` has no effect under `vpx`.
- **重新导出 `.cjs` 文件。**对于 `import { x } from './lib.cjs'`，Node.js 会读取 `lib.cjs` 的导出名称，并仅在 `Module._extensions` 中没有目标扩展名的处理器，或目标是 `.js` 文件时，追踪 `module.exports = require('./impl.cjs')`。`pirates` 为每个挂载钩子的扩展名添加处理器，因此导入原本会链接失败。`hideCjsHandler()` 将 `.cjs` 条目设置为 getter，Node.js 读取它时会返回 `undefined`，可以通过 `util.getCallSites()` 识别。接下来由同样被 `pirates` 挂载的 `.js` 处理器加载并转换这些文件。其他代码仍能取得键和处理器：Node.js 和 tsconfig-paths 会按键的顺序补全 `require('./impl')`，proxyquire 会调用每个处理器。其他工具在加载器之前或之后添加的处理器仍对 Node.js 可见。其他扩展名不隐藏，所以 Node.js 不会追踪对 `.ts`、`.cts`、`.tsx` 或 `.jsx` 文件的重新导出，尽管不用加载器时可以追踪。此修复来自 [oxc-node#1030](https://github.com/oxc-project/oxc-node/pull/1030) 中的 `register.mjs`，`vpx` 不会加载该文件。`migration/migrator/tsx.ts` 中的 `ScriptResolver` 遵循相同规则。
- Source maps are on for `node_modules` too (`setSourceMapsSupport(true, { nodeModules: true, generatedCode: true })`), as tsx and upstream do, so stack traces in transformed dependencies point at their source. Node.js then reads the `.map` of every dependency that has one.
- **监视报告。**在监视器下运行时（由监视器设置 `WATCH_REPORT_DEPENDENCIES` 和 IPC 通道），预加载会在首次转换或解析前调用 `enableWatchReport()`。每个钩子与 pirates 转换器都会将绑定记录的读取过的 tsconfig 文件及解析失败时查找过的路径，以 `{ "watch:import": [url] }` 消息发送给 oxc-node 和 Node.js 的监视器。加载钩子和 pirates 转换也会使用 `{ "watch:glob": [glob] }` 发送所展开的通配调用，只有 oxc-node 的监视器读取这类消息。超过 32 KB 的通配报告会通过临时文件传递，因为立即抛错的脚本来不及发送长消息。发送方和转发方使用从引入源码捆绑的 oxc-node `@oxc-node/core/watch-report`。预加载和 `--import` 入口分别打包，`watchSink()` 让两者使用本线程的同一个接收端。线程外钩子没有 IPC 通道；`script-register.ts` 会像上游的 `register.mjs` 一样，给它们传递一个端口并转发消息。预加载还会安装 `@oxc-node/core/signal-ack`，供应用侧处理监视器的 Ctrl+C 握手，没有 `OXNODE_SIGNAL_ACK` 时不会执行任何操作。
- **加载的文件。**Node.js 会向监视器报告加载的文件，但可能遗漏发生错误的文件（nodejs/node#61232）和工作线程的文件（nodejs/node#62368）。`reportLoads()` 让加载钩子在加载每个文件前先报告，适用于每个版本，使编辑所述文件时会重跑脚本。pirates 钩子也会对它加载的每个文件做同样的处理：如果 Node.js 在加载 CommonJS 文件之前就读取了它的导出名称，例如重新导出的目标，便不会报告它，线程外钩子也看不到。接收端只报告每个文件一次，并丢弃 Vite 写入、导入后又删除的配置捆绑包，因为删除会触发再次运行。在 CommonJS 软件包中，只有 `x.ts` 存在时，Node.js 也会报告查找 `./x.js` 时尝试过的路径。`require()` 解析器会丢弃这些路径，但对于 JavaScript 导入者保留 `x.js` 本身，因为它会先加载该文件。对于某些版本发送的不含文件的报告，接收端也会丢弃。通向监视器的管道只能装下有限数量的报告，立即失败的脚本会丢失其余报告。

<a id="glob-imports"></a>

## 通配导入

状态：[#3525](https://github.com/voidzero-dev/vite-plus/issues/3525) 对应的功能已在 [#3566](https://github.com/voidzero-dev/vite-plus/pull/3566) 实现。展开和监视均由 oxc-node 负责。其 README 介绍了[匹配规则](https://github.com/oxc-project/oxc-node/blob/5332606d89ce6566c43e93398fae8d465cb2e202/README.md#glob-imports)和[向监视器发送的报告](https://github.com/oxc-project/oxc-node/blob/5332606d89ce6566c43e93398fae8d465cb2e202/README.md#embedding-the-watcher)。

脚本可以使用 Vite 的 [`import.meta.glob`](https://vite.dev/guide/features.html#glob-import) 查找模块：

```ts
// src/server.ts, next to src/routes/health.ts
const routes = import.meta.glob('./routes/*.ts');
console.log(Object.keys(routes)); // [ './routes/health.ts' ]
```

Node.js 没有 `import.meta.glob`，因此不展开这个调用时，会抛出 `TypeError: (intermediate value).glob is not a function`。与 Vite 用于未打包代码的开发插件（`vite:import-glob`）一样，oxc-node 在转换文件时会用对象替换调用。加载器会开启展开，所以 `vpx` 和 `vite-plus/register` 都具备此功能。

本节中的**通配调用**是对 `import.meta.glob()` 的直接调用，**导入方**是包含该调用的文件，**映射**是该调用返回的对象。

<a id="supported-forms"></a>

### 支持的形式

| 形式 | `vpx` | 替代写法 |
| ------------------------------------------------------------------------------------ | --------------------------------------------------- | ----------------------------------------------------------------- |
| `'./routes/*.ts'`、`'../shared/**/*.ts'`、数组、不含 `${}` 的模板字面量 | 支持 | |
| `'!./routes/*.test.ts'`、`'!**/__tests__/**'` | 支持。否定模式会排除匹配项 | |
| `'./routes/*.(ts\|tsx)'`、`'./a{1..3}.ts'`、`'./a[[:digit:]].ts'` | 支持，但不适用于打包 | `{ts,tsx}`、`[1-3]`、`[0-9]` |
| `eager`、`import`、`base`、`exhaustive`、`caseSensitive` | 支持 | |
| `'/src/routes/*.ts'`、`{ base: '/src' }` | 抛出错误。脚本没有项目根目录 | `'./routes/*.ts'` |
| `'**/*.ts'` | 抛出错误。Vite 从文件系统的根目录开始遍历 | `'./**/*.ts'` |
| `'@/routes/*.ts'`、`'#routes/*.ts'`、`'pkg/*.ts'` | 抛出错误。oxc-node 不解析模式中的别名 | 相对模式 |
| `{ query: '?raw' }`、`{ as: 'raw' }` | 抛出错误。Node.js 会将匹配到的文件加载为模块 | `Object.keys(import.meta.glob('./sql/*.sql'))` 和 `readFileSync` |
| 非字面量参数或未知选项 | 抛出错误。提示信息遵循 Vite 的格式 | |

- **键**相对于导入方或 `base`，并经过排序。导入方文件本身不会出现在映射中。
- **准确匹配文件。**条目会加载其键指明的文件。即使同目录还存在 `hello.ts`，`./hello.js` 仍会加载 `hello.js`。
- **立即加载调用。**与 Vite 一样，`eager` 调用会变成静态导入。模块会先于导入方自己的导入语句运行，即使调用位于从不执行的分支中。在针对 `.vue` 文件的 `eager` 调用周围检测 `import.meta.glob`，也无法阻止 Node.js 抛出 `SyntaxError`。
- **模块格式。**包含通配调用的文件是 ES 模块，与任何使用 `import.meta` 的文件一样。`.cts` 或 `.cjs` 文件属于 CommonJS，所以其中出现 `import.meta` 会报错，无论是否有通配调用。
- **范围。**只有通配调用会展开，因此 `typeof import.meta.glob` 为 `'undefined'`。带断言的调用（例如 `(import.meta as any).glob()`）会保持原样并抛出 `is not a function` 错误，在 `vp pack` 中也如此。Vite 的开发插件在 TypeScript 转换之后运行，因此可以展开它。JavaScript 依赖中的调用也会原样保留，因为加载器会按依赖发布时的样子运行它们。

<a id="unsupported-calls"></a>

### 不受支持的调用

不受支持的调用在执行时会抛出 `TypeError`。堆栈跟踪会指出该调用在源文件中的位置：

```text
/app/src/server.ts:4
const routes = import.meta.glob(pattern);
                           ^

TypeError: Invalid glob import syntax: Could only use literals
    at <anonymous> (/app/src/server.ts:4:28)
```

同一文件中的其他通配调用仍会展开。如果文件从不执行该调用，行为与原生 Node.js 一致。例如先检查 `import.meta.glob` 再回退到 `node:fs`。Vite 的开发插件则会让整个文件的转换失败。

<a id="differences-from-vite"></a>

### 与 Vite 的差异

Vite 的开发插件用 `picomatch` 进行匹配，oxc-node 使用 [`globstar`](https://crates.io/crates/globstar)。oxc-node 会重写项目使用的 `picomatch` 形式，包括 `(a|b)` 分组、由两个字符界定的范围和 POSIX 字符类。除了上文列出的不支持形式，目前已知的差异如下：

| 差异 | 说明 |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `{1..12}`、`[0-9]+`、`!(a).ts`、`'!**.test.ts'`、用于匹配同名文件的 `[id]`，以及末尾的 `/` 会匹配与 Vite 不同的文件，或没有匹配结果 | `picomatch` 会将模式编译成正则表达式，例如把 `{1..12}` 视为字符类 `[1-12]`。Rolldown 插件对这些形式的处理与 oxc-node 相同 |
| POSIX 字符类 `ascii`、`cntrl`、`graph`、`print` 和 `punct` 不匹配任何内容 | oxc-node 会重写 `alnum`、`alpha`、`blank`、`digit`、`lower`、`space`、`upper`、`word` 和 `xdigit` |
| `caseSensitive: false` 会以小写形式比较模式和路径 | 如果范围两端的大小写不同，例如 `[A-z]`，或涉及某些非 ASCII 字母，结果会有差异 |
| 如果否定模式从所有肯定模式共用的最深目录（公共目录）之上开始，它仍然有效，例如同时使用 `'!./**/__tests__/**'` 和 `'./a/**/*.ts'` | Vite 从公共目录计算路径来测试该模式，因此不会排除任何内容 |
| 遍历从公共目录开始，即使它的名称带点，例如 `.config` | Vite 会将此类名称视为文件名，因此从上一层开始 |
| 在第一个通配字符前写明 `node_modules` 目录的模式会列出该目录中的文件 | 只有没有其他模式扩大公共目录范围时，Vite 才会列出这些文件 |
| 不会进入指回公共目录或公共目录与链接之间某个目录的目录链接 | Vite 会跟随该链接一次，所以会再次从链接路径列出相同文件 |
| `'./[!_]*.ts'` 不匹配 `.a.ts` | 在 Vite 中，`[!_]` 等否定字符类会匹配名称开头的 `.` |
| `'./**/.config/*.ts'` 也会找到导入方同目录的 `.config` 目录 | Vite 只会在子目录中查找 `.config` |
| 如果肯定模式明确写出 `.`，例如 `'./**/.meta.ts'`，则 `'!**/__tests__/**'` 会保留 `./__tests__/.meta.ts` | Vite 会移除该文件。在 `vpx` 中，使用 `'!**/__tests__'` 可以移除 |
| `'./routes/[a.ts'` 和 `'./routes/{a.ts'` 带有未闭合的括号，不匹配任何文件 | Vite 会列出拥有这个名字的文件 |
| 使用 `eager` 时，如果匹配的文件未导出 `import` 指定的名称，会触发 `SyntaxError` | 该值来自静态导入。`vp pack` 和 `vp build` 也会失败，而 Vite 的模块运行器会给出 `undefined` |

<a id="production-builds"></a>

### 生产构建

开发时通过 `vpx` 运行的后端，可以打包后发布。`vp pack` 和 `vp build` 使用 Rolldown 插件（`rolldown_plugin_vite_import_glob`）展开通配调用，该插件支持的形式有所不同。模式没有匹配结果时，构建不会发出警告：

| 形式 | `vpx` | `vp pack` 和 `vp build` |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 对不以 `.` 开头的名称使用含 `*`、`**`、`?`、`[a-z]`、`{ts,tsx}` 或 `'!**/__tests__/**'` 的相对模式，以及 `vpx` 支持的选项 | 得到相同的映射 | 得到相同的映射 |
| `'!**/__tests__'` | 排除目录 | 不排除任何内容 |
| `'!./**/*.test.ts'` 与 `'./routes/**/*.ts'` 一起使用 | 排除文件 | 不排除任何内容 |
| `'./node_modules/pkg/*.js'` 与 `'./routes/*.ts'` 一起使用 | 列出两处的文件 | 仅列出 `./routes` 中的文件 |
| `(ts\|tsx)`、`{1..3}`、`[[:digit:]]` | 进行匹配 | 不匹配任何内容 |
| `'./(admin)/*.ts'`，且有名为 `(admin)` 的目录 | 按分组读取，并在 `./admin` 查找 | 在 `./(admin)` 查找 |
| 不闭合的 `[` 或 `{`，例如 `'./routes/[a.ts'` | 不匹配任何内容 | 导致构建失败 |
| `'!**/a.ts'` 与 `'./*.ts'`、`'./.config/*.ts'` 一起使用 | 保留 `./.config/a.ts`，因为 `**` 不进入名称以 `.` 开头的目录 | 排除 `./.config/a.ts` |
| `'./[A-z].ts'`，并使用 `caseSensitive: false` | 不匹配 `_.ts` | 匹配 `_.ts` |
| `'./**/*.ts'`，且目录链接指向导入方目录，或指向导入方目录与链接之间的某个目录 | 不进入链接 | 从链接路径重新列出文件 |
| `'/src/routes/*.ts'`、`'**/*.ts'` | 抛出错误 | 从项目根目录开始查找 |
| 模式或选项值不是字面量 | 抛出错误 | 导致构建失败 |
| `{ query: '?raw' }` | 抛出错误 | `vp build` 会内联文本，`vp pack` 则会失败 |
| 对于文本文件，使用 `Object.keys()` 和 `readFileSync` | 读取文件 | 需要复制文件，例如用 `vp pack --copy` |

[指南](../docs/guide/vpx.md#glob-imports)建议同时打包脚本的用户使用第一行中的形式。

<a id="restarts-in-watch-mode"></a>

### 监视模式下的重启

创建、删除或重命名与通配调用匹配的文件时，`vpx --watch` 会重跑脚本。如果只是编辑匹配文件，只有脚本已加载该文件时才会重跑。否定模式或 `--exclude` 涵盖的文件不计入。监视器会等待，直到连续 100 ms 未新增或移除匹配文件，最多等待 5 秒。已加载文件被编辑后，最多 500 ms 即结束等待。如果匹配文件在此期间以原名重新出现，会被视为编辑。因此，脚本可以一次性删除它未加载的匹配文件，再重新写入。耗时更长、每次写入新的匹配文件、或写入自己加载的文件的脚本，需要通过 `--exclude` 排除这些文件，否则本次运行会触发下一次运行。

Node.js 不会报告它从不加载的文件，因此加载器会报告每次通配调用。绑定记录各次调用的模式和列出的文件，并由加载器合成一条 `watch:glob` 消息发送。`script-watch.ts` 将绑定的 `GlobMatcher`（列出文件的代码）交给监视器，使监视器和映射使用相同的规则。

Node.js 自带的监视模式（`node --watch --import vite-plus/register`）不读取该消息，因此在那里新增匹配文件不会重新运行脚本。它仍会在脚本加载的文件和加载器读取的 tsconfig 文件发生变化时重新运行。

<a id="types"></a>

### 类型

`vite-plus/client` 声明 `import.meta.glob`，与 `vite/client` 为 Vite 提供的声明相同。脚本将其与 Node.js 类型一起列出：`"types": ["node", "vite-plus/client"]`。该入口还会声明 `import.meta.env`、`import.meta.hot` 和资源导入，但 `vpx` 并不提供这些功能。

<a id="layers"></a>

### 实现层次

- **oxc-node** 负责展开（`src/import_glob.rs`）、开关（`OXC_IMPORT_GLOB` 环境变量或单线程的 `setImportGlob()`），以及报告、匹配器和监视器。
- **版本。**`patch-oxc-node.ts` 将 oxc-node 的 `oxc`、`oxc_sourcemap` 和 `globstar` 设为工作区版本，这些版本与 Rolldown 一致。固定的 oxc-node 提交必须能与 Rolldown 的 `oxc` 一起编译。
- **绑定。**`oxc_node.rs` 会转发 `setImportGlob`、`takeWatchGlobs` 和 `GlobMatcher`。
- **加载器。**无论 `OXC_IMPORT_GLOB` 的值如何，`script-preload.ts` 和 `script-esm-hooks.ts` 都会为各自线程调用 `setImportGlob(true)`。加载钩子、CommonJS 转换器和 `script-register.ts` 中的转发层负责发送报告。
- **监视器。**`script-watch.ts` 传入 `createGlobMatcher`，在收到首个报告时加载绑定。

[CLI 与加载器契约](#cliloader-contract)没有新增参数、环境变量或入口文件。如果项目 `vite-plus` 所带的脚本加载器不含此功能，由于锁文件固定了加载器，所以无论用全局还是项目内的 `vpx` 运行，都不会支持通配导入。

<a id="glob-import-decisions"></a>

### 通配导入的设计决定

| 决定 | 原因 |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 在 oxc-node 中展开 | oxc-node 持有语法树并生成源码映射，展开时无需二次解析或修改已完成的映射。基于 oxc-node 的其他加载器也能使用 |
| 在 oxc-node 中默认关闭，由 Vite+ 加载器开启 | `import.meta.glob` 并非 Node.js 语法，oxc-node 用户需要手动启用，而 Vite+ 用户预期能使用 Vite API |
| 遵循 Vite 开发插件 | 脚本是未打包代码。项目会使用 `(ts\|tsx)` 这样的分组。如果不重写，这类模式只会返回空映射，且没有错误提示 |
| 不受支持的调用在执行处抛出错误 | 先检查 `import.meta.glob` 或从不执行该调用的文件，在原生 Node.js 中也能正常工作。如果转换阶段报错，整个文件都会停止运行 |
| 使用 `globstar` 匹配 | 它的 `dot` 选项（决定通配符是否匹配以 `.` 开头的名称）按路径段生效，与 `picomatch` 一致。`match_dir()` 会告诉遍历器应进入哪些目录。Rust crate `fast-glob` 没有 `dot` 选项。若移植 `picomatch` 和 Vite 用于列出文件的 `tinyglobby`，就需要维护两份与对应 JavaScript 库同步的代码 |
| 不调用 Rolldown 的插件 crate | 唯一入口是需要打包会话的插件钩子 |
| 同时报告匹配模式 | 对每个匹配文件发送一条 `watch:import` 会在编辑脚本从未加载的文件时重跑脚本，而且需要知道每个文件名，而后来才创建的文件目前没有名称可供报告 |
| 在 oxc-node 中使用一个监视器 | 如果在 `script-watch.ts` 再加一个监视器，就需要从脚本提供额外的通信通道。`--include <folder>/**` 会为无关文件重启脚本 |
| 避免在运行时将 `import.meta.glob` 定义为函数 | Node.js 没有向 `import.meta` 添加属性的钩子，而 `eager` 需要静态导入 |

<a id="glob-import-open-questions"></a>

### 通配导入的待解决问题

在一组公开服务器代码样本中，`query: '?raw'` 是 `vpx` 拒绝的最常见形式，其次是以 `/` 为根的模式。

- **原始文本。**几乎所有这类调用都使用 `eager: true` 和 `import: 'default'`，例如导入 `.sql` 文件。加载器可以在加载钩子中处理 `?raw`，但 `vp pack` 仍会在打包同一个脚本时失败。当前可以结合使用 `Object.keys()` 和 `readFileSync` 来满足需求，随后打包时还需要复制相关文件。
- **以 `/` 为根的模式。**[HonoX](https://github.com/honojs/honox/blob/43b2042768b706ad935d021faaa6c8e0d0883c4f/src/server/with-defaults.ts#L15-L49) 使用 `/app/routes/**` 等模式查找路由。这些调用在 JavaScript 依赖中，仅添加处理 `/` 的规则不能使其生效。Vite 从自身的 `root` 解析 `/`，但脚本没有这个根目录。如果从 monorepo 根目录运行 `vpx ./apps/api/src/server.ts`，用工作目录会得到错误或空的映射。在仓库中拥有目标目录的 186 个样本文件中，有 183 个可以通过导入方上层最近的含 `package.json` 的目录找到该目标目录。但这样会让工作区库使用自己的目录，而 Vite 会提供使用该库的应用目录。以脚本的软件包为准可以避开这一点。`vp pack` 从工作目录开始，因此在软件包内运行时会得到同一个目录。

<a id="glob-import-tests"></a>

### 通配导入测试

- **oxc-node** 测试该功能本身，包括匹配规则、生成代码及其源码映射、两条加载路径、报告和监视器。
- **加载器**（`packages/cli/src/__tests__/vpx-script.spec.ts`）：测试开关、报告和 `createGlobMatcher`。`packages/tools/src/__tests__/patch-oxc-node.spec.ts` 检查 crate 版本。
- **快照。**`vpx_script_glob_imports` 在 Node.js 22.18.0（线程外钩子）和更高的版本（线程内钩子）运行。它涵盖选项、否定模式、`(ts|tsx)` 分组、不受支持的调用，以及无 `"type"` 的软件包中的导入方。`script_import_glob` 涵盖 `vite-plus/register`。`vpx_script_watch_glob` 涵盖重启场景。

<a id="glob-import-cost"></a>

### 通配导入的开销

没有 `import.meta` 的文件没有额外开销。含该属性的文件只多一次 `glob` 文本查找。含通配调用的文件要额外遍历一次语法树，每次调用需要一次目录遍历和一次对少量生成代码的解析。绑定已通过 Rolldown 链接 `globstar`。

## Comparison with tsx

| Capability                     | tsx 4.23                                              | `vpx`                                                                                                                              | Node.js type stripping |
| ------------------------------ | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `.tsx` / `.jsx`                | ✓ (classic runtime by default)                        | ✓ (automatic runtime by default; classic via tsconfig or pragma)                                                                   | ✗                      |
| Enums, namespaces, param props | ✓                                                     | ✓                                                                                                                                  | ✗                      |
| Legacy decorators              | ✓                                                     | ✓, plus `emitDecoratorMetadata`                                                                                                    | ✗                      |
| TC39 装饰器、`accessor` | ✓（由 esbuild 降级转换） | ✓（由 oxc 降级转换） | ✗ |
| `SIGINT` / `SIGTERM`           | Exit code 130 / 143, `exit` handlers run              | The signal ends the process, as in Node.js                                                                                         | Same as `vpx`          |
| tsconfig `paths` | ✓ | ✓ | ✗ |
| tsconfig selection             | One per process, from the cwd; `paths` for every file | Nearest config that includes the file (tsc rules); a file no config includes gets default options and the nearest config's `paths` | n/a                    |
| `.js` → `.ts`、无扩展名 | ✓ | ✓ | ✗ |
| `require()` of `.ts`, interop  | ✓ (compiles ESM to CJS if needed)                     | ✓ (`.cts` with ESM syntax is an error)                                                                                             | Partial                |
| TypeScript in `node_modules`   | ✓                                                     | ✓                                                                                                                                  | ✗                      |
| `import.meta.glob` | ✗ | ✓，使用相对模式（[通配导入](#glob-imports)） | ✗ |
| 类字段、`using` | 降级到 `target` | `[[Set]]` 字段、装饰器或 `accessor` 除外，其余使用原生语法；`using` 在 22.x 上降级 | 原生 |
| Watch                          | `tsx watch` (chokidar)                                | `vpx --watch`: oxc-node's watcher, also tsconfig edits and created files                                                           | `--watch`              |
| TypeScript REPL / `-e`         | ✓                                                     | ✗                                                                                                                                  | Erasable syntax only   |
| Transform cache                | On disk, about 8 days                                 | None ([Performance](#performance))                                                                                                 | n/a                    |

## Known Limitations

- Node.js 按目录和请求缓存相对 `require()` 的结果。如果同一目录下的 JavaScript 文件和 TypeScript 文件都调用 `require('./lib.js')`，且 `lib.js` 与 `lib.ts` 同时存在，两者都会得到首次调用查找的文件，与上游一致。
- A `.ts` or `.js` file with `import`, `export`, or `import.meta` in a package without `"type"` runs as an ES module, as in Node.js, so `__filename`, `__dirname`, and `require` are undefined. tsx compiles it to CommonJS.
- 在此类文件中，从 CommonJS 模块导入命名成员时，只有 Node.js 能在源代码中找到名称才能链接。`Options` 是一种类型时，`export { Options } from './types'` 会失败。在 tsx 中，两者都是读取 `require()` 结果上的属性。对于设置了 `__esModule` 的 CommonJS 模块，默认导入得到 `module.exports`，而 tsx 会给出 `exports.default`。迁移可以检测前两项，无法检测第三项。
- `SIGINT` and `SIGTERM` end the script as they end Node.js. tsx turns them into exit codes 130 and 143 and runs `exit` handlers first.
- On the off-thread releases (22.18 to 22.22.2, 24.11.0), a `--require` preload also runs in the `module.register()` hooks thread, so it runs twice. tsx has the same behavior.
- On the off-thread releases, starting the hooks thread makes Node.js open stdout and stderr, which sets a pipe non-blocking, so `fs.writeSync(1, …)` to a slow reader can fail with `EAGAIN`. `process.stdout.write()` is not affected. tsx has the same behavior.
- A `--require` or `--import` in `NODE_OPTIONS` also runs in the local bin's own Node.js before it execs the script, so it runs twice, as under the `tsx` CLI. The global `vpx` runs it once.
- A bare `--experimental-config-file` takes the next argument in detection only when it ends in `.json`, the same on every Node.js release: older releases take a separate config path, and 24.19, 26.1, and later read the bare flag as `node.config.json`. On an older release, a separate config path that does not end in `.json` is taken for the script, so `--watch` and `--tsconfig` after it are not vpx's; `--experimental-config-file=<path>` works on every release.
- `vpx --watch` puts its Ctrl+C ack socket in `TMPDIR`. When that path would pass 100 bytes (the `sun_path` limit), the watcher runs without the ack, so a Ctrl+C while it is not the terminal's foreground job reaches a script that handles `SIGINT` twice, as it would without the loader's ack.
- On in-thread releases without nodejs/node#62920 (22.22.3+, 24.11.1 to 24.17, 26.0, 26.1), `require()` inside a CommonJS module whose source another load hook supplied can fail. The tested asynchronous `--loader` chains do not establish compatibility with every hook composition, particularly additional synchronous hooks. See the [custom-loader contract](./script-import-loader.md#custom-loader-chains).
- When a tool `fork()`s the local bin, the bin spawns the script and ignores `SIGINT`, so `kill -INT <bin pid>` does not stop the script; Ctrl+C does, through the process group. Forwarding it would deliver Ctrl+C twice; tsx avoids that with its own IPC channel.
- On Windows, the local bin runs a `.cmd` binary from `node_modules/.bin` through `cmd.exe`, so Ctrl+C there can end with the "Terminate batch job (Y/N)?" prompt. The global `vpx` avoids it by running the binary's `.ps1` sibling, when one exists and stdin is a terminal.
- 如果 `"type": "commonjs"` 软件包的 tsconfig `module` 为 `commonjs` 或 `node*`，带有 `import` 或 `export` 的文件仅从 Node.js 22.22.3 开始才会像 `tsc` 一样编译成 CommonJS。在 22.18.0 到 22.22.2 中，该文件作为 ES 模块运行，因为这些版本无法从此类文件 `require()` 某个 ES 模块。
- A `.cts` file with `import`/`export` fails with one error on every load path, suggesting `.mts` or `import x = require()` / `export =`. tsc and tsx compile it to CommonJS, which needs an ESM-to-CommonJS transform oxc lacks.
- 对于 `@column 'first-name' = 1` 等在名称带引号的实例字段上使用标准装饰器的写法，会报错并建议使用计算属性名 `@column ['first-name'] = 1`。Oxc 0.164 的转换器会丢失带引号的名称。装饰器得到的 `context.name` 为 `null`，而 `context.access` 会读写名为 `"null"` 的属性。`vp build`、`vp pack` 和 `vp test` 使用同一个转换器，但没有这项检查。[oxc#32205](https://github.com/oxc-project/oxc/pull/32205) 修复了这个问题。
- An extensionless `#!/usr/bin/env vpx` file runs as JavaScript, because oxc-node picks the parser by extension; its syntax decides its module kind, as in Node.js. Shebang scripts keep their `.ts` extension. Options in a shebang need `#!/usr/bin/env -S vpx --tsconfig …`.

## Errors

```bash
$ vpx ./scripts/missing.ts
error: vpx: Script not found: ./scripts/missing.ts

$ vpx -p cowsay ./a.ts
error: vpx: --package cannot be used when running a script

$ vpx --tsconfig x.json eslint .
error: vpx: --tsconfig can only be used when running a script

$ vpx ./a.ts          # engines.node pins 20.18.0
error: Running scripts with vpx requires Node.js ^22.18.0 || ^24.11.0 || >=26.0.0 (current: v20.18.0)
```

Other errors, including transform errors, come from Node.js and oxc-node unchanged; source maps point stack traces at the TypeScript source.

## Design Decisions

1. **Extend `vpx`; leave `vp node` as plain Node.js.** `vpx ./a.ts` reads like `npx tsx ./a.ts`, the shebang is short and already on `PATH`, and `vp node` stays the escape hatch for exact Node.js semantics.
2. **oxc-node** covers the syntax and resolution scripts rely on, shares Oxc with the rest of the toolchain, and is maintained in the same organization. See [Alternatives](#alternatives-considered).
3. **Exec Node.js in place.** The global shim is native, so it can `execve` after runtime resolution: `node`'s exact exit codes, signals, and TTY handling, no IPC, one Node.js startup saved. The local bin execs too on Unix (`process.execve()`), so a caller holding its PID holds the script's; it spawns only on Windows and when it has an IPC channel to relay.
4. **Vite+-owned loader entries** instead of `--import @oxc-node/core/register`: one place for the version check, helper mapping, and binding loading; the oxc-node version follows the pinned `vite-plus`; the hooks can change without changing the CLI contract; and the entries can later become a public `node --import vite-plus/register`. Why two entries: [Loader Entries](#loader-entries).
5. **Loader in argv, not `NODE_OPTIONS`**, so `fork()` and workers inherit it and unrelated processes do not; tsx does the same.
6. **Explicit paths and bare TypeScript names never download.** `vpx ./sed.ts` must report a missing file, not run remote code under an unexpected name.
7. **Loader from the project first, global second**, as the global CLI already delegates JS entries; teams run the pinned `vite-plus`, at the cost of the version-skew contract.
8. **A project-local `vpx` bin**, so `package.json` scripts work without the global CLI ([Project-Local `vpx` Bin](#project-local-vpx-bin)).
9. **Compile oxc-node into the binding** rather than depend on `@oxc-node/core`. The binding already links the same crates through `rolldown_binding` (oxc-node is about 3,600 lines of glue), so no new platform packages and one oxc version for the whole toolchain. Cost: a new oxc-node tag must compile against the workspace's oxc, and a forwarded signature change needs a matching change in `oxc_node.rs`; either fails the build loudly, and a tag that needs a newer oxc than Rolldown's keeps the daily upgrade PR failing until Rolldown catches up.
10. **Script mode requires the `engines.node` range**, not everything with `module.register()`; Node.js 20 is end of life.
11. **JavaScript files get the loader too**, so `.js` can import `.ts`.
12. **No experimental label.** The vendored copy is pinned to a known commit and covered by Vite+'s own tests.

## Alternatives Considered

| Alternative                                        | Why not                                                                                                                                    |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Node.js type stripping only                        | No enums, decorators, JSX, `paths`, or `.js` → `.ts`; adds nothing over `vp node`                                                          |
| Bundle tsx                                         | esbuild as a second transformer in an Oxc toolchain; two processes and a signal relay; runs on whatever Node.js starts it                  |
| Pre-bundle with Rolldown                           | Changes `import.meta.url` and `__dirname`, breaks computed dynamic imports, writes temp files                                              |
| Depend on `@oxc-node/core` from npm                | A second native addon with its own 17-target matrix (about 4 MB each); helper mapping still needed; oxc version floats independently       |
| Use the `oxnode` CLI                               | Spawns `node` from `PATH`, ignoring the managed runtime, and stays as a parent process that relays signals                                 |
| Reimplement the hooks in TypeScript on the binding | Reimplements format detection, ESM-in-CommonJS re-parse, JSON modules, and Windows file URLs that oxc-node tests; more NAPI calls per file |

## Testing

- Unit tests in `vpx_script.rs`, `vpx.rs`, and `packages/cli/src/__tests__/vpx-script.spec.ts` run the shared case table, check that the Rust and TypeScript lists match, and cover the local bin's package-mode decision and which binaries it execs without `/bin/sh` (`canExecDirectly`), the loader fallback to the global install and its real path, the Node.js range (equal to `engines.node`), the sync-hooks cutoff, and the helper mapping. `patch-oxc-node.spec.ts`, `sync-remote-deps.spec.ts`, and `toolchain.spec.ts` cover the vendoring.
- `crates/vp_cli_snapshots/tests/cli_snapshots/fixtures/` 下的快照用例会在两种模式运行，仅有一个测试未安装二进制文件的用例限定为本地模式。全局 Shim 与本地可执行文件记录的快照相同。`command_vpx_script` 在 Node.js 22 中使用 `registerHooks()` 运行，其 `await using`、异步加载器设置、通配导入和 `--watch` 用例也在 22.18.0 上运行（`module.register()` 路径）。它涵盖语法、解析与 `--tsconfig`、参数和 Node.js 选项、错误、使用 `fork()`、`Worker` 和 `--test` 的模块格式、TypeScript 依赖、由 tsconfig 控制的转换和 JSX、通配导入、shebang、`--watch`（编辑导入文件、编辑 tsconfig、创建文件、环境文件指定其他配置时 `--tsconfig` 的两处位置、匹配通配调用的文件、在 22.23.4 和 24.22.1 上修复 CommonJS 软件包导入的 80 个文件中最后一个文件的语法错误、Node.js 24 上 `registerHooks()` 路径的 tsconfig 编辑和通配报告、帮助与错误、向进程组发送 Ctrl+C 并只确认一次）、Node.js 26 上不带值的 `--experimental-config-file`，以及 Node.js 22 上单独传递的 `.json` 配置路径（一个名为 `--watch` 的脚本参数，然后是在标志或路径之后的 `--tsconfig` 和监视器）、IPC、发给 `vpx` 进程 ID 的信号（Unix）、含有 `#` 和 `%` 的文件名，以及软件包模式。`command_vpx_script_node22`、`_node24` 和 `_node26` 涵盖 `registerHooks()` 路径，包括 require 项目无法解析的运行时辅助函数的 CommonJS 输出；一个 `command_vpx_script` 用例在 22.18.0、22.23.4、24.22.1 和 26.12.1 上运行 CommonJS 软件包的导入；`_old_node`（Node.js 20）覆盖版本错误。`shim_system_first_fallback` 确认在系统优先模式下，脚本模式遵循 `vp node` 的行为。Windows 运行所有用例，但 `.cmd` Shim 无法传递的监视模式、shebang、IPC 和信号用例除外；Windows 还会运行它自身针对已安装 `.cmd` 二进制文件的用例。

## Performance

Startup against tsx 4.23.15 on an Apple M4 Pro, median of 20 runs; `bench/vpx-script.ts --vpx <path>` generates the scenarios and the numbers. Scenarios: `hello` (one erasable `.ts` file), `esm-app` and `cjs-app` (an entry importing 300 modules with an enum, a class field, and a parameter property, in a `"type": "module"` package and in one without `"type"`), `large-cjs` and `large-esm` (one 1.8 MB `.ts` file in each package kind). "No cache" sets `TSX_DISABLE_CACHE=1`.

Each cell is `vpx` / tsx with a warm cache / tsx without a cache, in ms. The global `vpx` runs as one process, so it is compared with `node --import tsx`:

| Scenario    |   Node.js 22.18 |  Node.js 24.12 |   Node.js 26.5 |
| ----------- | --------------: | -------------: | -------------: |
| `hello`     |    51 / 68 / 75 |   34 / 46 / 63 |   37 / 38 / 61 |
| `esm-app`   |  94 / 124 / 141 |  75 / 94 / 217 |  77 / 92 / 216 |
| `cjs-app`   |  94 / 143 / 289 | 75 / 116 / 261 | 77 / 113 / 257 |
| `large-cjs` | 121 / 122 / 229 | 100 / 90 / 273 |  93 / 76 / 258 |
| `large-esm` | 103 / 107 / 200 |  84 / 75 / 177 |  86 / 69 / 173 |

The project-local `vpx`, which `package.json` scripts run, starts its own Node.js before it execs the script, as the `tsx` CLI starts a parent process, so it is compared with the `tsx` CLI:

| Scenario    |   Node.js 22.18 |   Node.js 24.12 |    Node.js 26.5 |
| ----------- | --------------: | --------------: | --------------: |
| `hello`     |  66 / 103 / 110 |    52 / 83 / 96 |    57 / 72 / 94 |
| `esm-app`   | 113 / 165 / 177 |  93 / 134 / 250 |  98 / 134 / 249 |
| `cjs-app`   | 112 / 184 / 327 |  93 / 155 / 296 |  99 / 155 / 291 |
| `large-cjs` | 139 / 155 / 265 | 118 / 122 / 305 | 113 / 111 / 294 |
| `large-esm` | 122 / 139 / 232 | 103 / 108 / 210 | 107 / 104 / 206 |

- The global shim's startup, Node.js resolution, and loader lookup take 5–10 ms, usually 8. The local bin's own Node.js startup adds 23–30 ms before it execs the script, against 32–42 ms for the `tsx` CLI's parent process. Exec in place keeps startup within 2 ms of spawning the script; it saves the second process, not time.
- On `hello`, `esm-app`, and `cjs-app`, `vpx` beats tsx's warm cache on every version: by 4–36% through the global shim and 22–40% through the local bin.
- Without tsx's cache, `vpx` takes 33–71% less time everywhere.
- tsx's cache wins only on the 1.8 MB files through the global shim on 24.12 and 26.5, by 9–17 ms, because `vpx` transforms them on every run; a persistent transform cache would only help such files. Against the `tsx` CLI, the local bin is faster or level.
- On `hello`, the loader alone beats plain `node` type stripping on every version (26–41 against 44–48 ms). With the shim, the global `vpx` is 3 ms slower on 22.18 and 10–11 ms faster on 24.12 and 26.5.
- Compiling oxc-node into the binding adds about 150 KB (0.3%) to the release `libvite_plus_cli.dylib` on macOS arm64, against about 4.2 MB for a separate `@oxc-node/core` platform package; its load cost is within the noise above.

## Security Considerations

1. **No remote fallback for files**: explicit paths, and bare names with TypeScript extensions, never reach `vp dlx`.
2. **Trusted loader**: the hooks are compiled into the `vite-plus` binding and its `dist`; runtime helpers resolve from `vite-plus`'s own `@oxc-project/runtime`, never from the project's `node_modules`.
3. **Shebang recursion guard** for extensionless `#!/usr/bin/env vpx` files.
4. **Project code provides the loader**, and every `node_modules/.bin` is prepended to `PATH`: the trust model `vp` already uses when it delegates to a project-local `vite-plus`.
5. **Explicit configuration**: the CLI sets `VP_SCRIPT_TSCONFIG` only with `--tsconfig` (and clears it otherwise). The [public preload](./script-import-loader.md) also accepts it directly and accepts `TSX_TSCONFIG_PATH` as a fallback. These reach oxc-node through `initializeLoader()` without modifying the environment variables that other tools read.

## Backward Compatibility

Package mode through the global `vpx` is unchanged. What changes:

- `vpx <existing file with a script extension>` runs the file. Previously an executable file with a shebang was exec'd through the `PATH` lookup, and a non-executable file fell through to `vp dlx`, which failed. A bare name matching both a file and a package (`vpx highlight.js` with `./highlight.js` present) runs the file.
- A first token starting with `-` runs Node.js. Previously it reached `vp dlx` as the package name and never ran a package; `vpx --version` printed the package manager's version.
- An explicit path to a non-executable file, or to a directory without a `package.json`, fails with a `vpx` error instead of a package manager error from `vp dlx`.
- `vite-plus` gains a `vpx` bin. A project with a different `vpx` in `node_modules/.bin` (the npm `vpx` package is a 0.0.1 placeholder without a bin) would see a bin conflict warning.
- In `package.json` scripts and `vp run`, that bin shadows the global shim: `vpx <name>` runs only binaries in `node_modules/.bin`. A name found only in global packages or on `PATH` fails with a hint, and a name found nowhere fails instead of being downloaded; `pkg@version`, `--package`, and `--shell-mode` still download. `vpx --version` there prints `vite-plus v<version>`.
- 脚本中的 `import.meta.glob()` 会返回一个对象，为每个匹配文件提供一个条目（[通配导入](#glob-imports)）。以前调用会抛出 `TypeError`，现在仅在调用不受支持时才抛出此类错误。
- `vite-plus` gains `@oxc-project/runtime` (pure JavaScript) as a dependency; `pirates` is bundled. No new platform packages.

## Open Items

- Windows Ctrl+C through the `vp.exe` spawn-and-wait path: `vp.exe` handles Ctrl+C and Ctrl+Break while it waits for the child (`vp_command::ConsoleCtrlGuard` in `spawn_tool`, `run_command`, and `execute_with_terminal_guard`, as the `vpx.exe` trampoline and `TerminalStateGuard` on Unix do), so the global `vpx` and `vp run` exit after the script's own cleanup. `vp_run_vpx_script_ctrl_c_cleanup` checks that the global vpx and `vp run` exit after a 300 ms `SIGINT` cleanup, with the script's code. It runs the script as a `vp run` task because the snapshot runner starts steps with Ctrl+C ignored, which only vite-task clears.

## Future Enhancements

- **`vp migrate` rules for other runners**: `esno` and `jiti` remain unsupported. Migration handles compatible `tsx`, `oxnode`, and transpile-only `ts-node` commands; see the [migration rules](../docs/guide/migrate-rules.md#package-script-rewrite-rules).
- **TypeScript eval and REPL**, once oxc-node transforms eval input.
- **按需启用的转换缓存**，使用与 tsx 类似的缓存键。含通配调用的文件，其缓存键必须也记录匹配到的文件。
- **更多通配导入形式**：`query: '?raw'` 与以 `/` 为根的模式（[通配导入的待解决问题](#glob-import-open-questions)），以及基于 tsconfig `paths` 的别名模式。
- **Programmatic API**: a `tsImport()` equivalent exported from `vite-plus`.

## References

- tsx source (v4.23.15): https://github.com/privatenumber/tsx/tree/v4.23.15/src; docs: https://tsx.is
- oxc-node source: https://github.com/oxc-project/oxc-node (`packages/core/register.mjs`, `packages/core/esm.mjs`, `src/lib.rs`); docs: https://oxc.rs/docs/guide/usage/oxc-node.html
- Rolldown vendoring in this repository: `packages/tools/src/sync-remote-deps.ts`, `packages/tools/.upstream-versions.json`, `packages/cli/BUNDLING.md`
- Node.js TypeScript support: https://nodejs.org/api/typescript.html; module customization hooks: https://nodejs.org/api/module.html#customization-hooks
- Vite 通配导入：https://vite.dev/guide/features.html#glob-import；Vite 用于未打包代码的插件：`vite/packages/vite/src/node/plugins/importMetaGlob.ts`；Rolldown 打包环境的插件：`rolldown/crates/rolldown_plugin_vite_import_glob`；globstar：https://github.com/shulaoda/globstar；oxc-node 中的实现：https://github.com/oxc-project/oxc-node/pull/937、https://github.com/oxc-project/oxc-node/pull/968、https://github.com/oxc-project/oxc-node/pull/969
