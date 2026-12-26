# 打包

`vp pack` 使用 [tsdown](https://tsdown.dev/guide/) 构建生产环境库。

## 概述

`vp pack` 使用 tsdown 构建库和独立可执行文件。适用于可发布的包和二进制输出。如果你想构建一个网页应用，请使用 `vp build`。`vp pack` 开箱即用地涵盖了构建库所需的一切功能，包括声明文件生成、多种输出格式、源码映射和压缩。

如需了解 tsdown 的工作原理，请参阅官方 [tsdown 指南](https://tsdown.dev/guide/)。

## 用法

```bash
vp pack
vp pack src/index.ts --dts
vp pack --watch
```

## 配置

将打包配置直接放在 `vite.config.ts` 中的 `pack` 块内，这样所有配置都集中在一个地方。我们不推荐在 Vite+ 中使用 `tsdown.config.ts`。

请参考 [tsdown 指南](https://tsdown.dev/guide/) 和 [tsdown 配置文件文档](https://tsdown.dev/options/config-file) 了解如何配置和使用 `vp pack`。

适用于：

- [声明文件 (`dts`)](https://tsdown.dev/options/dts)
- [输出格式](https://tsdown.dev/options/output-format)
- [监听模式](https://tsdown.dev/options/watch-mode)
- [独立可执行文件](https://tsdown.dev/options/exe#executable)

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    dts: true,
    format: ['esm', 'cjs'],
    sourcemap: true,
  },
});
```

### 输出扩展名、依赖和文件头 {#output-extensions-dependencies-and-banners}

- **`fixedExtension`：** 在 Node 上默认为 `true`，生成 `.mjs`/`.d.mts` 和 `.cjs`/`.d.cts`。在 `"type": "module"` 包中设置 `fixedExtension: false` 可保留 ESM 的 `.js`/`.d.ts` 和 CJS 的 `.cjs`/`.d.cts`。
- **`deps.alwaysBundle` / `deps.neverBundle`：** 使用 `deps.alwaysBundle`（替代 `noExternal`）强制打包特定包，或使用 `deps.neverBundle`（替代 `external`，设为 `true` 可将所有依赖外部化）将包保留为外部依赖。
- **`deps.onlyBundle`：** 允许打包的 `node_modules` 包列表。使用 `deps.alwaysBundle` 和 `dts: true` 打包运行时依赖时，设置 `deps.onlyBundle: false` 可以关闭打包提示（避免在生成声明时提示条目未使用）。
- **`banner`：** 在输出块前添加文本（例如许可证声明或 shebang）。接受字符串、`{ js?, css?, dts? }` 或 `({ format, fileName }) => ...` 形式的函数。

完整示例请参见[打包配置](/config/pack#key-options)。

### 插件 {#plugins}

将 [tsdown 插件](https://tsdown.dev/advanced/plugins#how-to-use-plugins)添加到 `vite.config.ts` 的 `pack.plugins` 中。如果还想使用 `vp dev` 和 `vp build` 所用的顶层 `plugins` 数组，请运行 `vp pack --from-vite`。

```ts [vite.config.ts]
import SomePlugin from 'some-plugin';
import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    plugins: [SomePlugin()],
  },
});
```

要延迟初始化插件，请在 `pack.plugins` 中使用 [`lazyPlugins`](./troubleshooting.md#slow-config-loading-caused-by-heavy-plugins)。例如，`plugins: lazyPlugins(() => [SomePlugin()])` 会在 tsdown 加载打包插件时才创建该插件。无论是否使用 `--from-vite` 都有效。

::: details 何时使用 getter
使用上面的数组时，每次命令加载 `vite.config.ts` 都会运行 `SomePlugin()`。如果它在初始化期间要扫描文件等，开销较大，可使用 getter 将这些操作推迟到读取 `pack.plugins` 时。这样，`vp lint` 等命令就能在不创建插件的情况下加载配置。

```ts [vite.config.ts]
import SomePlugin from 'some-plugin';
import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    get plugins() {
      return [SomePlugin()];
    },
  },
});
```

静态导入仍会随配置加载。每次读取 `pack.plugins` 都会再次调用 `SomePlugin()`。如果使用 `mergeConfig` 合并两个 `pack` 块，合并操作可能会提前触发初始化。
:::

## 声明文件 {#declaration-files}

开启 `dts` 后，tsdown 会选择声明生成器。它默认使用项目的 `typescript`，如果 tsconfig 启用了 `isolatedDeclarations`，则使用 Oxc。

如果未安装 `typescript`，`vp pack` 会使用 Vite+ 为类型感知检查提供的 `tsrs` 编译器生成声明。这是实验性功能。tsrs 只从 tsconfig 文件读取编译器选项，因此 `dts.compilerOptions` 和 `dts.tsconfigRaw` 需要 `typescript`。

如果项目已安装 `typescript`，仍希望使用 tsrs，请指定生成器。此时 `vp pack` 会使用 Vite+ 自带的 `tsrs`，并打印相同的实验性功能提示。若要使用另行安装的 `tsrs`，请设置 `dts.tsrs.moduleUrl`。声明插件的实验性警告仍会保留。

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    dts: { generator: 'tsrs' },
  },
});
```

## 独立可执行文件

`vp pack` 还可以通过 tsdown 的实验性 [`exe` 选项](https://tsdown.dev/options/exe#executable) 构建独立可执行文件。

当你希望将 CLI 或其他基于 Node 的工具作为无需单独安装 Node.js 的原生可执行文件分发时，请使用此功能。

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: ['src/cli.ts'],
    exe: true,
  },
});
```

可执行文件支持已内置于 Vite+ 中，因此你无需单独安装 `@tsdown/exe`。

构建可执行文件使用了 Node 的 [Single Executable Applications](https://nodejs.org/api/single-executable-applications.html) 支持，并且需要 Node.js 25.7.0 或更高版本。如果 `vp pack --exe` 报告不受支持的版本，请使用 `vp env use 26` 切换当前运行时。

有关配置自定义文件名、嵌入资源以及跨平台目标的详细信息，请参阅官方 [tsdown 可执行文件文档](https://tsdown.dev/options/exe#executable)。

## CSS 打包

`vp pack` 可以转换并打包 CSS（包括 CSS Modules 和 [Lightning CSS](https://lightningcss.dev/) 优化），用于你的入口点。此支持已内置到 Vite+ 中，因此你无需单独安装 `@tsdown/css` 或 `lightningcss`，即可开箱即用。

## 资源导入 {#asset-imports}

`vp pack` 不处理 `?raw` 和 `?url` 等 Vite 资源导入查询，因此 `./icon.svg?raw` 之类的导入会导致构建失败。内置的 CSS 支持可处理 CSS `?inline` 导入。

要将文件作为字符串导入，请将 [`unplugin-raw`](https://github.com/unplugin/unplugin-raw) 添加到 [`pack.plugins`](#plugins)：

```ts [vite.config.ts]
import Raw from 'unplugin-raw/rolldown';
import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    plugins: [Raw()],
  },
});
```
