# 运行二进制文件 {#running-binaries}

使用 `vpx`、`vp exec` 和 `vp dlx` 运行软件包二进制文件和脚本，无需在本地安装、下载的包和项目特定工具之间切换。

## 概述 {#overview}

`vpx` 会根据第一个参数执行以下操作之一：

- [`vpx <package>`](#running-package-binaries) runs a binary from a local or remote npm package, like `npx`.
- [`vpx <file>`](#running-scripts) 运行 TypeScript 或 JavaScript 文件，类似 `tsx`；[`vpx --watch <file>`](#watch-mode) 会在文件所用内容变化时重新运行，类似 `tsx watch`。

其他命令可以更严格地控制二进制文件的来源：

- [`vp exec`](#vp-exec) 从本地 `node_modules/.bin` 目录运行命令，找不到时回退到 `PATH`。
- [`vp dlx`](#vp-dlx) 在不将软件包添加为依赖项的情况下运行软件包二进制文件。

`vpx -v` 或 `vpx --version` 会显示 Vite+ 版本，类似 `vp --version`。在 `package.json` 脚本中，`vpx` 会显示项目 `vite-plus` 包的版本。

## 运行软件包二进制文件 {#running-package-binaries}

```bash
vpx [options] <pkg[@version]> [args...]
```

`vpx` 会按顺序在本地 `node_modules/.bin` 目录、Vite+ 管理的全局软件包和系统 `PATH` 中查找二进制文件。如果都找不到，`vpx` 会下载软件包并通过 `vp dlx` 运行。使用 `pkg@version`、`--package/-p` 或 `--shell-mode` 时，则会直接通过 `vp dlx` 运行。

### 选项 {#options}

- `-p, --package <name>` 在运行命令前安装指定的包。每个包都要单独传入一次，包括提供该命令的包
- `-c, --shell-mode` 在 shell 中执行命令
- `-s, --silent` 抑制 Vite+ 输出，只显示命令输出

### 示例 {#examples}

```bash
vpx eslint .
vpx create-vue my-app
vpx oxlint@1.85.0 --version
vpx -p cowsay -c 'echo "hi" | cowsay'
```

包管理器和 `vp run` 会将 `node_modules/.bin` 放在 `PATH` 的最前面，因此 `package.json` 脚本会运行项目 `vite-plus` 包中的 `vpx` bin。该 bin 无需全局 CLI，并且只会在本地 `node_modules/.bin` 目录中查找。与全局 `vpx` 一样，已安装的二进制文件会直接运行；`pkg@version`、`--package/-p` 或 `--shell-mode` 则通过 `vp dlx` 运行。未安装二进制文件时会报错，因此脚本不会意外下载软件包：

```
error: vpx: 'eslint' is not installed in node_modules
note: Add it to devDependencies, or run `vp dlx eslint` to download and run it.
```

## 运行脚本 {#running-scripts}

```bash
vpx [--tsconfig <path>] [node options] <file> [args...]
```

`vpx` 可直接运行 TypeScript 和 JavaScript 文件，无需 `tsx` 或 `ts-node` 依赖。脚本使用项目的 Node.js 版本，即 [`vp node`](/guide/env) 选择的版本，并通过 Vite+ 捆绑的 [oxc-node](https://github.com/oxc-project/oxc-node) loader 运行。

```bash
vpx ./scripts/seed.ts --dry-run
vpx scripts/build.mts
vpx --watch ./server.ts
vpx --env-file=.env ./scripts/migrate.ts
vpx --tsconfig tsconfig.scripts.json ./tools/gen.ts
```

### Files and Package Names

当 `vpx` 的参数符合以下情况时，会将其作为文件运行：

- 以 `./`、`../` 或 `/` 开头的路径（Windows 上还包括 `.\`、`..\`、`C:\` 等盘符路径或 `\\`），且扩展名为 `.ts`、`.mts`、`.cts`、`.tsx`、`.js`、`.mjs`、`.cjs` 或 `.jsx`
- 具有上述扩展名且实际存在的文件名，例如 `scripts/seed.ts`
- shebang 指定由 `vpx` 运行的文件路径（参见[Shebang 脚本](#shebang-scripts)）

不存在的路径或带 TypeScript 扩展名的不存在名称会报错：`vpx` 不会为其下载软件包。Node.js 选项之后的参数（例如 `vpx --inspect seed.ts`）中，只有不存在的路径会由 `vpx` 报错；不存在的名称由 Node.js 报错。若带 JavaScript 扩展名的名称不是文件（例如 `highlight.js`），则会运行同名软件包。

### 支持的语法 {#supported-syntax}

- Node.js 类型剥离不支持的 TypeScript 语法：枚举、命名空间、参数属性和 JSX
- 标准（TC39）装饰器与 `accessor` 字段，或启用了 `"experimentalDecorators": true` 的旧版装饰器，包括 `emitDecoratorMetadata`
- `import` 和 `require()` 中的 tsconfig `paths`、指向 `.ts` 文件的 `.js` 说明符以及不带扩展名的说明符
- 支持 ESM 和 CommonJS，包括对 `.ts` 文件调用 `require()`；`.cts` 文件属于 CommonJS，因此使用 `import x = require('...')` 和 `export =`，其中的 `import`/`export` 声明会报错并建议改为 `.mts` 文件
- 支持发布在 `node_modules` 中的 TypeScript
- 使用相对模式的 `import.meta.glob`；请参阅[通配导入](#glob-imports)
- 支持 tsconfig `jsx`、`jsxImportSource`、`jsxFactory`、`jsxFragmentFactory`、`useDefineForClassFields` 和 `verbatimModuleSyntax`；默认值见 [JSX](#jsx) 和 [tsconfig](#tsconfig)

::: warning
请勿将标准装饰器用于名称带引号的实例字段，例如 `@column 'first-name' = 'Ada'`。`vpx` 会报错并停止。请用方括号包住名称：`@column ['first-name'] = 'Ada'`。`vp build`、`vp pack` 和 `vp test` 接受带引号的名称，但装饰器收到的 `context.name` 是 `null`，而 `context.access` 会读写名为 `"null"` 的属性而不是该字段。
:::

`vpx` 不会执行类型检查。请运行 [`vp check`](/guide/check) 进行类型检查。

### 通配导入 {#glob-imports}

脚本可以通过 Vite 的 [`import.meta.glob`](https://vite.dev/guide/features.html#glob-import) 按模式查找模块。`vpx` 使用它时无需 Vite 配置：

```ts
// src/server.ts, next to src/routes/health.ts
const routes = import.meta.glob('./routes/*.ts');
console.log(Object.keys(routes)); // [ './routes/health.ts' ]

for (const load of Object.values(routes)) {
  const route = await load();
}
```

`vpx` 支持以下形式：

- 相对模式（以 `./` 或 `../` 开头），或相对模式数组。以 `!` 开头的模式用于排除匹配结果：`'!**/*.test.ts'` 会排除测试文件，`'!**/__tests__/**'` 会排除相应目录及其中全部文件。
- `eager: true` 会直接将模块放进对象，而不是放入用于导入模块的函数。立即加载调用会转换成静态导入，所以这些模块会在文件本身的导入之前执行，即使调用位于从不执行的分支中。请使用 `--env-file` 或 `--import` 设置环境，无需使用 `import './env.ts'`。
- `import: '<name>'`，从每个模块取得一个导出。
- `base: './<folder>'`，让匹配模式和结果键以另一个目录为起点。
- `exhaustive: true`，也会匹配以 `.` 开头的名称和 `node_modules` 内的文件；也支持 `caseSensitive: false`。

模式和选项必须是字面量。脚本执行不受支持的调用时，会抛出带有原因的 `TypeError`。`vpx` 不支持：

- 以 `/` 开头的模式，以及 `@/routes/*.ts` 之类的别名。Vite 会通过项目根目录和配置解析它们，而脚本没有这些信息。
- 以 `**` 开头的模式。请用 `'./**/*.ts'` 代替 `'**/*.ts'`。
- `query` 和 `as`。Node.js 将匹配的文件加载为模块，不会加载为文本或 URL。

要读取文本文件，可以用 `Object.keys()` 获取路径，这不会导入文件：

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const files = Object.keys(import.meta.glob('./sql/*.sql'));
const sql = files.map((file) => readFileSync(join(import.meta.dirname, file), 'utf8'));
```

每个条目会加载其键所指的文件：`./routes/hello.js` 会加载 `hello.js`，即使旁边也有 `hello.ts`。

与任何使用 `import.meta` 的文件一样，使用 `import.meta.glob` 的文件是 ES 模块。`vpx` 会在运行文件前将每个直接调用替换为对应对象。因此 `typeof import.meta.glob` 为 `'undefined'`，带类型断言的调用（例如 `(import.meta as any).glob()`）也会失败。`vpx` 不会替换 JavaScript 依赖中的调用。

条件判断无法阻止立即加载调用。如果某脚本也在 Vite 中运行，且在 `typeof import.meta.glob === 'function'` 分支中有立即加载 `.vue` 文件的通配导入，Node.js 仍会加载这些 `.vue` 文件，并抛出 `SyntaxError`。请省略 `eager`，或将调用移到单独文件，在分支内导入，例如使用 `await import('./pages.ts')`。

[`vp pack`](/guide/pack) 和 [`vp build`](/guide/build) 只支持 `vpx` 的一部分模式，且模式没有匹配结果时不会发出警告。如果也要打包脚本：

- 用 `{ts,tsx}` 替代 `(ts|tsx)`，用 `[1-3]` 替代 `{1..3}`。
- 用 `'!**/*.test.ts'` 代替 `'!./**/*.test.ts'`，用 `'!**/__tests__/**'` 代替 `'!**/__tests__'`。
- 请复制脚本需要读取的文本文件，例如用 `vp pack ./src/server.ts --copy src/sql`。

要为 `import.meta.glob` 提供类型，请在 tsconfig 中将 `vite-plus/client` 与 Node.js 类型一起列出：`"types": ["node", "vite-plus/client"]`。该条目也会声明脚本中实际没有的 `import.meta.env`。请将模块类型作为类型参数传入，例如 `import.meta.glob<{ default: Handler }>('./routes/*.ts')`。没有此参数时，模块类型为 `unknown`。

添加、移除或重命名匹配的文件时，[`vpx --watch`](#watch-mode) 会重新运行脚本。

### 选项 {#options-1}

- `--tsconfig <path>` 对每个文件应用同一个 tsconfig（参见 [tsconfig](#tsconfig)）
- `--watch` 在文件所用内容变化时重新运行该文件（参见[监视模式](#watch-mode)）
- 文件之前的 Node.js 选项（例如 `--inspect`、`--test`、`--env-file`、`--require` 和 `--import`）会传给 Node.js；通过 `--require` 和 `--import` 加载的模块也可以是 TypeScript
- 文件之后的所有内容（包括 `--`）都会传给脚本

### Shebang 脚本 {#shebang-scripts}

脚本可以将 `vpx` 作为解释器。请赋予文件可执行权限并保留扩展名：

```ts
#!/usr/bin/env vpx
// scripts/release.ts
```

如果项目中没有全局安装的 `vp`，通过 `npm run` / `vp run` 或 `PATH="$PWD/node_modules/.bin:$PATH" ./scripts/release.ts` 调用时，`#!/usr/bin/env vpx` 会解析到本地的 `node_modules/.bin/vpx`。请保留 `#!/usr/bin/env vpx`，不要改用 `node --import`。

### 在 `package.json` 脚本中使用 {#in-packagejson-scripts}

The `vpx` bin of the `vite-plus` package runs scripts on its own, so `"seed": "vpx ./scripts/seed.ts"` works in `package.json` scripts without the global CLI. It runs them on the Node.js that started it, which inside `vp run` and package manager scripts is the project's version.

### 直接使用 Node.js {#using-node-js-directly}

要使用 `node` 运行 TypeScript，请传入 `--import vite-plus/register`。该参数会在脚本运行前注册 Vite+ TypeScript loader：

```bash
node --import=vite-plus/register ./scripts/seed.ts
node --import vite-plus/register --test ./test/example.test.ts
NODE_OPTIONS='--import=vite-plus/register' node ./scripts/seed.ts
```

请先在项目中安装 `vite-plus`。Node.js 从项目中解析 `vite-plus/register`。加载器提供与 `vpx` 相同的 TypeScript 转换、[通配导入](#glob-imports)、tsconfig 解析和源码映射，并要求与 Vite+ 相同的 Node.js 版本。

如果工具会自行启动 Node.js，请将 `--import vite-plus/register` 添加到其 Node.js 参数或 `NODE_OPTIONS`。将现有的 `--import tsx` 参数替换为 `--import vite-plus/register`。例如，AVA 配置可以这样设置：

```json
{
  "ava": {
    "nodeArguments": ["--import=vite-plus/register"]
  }
}
```

保留工具现有的 TypeScript 文件模式和其他设置。JavaScript 启动器也可以先运行 `await import('vite-plus/register')`，再动态导入 TypeScript 文件。启动器中的静态 TypeScript 导入会在注册前解析，因此静态导入需要使用 `--import`。

`fork()` 和 worker 会通过 Node.js 参数继承 `--import` 选项。`NODE_OPTIONS` 也会将该选项传给派生的 Node.js 进程。替换子进程参数或环境时，遵循 Node.js 的常规继承规则。

要选择 tsconfig，请设置 `VP_SCRIPT_TSCONFIG=tsconfig.scripts.json`。现有的 `TSX_TSCONFIG_PATH` 变量也有效，但优先级低于 `VP_SCRIPT_TSCONFIG`。否则会按[常规 tsconfig 查找方式](#tsconfig)处理。每个 worker 都会根据自己的环境选择配置，因此不同 worker 可以使用不同 tsconfig，而不改变父进程。

标志、测试发现和原生监视模式由 Node.js 自身管理。`node --watch` 不知道 `import.meta.glob` 的匹配模式，因此新增匹配文件时不会重跑脚本；[`vpx --watch`](#watch-mode) 则会。Eval 和标准输入可以导入 TypeScript 文件，但不会转换直接输入的文本。用 `--require` 加载的模块会先于通过 `--import` 加载的模块运行。要加载 TypeScript 设置文件，请将 `--import ./setup.ts` 放在 `--import vite-plus/register` 之后。多次导入 `vite-plus/register` 无碍，即使工具已经在 `vpx` 下运行也是如此。

使用 `vite-plus/register` 时也适用[与 tsx 的编译差异](#coming-from-tsx)。

### 监视模式 {#watch-mode}

```bash
vpx --watch [watch options] [node options] <file> [args...]
```

`vpx --watch` 会运行文件，并在文件所用内容变化时重新运行，类似 `tsx watch`。它不是 Node.js 自带的监视模式：`vpx` 会运行 oxc-node 的监视器（`oxnode watch`），并使用 `vpx` loader 执行文件。

```bash
vpx --watch ./src/server.ts --port 3000
vpx --watch --include "./config/*.json" --exclude "src/**/*.test.ts" ./src/server.ts
vpx --watch --inspect --clear-screen=false ./src/index.ts
```

它会监视脚本导入或 require 的所有文件（也包括工作线程中的文件）、`vpx` 读取的 tsconfig 文件及其 `extends` 指向的文件、导入失败时尝试查找的文件（创建这些文件会重跑脚本），以及 `--env-file` 文件。除非通过 `--include` 指定，否则不会监视从 `node_modules` 导入的文件。

添加、删除或重命名匹配 [`import.meta.glob`](#glob-imports) 模式的文件时，也会重跑脚本，`node_modules` 中的文件同样适用。只有脚本已经导入匹配文件时，编辑该文件才会触发重跑。对于脚本自行读取的文件，请使用 `--include` 传入相对于工作目录的模式，例如 `--include "./src/sql/*.sql"`。如果脚本每次运行都会创建或删除符合自身匹配模式的文件，请用 `--exclude` 排除这些文件，否则可能每次运行都会触发下一次运行。

某些导入也需要额外选项：

- 对于脚本通过 `loadConfigFromFile()` 加载的配置，Vite 会进行打包，因此修改配置不会重跑脚本。请通过 `--include ./vite.config.ts` 指定它。
- 如果工作线程从字符串启动（`eval: true`），或使用自己的 `execArgv` 或 `env`，它可能不会受到监视。用 `--include` 指定它加载的文件。
- 脚本创建、导入并删除同一个文件时，也可能引发循环重跑。请使用 `--exclude` 排除它。

按 Return 可立即重跑。Ctrl+C 会停止脚本和监视器，再按一次可强制终止。`vpx --watch --help` 会列出可用选项：

- `--include <glob>` 也会监视匹配的文件；`--exclude <glob>` 则始终排除匹配文件
- `--clear-screen=false`（或 `--no-clear-screen`）会保留先前运行的输出；仅在终端中才会清屏
- `--kill-signal <signal>` 会在重新运行前停止脚本（默认 `SIGTERM`）；`--kill-timeout <ms>` 会在指定时间后强制结束（默认 5000）
- `--rerun-on-enter=false`（或 `--no-rerun-on-enter`）会将 stdin 留给脚本使用
- `--poll[=<ms>]` 会改用轮询而非文件系统事件，适用于 Docker、WSL 和网络驱动器
- `--tsconfig <path>` 对所有文件应用同一个 tsconfig，与 `vpx <file>` 一样

`tsx watch` 的 `--ignore`、`--no-cache` 及 `CHOKIDAR_USEPOLLING` 变量也有效（`--no-cache` 不起作用：`vpx` 没有转换缓存）。Node.js 监视选项 `--watch-preserve-output` 和 `--watch-kill-signal` 也有效，因此为 `tsx watch` 或 `node --watch` 编写的脚本可以迁移。会启动 Node.js 监视模式的 `--watch-path` 会报错并提示使用 `--include`；`--test`、`--eval` 和其他不会运行文件的选项也一样。其他 Node.js 选项应放在文件之前。

### tsconfig

`vpx` 从 tsconfig 读取编译器选项，但不会进行类型检查。与 `tsc` 一样，每个文件选择上层目录中最近的一份 tsconfig，要求该 `tsconfig.json` 通过 `files`、`include`、`exclude` 或项目的 `references` 将该文件纳入；同时也会解析 `extends`。`include` 只有在 `"allowJs": true` 时才会覆盖 JavaScript 文件。`node_modules` 中的文件，以及没有被任何 tsconfig 纳入的文件，不使用 tsconfig，因此会采用下方默认值。像 tsx 一样，此类文件仍会使用上层最近的 `tsconfig.json` 解析 `paths` 别名：如果根目录的 tsconfig 中 `include` 为 `["src"]`，那么 `scripts/` 中的脚本可以导入与 `src/` 相同的别名。选用的配置取决于文件位置，和当前工作目录无关，所以 `vpx` 在任何目录运行时都会以相同方式编译该文件。

`--tsconfig <path>` 则会对每个文件应用同一份配置，包括该配置未包含的文件。如果没有指定 `--tsconfig`，可以按顺序通过 `TSX_TSCONFIG_PATH`、`TS_NODE_PROJECT` 或 `OXC_TSCONFIG_PATH` 选择配置。如果 `--tsconfig` 指定的文件不存在，`vpx` 会报错退出。如果是上述某个变量指定了不存在的文件，或 tsconfig 解析失败，`vpx` 会打印警告，并在不使用该配置的情况下运行。

没有适用 tsconfig 的文件会将 `compilerOptions` 视为空对象：

| 选项                              | 未使用 tsconfig 时的行为                                                                                                                                                                                                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `module` | 模块格式由 `package.json` 的 `"type"` 决定：`"module"` 使用 ESM，其他情况为 CommonJS。`.mts` 始终使用 ESM，`.cts` 始终使用 CommonJS。在任何软件包中使用 `import` 或 `export` 的文件都作为 ESM 运行，但 tsconfig 的 `module` 可以改变这一行为（见 [CommonJS 软件包](#commonjs-packages)）。当 tsconfig 的 `module` 为 `es2015`、`es2020`、`es2022` 或 `esnext` 时，`.ts` 和 `.tsx` 一律作为 ESM 运行，无论 `"type"` 是什么。 |
| `paths`、`baseUrl`                  | 无。导入按照 Node.js 规则解析，此外还支持 `.js` 指向 `.ts` 或 `.tsx`、`.mjs` 指向 `.mts`、`.cjs` 指向 `.cts`，以及省略扩展名的导入。                                                                                                                         |
| `useDefineForClassFields` | `true`：类字段采用 `[[Define]]` 语义并以原生方式运行，对应 `ES2022` 或更新的 `target`。如果类使用装饰器，类字段会被编译。较低的 `target` 会切换为 `[[Set]]` 语义，和 `tsc` 一样。 |
| `experimentalDecorators` | `false`：使用标准装饰器。使用参数装饰器会报错并提示开启该选项。 |
| `emitDecoratorMetadata`           | `false`.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `jsx`、`jsxImportSource`           | 自动运行时，从 `react/jsx-runtime` 导入（参见 [JSX](#jsx)）。                                                                                                                                                                                                                                            |
| `verbatimModuleSyntax`            | `false`：运行时未使用绑定的导入会被移除，同时保留其副作用。                                                                                                                                                                                                                                               |
| `rewriteRelativeImportExtensions` | `false`。无论是否启用，`./file.ts` 导入都有效。                                                                                                                                                                                                                                                           |

无论 tsconfig 如何设置，类型都会被移除，枚举、命名空间和参数属性都会被编译。`strict`、`lib` 等类型检查选项不起作用；`target` 只会影响类字段的默认行为。

### CommonJS 软件包 {#commonjs-packages}

如果文件的 `package.json` 设置了 `"type": "commonjs"`，且其 tsconfig 的 `module` 是 `commonjs`、`node16`、`node18`、`node20` 或 `nodenext`，`vpx` 就会像 `tsc` 一样，将使用 `import` 或 `export` 的 `.ts` 或 `.tsx` 文件编译为 CommonJS。设置 `"allowJs": true` 时，这也适用于 `.js` 和 `.jsx` 文件。此类文件可以使用 `__filename`、`__dirname` 和 `require`。

如果文件使用 `import.meta` 或顶层 `await`、`package.json` 没有 `"type"`，或运行在 Node.js 22.18.0 至 22.22.2 上，则作为 ES 模块运行。

在编译输出或你自己编写的调用中，`require()` 会找到与 `import` 相同的文件。`./lib.js` 和 `./lib` 都能找到 `lib.ts`，并应用 tsconfig 的 `paths`。编译后的 `lib.js` 与 `lib.ts` 同目录时，TypeScript 文件会获取 `lib.ts`，而引用 `./lib.js` 的 JavaScript 文件会获取 `lib.js`。Node.js 按目录缓存相对 `require()` 的结果。因此，同一目录下的 JavaScript 和 TypeScript 文件都 require `./lib.js` 时，会拿到第一次调用找到的文件。

### JSX

`.jsx` 和 `.tsx` 文件会编译为 JSX 运行时调用，默认为 React。请安装所用的运行时（`react` 或 `jsxImportSource` 指定的软件包）；Vite+ 不会捆绑 JSX 运行时。tsconfig 选项会选择运行时：

| tsconfig `jsx`                  | 输出                                                                                                                                 |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| 未设置或为 `"react-jsx"`        | 自动运行时：从 `<jsxImportSource>/jsx-runtime` 导入 `jsx()` 和 `jsxs()`；`jsxImportSource` 默认为 `react`                             |
| `"react-jsxdev"`                | 开发运行时：从 `<jsxImportSource>/jsx-dev-runtime` 导入 `jsxDEV()`，并传入每个元素的文件名、行号和列号                               |
| `"react"`                       | 经典运行时：使用 `React.createElement()` 或 `jsxFactory`；片段使用 `React.Fragment` 或 `jsxFragmentFactory`                           |
| `"preserve"`、`"react-native"` | 自动运行时，因为 Node.js 无法直接运行 JSX                                                                                             |

即使文件导入的经典工厂函数（例如 `import { h, Fragment } from 'my-jsx'`）仅供 JSX 使用，该导入仍会保留。

文件中的 pragma 注释会覆盖 tsconfig：

```tsx
/** @jsxImportSource my-jsx */
```

```tsx
/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
import { h, Fragment } from 'my-jsx';
```

文件同时包含 `@jsx` 和 `@jsxImportSource` 时，`@jsxImportSource` 会选择自动运行时，`@jsx` 则被忽略。所有注释中的 pragma 都会被读取，因此普通注释中的说明文字（例如 `// @jsxImportSource is set above`）也会更改运行时。

只有在 tsconfig 设置了 `"allowJs": true` 时，`.jsx` 文件才会使用其中的 JSX 选项，与 `tsc` 和 tsx 一致。否则会使用上述默认值。

不支持依赖编译器插件的 JSX。`vpx` 只会将 JSX 编译为运行时导出的 `jsx()`、`jsxs()`、`jsxDEV()` 调用或经典工厂函数。若配置依赖 Babel 或打包工具插件转换 JSX（通常设置为 `"jsx": "preserve"`），则运行时会失败，或丢失插件添加的功能。

### 从 tsx 迁移 {#coming-from-tsx}

`vp migrate` 会将 `package.json` 脚本中的 tsx 命令改写为 `vpx`，并在不再使用时移除 `tsx` devDependency；参见[tsx 到 `vpx`](/guide/migrate-rules#tsx-to-vpx)。大多数可通过 tsx 运行的脚本也可原样通过 `vpx` 运行。以下差异可能需要调整：

- **JSX 默认值：** 未设置 tsconfig `jsx` 选项时，tsx 会将 JSX 编译为 `React.createElement()`，这要求 `React` 在作用域中；`vpx` 则使用自动运行时。要保留经典输出，请设置 `"jsx": "react"`。由于默认行为不同，除非文件包含 `/** @jsxRuntime automatic */` 或 tsconfig 设置为 `"jsx": "react-jsx"`，tsx 也会忽略单独的 `/** @jsxImportSource … */` 注释；`vpx` 会直接应用该注释。
- **选择 tsconfig**：tsx 只使用与工作目录最近的一份 `tsconfig.json`。`vpx` 为每个文件选择最近且包含该文件的配置（见 [tsconfig](#tsconfig)），因此有自己 `tsconfig.json` 的包内文件可能使用其他选项。如需为所有文件使用同一配置，请传入 `--tsconfig tsconfig.json`，或为 `vite-plus/register` 设置 `TSX_TSCONFIG_PATH=tsconfig.json`。此时 `vpx` 也会将配置应用到没有被其纳入的文件。tsx 仅会对配置纳入的文件应用 `experimentalDecorators` 等转换选项，但仍可使用 `paths` 和 `baseUrl` 解析其他文件的导入。例如，`"include": ["src"]` 时，`scripts/seed.ts` 只有在使用 `vpx --tsconfig` 时才会采用配置中的转换选项。
- **旧版和标准装饰器**：选定的 tsconfig 决定采用哪一类装饰器。如果文件在 `vpx` 下使用了不同的 `experimentalDecorators` 值，就会在旧版和标准装饰器之间切换，`vp migrate` 不会对此发出警告。此时装饰器可能接收不同的参数，`vpx` 不会报错。若禁用了 `experimentalDecorators`，`vpx` 会拒绝参数装饰器。
- **带引号名称的装饰字段**：tsx 允许在 `@column 'first-name' = 'Ada'` 这种实例字段上运行标准装饰器，`vpx` 则会报错停止。请用方括号包住名称（见[支持的语法](#supported-syntax)）。
- **`.cts` 文件中的 `import` 或 `export`：** tsx 会将其编译为 CommonJS，`vpx` 则会报错。请将文件改名为 `.mts`，或使用 `import x = require()` 和 `export =`。
- **CommonJS 软件包中的 `import`**：在没有 `"type": "module"` 的软件包中，对于使用 `import`、`export` 或 `import.meta` 的 `.ts` 或 `.js` 文件，tsx 会将其编译成 CommonJS，因此 `__filename`、`__dirname` 和 `require` 仍然可用。`vpx` 只会在 `"type": "commonjs"` 且 tsconfig 的 `module` 匹配时这样处理（见 [CommonJS 软件包](#commonjs-packages)）。与 Node.js 一样，其他这类文件会作为 ES 模块运行，因此未定义这些全局值。从 ES 模块对其进行默认导入时，也只会得到默认导出，而非整个模块。请改用 `import.meta.filename`、`import.meta.dirname` 和 `createRequire(import.meta.url)`。
- **来自 CommonJS 模块的名称**：如果 `vpx` 将文件作为 ES 模块运行，而某个导入指定的名称在 CommonJS 模块源码中找不到，Node.js 就会终止脚本。例如 `import { groupBy } from 'lodash'`，或者 `config.js` 包含 `module.exports = { port: 3000, host: 'x' }` 时执行 `import { host } from './config'`。使用 `import * as _ from 'lodash'` 时，`_.groupBy` 是 `undefined`。tsx 会将这些导入编译为 `require()`，并在运行时读取对应名称。请导入默认导出，再从中读取所需名称，例如 `import _ from 'lodash'`。
- **未加 `type` 的类型**：当 `Options` 是接口或类型别名时，`export { Options } from './types'` 在 `vpx` 中会失败，因为该文件作为 ES 模块运行，而 `./types` 没有这个导出。在 tsx 中，该名称的值为 `undefined`。请写成 `export { type Options } from './types'` 或 `export type { Options }`。tsconfig 选项 [`isolatedModules`](https://www.typescriptlang.org/tsconfig/#isolatedModules) 会让 TypeScript 报告这些导出。
- **编译后的 CommonJS 的默认导入**：对于设置了 `__esModule` 的 CommonJS 模块，tsx 向默认导入提供 `exports.default`。`vpx` 与 Node.js 一样，会提供整个 `module.exports`，因此需要从该值读取 `.default`。`vp migrate` 不会检查这项差异。
- **tsconfig 中用于 ES 模块的 `module` 值**：当 tsconfig 的 `module` 为 `es2015`、`es2020`、`es2022` 或 `esnext` 时，`vpx` 将每个 `.ts` 和 `.tsx` 脚本作为 ES 模块运行，而 tsx 忽略该选项。因此，使用了 `require()` 或 `__dirname` 但没有 `import` 或 `export` 的脚本会失败。如果通过 `require()` 或 `--require` 加载的文件也使用了这些值，且它导入或导出了一个类型（例如通过 `import type`），同样会失败。请使用 `import`，或将 `.ts` 文件重命名为 `.cts`。
- **ES 模块中的 `module.exports`**：如果 `.mts` 文件，或 `"type": "module"` 软件包中的 `.ts`、`.tsx`、`.jsx` 文件使用了 `module` 和 `exports`，tsx 仍会定义这两个值，除非文件包含其他 `export`、`import.meta` 或顶层 `await`。和 Node.js 一样，`vpx` 不会在这些文件中定义这两个值，因此 `module.exports` 和 `export =` 会失败。请使用 `export`，或将不使用 `import` 的 `.ts` 或 `.mts` 脚本重命名为 `.cts`。
- **没有扩展名的路径**：`tsx scripts/seed` 会运行 `scripts/seed.ts`，而 `vpx` 会将 `scripts/seed` 当作包名（参见[文件和包名称](#files-and-package-names)），且找不到 `./scripts/seed`。请写成 `vpx scripts/seed.ts`。
- **信号：** tsx 会将 `SIGINT` 和 `SIGTERM` 转换为退出码 130 和 143，并先运行 `process.on('exit')` 处理器。`vpx` 中信号会像 Node.js 一样结束脚本，因此请在 `process.on('SIGINT')` 或 `process.on('SIGTERM')` 处理器中清理资源。
- **Node.js 版本：** `vpx` 需要 Node.js `^22.18.0 || ^24.11.0 || >=26.0.0`；tsx 也支持更旧版本。
- **Watch mode**: `tsx watch` becomes `vpx --watch`, which takes tsx watch's options (see [Watch Mode](#watch-mode)). It also reruns the script on tsconfig edits and when a file a failed import looked for is created, which tsx watch misses.
- **Eval、REPL 和 `--check`：** `vpx --eval`、REPL 和 `vpx --check` 不会转换 TypeScript。
- **`node --import tsx`**：将它替换为 [`node --import vite-plus/register`](#using-node-js-directly)，包括工具设置和 `NODE_OPTIONS` 中的用法。
- **其他 loader：** 将 `--import tsx` 改为 `--import vite-plus/register`。同时注册两个 TypeScript loader 会让它们争相处理相同文件。

### 从 oxnode 迁移 {#coming-from-oxnode}

`vp migrate` 可以将 `oxnode <file>` 替换为 `vpx <file>`，并将 `oxnode watch <file>` 替换为 `vpx --watch <file>`。二者都使用 oxc-node 的转换器和监视器。加载 `@oxc-node/core/register` 的 Node.js 命令和字面量 `NODE_OPTIONS` 赋值会改用 `vite-plus/register`。只有在没有剩余命令或导入需要时，迁移才会移除独立的开发依赖。参见 [oxnode 到 `vpx`](/guide/migrate-rules#oxnode-to-vpx)。

### 从 ts-node 迁移 {#coming-from-ts-node}

`vp migrate` 可以将受支持的 transpile-only ts-node 命令替换为 `vpx`。受支持的 Node.js preload 和字面量 `NODE_OPTIONS` 赋值会使用 `vite-plus/register`。由于两种替代方式都不执行类型检查，仍会进行类型检查的命令会保留。自定义编译器设置以及剩余 loader 或 API 用法也可能要求保留 `ts-node`。参见 [ts-node 到 `vpx`](/guide/migrate-rules#ts-node-to-vpx)。

## `vp exec`

使用 `vp exec` 运行已安装在项目中或可在环境中使用的工具。

```bash
vp exec <command> [args...]
```

示例：

```bash
vp exec eslint .
vp exec tsc --noEmit
```

## `vp dlx`

Use `vp dlx` for one-off package execution without adding the package to your project dependencies. See the [dlx command reference](/guide/package-management/dlx) for options and package-manager compatibility.

```bash
vp dlx <package> [args...]
```

示例：

```bash
vp dlx create-vite
vp dlx oxlint@1.85.0 --version
```
