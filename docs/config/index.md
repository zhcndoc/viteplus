# 配置 Vite+

Vite+ 将项目配置集中在一个地方：`vite.config.ts`，允许你将多个顶层配置文件合并到一个文件中。你可以继续使用原有的 Vite 配置，如 `server` 或 `build`，并为其余工作流添加 Vite+ 模块：

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  server: {},
  build: {},
  preview: {},

  create: {},
  run: {},
  fmt: {},
  lint: {},
  check: {},
  test: {},
  pack: {},
  staged: {},
});
```

## Vite+ 专属配置

Vite+ 通过以下扩展增强了基础 Vite 配置：

- [`create`](/config/create) 用于项目和模板脚手架默认配置
- [`run`](/config/run) 用于 Vite 任务
- [`fmt`](/config/fmt) 用于 Oxfmt
- [`lint`](/config/lint) 用于 Oxlint
- [`check`](/config/check) 用于 `vp check` 默认配置
- [`test`](/config/test) 用于 Vitest
- [`pack`](/config/pack) 用于 tsdown
- [`staged`](/config/staged) 用于暂存文件检查
- [`defaultPackage`](#defaultpackage) 用于工作区根目录下无参数应用命令的默认目标

## defaultPackage

当你在包含配置文件的目录中直接执行 `vp dev` / `vp build` / `vp preview` / `vp pack` 时，用于指定默认目标目录，相当于隐式执行 [`vp -C <dir>`](/guide/monorepo#app-commands)：

```ts [vite.config.ts]
export default {
  defaultPackage: './frontend',
};
```

vp 会在不执行配置文件的情况下读取这些值，因此即使仓库根目录没有 vite-plus 依赖，`defaultPackage` 也同样有效（例如 Laravel 或 Rails 仓库的 Vite 应用位于 `frontend/` 中，而 vite-plus 仅安装在该目录下）。正因为采用静态读取，这些值必须保持为普通字符串字面量，而不能使用表达式。显式指定的 `-C` 或位置参数目标始终优先于配置文件。

## 从工具中读取配置 {#read-config-from-a-tool}

使用 `vite-plus/config` 的 `loadUserConfig` 读取项目导出的值。例如，工具可以只请求格式化器和代码检查器的设置。

```ts
import { loadUserConfig } from 'vite-plus/config';

const loaded = await loadUserConfig({ fields: ['fmt', 'lint'] });
if (loaded) {
  console.log(loaded.path, loaded.config.fmt, loaded.config.lint);
}
```

默认情况下，加载器只在当前目录中查找。设置 `cwd` 可更改查找目录。设置 `configFile` 可通过绝对路径或相对于 `cwd` 的路径选择文件。自动查找不到文件时，加载器返回 `undefined`。如果显式指定的文件不存在或无法加载，则会抛出异常。

对于 `check`、`lint`、`fmt`、`run`、`pack` 和 `staged`，加载器会先尝试在不运行 JavaScript 的情况下仅读取请求的字段。例如，它能从 `{ fmt: { semi: false }, plugins: [react()] }` 中读取 `fmt` 而无须加载 React，也能判断该对象没有 `run` 块。传入 `fields: []` 可获取文件路径和空配置。

静态读取可以跳过导入、顶层代码和配置函数，即使它们在执行时会抛出异常。请避免依赖副作用或从其他模块修改导出的对象。如果需要计算某项设置，请从配置函数返回该值，或直接在字段中使用表达式。

只要有一个请求的字段需要 JavaScript，加载器就会调用一次 Vite 的 `loadConfigFromFile`，并从该导出中读取所有请求的字段。请求 `plugins` 或 `test` 等其他字段、省略 `fields`、设置 `skipStaticExtraction: true` 或 `VP_SKIP_STATIC_CONFIG=1` 时也一样。求值会执行导入、顶层代码和配置函数（包括异步函数），跳过 Vite 插件钩子，并保留路径的原始写法。使用 `configEnv` 可向配置函数传入其他命令或模式，默认分别为 `build` 和 `development`。

当 `vp check` 使用 JavaScript 对配置求值时，Oxlint 和 Oxfmt 可以在此次调用中复用得到的 `lint` 和 `fmt` 设置。如果设置包含函数等无法保存为 JSON 的值，各工具会独立加载自己的设置。不同的 `vp check` 调用始终各自加载设置，包括由 `vp run` 或 `vp staged` 启动的检查。

使用 `loaded.dependencies` 监视配置变化。它包含配置文件的绝对路径，以及 Vite 与其一起打包的本地文件路径，已去重。静态读取只返回配置文件。由于导入的文件可能变化，请在每次加载后刷新监视列表。
