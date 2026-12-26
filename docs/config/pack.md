# Pack Configuration

`vp pack` reads tsdown settings from the `pack` block in `vite.config.ts`. For details, please refer to [tsdown's configuration](https://tsdown.dev/options/config-file).

在导出的配置中声明 `pack`，或从配置函数返回它。与 tsdown 配置文件一样，`pack` 本身也可以是函数。`vp pack` 会用 `watch` 等命令行选项调用它，并按返回的配置进行构建。如果顶层 Vite 插件在 `config` 钩子中提供或修改了 `pack`，请将这些设置移到导出的配置块中。加载器会跳过 Vite 配置钩子。

对于转换打包产物的插件，请使用 `pack.plugins`。设置 `--from-vite` 可通过 tsdown 复用 Vite 插件和别名。在监视模式下，编辑配置或它导入的本地文件时，`vp pack` 会重新加载配置。

## Example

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

## 主要选项 {#key-options}

| 选项 | 说明 |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fixedExtension` | 当 `platform` 为 `'node'` 时，默认为 `true`，生成 `.mjs`/`.d.mts` 和 `.cjs`/`.d.cts`。在 `"type": "module"` 包中将其设为 `false`，可生成 `.js`/`.d.ts` 和 `.cjs`/`.d.cts`。 |
| `deps.alwaysBundle` | 强制打包匹配的包，即使已列在 `dependencies` 或 `peerDependencies` 中（替代 `noExternal`）。 |
| `deps.neverBundle` | 将匹配的包保留为外部依赖，或设为 `true` 将所有依赖外部化（替代 `external`）。 |
| `deps.onlyBundle` | 允许打包的 `node_modules` 包列表。将其设为 `false`，可在同时使用 `deps.alwaysBundle` 和 `dts: true` 时关闭打包提示（避免生成 `.d.ts` 时提示某些条目未使用）。 |
| `banner` | 在输出块前添加文本（例如许可证声明或 shebang）。接受字符串、`{ js?, css?, dts? }` 或 `({ format, fileName }) => ...` 形式的函数。 |

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: ['src/index.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    fixedExtension: false,
    banner: { js: '/* Copyright (c) Example */' },
    deps: {
      alwaysBundle: ['bundled-dep'],
      neverBundle: ['optional-peer'],
      onlyBundle: false,
    },
  },
});
```

## 环境变量 {#environment-variables}

当变量名以 `VITE_PACK_` 或 `TSDOWN_` 开头时，`vp pack` 会替换打包产物中的 `import.meta.env.NAME` 和 `process.env.NAME`。变量从命令的运行环境和 `envFile` 列出的文件中读取，环境优先于文件。除非 `envFile` 中列出了 `.env`，否则 `vp pack` 不会加载它。

设置 `envPrefix` 可改用其他前缀。该值会替换两个默认前缀，`--env-prefix` 选项又会覆盖你的设置。Vite 顶层的 `envPrefix` 选项不适用于 `vp pack`。

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    envFile: '.env',
    envPrefix: ['MY_LIB_'],
  },
});
```

变量值会成为发布文件的一部分，因此请勿使用能匹配密钥的前缀。

在启用缓存的 [`vp run`](/guide/cache#environment-variables) 任务或脚本中，`vp pack` 会获取这些前缀匹配的变量，并将其加入缓存键。如果配置或插件从 `process.env` 读取某个变量，请使用在 [`cache.env`](/config/run#cache-env) 中列出该变量的任务，即使其名称已带有这些前缀之一也一样。

直接运行时，空前缀会选择所有变量。在启用缓存的任务中，空前缀不会向[干净环境](/guide/cache#environment-variables)添加变量。

## 工作区 {#workspace}

在根目录的 `pack` 块中设置 `workspace`，即可用一条 `vp pack` 命令构建 monorepo 中的多个包。可通过一个 glob 模式或一组 glob 模式选择包目录，设为 `true` 则选择根目录下所有包含 `package.json` 的目录。默认情况下，`vp pack` 会跳过 `node_modules`、`dist`、`test`、`tests`、`temp` 和 `tmp` 目录。设置 `workspace.exclude` 可更改此列表。

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    workspace: ['packages/*'],
  },
});
```

每个选中的包都使用根目录的 `pack` 块构建。如果包自己的 `vite.config.ts` 包含 `pack` 块，就会将它合并到根配置之上，类似于 tsdown 中包自己的 `tsdown.config.ts`。将 `workspace.config` 设为 `false` 可仅使用根配置块。CLI 选项会合并到这两层配置之上，因此 `--env.KEY` 等嵌套选项会添加到配置块的 `env` 对象中。如果还要将工作区根目录作为包构建，请在 glob 模式中加入 `'.'`，例如 `['.', 'packages/*']`。这样根目录就会按自身的 `pack` 块构建一次。

只有在为所有格式或 `format` 中某个格式设置了 `entry`，或包中存在 `src/index.ts` 文件时，`vp pack` 才会构建该包。`vp pack --format esm` 会保留各配置块的 `format.esm` 设置，因此仅有 `esm` 入口的包也会构建。CLI 选项优先于特定格式的设置，例如 `vp pack src/cli.ts --format esm` 会构建 `src/cli.ts`。因此工作区根目录无须设置入口。日志行以每个 `package.json` 中的 `name` 为标签，`vp pack --filter <name>` 可以只构建一个包。

在没有独立 `vite.config.ts` 的包目录中运行 `vp pack` 时，该包会使用根目录的 `pack` 块，`vp pack` 只构建该包。

工作区模式并行构建各包，不考虑依赖顺序，也不使用任务缓存。`vp pack --concurrency <count>` 限制所有包合计的并行构建数量。若要构建相互依赖的包，请为每个包添加 `vp pack` 构建脚本，然后运行 `vp run -r build`，它会遵循[依赖顺序](/guide/run#recursive-r)。
