# 迁移规则 {#migration-rules}

This reference describes exactly what `vp migrate` does to a project: how it updates dependencies, rewrites source imports and package scripts, and adjusts package-manager configuration. See the [migration guide](./migrate.md) for the command overview and workflow.

Except for [Before You Migrate](#before-you-migrate), which lists steps you take yourself, everything below describes automatic behavior.

## 迁移前 {#before-you-migrate}

1. 运行 `vp upgrade`，以便全局 CLI 使用最新的迁移规则。过时的本地 `vite-plus` 并不会阻止迁移：当项目的本地副本版本较旧时，迁移会委托给全局 CLI。
2. 必要时，将项目升级到 Vite 7+ 和 Vitest 4+。如果包在 `dependencies` 或 `devDependencies` 中列出了 electron-vite，请将其升级到 6+，这是首个支持 Vite 8 的稳定版。迁移时若发现更早的版本就会停止，但只在工作区根目录检查 Vite。使用 npm 时，如果 `node_modules` 根目录中的 Vite 5 仅由 VitePress 1 使用，就不会阻止迁移，除非根 `package.json` 允许将 Vite 5 用作可选的对等依赖，或任一 `package.json` 列出了 `@vitejs/plugin-vue` 5 或其他主版本的 VitePress。当根 `package.json` 已经依赖 `vite-plus` 时，迁移会跳过对 Vite 和 electron-vite 的检查。
3. 从工作区根目录运行 `vp migrate`。在自动化环境中使用 `--no-interactive`。
4. 检查每个发生变更的清单、包管理器配置、源码重写结果和生成的锁文件。
5. 使用 `vp install`、`vp check`、`vp test` 和 `vp build` 进行验证。

迁移具有幂等性：成功迁移后再次运行，不应产生新的差异。

## Upgrade vs. Full Setup

对于已经依赖 `vite-plus` 的项目，`vp migrate` 只执行升级：它会更新依赖和包管理器配置，并完成导入。它不会修改项目设置。

- `--full` 还会运行设置操作：Git hooks、编辑器配置、代理文件、ESLint、Prettier、tsup 和 tsx 迁移、框架 shim、tsconfig 的 `baseUrl` 修复，以及将 Volta 固定版本转换为 `.node-version`。
- `--full` 会检查现有的 Renovate 配置中是否有 `group:vitePlus` 预设。参见[依赖更新机器人](./upgrade-project.md#dependency-bots)。
- `--hooks`、`--agent` 和 `--editor` 可在不使用 `--full` 的情况下选择单个设置操作。

默认升级跳过原本适用的设置操作时，会提示运行 `vp migrate --full`。对于 `--full` 只发出警告并保留的运行器用法，例如执行类型检查的 ts-node 命令或 `require('ts-node').register()` 调用，不会触发此提示。尚未使用 Vite+ 的项目始终执行完整迁移。

## TanStack Router

TanStack Router 每次构建都会重新生成 `src/routeTree.gen.ts`。在 monorepo 中，`vp create` 和 `vp migrate` 会将每个应用的路径（例如 `apps/web/src/routeTree.gen.ts`）添加到根目录的 `fmt.ignorePatterns` 和 `lint.ignorePatterns` 中。对于已有的 Vite+ 工作区，请运行 `vp migrate --full`。自定义路由树路径需要手动添加到两个列表中。

如果 CLI 无法安全地添加根配置块，就会显示警告。

- 如果 `...shared` 等展开语法可能提供该配置块，请将相对于工作区的路径添加到共享配置中。
- 如果根目录从 `vite` 导入 `defineConfig`，`vp create` 会保持它不变。要使用 Vite+ 选项，请导出普通对象，或在根目录安装 `vite-plus` 并导入它的 `defineConfig`。
- 新的根配置块可以覆盖包设置，即使是没有名称的私有包也一样。从应用目录运行检查时，请将 `src/routeTree.gen.ts` 添加到应用的 `ignorePatterns`。从根目录运行检查时，请将包设置移到[根目录覆盖项](./monorepo.md#root-config-with-overrides)，并将相对于工作区的路径添加到根目录的 `ignorePatterns`。

## Oxlint JSON 继承 {#oxlint-json-inheritance}

当 `.oxlintrc.json` 或 `.oxlintrc.jsonc` 使用 `extends` 时，`vp migrate` 会根据声明该路径的配置文件解析相对路径。它会创建共享 TypeScript 配置，并通过 `lint.extends` 引入，包括嵌套继承。Oxlint 会遵循现有的合并顺序、规则严重级别和 overrides。迁移后，普通的 `vp lint` 无需 `-c` 标志即可使用这些规则。

迁移假设项目使用 ESM。共享配置会转换为同级 `.ts` 文件。JavaScript 和 TypeScript 配置中的导入会使用 `.js` specifier；Vite 和 TypeScript 会将它们解析到生成的源文件，无需更改编译器设置。文件级 TypeScript pragma 会保留在生成的导入之前。工作区使用者（包括拥有共享配置的工作区）会复用相同的生成模块。迁移默认值会保留在每个工作区自己的 `lint` 配置块中。修改这些 TypeScript 文件即可更新共享设置。原有共享 JSON 和 JSONC 文件会保留，供其他使用者使用；修改原文件不会更新迁移后的配置。

JS 插件声明会留在原有配置或 override 中。相对插件路径会在运行时通过 `fileURLToPath(new URL(..., import.meta.url))` 转为绝对路径。显式继承的 `typeAware` 和 `typeCheck` 设置优先于迁移默认值。

清理时会分别移除每个已完成的工作区符号链接。仍保留在磁盘上的共享别名会继续保留其目标和依赖。

共享配置的所有者会通过对共享模块的引用，将 `env`、`globals`、`settings` 和 `ignorePatterns` 保留在 `lint` 配置块顶层。修改这些字段会作用于所有者；其他使用者不会继承这些字段。

生成模块包含源标记。之后再次迁移时会复用这些模块而不覆盖用户修改，因此冲突解决后，保留该配置的使用者仍可迁移。没有匹配源标记的现有模块会被视为冲突。

合并失败或已有 `lint` 块时，会在 Vite 配置中记录待处理标记，以便解决冲突后单独重试。合并成功后会移除标记。如果已合并的 JSON 文件保留在磁盘上，Vite 配置会记录完成标记。之后有一次运行移除了该文件，也会删除此标记。修复不可读取的配置后，请再次运行 `vp migrate`，以迁移其余使用方并删除不再需要的 JSON 文件。

共享配置导入使用字面路径，因此 Vite 和 TypeScript 可以解析包含 `#` 或 `%` 的文件名。包含 `?` 或实际反斜杠的相对导入路径需要手动迁移：Vite 会将 `?` 视为 query 分隔符，TypeScript 会将反斜杠视为路径分隔符。遇到这些情况时，迁移会保留 JSON 配置并发出警告。

缺失文件、无效 JSON、继承循环、输出文件冲突，以及解析结果与 Vite 配置目录不同的包级插件都会产生警告，并保留原配置。项目或工作区之外的配置、`node_modules` 中的配置、CommonJS Vite 配置，以及已有的 `lint` 配置块都需要手动合并。工作区 JSON 的删除会等到所有迁移结果确定后才执行。保留 JSON 使用者的传递依赖会继续保留，包括所有者已成功迁移的配置。如果无法读取继承关系图，工作区 JSON 文件会保留，其所有者会使用共享模块，因为无法读取的使用者可能引用这些配置。`vp lint` 仍会拒绝 `lint.extends` 中的字符串路径；只有迁移时才会解析路径。

## Oxlint 和 Oxfmt 的 TypeScript 配置 {#oxlint-and-oxfmt-typescript-configs}

`vp lint` 和 `vp fmt` 读取 `vite.config.ts` 中的 `lint` 和 `fmt` 块。它们不读取 `oxlint.config.ts`、`oxfmt.config.ts` 或对应的 `.mts` 变体。`vp migrate` 会保留并导入这些文件：

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';
import type { OxlintConfig } from 'vite-plus/lint';

import oxfmtConfig from './oxfmt.config.js';
import oxlintConfig from './oxlint.config.js';

const lintConfig: OxlintConfig = oxlintConfig;

export default defineConfig({
  fmt: oxfmtConfig,
  lint: {
    ...lintConfig,
    options: {
      typeAware: true,
      typeCheck: lintConfig.options?.typeAware !== false,
      ...lintConfig.options,
    },
    jsPlugins: [
      ...(lintConfig.jsPlugins ?? []),
      { name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' },
    ],
    rules: {
      'vite-plus/prefer-vite-plus-imports': 'error',
      'vite-plus/vitest-matcher-types': 'error',
      ...lintConfig.rules,
    },
  },
});
```

你的设置优先于迁移的默认值。如果 `tsconfig.json` 使用了 `baseUrl`，迁移会省略 `options` 行。

在配置文件中，迁移会用 `satisfies` 与来自 `vite-plus/lint` 或 `vite-plus/fmt` 的类型替换原来从 `oxlint` 或 `oxfmt` 引入的 `defineConfig`，使项目无需再依赖单独的软件包：

```ts [oxlint.config.ts]
import type { OxlintConfig } from 'vite-plus/lint';

export default {
  rules: { 'no-console': 'error' },
} satisfies OxlintConfig;
```

通过 `-c` 或 `--config` 传入上述文件的脚本、lint-staged 命令和任务会改用 `vite.config.ts`。如果迁移无法更新某条命令，例如路径中含有变量，会发出警告。

如果迁移保留了 lint-staged，例如项目使用了 [Husky](./migrate.md#git-hook-tools)，则保留 lint-staged 命令，以及它们运行的 `oxlint`、`oxfmt` 或 `vitest` 依赖。要切换到 Vite+，请把命令中的 `oxlint` 和 `oxfmt` 分别替换为 `vp lint` 和 `vp fmt`，并传入 `vite.config.ts`。

如果复合项目的配置（例如 `tsconfig.node.json`）列出了 `vite.config.ts`，迁移会将工具配置及其导入的本地文件一并加入清单。

有些项目无法编译这些文件。例如，导入 `../../oxlint.config.ts` 的配置需要 `allowImportingTsExtensions`；设置了 `outDir` 的项目也会拒绝根目录外的文件。这时迁移会保留配置，并发出列出项目和 TypeScript 错误的警告。

如果项目使用 TanStack Router，新的 `fmt` 块也会忽略 `src/routeTree.gen.ts`。

当 `package.json` 未设置 `"type": "module"` 时，Vite 会按 CommonJS 加载 `vite.config.ts`。如果配置必须使用 ES 模块，例如导入的包没有 CommonJS 入口，迁移会创建 `vite.config.mts`，并保留现有 `vite.config.ts` 的名称。

首次迁移会覆盖根目录和每个工作区包。对现有 Vite+ 项目运行 `vp migrate --full` 时，则处理根目录并替换上次迁移生成的默认块。

以下情况下，迁移会保留配置并发出警告：

- `vite.config.ts` 已包含你自己的 `lint` 或 `fmt` 块。
- `vite.config.ts` 使用 CommonJS，或导出的内容并非迁移可编辑的配置对象。
- 配置文件没有默认导出。
- 配置需要 ES 模块，但 Vite 会按 CommonJS 加载现有的 `vite.config.ts`。

如果软件包在 `dependencies`、`optionalDependencies` 或 `peerDependencies` 中列出了 `oxlint` 或 `oxfmt`，则会保留其配置。

同一目录为同一工具保留两份配置时，Oxlint 和 Oxfmt 会报错，例如同时存在 `.oxlintrc.json` 和 `oxlint.config.ts`。首次迁移会检查根目录和每个工作区包，`vp migrate --full` 则会检查根目录。如果发现这样的目录，迁移会在更改项目之前列出文件并停止。请保留其中一份配置，再重新运行命令。

## 对 Oxlint 和 Oxfmt 配置的引用 {#references-to-oxlint-and-oxfmt-configs}

首次运行 `vp migrate` 会将 `.oxlintrc.json(c)` 和 `.oxfmtrc.json(c)` 分别合并到 `lint` 和 `fmt` 块中。对现有 Vite+ 项目运行 `vp migrate --full` 时，只合并根目录的配置。Vite 配置、`package.json` 脚本、lint-staged 配置或 Git 钩子指定的配置不会合并。如果其他位置没有引用已合并的配置，迁移会更新指定该配置的 `package.json` 脚本，然后删除 JSON 文件：

| 之前                                                                            | 之后                                                               |
| ----------------------------------------------- | --------------------------------------- |
| `oxlint -c .oxlintrc.json src`                  | `vp lint src`                           |
| `oxlint -c ../../.oxlintrc.json`（包内） | `vp lint -c ../../vite.config.ts` |
| `oxfmt -c packages/app/.oxfmtrc.json`（根目录） | `vp fmt -c packages/app/vite.config.ts` |

如果其他文件或脚本引用了已合并的配置，例如 CI 工作流、`prelint` 脚本或其 Node.js 辅助脚本、自定义 Oxlint 配置，迁移会保留 JSON 文件和用于选择该文件的 `-c` 标志，并列出使用方。这类文件或脚本可能在工具读取 JSON 文件之前写入新的规则。Vite 配置中的 `staged` 和 `run.tasks` 等命令也视为其他使用方，因为它们可以在不同目录执行。迁移会查找项目目录及脚本指定的文件，因此代码注释中的匹配也会让迁移保留文件。项目目录之外的工作流、被 Git 忽略的目录中的其他文件、Markdown 文件和锁文件则不在此列。如果某个 `package.json` 脚本选择工作区包自己的配置，例如 `npx oxfmt -c .oxfmtrc.json`，不会因此保留根目录的配置。lint-staged 配置中的相同命令则会，因为 lint-staged 可以在根目录中运行该命令。

如果 Git 钩子会读取配置但未显式指定配置名，迁移也会保留它。[现有钩子](/guide/migrate#git-hook-tools)仍生效时，钩子、钩子工具配置、lint-staged 或 nano-staged 配置以及它们启动的脚本中的 `oxlint` 或 `oxfmt` 命令，都会自行找到 JSON 文件。

不带 `-c` 的命令会读取 Vite 配置，仍指定保留的 JSON 文件的命令则读不到之后对 Vite 配置的修改。请更新列出的文件。没有其他配置通过 `extends` 引用它、也没有符号链接指向它时，可以删除 JSON 文件。如果 Vite 配置已有 `lint` 或 `fmt` 块，迁移不会合并 JSON 设置，请先手动合并。以后运行 `vp migrate --full` 时，不会再次合并已保留的 JSON 文件。如果文件已修改，命令会提示手动合并。命令通过 Vite 配置中的 `// vp migrate: merged` 注释识别该文件，因此删除文件时也请移除对应注释。

## Pack 配置 {#pack-configuration}

`vp migrate` 会更新 `vite.config.*` 中的静态 `pack` 对象，以及 `tsdown.config.*` 中导出的对象，以适配 [tsdown 0.23](https://github.com/rolldown/tsdown/releases/tag/v0.23.0)。对于已有的 Vite+ 项目，即使不使用 `--full` 也会执行此操作，包括工作区包。支持数组和由 `defineConfig` 回调返回的直接对象。JSON tsdown 配置会在合并到 `vite.config.ts` 后接收相同的更新。

| 之前的选项                                                       | 更新后的选项                                                                           |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `bundle: false`                                                    | `unbundle: true`                                                                      |
| `bundle: true`                                                   | 移除；打包仍然是默认行为                                                               |
| `outExtension`                                                     | `outExtensions`                                                                       |
| `publicDir`                                                        | `copy`                                                                                |
| `removeNodeProtocol: true`                                         | `nodeProtocol: 'strip'`                                                               |
| `injectStyle`                                                      | `css.inject`                                                                          |
| `inlineOnly` / `deps.onlyAllowBundle`                              | `deps.onlyBundle`                                                                     |
| `noExternal`                                                       | `deps.alwaysBundle`                                                                   |
| `skipNodeModulesBundle: true` / `deps.skipNodeModulesBundle: true` | `deps.neverBundle: true`                                                              |
| `dts.tsgo` / `dts.oxc`                                           | 使用 `dts.generator` 选择；保留生成器选项对象并移除布尔标志                             |
| `dts.cjsReexport`                                                | 移除；tsdown 会单独生成 CJS 声明                                                         |
| `tsdown` 或 `vp pack` 脚本中的 `--public-dir`                    | `--copy`                                                                               |

迁移会在最终安装依赖前检查项目已安装的 tsdown 版本。对于 Vite+ pack 配置，它会读取已安装的 `vite-plus/dist/toolchain.json`，包括迁移重写导入之前就已导入 `vite-plus/pack` 的 `tsdown.config.*` 文件。独立的 tsdown 配置使用其已安装的 tsdown 版本。缺少此清单的旧版 Vite+ 会保留原有默认值。对于 tsdown 0.23 或更高版本，迁移不会插入兼容性默认值。对于较旧或未知版本，如果未设置 `deps.resolveDepSubpath`，迁移会将其设为 `true`，以保留原来的默认行为。已启用的 ATTW 检查如果没有指定配置档案，就会获得 `profile: 'strict'`。对于低于 0.16 的独立 tsdown，在为 Node.js 构建时还会将 [`fixedExtension`](https://tsdown.dev/reference/api/Interface.UserConfig#fixedextension) 设为 `false`，以保留输出文件名。当工作区根配置（使用 [`workspace`](/config/pack#workspace) 选项或通过 `-W` 构建）设置了其他值时，迁移不会向其下任何包添加 `fixedExtension`，因为从根目录构建的包会继承该值。如果某个包只会单独构建，请在该包中设置 `fixedExtension: false` 来保留文件名。如果未安装 tsdown，迁移将无法检测这种情况，请先安装依赖或自行设置 `fixedExtension: false`。没有配置文件的包则需使用 `vp pack --no-fixed-extension`。已显式指定的值（包括 `false`）会保持不变。

插入的设置包含注释，提供文档链接和采用新默认值的说明。移除 `deps.resolveDepSubpath: true` 可[按原样保留外部子路径导入](https://tsdown.dev/options/dependencies#deps-resolvedepsubpath)。移除插入的 `attw.profile: 'strict'` 后会使用新的 `esm-only` [解析配置档案](https://tsdown.dev/options/lint#profiles)，跳过 `node10` 和 CommonJS 解析检查。移除 `fixedExtension: false` 后会始终生成 `.mjs` 和 `.cjs` 文件，请同时更新 `package.json` 中的路径。如果包依赖原有行为，请保留对应设置。迁移不会为显式设置添加这些注释。

`noExternal` 会移到 `deps.alwaysBundle`，保留匹配表达式、引用和回调方法。原有的 `deps.alwaysBundle` 值保持不变。

如果 `external` 与任一种形式的 `skipNodeModulesBundle` 一同出现，迁移会在设置 `deps.neverBundle` 前先将静态匹配器和对本地常量的引用移到 `inputOptions.external`。常量声明和引用保持原样，从而保留原来的匹配规则，包括外部文件路径。遇到不支持的匹配器、冲突的 `inputOptions` 或专用于声明文件的依赖规则时，该 pack 对象的现有选项都会保持不变，并提示需要手动迁移。上述默认值中，只有 `fixedExtension` 仍会添加。

转换不会对配置代码求值。包含展开语法、计算键或重复键的对象，以及通过变量导出或传给 `defineConfig` 的普通对象都需要人工检查。迁移不会更新它们，也不会添加上面的默认值。相互冲突的新旧选项也需要人工检查。动态布尔选择器、无关的 Vite 选项及插件选项均保持不变。脚本传给 `build()` 的选项也保持不变，如果其中包含 [`skipNodeModulesBundle`](#replace-skipnodemodulesbundle-by-hand)，迁移会发出警告。迁移后请运行 `vp pack` 检查结果。Node.js 版本要求、TypeScript 模块解析和通过编程方式调用 `build()` 的返回值需要单独检查。

### 手动替换 `skipNodeModulesBundle` {#replace-skipnodemodulesbundle-by-hand}

对于调用 `build()` 的脚本以及无法自动升级的 pack 配置中的 `skipNodeModulesBundle`，迁移会发出警告。Vite+ 会忽略此选项，因此 `node_modules` 中的包可能进入输出。以下选项可以保留 `skipNodeModulesBundle: true` 的输出行为：

```ts
await build({
  deps: {
    neverBundle: true,
    resolveDepSubpath: true,
    alwaysBundle: [/^@my-org\/ui(\/|$)/, /^@app\//],
  },
  inputOptions: {
    external: ['cloudflare:workers'],
  },
});
```

- `neverBundle: true` 会排除所有看起来像包名的导入。要打包的工作区包和 tsconfig `paths` 别名，请列在 `alwaysBundle` 中。字符串只匹配完全相同的导入路径，因此如需包含子路径，请使用正则表达式。
- 如果 `skipNodeModulesBundle` 取决于某个条件，请保留该条件，例如 `neverBundle: isNode ? (true as const) : []`。添加到 `alwaysBundle` 中的名称也需要相同的条件。在 JavaScript 文件中省略 `as const`。
- 如果 `skipNodeModulesBundle` 为 `false`，请将其移除。如果脚本加载了设置 `neverBundle: true` 的 tsdown 配置，请改用 `neverBundle: []`，因为 `undefined` 不会覆盖该值。
- `resolveDepSubpath: true` 会为没有 `exports` 的包保留子路径导入中的文件扩展名。没有扩展名，Node.js 就无法加载这些导入。如果脚本或它加载的 tsdown 配置中已设置 `resolveDepSubpath`，请保留该值。
- 将 `external` 或现有 `neverBundle` 中的名称、正则表达式和函数移到 `inputOptions.external`。脚本加载的 tsdown 配置中也要这样做，因为脚本中的 `neverBundle` 即使为 `[]`，也会替换配置中的值。`inputOptions.external` 也适用于声明文件。

然后运行脚本，将输出与上一次构建进行比较。

### 使用 TypeScript Go 构建声明文件 {#typescript-go-declaration-builds}

如果某个包使用 TypeScript 5 或 6 并选择 `@typescript/native-preview` 构建声明文件，请在升级 Vite+ 时运行 `vp migrate`。迁移能识别 `pack.dts.generator: 'tsgo'` 和较旧的 `dts.tsgo: true` 语法。它会在提供编译器的包中安装 TypeScript 7.1 或更高版本，如果没有发现其他用途，还会移除预览版依赖。Vite+ 会选择其内置声明插件支持的稳定版本，在该稳定版本发布前则选择测试版或候选发布版。迁移报告会显示安装的版本。共享该编译器的包也会获得新的 `tsc` 命令。已经使用 `typescript@7.0` 构建声明文件的项目可以继续使用该版本。

Vite+ 1.10 中的 `vp migrate` 会安装 `typescript@7.1.0-beta`，Vite+ 1.11 则安装 `typescript@7.1.1-rc`。Vite+ 1.12.0 的核心包不接受这些预发行版本作为 peer 依赖，因此对于将 `vite` 设为核心包别名的项目，npm 会拒绝安装。迁移会在每个工作区包中将这两个确切版本升级为稳定版；如果项目采用 Vite+ 前就使用其中一个版本，也会升级。根目录的 `overrides.typescript` 如果设置了这两个版本之一，也会同步升级，因为 npm 不接受与直接依赖不一致的覆盖。

如果有组件需要经典的 TypeScript API，迁移会保留 TypeScript 6 或更早版本。这包括导入该 API 的包、`typescript` 对等依赖范围不含新版本的包或直接依赖，以及使用相同编译器并选择 `generator: 'tsc'` 的配置。此时迁移会将 `generator: 'tsgo'` 改为 `generator: 'tsc'`，用已有编译器构建声明文件，并报告更改。如果其他包已使用无法运行 `tsc` 的 TypeScript 7 构建同一配置，迁移会保持配置和 `@typescript/native-preview` 不变并报告冲突。要在之后使用 `tsgo`，请将 `typescript` 升级到 7.1 或更高版本，再次选择 `generator: 'tsgo'`。

迁移会报告以下需要审查的配置：动态选择编译器或使用自定义 `tsgo.path` 的配置，以及除了变量声明和最后一条 `return` 之外还有其他语句的配置函数。在变量声明之后，只有当文件从 `vite-plus`、`vite`、`vitest/config`、`vite-plus/pack` 或 `tsdown` 导入 `defineConfig`，且没有本地声明替换它时，返回的 `defineConfig` 调用才会被视为配置辅助函数。否则，迁移会将该配置列为待审查项。在 TypeScript 7.1 中，`tsgo.path` 标识 API 服务器可执行文件。迁移不会更改待审查配置的编译器，并会报告加载同一编译器的所有其他配置。如果另一个包在升级后或迁移前已经使用 TypeScript 7 构建该配置，报告会要求待审查的编译器使用 TypeScript 7.1，并保留 `generator: 'tsgo'`。如果声明需要源码映射，请在 tsconfig 中设置 `compilerOptions.declarationMap: true`。使用 TypeScript 7 时，`vp pack` 需要此设置才能写入指向 TypeScript 源文件的声明映射。[上游迁移说明](https://github.com/rolldown/tsdown/releases/tag/v0.23.5)

#### 不使用 `vp migrate` 时 {#without-vp-migrate}

如果升级 Vite+ 时没有运行 `vp migrate`，对于仍使用 `@typescript/native-preview` 的包，`vp pack` 会停止并报告类似下面的错误：

```
The selected TypeScript version does not support tsgo. Install TypeScript 7.1, or set `tsgo.moduleUrl` to a compatible version.
```

请执行与迁移相同的更改：

1. 在 pack 配置中，将 `dts.tsgo: true` 替换为 `dts.generator: 'tsgo'`。
2. 找到 `vp pack` 加载的 `typescript`。它是从已安装的 `vite-plus` 解析出的版本，通常属于工作区根目录。使用 pnpm 或 Yarn 2 及更高版本时，分别声明了 `vite-plus` 和 `typescript` 的软件包会加载自己的编译器，包括通过 `vp run` 启动该包的 `vp pack` 时。
3. 如果没有组件需要经典 TypeScript API，请将该包中的 `typescript` 升级到 7.1 或更高版本，并保留 `generator: 'tsgo'`。
4. 如果导入 `typescript` 的代码、`knip` 或 TypeDoc 等工具，或某个库的对等依赖范围需要 TypeScript 6 或更早版本，请保留该版本，并将 `generator: 'tsgo'` 改为 `generator: 'tsc'`。
5. 如果没有脚本运行 `tsgo`，也没有代码导入该包，请移除 `@typescript/native-preview`。
6. 如果使用 `generator: 'tsgo'` 构建带源码映射的声明文件，请在 tsconfig 中设置 `compilerOptions.declarationMap: true`。

如果要保留 TypeScript 6，同时仍用 `tsgo` 构建声明文件，请用另一个包名安装 TypeScript 7.1 或更高版本，例如将 `typescript-next` 作为 `npm:typescript` 的别名。然后将 `pack.dts.tsgo.moduleUrl` 指向它：

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    dts: {
      generator: 'tsgo',
      tsgo: { moduleUrl: import.meta.resolve('typescript-next') },
    },
  },
});
```

两个包都会安装 `tsc` 可执行文件，包管理器可能会链接 `typescript-next` 提供的那个。这样一来，现有的 `tsc` 脚本就会运行 TypeScript 7。若要在脚本中保留经典编译器，请在声明 `typescript` 的包中通过路径运行它，例如 `node ./node_modules/typescript/bin/tsc --noEmit`。

## 任务缓存配置 {#task-cache-configuration}

`vp migrate` 会将每个任务顶层的 `env`、`untrackedEnv`、`input` 和 `output` 移入任务的 [`cache`](/config/run#cache) 对象。它会更新 `vite.config.*` 中静态的 `run.tasks` 对象。现有 Vite+ 项目（包括工作区包）即使不使用 `--full` 也会执行此迁移。

| 之前的任务配置 | 更新后的任务配置 |
| -------------------- | ---------------------------------------------- |
| 没有 `cache`   | 添加 `cache` 并移入这些设置 |
| `cache: true`  | 将 `true` 替换为移入的设置 |
| `cache: { ... }` | 将移入的设置添加到现有对象 |

```ts
// Before
build: {
  command: 'vp build',
  env: ['NODE_ENV'],
  input: [{ auto: true }, '!dist/**'],
},

// After
build: {
  command: 'vp build',
  cache: {
    env: ['NODE_ENV'],
    input: [{ auto: true }, '!dist/**'],
  },
},
```

移入的设置会保留原有文本和缩进，[迁移后的格式化步骤](#after-the-migration)会将它们缩进到 `cache` 中。位于设置前独立一行的注释，以及同一行设置后面的 `//` 注释，都会随设置一起移动。

此转换不会执行配置代码。如果任务存在以下情况，迁移会保持任务不变并给出手动迁移警告：

- 存在展开属性、计算键、转义键或重复键；
- 被移入的设置写成方法，例如 `input() { ... }`；
- 被移入设置与其逗号之间有注释，或 `cache` 中最后一个设置之后有注释；
- `cache` 中已存在一个被移入的设置；
- `cache` 的值不是 `true` 或对象字面量。

如果任务位于 `vite.config.*` 中的对象内，但该对象本身不是导出的配置（例如配置引用的变量，或传给 `mergeConfig` 的对象），迁移也会发出警告。其他模块中创建的任务（例如共享辅助函数创建的任务）不会被检测到。请手动移入这些设置；`vp run` 会列出仍需处理的任务。

当 `cache: false` 时，移入的设置不会生效，因此请决定移除它们还是启用缓存。对于其他方面均已更新的项目，`vp migrate` 会打印这些警告，但不会继续执行迁移的其余部分。

## 依赖规则 {#dependency-rules}

迁移会保留项目的软件包管理器声明策略。现有的 `packageManager` 或 `devEngines.packageManager` 字段仍是事实来源，而仅依赖锁文件的项目仍保持未固定状态。具体来说，迁移不会将其自身安装时使用的软件包管理器版本转变为贡献者或 CI 所需的新精确版本。迁移推断出未声明的软件包管理器时，会打印警告；希望显式固定版本的项目可以使用 `vp env pin`。

下面概述各工具链依赖项的处理方式：

| 依赖                           | 处理方式                                                                                                                                                           |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vite-plus`                    | 在迁移的包中添加；普通范围会重新固定为明确的目标版本，可直接指定或通过 catalog 指定。                                                                                |
| `vite`                         | 保留现有声明并指向 core 别名。仅使用 `vite-plus` 的 pnpm 包不需要新增 `vite` 条目（见 [Vite 和 Overrides](#vite-and-overrides)）。                                  |
| `vitest`                       | 常见的 node 模式下会移除，因为 `vite-plus` 会间接提供它。仅在[直接需要时](#when-vitest-is-directly-required)保留或添加。                                             |
| `@vitest/*`                    | 直接安装的锁步包会与捆绑的 Vitest 版本对齐（见 [Vitest 生态包](#vitest-ecosystem-packages)）。                                                                       |
| `@voidzero-dev/vite-plus-test` | 在所有位置移除，包括 dependencies、overrides、resolutions 和 catalog 别名。导入会重写为当前的 `vite-plus/test*` 接口。                                               |

Vite+ 捆绑了 Oxlint、Oxfmt、tsdown、`@vitest/browser` 和 `@vitest/browser-preview`，因此迁移时会移除这些 `devDependencies` 条目。如果迁移后仍存在对 `oxlint` 或 `oxfmt` 的导入（例如[保留的配置](#oxlint-and-oxfmt-typescript-configs) `oxlint.config.ts` 中的 `defineConfig`），或保留的 lint-staged 命令仍会运行该工具，则会保留相应的依赖。如果软件包还在 `dependencies`、`optionalDependencies` 或 `peerDependencies` 中列出其中一项，则会保留该项的所有声明，包括开发依赖。此类软件包会发布或运行自身的工具，而其使用方不一定使用 Vite+。例如，tsdown 插件会将 `tsdown` 保留为 peer 依赖，也保留用于测试的 devDependency。它的 `tsdown` 导入也保持原样，仍从原包导入，无需改成 `vite-plus/pack`。相关声明的目录条目也会保留，因此保留的 `catalog:` 引用仍可解析。如果脚本[向 tsdown 传入配置文件](#package-script-rewrite-rules)，对应的软件包也会保留 `tsdown`。

被迁移替换的工具也适用同样规则，包括 ESLint 及其插件、Prettier 及其插件和可共享配置、lint-staged、tsup、tsx、oxnode 和 ts-node。保留 tsup 的软件包也会保留 tsup 配置和脚本，因为迁移不会在其中运行 `tsdown-migrate`。

迁移也会保留项目中某个脚本或组件仍导入的 ESLint 或 Prettier 开发依赖，例如构建脚本中的 `import { format } from 'prettier'`。工具配置文件仍会被删除，因此需要更新读取配置的代码，例如 `new ESLint()`。Prettier 也可以在没有导入语句的情况下加载软件包。如果项目文件仍导入 Prettier，迁移也会保留以下软件包：

- 该文件可能传给 Prettier 的插件，例如 `plugins: ['@prettier/plugin-xml']`，即使插件名称来自另一个模块、一个 JSON 文件或导入该文件的其他文件。
- 如果文件导入了一个可共享配置，或项目使用会自动加载已安装插件的 Prettier 2，则保留所有插件与可共享配置。
- 如果代码用 `resolveConfig()` 或 `getFileInfo()` 读取配置，则保留工作区包的 Prettier 配置指定的插件。
- 如果此类配置本身是可共享配置、采用 JavaScript 或无效，则保留所有插件和可共享配置。

对于 Prettier，迁移会移除 `prettier`、`@prettier/*`、`prettier-plugin-*`、`prettier-config-*`、带作用域的形式（例如 `@trivago/prettier-plugin-sort-imports` 和 `@acme/prettier-config`），以及 `@types/prettier`。它会保留自行运行 Prettier 的工具，例如 `pretty-quick` 和 `stylelint-prettier`。如果工作区包的 `"prettier"` 字段加载与根目录的 `"prettier"` 字段相同的共享配置文件，例如 `"prettier": "@acme/prettier-config"`，迁移也会移除此字段。如果代码仍可读取该配置（例如通过 `resolveConfig()`），则会保留该字段，包括该包中的文件或脚本、引用包内路径的其他包文件，或工作区根目录中的代码。迁移只转换工作区根目录的配置。如果该字段加载其他文件，例如该包的另一个版本或 `"./prettier.json"` 这样的相对路径，迁移会保留该字段和配置包，并报告它们。

如果以下任何文件在 `jsPlugins` 中直接加载 ESLint 插件、通过 `package.json` 中的 `imports` 加载它，或通过重新导出它的本地文件加载它，该插件也会保留：

- 根目录的 `.oxlintrc.json`
- 工作区包中的 `.oxlintrc.json` 或 `.oxlintrc.jsonc`，或它继承的配置
- 源文件，例如含有 `lint` 块的 `vite.config.ts`，或包含代码检查设置的共享模块。

`@oxlint/migrate` 会从根目录的 `.oxlintrc.json` 中移除 `extends`，迁移将为此发出警告。只有这类被继承配置引用的插件不会保留。

如果这类插件将 `eslint` 或另一个 ESLint 包列为必需的对等依赖，该包也会保留，并在摘要中列出。依赖会保留在声明插件的包中。如果该包没有列出此依赖，就在根目录中保留它。如果根目录也没有列出，则在其他工作区包中保留。迁移会从已安装的插件中读取对等依赖。如果尚未安装插件，迁移会保留 `eslint`。

### 版本选择 {#version-selection}

- `vite-plus` 固定为执行迁移的 CLI 的具体版本，绝不会使用 `latest` dist-tag。
- `vite` 别名指向同一 Vite+ 版本中的 `@voidzero-dev/vite-plus-core`。
- 基于 catalog 的清单可能包含 `catalog:` 或命名 catalog 引用。迁移会保留该引用，并将所引用的 catalog 值更新为具体的工具链目标版本。
- 有意指定的协议固定会被保留：`workspace:`、`file:`、`link:`、`npm:`、`github:`、Git URL 和 HTTP URL。
- 迁移会协调每个工作区包，而不只是根清单。共享的 overrides 和 catalogs 保留在工作区根目录；提供 peer 的依赖属于每个需要它的包。

### Vite 和 Overrides {#vite-and-overrides}

在 pnpm 包中使用 `vite-plus` 无需声明 `vite`。`vite-plus` 包含一个别名指向其 core 的 `vite` 依赖，可满足 Vitest 所需的 peer。迁移会为其他 Vite 使用方保留工作区 override，但不会仅仅因为某个包使用了 `vite-plus` 就添加 `vite`。

如果包直接安装了由 Vite+ 管理的 `vitest`，pnpm 11.18.0 及更高版本会对 Vitest 自动安装的 Vite 对等依赖应用工作区的覆盖项。在较旧的 pnpm 中，如果包没有声明 `vite`，迁移会将 core 别名添加到 `devDependencies.vite`。这样，`@cloudflare/vitest-plugin` 等插件就能使用与 `vp test` 相同的 Vitest 运行器注册测试。

迁移会尽量使用解析出的 pnpm 版本。如果无法获取，且声明的版本范围允许使用较旧的发行版或版本未知，则会采用相同的变通方法。如果后续迁移移除了 `vitest`，在包不再使用 `vite` 时可手动移除它。

迁移会保留包公开的 `peerDependencies.vite` 范围。如果这是该包唯一的 Vite 声明，在设置 `auto-install-peers=false` 时，pnpm 8 和 9 可能会使 Vitest 缺少 Vite 对等依赖。启用自动安装对等依赖后，pnpm 8 则可能安装上游 Vite。两种情况下，都请将工作区的 Vite+ core 别名添加到包的 `devDependencies.vite` 中，并保留其公开的对等依赖范围。

相关规则：

- 仅仅因为存在根 override，直接的 `vite` 声明也不会被移除。
- 普通别名或过时别名会被规范化；命名 catalog 引用会被保留。
- VitePress 1 不支持 Vite 8，因此迁移会添加一个覆盖项，为其保留 Vite 5。pnpm 使用 `vitepress@1>vite`，npm 和 Bun 则在 `vitepress` 下设置 `vite`。npm 和 Bun 的覆盖项会作用于所有 VitePress 版本，因此升级到 VitePress 2 时请移除它。以下情况迁移只会发出警告：使用 Yarn、使用 1.4.0 之前的 Bun（请升级 Bun 后重新迁移）、npm 项目自身依赖 `@vitejs/plugin-vue` 5（请升级到 6 后重新迁移），或 npm、Bun 工作区中还有其他主版本的 VitePress。如果只有 VitePress 引入了 Vite，Yarn 及使用提升安装的 Bun 或 pnpm 会将 Vite 5 放在根目录，因此在尚未使用 Vite+ 的项目中迁移会[停止](#before-you-migrate)。请先将 Vite 7+ 添加到 `devDependencies`。
- 迁移在 npm 或 Bun 的覆盖项中设置或移除包自身的固定版本（`"."`）时，`overrides.vite.postcss` 等子条目会保留在 `package.json` 中。
- 在 pnpm 下，受管理的 override 键会使用显式的 `@*` 范围（`vite@*`、`vitest@*`）。pnpm 会通过替换每个清单（包括 importer 清单）中声明的 spec 来应用 override。裸键会匹配任意 spec，包括 `catalog:`，随后 `vp up` 会将该引用重写为具体版本。`@*` 范围会使 override 作用于传递依赖和 peer 声明使用的 semver 范围，同时将 `catalog:` 引用留给 catalog，因为 catalog 已经会将它们解析为 Vite+ core。对于仍使用裸键的项目，迁移会重新设置其键，并保留其命名 catalog 选择。
- Bun 会将其 core 别名镜像为直接依赖，以供 peer resolver 使用；npm 的浏览器提供程序布局可能需要顶层 `vite` 依赖边，以便嵌套的 Vitest 包解析 `vite`。

### 何时直接需要 Vitest {#when-vitest-is-directly-required}

当满足以下任一条件时，迁移会以精确的捆绑版本保留或添加包本地的 `vitest`：

- 已安装的依赖具有非可选的 `vitest` peer，无论是精确版本还是范围；
- 该包使用 Vitest 浏览器模式或选择加入的浏览器提供程序；
- 源码或 TypeScript 配置保留了上游 `vitest` 引用；
- 该包声明了 `@nuxt/test-utils`；或
- 依赖元数据不可用，且已有的直接 `vitest` 可能正在满足未知的必需 peer。

检测会读取已安装的 peer 元数据，因此即使 `vite-plugin-gherkin` 这类集成的名称不包含 `vitest`，也能正确处理。

当某个包符合条件时，迁移会：

- 将 `vitest` 添加到该包，而不是不加区分地添加到每个工作区包；
- 在支持时使用现有的 catalog 引用，否则使用精确的捆绑版本；并且
- 保留匹配的工作区 override 或 resolution，使依赖图解析为单一的 Vitest 版本。

仅有 peer 声明并不会安装 Vitest。如果保留下来的 `peerDependencies.vitest` 使用了迁移将移除的 catalog 条目，则会先将其解析为公开的 peer 范围。

### Vitest 生态包 {#vitest-ecosystem-packages}

官方当前的 `@vitest/*` 包通常与 Vitest 同步发布。迁移会对项目直接安装的包进行版本对齐，包括 `@vitest/coverage-v8`、`@vitest/coverage-istanbul`、`@vitest/ui` 和 `@vitest/web-worker`：

- 当包管理器支持 catalogs 时，会通过工具链 catalog 引用它们：保留现有的 `catalog:` / `catalog:<name>` 引用，为缺少 catalog 的包添加 catalog 条目，并将每个条目更新为捆绑的 Vitest 版本；
- 当不支持 catalogs 时（npm、独立的 bun 项目，或预 catalog 版本的 pnpm/Yarn），会直接写入具体的捆绑版本。

**不会**对齐的包：

- `@vitest/eslint-plugin` 遵循自己的版本线；
- `@vitest/coverage-c8` 停留在较早版本，没有 Vitest 4 版本；以及
- 第三方 `vitest-*` 集成保留各自兼容的版本，但它们所需的 Vitest peer 仍可能触发[直接提供](#when-vitest-is-directly-required)。

对于浏览器模式，Vite+ 内置基础的 `@vitest/browser` 运行时和 `@vitest/browser-preview`。如果迁移后保留的导入使用了这两个包中的任一个，就会保留对应声明。例如，从 `@vitest/browser/context` 导入时需要 `@vitest/browser`。否则，迁移会从项目的直接依赖中移除这些内置包。Playwright 提供程序仍需自行选择启用。迁移会通过首选工具链目录或依赖条目为 `@vitest/browser-playwright` 指定内置的 Vitest 版本，并同时安装其对等依赖 `playwright`。

迁移会在重写导入之前检测 Playwright 的使用情况，包括旧版 `vitest/browser-playwright`、`vitest/browser/providers/playwright` 和 `vitest/plugins/browser-playwright` 别名。

`vp migrate` 会将已移除的 Vite+ WebdriverIO 别名恢复为 `@vitest/browser-webdriverio`；如果缺少该提供程序，则添加 `^5.0.0`。它会升级较旧版本、收窄允许低于 `5.0.0` 的范围、更新引用的 catalog 条目，并移除强制使用较旧提供程序的 override。符合最低版本要求的版本和范围会保持不变。迁移会确保存在必需的 `webdriverio` peer，并添加与捆绑 Vitest 相匹配的 `@vitest/browser` override（Yarn 使用 `resolutions`）。之后的社区提供程序升级由你自行管理。请参阅[社区 WebDriverIO 提供程序](./vitest-v5.md#community-webdriverio-provider)。

## 源码重写规则 {#source-rewrite-rules}

对于根目录代码检查配置中禁用了 `vite-plus/prefer-vite-plus-imports` 的文件，迁移会跳过 Vite 和 Vitest 的导入重写。如果工作区外的模板通过上级目录中的依赖来解析保留的 Vitest 导入，迁移会保留该声明。参见[在模板和示例中保留上游导入](./migrate.md#keeping-upstream-imports-in-templates-and-examples)。

### `vite` 导入 {#vite-imports}

**只有在配置入口文件中**，`vite` 和 `vite/*` 导入才会重写为 `vite-plus`，这些文件是 `vite.config.*` 和 `vitest.config.*`。其他所有文件均保留 `vite` 导入，原因有两个：

- `vite-plus` 并不保证是 Vite 暴露接口的超集。它只拥有 `defineConfig`、`defineProject`、`lazyPlugins` 和 `resolveConfigFromFile`，因此重写诸如 `createBuilder` 或 `loadConfigFromFile` 这样的透传符号（包括 `typeof import('vite')` 类型位置中的符号）可能导致破坏。
- 未重写的 `vite` 导入仍会通过 Vite+ 项目中的 `@voidzero-dev/vite-plus-core` 别名解析。

插件包（不含作用域的名称以 `vite-plugin-` 或 `unplugin-` 开头，或在 `peerDependencies`/`dependencies` 中列出 `vite`）即使在配置文件中也会跳过重写。此规则仅涉及 `vite` 说明符。

`vite/rolldown` 和 `vite/rolldown/*` 永远不会被重写，因为 `vite-plus` 不导出这些子路径；它们会继续通过 core 别名解析。

`declare module 'vite'` 扩展只在 `vite.config.*` 和 `vitest.config.*` 中重写，其他位置保持不变。在这些文件之外，`vite` 别名仍会将它们指向 `@voidzero-dev/vite-plus-core`，其中的 `UserConfig` 为来自 `vite-plus` 的 `defineConfig` 提供类型。要扩展 `vite-plus` 自身的 API，请手动编写 `declare module 'vite-plus'`。

### `vitest` 和浏览器导入 {#vitest-and-browser-imports}

- 普通 `vitest` 导入会重写为 `vite-plus/test`，`vitest/config` 会重写为 `vite-plus`。其他 `vitest/*` 子路径遵循显式入口映射（与 [Vitest 入口](./vitest-v5.md#entry-points-and-packages)中的表格一致）：`vitest/reporters` 和 `vitest/coverage` → `vite-plus/test/node`，`vitest/environments` 和 `vitest/snapshot` → `vite-plus/test/runtime`，`vitest/mocker` → `vite-plus/test/mocker`，`@vitest/browser` 子路径 → `vite-plus/test/browser*`。旧版 shim `vite-plus/test/reporters`、`vite-plus/test/coverage`、`vite-plus/test/environments` 和 `vite-plus/test/snapshot` 也会分别映射到 `/test/node` 和 `/test/runtime`。
- 旧版 Playwright 和 WebdriverIO 提供程序导入会在此次重写之前检测，以免丢失其可选提供程序依赖。
- scoped 的 `@vitest/browser*` 导入会重写为对应的 `vite-plus/test/browser*` 导出，并在需要时提供选择加入的提供程序。
- 已有的 `vite-plus/test*` 导入保持不变。

### Oxlint JS Plugin 导入 {#oxlint-js-plugin-imports}

Vite+ 内置 Oxlint，因此迁移会移除没有任何导入需要的独立 `oxlint` 依赖。你自己的 Oxlint JS 插件会按名称导入插件开发 API。移除依赖后，该导入就无法解析，导致 `vp lint` 加载插件失败。

迁移会将这些导入重新指向 Vite+：

- 它会将 `@oxlint/plugins` 重写为 `vite-plus/lint/plugins`。
- 它会将 `oxlint/plugins-dev` 重写为 `vite-plus/lint/plugins-dev`。
- 当 `oxlint` 导入命名的是 authoring API 中的绑定（例如 `defineRule`、`definePlugin` 或 `Context`）时，会将其重写为 `vite-plus/lint/plugins`。旧版 Oxlint 从主入口暴露该 API。现在它位于 `@oxlint/plugins` 中。

通过 Vite+ 导入始终匹配 Vite+ 捆绑的 Oxlint 版本。你无需再固定第二个包。该导入也能从任何已经依赖 `vite-plus` 的包中解析。

迁移会保留以下三种形式，并保留它们解析到的 `oxlint` 开发依赖：

- 只引用配置相关 API 的 `oxlint` 导入，例如 `defineConfig`、`OxlintConfig` 或 `OxlintOverride`。
- 默认和 namespace `oxlint` 导入。它们没有命名绑定，因此迁移无法区分这两个接口。
- 裸副作用 `oxlint` 导入，原因相同。

如果包在 `dependencies`、`optionalDependencies` 或 `peerDependencies` 中声明了 `oxlint` 或 `@oxlint/plugins`，迁移也会跳过该包。这些依赖可能供已发布的 Oxlint 插件使用，而插件的使用者不一定运行 Vite+。

The cleanup retains a development dependency on `@oxlint/plugins` when source, package import aliases, or built plugins still reference it. This includes ignored output in directories such as `dist`, `build`, and `out`.

### Oxlint JS 插件规则 {#oxlint-js-plugin-rules}

如果规则指定了找不到的插件，Oxlint 就无法启动。将 Oxlint 配置移入 `vite.config.ts` 时，迁移会移除以下引用，并在警告中列出被移除的名称：

- 如果工作区中没有任何 `package.json` 在 `peerDependencies` 之外列出某个包，迁移会从 `jsPlugins` 移除包名，并移除该包的规则。对于 `#lint` 等说明符，会检查 `package.json` 中的 `imports` 指向的包或文件。不会检查 `{ name, specifier }` 形式的条目。
- 如果包管理器链接了某个工作区包，或 Oxlint 能解析它，迁移就会保留该包。npm、Yarn 和 Bun 会链接全部工作区包。pnpm 和采用隔离安装的 Bun 只链接 `package.json` 中列出的包。如果 Bun 项目没有 `node_modules`，迁移会假定其使用隔离安装。
- 如果包含配置的包在 `package.json` 中有 `exports`，迁移就会保留该包。
- 对于有 `extends` 的配置，迁移还会保留只存在于 `node_modules` 中的包。它会逐个检查文件。如果文件被其他配置继承，只有当它是工作区根目录的 `.oxlintrc.json` 时，才会检查其中的 `jsPlugins`。
- 当没有任何 `jsPlugins` 条目能提供某条规则时，迁移会移除该规则。已禁用的规则会直接移除，不发出警告，因为移除它不影响行为。

Oxlint 从插件代码中获取插件名，因此不一定能从包名或文件路径判断。例如，`@e18e/eslint-plugin` 提供 `e18e/*` 规则。迁移会从本地插件文件读取字面量 `meta.name`，即使文件从其他文件重新导出插件也一样，且不会执行文件。如果某个条目的名称无法确定，并且与配置的规则均不匹配，迁移就会保留无法归到具体条目的规则。`{ name, specifier }` 形式的条目只提供其名称下的规则。由于 Oxlint 先加载所有插件再读取规则，一个覆盖项中的插件也可以为基础配置和其他覆盖项中的规则提供支持。

### esbuild 压缩 {#esbuild-minification}

Vite 8 不再安装 esbuild，因此升级后 `build.minify: 'esbuild'` 和 `build.cssMinify: 'esbuild'` 会导致构建失败。迁移会在 `vite.config.*` 的顶层和 `environments.<name>.build` 下查找这些值，并询问如何处理：

- **切换**（默认选项，也是使用 `--no-interactive` 时的唯一选项）：迁移将每个值设为 `true`。随后 Vite 8 使用 Oxc 压缩 JavaScript，使用 Lightning CSS 压缩 CSS。
- **保留 esbuild**：迁移将 `esbuild` 添加到 `devDependencies`，配置保持不变。

内置压缩器不会读取 `esbuild` 选项中的 esbuild 压缩设置。Oxc 会忽略 `esbuild.drop` 和 `esbuild.pure` 等设置，Lightning CSS 会忽略 `esbuild.charset` 和 `esbuild.legalComments`。如果切换操作改变了使用这些设置的构建所用的压缩器，迁移会在警告中逐项列出相关设置。这包括从其他包导入已切换配置的项目、其他环境仍保留 esbuild 的配置，以及插件只在使用 esbuild 压缩时才添加的设置。警告会指出如果保留 esbuild，需要重新设置哪些已切换的值。请将 JavaScript 设置迁移到 `build.rolldownOptions.output.minify`，检查 CSS 输出，或保留 esbuild。`esbuild.supported` 可阻止 esbuild 输出被禁用的语法。Oxc 会根据 `build.target` 降级语法，因此请改为设置目标。esbuild 在压缩每个块后为其添加 `esbuild.banner` 和 `esbuild.footer`，请改用 `build.rolldownOptions.output.postBanner` 和 `postFooter`。切换后，Vite 只对 TypeScript 和 JSX 模块应用 `esbuild.define`，请改用顶层 `define` 选项。只要配置或插件提供了某个设置，即使其值与 Vite 默认值（例如 `legalComments: 'none'`）相同，也会计入检查。

如果项目已在自己的 `package.json` 或工作区根目录中声明 `esbuild`，迁移不会修改该项目，因为它的构建仍能正常运行。如果此类项目导入了迁移时切换的配置，仍会收到设置警告。迁移只编辑无须运行配置即可读取的字面量。它会先完成可能导致迁移停止的步骤（例如处理内联 tsup 配置），再进行这些编辑，以确保重新运行时仍能找到这些值。切换前后，迁移会分别解析每个 Vite 配置，比较各环境的压缩器。由于一个配置可能导入另一个配置，迁移会先切换所有工作区包中的值，再重新解析任何配置。

切换后，迁移会像 `vp build` 一样以生产模式解析每个配置。如果解析结果仍通过其他值选择 esbuild，例如基于 `mode` 的三元表达式、返回构建选项的辅助函数或环境继承的 `build` 选项，迁移会发出警告，保留该值供你修改。迁移读取各环境实际使用的值，因此如果所有环境都覆盖了某个顶层值，就不会针对它发出警告。警告会指出 `build.minify`，如果只有某个环境选择了 esbuild，则会指出 `environments.client.build.minify` 等环境路径。如果 `package.json` 中的脚本运行 `vite build --ssr`，迁移还会在独立进程中按该构建的方式解析配置，并检查其创建的 SSR 环境。

### What Is Never Rewritten

- `vp migrate` 会保留 `declare module 'vitest'` 和 `declare module '@vitest/browser*'` 中的模块名。符合条件的副作用导入仍会重写，例如将 `import 'vitest'` 改为 `import 'vite-plus/test'`。TypeScript 会分别解析扩展声明中指定的模块和导入的模块。
  - 要保留 `declare module 'vitest'`，请在包含该声明的包中保留对 `vitest` 的直接依赖。迁移工具会保留或添加该依赖，并固定为 Vite+ 内置的确切版本。你可以在同一文件中使用 `import 'vite-plus/test'`。
  - 要移除对 `vitest` 的直接依赖，请在匹配器声明文件中同时使用 `import 'vite-plus/test'` 和 `declare module 'vite-plus/test'`。移除依赖之前，请手动更改扩展目标，并检查是否存在[其他需要 Vitest 的用法](#when-vitest-is-directly-required)。
- 保留下来的引用，例如 `compilerOptions.types`、`require.resolve`、`import.meta.resolve` 和 `vitest/package.json`，需要包本地的 Vitest（见[何时直接需要 Vitest](#when-vitest-is-directly-required)）。
- 在声明了 `@nuxt/test-utils` 的包中，所有 `vitest` 和 `vitest/*` 模块 specifier 都会在整个包范围内保留：Nuxt 转换需要上游身份，否则可能注入重复的 `vi` 导入。此例外不适用于同级包，也不适用于 scoped 的 `@vitest/browser*` 导入。

`prefer-vite-plus-imports` lint 规则遵循相同的 Nuxt 例外，因此 lint 自动修复也会保留这些导入。

## Package Script Rewrite Rules

迁移会重写 `package.json` 脚本中由 Vite+ 工具链提供的命令，同时保留其参数：

| 之前                                                                            | 之后                                                               |
| ------------- | -------------------------------------------- |
| `vite`        | `vp dev`，或对应的 `vp` 子命令             |
| `vitest`      | `vp test`                                    |
| `oxlint`      | `vp lint`                                    |
| `oxfmt`       | `vp fmt`                                     |
| `tsdown`      | `vp pack`                                    |
| `lint-staged` | `vp staged`                                  |
| `eslint`      | `vp lint`，当其可选迁移运行时               |
| `prettier`    | `vp fmt`，当其可选迁移运行时                |
| `tsup`        | `vp pack`，当其可选迁移运行时               |
| `tsx`         | `vpx`，当其可选迁移运行时                   |
| `oxnode`      | `vpx`，当其可选迁移运行时                   |
| `ts-node`     | `vpx`，适用于受支持的 transpile-only 命令   |

迁移会保留将格式化代码输出到管道或文件的 `prettier` 命令，例如 `prettier a.json > b.json`，因为 `vp fmt` 会直接写入源文件。带 `--stdin-filepath` 的命令会被重写，除非同时使用 `--check` 或 `--list-different`。对于保留的命令，迁移会保留 `prettier` 及其配置。

`vp pack` 没有 `--config` 选项。当 `tsdown` 命令指定默认配置文件 `tsdown.config.*` 时，项目首次迁移会移除 `-c` 或 `--config`，并改用 `vp pack`。在 `package.json` 脚本中，仍带有该选项的命令会继续运行 `tsdown`，即使同一脚本中的其他命令已经改用 `vp pack` 也一样。该包也会保留 `tsdown` 开发依赖。当命令指定其他配置文件、位于带引号的字符串中，或通过 `env`、`pnpm exec` 或 `npx` 运行时，都会出现这种情况。

对于通过 `bunx` 启动的命令，迁移会保留 `bunx` 及其 `--bun` 标志（保留用户选择的 runtime），只重写受管理的命令。tsx 是例外：`bunx tsx` 会变为 `vpx`，而 `bunx --bun tsx` 会保留 tsx（参见 [tsx 到 `vpx`](#tsx-to-vpx)）。当 `bunx` 位于 `run` 或 `--` 等命令启动器分隔符之后时，同样有效：

| 之前                                                                            | 之后                                                               |
| ------------------------------------------------------- | -------------------------------------------------------- |
| `bunx --bun vite build`                                 | `bunx --bun vp build`                                    |
| `bunx --bun vitest run`                                 | `bunx --bun vp test run`                                 |
| `portless --tailscale run bunx --bun vite`              | `portless --tailscale run bunx --bun vp dev`             |
| `dotenv -e .env.test -- bunx --bun oxlint --type-aware` | `dotenv -e .env.test -- bunx --bun vp lint --type-aware` |

不相关的 `bunx` 命令以及其他包执行器形式保持不变。

迁移在查找需要转换的 tsx、oxnode 和 ts-node 用法以及重写相应 shebang 时，会跳过 `.gitignore` 排除的目录，例如随项目提供的 `bower_components`。在移除运行器的开发依赖之前，仍会读取这些目录，因为构建产物等被忽略的文件可能会加载运行器。

### tsx 到 `vpx` {#tsx-to-vpx}

当 `package.json` 脚本、lint-staged 任务或 `#!/usr/bin/env tsx` shebang 运行 [tsx](https://tsx.is) 时，迁移会提供将其替换为 Vite+ TypeScript 脚本运行器 [`vpx`](/guide/vpx) 的选项。它会改写 `package.json` 中的脚本和 lint-staged 任务、JSON lint-staged 文件中的任务，以及脚本文件中的 `#!/usr/bin/env tsx` shebang：

| 之前                                                                            | 之后                                                               |
| -------------------------------------------------------------------------- | -------------------------------------------------- |
| `tsx src/seed.ts --rows 10`                                                | `vpx src/seed.ts --rows 10`                        |
| `tsx watch --include "*.json" src/a.ts`                                    | `vpx --watch --include "*.json" src/a.ts`          |
| `npx tsx a.ts`, `pnpm exec tsx a.ts`, `pnpm dlx tsx a.ts`, `bunx tsx a.ts` | `vpx a.ts`                                         |
| `node --import tsx ./a.ts`                                                 | `node --import vite-plus/register ./a.ts`          |
| `node --import=tsx --test`                                                 | `node --import=vite-plus/register --test`          |
| `NODE_OPTIONS='--import tsx' mocha`                                        | `NODE_OPTIONS='--import vite-plus/register' mocha` |
| `cross-env NODE_ENV=dev tsx a.ts`                                          | `cross-env NODE_ENV=dev vpx a.ts`                  |
| `concurrently "tsx watch a.ts" "vp dev"`                                   | `concurrently "vpx --watch a.ts" "vp dev"`         |

`tsx watch` 会变成 `vpx --watch`，而不是 `vpx watch`（后者会运行名为 `watch` 的 npm 包）。Node.js 和 tsx watch 选项会保留原有顺序，`--no-cache` 会移除。只有会运行带引号命令的程序（例如 `concurrently`、`nodemon --exec`、`sh -c` 和 `cross-env-shell`）中的引号命令才会被改写；其他程序的引号参数（例如 `echo "tsx a.ts"`）会视为数据。`vpx` 需要与 Vite+ 相同的 Node.js 版本，迁移会先升级不兼容的运行时固定版本（参见 [Vitest 5](/guide/vitest-v5)）。

普通的 `node --import tsx` 和 `node --import=tsx` 写法会保留 Node.js、它的选项、包装程序和参数。它们改用 [`vite-plus/register`](/guide/vpx#using-node-js-directly)，因此 Node.js 的求值、测试发现和原生监视行为都能保留。字面量形式的 `NODE_OPTIONS` 赋值也会迁移，包括通过 `cross-env` 和已知命令启动器进行的赋值。`vite-plus/register` 接受 `TSX_TSCONFIG_PATH` 作为回退选项。如果赋值同时加载旧版 tsx 钩子，或会传给仍需要 tsx 的命令，则保持不变。

对于 tsx 可执行文件及 `--loader tsx/esm`、`-r tsx/cjs` 等旧版 loader 形式，迁移沿用现有的 `vpx` 规则。若命令使用 `--eval`、`--print` 或 `--check`、REPL、没有文件或处于监视模式的 `--test`、没有扩展名的入口，或通过 `NODE_OPTIONS` 加载 tsx，迁移会保留 tsx 并发出警告。包含管道、变量或子 shell 的命令也会保留。`vpx` 同样接受 `TSX_TSCONFIG_PATH` 作为备用配置；显式的 `--tsconfig` 优先。

两种迁移方式都会读取命令指定的脚本，包括本地的 `--require` 和 `--import` 模块。如果脚本尚未存在（例如由更早的命令生成），或 Vite+ 加载器处理它时会失败，则会保留 tsx：

- 含有 `import` 或 `export` 的 `.cts` 或 `.cjs` 文件
- 在不含 `"type": "module"` 的软件包中，同时使用 `import` 与 `__dirname`、`__filename`、`require()` 或 `module.exports` 的文件
- 在不含 `"type": "module"` 的软件包中，如果 tsconfig 的 `module` 为 `es2015`、`es2020`、`es2022` 或 `esnext`，且 `.ts` 或 `.tsx` 文件使用了上述任一 CommonJS 全局变量
- `.mts` 文件，或 `"type": "module"` 软件包中的 `.ts`、`.tsx` 或 `.jsx` 文件，当它使用 `module`、`exports` 或 `export =`，且没有其他 `export` 或 `import.meta` 时

这些规则也适用于脚本通过 `import`、`export ... from`、`import()` 或 `require()` 加载的项目文件，以及这些文件继续加载的文件。迁移像加载器一样查找，例如为 `require('./config')` 查找 `config.ts`，为 `./helper.cjs` 查找 `helper.cts`，并解析 package.json `imports` 条目（如 `#config`）、自引用、tsconfig `paths` 别名或工作区包。对于 package.json 条目，迁移遵循命令的 `--conditions`。当 `vpx` 将导入编译成 `require()`（见 [CommonJS 软件包](/guide/vpx#commonjs-packages)）时，会对 `import` 和 `require` 两种条件都检查文件，因为 Node.js 22.18.0 至 22.22.2 会保留导入语句。如果某项导入只包含类型，或编译器因代码未使用该导入而移除它，则不会继续追踪。

`require()` 会改变适用于所加载文件和 `--require` 模块的两条规则：第二条适用于所有软件包；第三条仅在文件导入或导出类型时适用。此外，只要 CommonJS 脚本通过静态 `import` 导入 `.mts` 或 `.mjs` 文件，或者导入 `"type": "module"` 软件包中的文件，tsx 就会将该文件编译为 CommonJS。因此，只要这个文件使用了 CommonJS 全局变量，迁移就会保留 tsx。

当一个由 `vpx` 作为 ES 模块运行的文件导入了 Node.js 无法找到的名称时，迁移也会保留 tsx。tsx 会将此类导入编译为 `require()`，缺失的名称会变成 `undefined`：

- 从 CommonJS 模块进行命名导入或重新导出，而 Node.js 无法在模块中找到该名称，例如 `import { groupBy } from 'lodash'`
- 文件通过 `import * as _` 读取此类模块的某项属性
- `export { Options } from './types'`，或文件导入后重新导出 Options，而 `Options` 只是类型
- 另一个文件没有导出的名称

警告会指出文件、导入语句和修复方式。针对这条规则，迁移还会用 Node.js 处理 CommonJS 时使用的词法分析器，读取已安装软件包的入口文件以及它重新导出的文件。找不到或无法读取另一个模块时，例如软件包尚未安装，会重写命令。如果代码将命名空间作为值传递，或使用计算得到的属性名，迁移无法识别。

仅含类型的语句（例如 `import type` 或 `export interface`）在前两条规则中不会算作 `import` 或 `export`。第二条规则有例外：通过 require 加载的 `.mts` 文件，或 `"type": "module"` 软件包中以同样方式加载的文件。此检查会跳过通配模式，也会跳过 `cd` 或其他 Shell 状态变化之后的脚本。对于 `node_modules` 中已安装的文件，只会读取其导出的名称。它不会检查默认 JSX 运行时等其他编译器差异。文件在 `vpx` 下使用了另一份 tsconfig，或保留的 `--tsconfig` 比在 tsx 下作用于更多文件时，迁移也不会发出警告。这两种情况都可能在旧版和标准装饰器之间切换，装饰器可能接收到不同参数，且 `vpx` 在禁用 `experimentalDecorators` 时会拒绝参数装饰器。其他限制请参阅[从 tsx 迁移](/guide/vpx#coming-from-tsx)。如果软件包在 `dependencies`、`optionalDependencies` 或 `peerDependencies` 中声明了 tsx，也会保留它，因为替代工具来自 `vite-plus` 开发依赖。

仅在没有任何内容继续使用 tsx 时，迁移才移除 `tsx` 开发依赖：没有保留的脚本，没有导入 `tsx` 或 `tsx/esm/api` 等子路径（包括源码、构建输出及 `package.json` 的 `imports` 别名），没有 shebang，没有在 `package.json` 或 JSON、JavaScript 配置中使用 `--import=tsx` 之类的工具设置，也没有 CI 工作流、Git 钩子和 Shell 脚本中的 tsx 命令。只要任一工作区包仍使用 tsx，就会保留根目录中的依赖。只要嵌套包仍使用 tsx，或另一个包保留的命令可能在该包中运行 tsx（例如 `pnpm --filter app exec tsx seed.ts`），也会保留相应软件包中的依赖。保留 tsx 时，警告会列出仍在使用它的内容。

工具配置和源码需要手动修改。例如，将 `nodeArguments: ['--import=tsx']` 改为 `nodeArguments: ['--import=vite-plus/register']`，或将 Mocha 的 `"import": "tsx"` 改为 `"import": "vite-plus/register"`。若项目使用 tsx 程序化 API，请保留 tsx。

其他差异请参阅[从 tsx 迁移](/guide/vpx#coming-from-tsx)。

### oxnode 到 `vpx` {#oxnode-to-vpx}

迁移会提供将 `@oxc-node/cli` 中的 `oxnode` 替换为 `vpx` 的选项。它会改写 `package.json` 脚本、`package.json` 和 JSON 文件中的 lint-staged 任务，以及 `#!/usr/bin/env oxnode` shebang。`#!/usr/bin/env -S node --import @oxc-node/core/register` 等 Node.js preload shebang 会保留 Node.js，并改用 `vite-plus/register`，扩展名缺失的脚本也适用。迁移会保留 shebang 的 `env` 语法、标志和相对路径。对于已使用 Vite+ 的项目，请运行 `vp migrate --full` 以执行此迁移。

| 之前                                                                            | 之后                                                               |
| --------------------------------------------------------- | ---------------------------------------------------- |
| `oxnode ./scripts/seed.ts`                                | `vpx ./scripts/seed.ts`                              |
| `oxnode -C dev ./build.ts`                                | `vpx -C dev ./build.ts`                              |
| `oxnode watch --include "config/*.json" ./server.ts`      | `vpx --watch --include "config/*.json" ./server.ts`  |
| `node --import @oxc-node/core/register ./scripts/seed.ts` | `node --import vite-plus/register ./scripts/seed.ts` |
| `NODE_OPTIONS='--import @oxc-node/core/register' mocha`   | `NODE_OPTIONS='--import vite-plus/register' mocha`   |

`node --import @oxc-node/core/register` 和 `register.mjs` 形式会保留 Node.js、其包装命令、参数以及原生监视、eval 和测试模式。字面量 `NODE_OPTIONS` 赋值也会改用公开 preload。使用 `oxnode` 可执行文件的命令遵循 `vpx` 规则：`oxnode --watch` 会保持不变，因为它会启动 Node.js 自带的监视器；`oxnode watch` 和 `vpx --watch` 则使用 oxc-node 监视器。

显式将 `OXC_TRANSFORM_ALL` 设为 `typescript` 以外值的命令会保持不变。非空的 `VP_SCRIPT_TSCONFIG` 和 `TSX_TSCONFIG_PATH` 赋值也会保持不变，因为它们会改变配置选择。读取环境文件的命令同样保持不变，因为环境文件可能选择不同的转换模式。迁移会检查命令指定的脚本和本地 preload 是否直接使用独立 oxc-node API（这会在迁移后配置不同 loader）；但不会检查它们导入的模块。

替换 register 导入时，自定义异步 `--loader` 和 `--experimental-loader` hook 会保持原有顺序。这使项目 loader 可以与 Vite+ TypeScript loader 一起处理解析和资源，但不保证与第二个 TypeScript 转换器或任意同步 `module.registerHooks()` 链兼容。

当额外的 `--require` 或 `--import` 可能更改 loader 设置时，直接 `oxnode` 命令和 Node.js preload 命令都会保持不变。如果 Node.js 命令的内联代码仍调用独立 oxc-node API，也会保持不变。迁移会相对于所属包检查显式指定的本地 shebang loader 中是否使用独立 API，但不会跟踪其导入。路径会原样保留：运行时的相对 loader 路径以调用方工作目录为基准，而非脚本目录。

只有在没有其他用途时，迁移才会移除 `@oxc-node/cli` 和 `@oxc-node/core` 开发依赖。loader 引用、API 导入、CI 命令、hooks 和 shell 脚本都可能要求保留这些依赖。迁移也会检查 `--env-file` 和 `--env-file-if-exists` 指定的文件，无论其名称如何。如果无法解析或读取环境文件，则会为手动审查保留这些依赖。runtime 和 peer 依赖会保留。

### ts-node 到 `vpx` {#ts-node-to-vpx}

只有明确禁用了类型检查时，迁移才会提供将受支持的 ts-node 命令替换为 `vpx` 的选项。普通 `ts-node` 会在执行前进行类型检查；`vpx` 不会。仍执行类型检查的命令会保持不变并发出警告，即使另一个选项启用了 transpile-only 模式也一样。

| 之前                                                                            | 之后                                                               |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `ts-node --transpileOnly ./scripts/seed.ts`                                       | `vpx ./scripts/seed.ts`                                             |
| `ts-node -T -P tsconfig.scripts.json ./scripts/seed.ts`                           | `vpx --tsconfig=tsconfig.scripts.json ./scripts/seed.ts`            |
| `ts-node-transpile-only ./scripts/seed.ts`                                        | `vpx ./scripts/seed.ts`                                             |
| `node -r ts-node/register/transpile-only ./scripts/seed.ts`                       | `node --import vite-plus/register ./scripts/seed.ts`                |
| `node --loader ts-node/esm/transpile-only ./scripts/seed.ts`                      | `node --import vite-plus/register ./scripts/seed.ts`                |
| `NODE_OPTIONS='--require ts-node/register/transpile-only' node ./scripts/seed.ts` | `NODE_OPTIONS='--import vite-plus/register' node ./scripts/seed.ts` |

迁移也会从本地 JSONC tsconfig 文件、本地 `extends` 链和字面量 `TS_NODE_TRANSPILE_ONLY`/`TS_NODE_TYPE_CHECK` 赋值读取 `transpileOnly` 和 `typeCheck`。`-P`、`--project` 和 `TS_NODE_PROJECT` 可选择配置。传给 `-P` 或 `--project` 的目录会解析为其中的 `tsconfig.json`；`TS_NODE_PROJECT` 中的目录则保持不变。ts-node 隐式发现配置时，迁移会通过 `--tsconfig` 固定该文件，使 `vpx` 在整个运行过程中使用它。在禁用类型检查时支持 `ts-node-esm` 和 `--esm`。

若现有配置及其本地 `extends` 链均未设置 `target` 和 `useDefineForClassFields`，命令会保持不变并发出警告。此时 ts-node 默认使用类字段赋值语义，而 `vpx` 默认使用 define 语义。迁移前请将 `compilerOptions.useDefineForClassFields` 设为 `false`，以保留赋值语义。

受支持的 Node.js preload 命令会保留 Node.js，并将旧 loader 选项和模块都替换为 `--import vite-plus/register`。如果字面量 `NODE_OPTIONS` 赋值传到已知 `node` 命令且通过相同检查，也会迁移。已有的 `TS_NODE_PROJECT` 文件选择会保留。需要固定隐式配置的 preload 会保持不变：请先将 `TS_NODE_PROJECT` 设为配置文件，因为 Node.js 不接受 `--tsconfig`。

若工作目录没有配置，但入口文件会发现另一份配置，preload 也会保持不变。迁移不会扫描导入模块以查找其他配置文件。

自定义编译器、转译器、SWC、对 ts-node 编译器的覆盖、不受支持的配置继承、eval 和 REPL 用法都会保留。涉及环境文件、Node.js 配置文件、额外预加载或不受支持的 `NODE_OPTIONS` 赋值时，也会保留原命令，因为这些设置可能在注册前改变 ts-node 的配置。`VP_SCRIPT_TSCONFIG`、`TSX_TSCONFIG_PATH` 或 `OXC_TSCONFIG_PATH` 的非空赋值也会保留，因为它们会选用其他配置。迁移会检查明确指定的脚本及其通过 `import` 或 `require()` 加载的项目文件，查找已知的模块不兼容情况，包括 Node.js 找不到的名称（参见[从 tsx 迁移到 `vpx`](#tsx-to-vpx)）。迁移后的脚本遵循 [`vpx` 的 tsconfig 和模块规则](/guide/vpx#tsconfig)。

静态导入或重新导出 CommonJS 值的条目也会保持不变，包括命名、namespace 和 default 绑定、CommonJS 包中的 `.js` 文件以及软件包入口。迁移会检查 import 和 require 的解析结果，但不会执行依赖。目标无法解析或两种模式解析到不同目标时，会保留命令以便手动审查。即使 `esModuleInterop: true`，CommonJS 的 `__esModule.default` 值也可能以不同于 Node.js 的方式展开，因此仅有此设置并不足以确保 default 导入安全。仅类型导入和导出、仅用于副作用的导入、已确认的 ES module 目标，以及 Node.js 内置模块的命名绑定不会触发此检查。

与 oxnode 类似，迁移会改写 package scripts、JSON lint-staged 任务和受支持的 env shebang。需要固定配置的 shebang 会保持不变，因为配置路径取决于调用方工作目录。已有 Vite+ 项目请使用 `vp migrate --full`。只有在没有剩余命令、loader、API 导入或配置引用需要时，才会移除 `ts-node` 开发依赖。runtime 和 peer 依赖会保留，`typescript` 也不会移除。

## 持续集成规则 {#continuous-integration-rules}

迁移会将 `.github` 下 GitHub Actions 工作流和复合操作中的精确 `voidzero-dev/setup-vp@v1` 引用替换为该 Vite+ 版本已知的最新精确 `setup-vp` 版本。冻结的 `v1` 标签不会接收新版本。已有的精确版本和 commit SHA 保持不变。

## Node.js 版本规则 {#nodejs-version-rules}

迁移会将 Volta 的 `volta.node` 固定版本转换为 `.node-version`，因为 Vite+ 不读取 Volta。对于已有的 Vite+ 项目，此转换属于完整设置范围，因此会通过 `vp migrate --full` 运行；全新迁移则会无条件运行。

- 如果 `.node-version` 或 `.nvmrc` 已存在，迁移会保留它们并跳过 Volta 转换。Vite+ 会直接读取这两个文件（参见 [Node.js 选择](/guide/env#node-js-selection)）。

## 包管理器规则 {#package-manager-rules}

### pnpm

**根设置位置。** pnpm 10.6.2+ 使用 `pnpm-workspace.yaml` 作为受支持根设置的唯一来源。迁移会将已识别的 `package.json#pnpm` 字段移动到该文件中，包括 overrides、peer 规则、patch 设置、包扩展、架构和构建策略、审计/更新配置以及配置依赖。迁移会在 `pnpm` 对象为空时移除它，并保留可能属于其他工具的未知键。

- 当两个文件定义了相同的迁移设置时，会递归合并对象条目并保留不重复的数组条目。在冲突的标量叶节点上，`package.json#pnpm` 中的值优先，同时保留仅存在于工作区文件中的同级条目。
- 在 pnpm 10.6.2 之前，这些设置保留在 `package.json#pnpm` 中。（工作区设置支持是逐步加入的：一般设置从 10.5.0 开始，overrides 从 10.5.1 开始，`peerDependencyRules` 从 10.6.2 开始。pnpm 11 不再读取旧版 `package.json` 设置。）

**Catalogs。** Catalogs 是从 pnpm 9.5.0 开始支持的独立功能，与上述设置边界无关。即使在 10.6.2 以下的版本中，overrides 仍保留在 `package.json#pnpm`，迁移也会将工作区 catalog 从过时的 wrapper 别名中重写出来，并将 `catalog:` overrides 保留为引用，而不是内联为具体版本。

- 依赖引用、默认和命名 catalogs、overrides 以及 `peerDependencyRules` 会彼此保持一致。
- pnpm 接受顶层 `catalog` 或 `catalogs.default` 作为逻辑默认 catalog，但不能同时使用二者。迁移会保留现有形式，不会在其旁边创建另一种形式。
- 当已有的命名 catalog 已拥有 `vite-plus`、`vite` 或 `vitest` 时，迁移会复用该受管理的工具链 catalog，用于新添加的依赖和 overrides。只有在没有可复用的受管理或默认 catalog 时，才会创建顶层默认 catalog。

**Peer 规则。**核心版本编码了捆绑的 Vite 版本：核心版本 `8.3.5000` 捆绑 Vite `8.3.5`（参见[此 RFC](https://github.com/voidzero-dev/vite-plus/blob/main/rfcs/core-version-alignment.md)）。pnpm 会根据 `vite` 别名检查插件的 `vite` peer 范围，因此支持捆绑版 Vite 的插件会通过检查，不支持的则会失败。

- 迁移不会将 `vite` 添加到 `peerDependencyRules.allowAny` 或 `peerDependencyRules.allowedVersions`。
- 如果 `allowAny` 中存在 `vite`，或 `allowedVersions.vite` 的值为 `'*'`，迁移会移除该项，包括用户手动添加的条目。这些条目原本用于接受 `1.x` 核心别名。其他 `allowedVersions.vite` 范围（如 `'7 || 8'`）会保留。如果字段或整个 `peerDependencyRules` 变为空，迁移会移除它。其他条目保持不变。迁移摘要会列出移除的规则。
- 对预览构建（`0.0.0-commit.<sha>`）或 Vite+ 核心预发布版本（如 `8.4.0-vp.0`），迁移会继续写入 `vite` 规则。包管理器不会将这些版本用于 `^8.0.0` 等范围。
- 对于 10.2.0 之前的 pnpm，迁移还会继续写入 `vite` 规则，因为这些版本会将 `vite@*` 别名覆盖应用于对等依赖范围。在对等依赖规则生效之前，pnpm 10.0 和 10.1 就可能拒绝生成的 `npm:` 对等依赖说明符，并报告 `ERR_PNPM_INVALID_PEER_DEPENDENCY_SPECIFICATION`。要使用该别名，请升级到 [pnpm 10.2.0](https://github.com/pnpm/pnpm/releases/tag/v10.2.0) 或更高版本。
- 迁移后，如果插件的 `vite` peer 范围不包含捆绑的 Vite（例如 `^7.0.0`），就会产生 peer 警告。启用 `strictPeerDependencies` 时，安装会失败。请更新插件，或仅放宽该插件的 peer 范围：
  - pnpm 12.17.0 及更高版本：添加 override `'vite-plugin-foo>vite:peer': '*'`。pnpm 在此版本中弃用了 `peerDependencyRules`。
  - 较早版本的 pnpm：添加规则 `allowedVersions: { 'vite-plugin-foo>vite': '*' }`。

  迁移只会移除普通的 `vite` 和 `vitest` 键，因此这两种形式都会保留。

**Vitest 对等依赖规则。** `vitest` 对等依赖规则原本用于接受已移除的 `@voidzero-dev/vite-plus-test` 包装层的版本。现在，受管理的 `vitest` 就是真正的 `vitest` 包，使用内置版本，因此不再需要此规则。

- 即使工作区直接使用 Vitest，迁移也不会将 `vitest` 添加到 `peerDependencyRules.allowAny` 或 `peerDependencyRules.allowedVersions`。
- 迁移会从 `allowAny` 中移除 `vitest`，并在 `allowedVersions.vitest` 的值为 `'*'` 时移除该项，即使条目由你手动添加也一样。`allowedVersions.vitest` 的其他范围（例如 `'4 || 5'`）会保留。迁移摘要会列出移除的规则。
- 直接使用 Vitest 的工作区会保留 `vitest@*` 覆盖项。pnpm 会[将覆盖项应用到对等依赖](https://pnpm.io/settings/dependency-resolution#overriding-peer-dependencies)，因此会将声明的 `vitest` 对等依赖范围（例如 `^4.0.0`）替换为内置版本。此时即使某个包不支持内置的 Vitest，pnpm 也会直接接受，不发出警告。全新安装成功并不能证明兼容，请检查各个 Vitest 插件 `package.json` 中的 `vitest` 对等依赖范围。
- 在没有该覆盖项的工作区中，如果某个包的 `vitest` 对等依赖范围不包含内置的 Vitest，就会产生对等依赖警告。请更新该包，或按上文 `vite` 使用的相同形式，仅放宽该包的对等依赖范围（例如 `'vitest-plugin-foo>vitest:peer': '*'`）。

**其他规则。**

- 未声明 `vite` 的包会保持原有布局，除非所用 pnpm 版本要求为 Vite+ 管理的 Vitest 直接声明 Vite 对等依赖。参见 [Vite 和覆盖项](#vite-and-overrides)。
- 不相关的选择器形式和对象值 overrides 会被保留。

### npm

- 在添加匹配的 override 之前，会先规范化直接别名，以免 npm 因 `EOVERRIDE` 失败。
- 当真实的 Vite 安装切换为 core 别名时，会先移除过时的 Vite 安装和锁文件状态，然后再重新安装。
- Opt-in browser-provider layouts get a top-level `vite` edge when nested Vitest packages otherwise cannot resolve it.

### Yarn

- Vite+ 不支持 Plug'n'Play。迁移会检测显式和隐式 PnP，并将项目转换为 `nodeLinker: node-modules`，同时保留所有不相关的 `.yarnrc.yml` 设置。`--no-interactive` 会接受此转换；进程级别的 `YARN_NODE_LINKER=pnp` 必须由调用方修复。
- 转换前，`vp migrate` 可以直接从 `yarn.lock` 读取 Vitest 版本，无须加载 `.pnp.cjs`。它先查找工作区的直接依赖 `vitest`。如果工作区通过 `vite-plus` 获得 Vitest，就会沿此依赖找到内置的 `vitest` 条目。
- 对于 `catalog:` 和 `catalog:tools` 等具名目录，`vp migrate` 会检查 `yarn.lock` 中的工作区条目是否匹配原始引用，然后使用 `.yarnrc.yml` 中的范围查找锁定版本。例如，如果项目声明 `"vitest": "catalog:"`，目录指定 `^4 || ^5`，且 Yarn 将 Vitest 锁定为 `5.1.3`，迁移就会使用 `5.1.3` 进行版本检查。
- 迁移会针对项目实际运行的 Yarn 版本写入设置。如果 `yarnPath` 选择的版本不同于声明的版本或默认版本，将以实际选中的版本为准。对于 4.10.0 之前的 Yarn，会写入具体版本，不使用 `catalog` 或 `npmPreapprovedPackages`。
- 如果项目使用 Yarn 4.0 到 4.9，且 `packageManager` 是唯一的包管理器声明，迁移会运行 `yarn set version stable`。该命令写入 `packageManager` 字段并保留 `devEngines.packageManager` 不变，因此其他项目仍使用原来的 Yarn 版本。随后，迁移会为新版本写入设置。如果升级失败，就为旧版写入具体版本号。
- Catalog 引用和用户的 hoisting 设置会被保留。
- 为避免工作区 hoisting 隔离下出现多个 Vitest 副本，迁移会在可能时应用包级修复；当无法安全更改隔离时则发出警告。

### Bun

- Bun catalogs 仅能在工作区内解析，也就是根 `package.json` 中有 `workspaces` 字段。空的 `workspaces` 字段也算。在 bun 工作区中，现有的顶层或工作区 catalog 位置以及命名 catalog 引用都会被保留。没有 `workspaces` 的独立 bun 项目会保留具体 spec，并且不会获得 catalog 字段，因为 `bun install` 无法在工作区之外解析 `catalog:`。
- Bun 1.2.21 之前的版本只会读取 `workspaces` 下的 catalog。此类版本中，只有项目已在 `workspaces` 下配置 catalog 时迁移才会使用 catalog，否则会保留具体 spec。
- 如果现有命名 catalog 已包含 `vite-plus`、`vite` 或 `vitest`，迁移会将缺失的工具链条目加入该 catalog，而不是在旁边创建默认 catalog。
- core 别名会被镜像为直接的 `vite` 依赖，使 Bun 在应用 overrides 之前能够看到 peer provider。

## 迁移后 {#after-the-migration}

- 每个 Vite 配置都会检查是否存在与 Rolldown 不兼容的模式（例如 `manualChunks`）。发现的任何内容都会作为警告报告；配置不会被修改。
- 迁移会重新安装依赖以刷新锁文件。如果安装失败，迁移会报告错误并以非零状态退出。
- 将已有 Vite+ 项目从 Yarn PnP 升级到 `node-modules` 时，迁移会在安装成功后检查已安装的包。如果某个包将 Vitest 列为对等依赖，就会添加它。如果代码和对等依赖都不再需要 `@oxlint/plugins`，就会移除它。只有检查导致依赖声明变化时，才会再执行一次安装。
- 在这些安装过程中，项目的生命周期脚本仍会运行，但从 `prepare` 或 `postinstall` 调用 `vp config` 不会执行任何操作，Husky 也会跳过安装（`HUSKY=0`）。迁移会自行应用对 Git 钩子和代理文件的选择，因此[普通升级](#upgrade-vs-full-setup)、`--no-hooks` 和 `--no-agent` 都会让钩子、`core.hooksPath` 和代理文件保持不变。
- 如果包管理器跳过了仍需批准的依赖构建脚本，摘要会列出相应的软件包（每个包只列一次）和批准方式。pnpm、npm 和 Bun 使用 `vp pm approve-builds`，Yarn 使用 `dependenciesMeta`。列表不含迁移已经移除或批准的包。迁移仍算成功。
- 成功迁移后，`vp fmt` 会运行于迁移过程中发生变更的文件上，但会排除 Git 工作区中原本就处于脏状态的路径。Oxfmt 会选择受支持的格式；非 Git 项目会保留全项目格式化。项目仍使用 Prettier 时会跳过格式化。格式化失败会作为警告报告，因此迁移结果和手动格式化命令仍然可用。
