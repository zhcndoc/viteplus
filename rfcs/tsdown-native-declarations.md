<a id="rfc-native-declaration-generation-for-vp-pack"></a>

# RFC：为 `vp pack` 原生生成声明文件

状态：提案，实验性。于 2026-11-19 基于 `main` 分支的 `1fbe723e9` 进行调研。于 2026-11-23 针对 [#3511](https://github.com/voidzero-dev/vite-plus/pull/3511) 更新。

<a id="decision"></a>

## 决策

当 `vp pack` 构建需要声明文件且项目未提供 `typescript` 时，使用 `vite-plus` 已为 `vp lint` 和 `vp check` 内置的 `tsrs` 包来生成声明文件。其他情况下，保留 tsdown 和 `rolldown-plugin-dts`（声明插件）目前选用的生成器。

目前这种情况会报错“TypeScript is not installed”。此更改让原本报错的构建可以正常运行。由于其他所有情况仍由上游选择生成器，当前能正常工作的构建输出不会改变。

即使已安装 `tsrs`，声明插件也绝不会自动选择它。插件文档对此有说明，下方的验证也证实了这一点。因此，该默认行为由 Vite+ 负责。[生成器选项](https://github.com/sxzz/rolldown-plugin-dts/blob/v0.30.2/src/options.ts#L40-L58)

此更改不会替换 `tsc` 任务、编辑器的编译器、Vue/Volar 集成或使用经典 TypeScript API 的工具。不会从现有项目中移除 `typescript`。也不会更改 `vite-plus/pack` 导出的编程接口 `build()` 的默认行为。上游将 `tsrs` 标记为高度实验性，且 TypeScript 7.1 仍处于测试阶段。因此，这一默认行为将作为实验性功能发布。

<a id="baseline"></a>

## 基线

| 组件 | #3511 之前 | [#3511](https://github.com/voidzero-dev/vite-plus/pull/3511) 之后 |
| ----------------------------------------- | ----------------------------- | ------------------------------------------------------------------ |
| `tsdown`, `@tsdown/css`, `@tsdown/exe`    | `0.23.4`                      | `0.23.7`                                                           |
| 通过 tsdown 内置的声明插件 | `0.28.8`，没有 `tsrs` 生成器 | `0.30.2`。`tsrs` 生成器首次随 `0.29.0` 发布。 |
| `tsrs`，lint 使用的 CLI 依赖 | `=7.1.0-beta.tsrs5` | 保持不变，pack 也会使用 |
| 内置的 Rolldown | `1.2.19` | `1.3.4`，tsdown `0.23.7` 要求此版本（`~1.3.0`） |
| 内置的 Vite | `8.3.8` | `8.4.0` |

[#3511](https://github.com/voidzero-dev/vite-plus/pull/3511) 负责此次升级。升级是前置条件，不属于本设计，本变更将在其后合并。有关该升级处理的上游变更和尚待处理的项目，请参阅[范围之外](#out-of-scope)。

tsdown `0.23.7` 和声明插件 `0.30.2` 要求使用 Node `^22.18.0 || ^24.11.0 || >=26.0.0`，与 `packages/cli` 的范围相同。`packages/core` 仍标明支持 Node 20，但其内置的 tsdown `0.23.4` 已要求使用 `^22.18.0`。请单独修正该元数据。

<a id="tsrs-version-coupling"></a>

### `tsrs` 版本耦合

声明插件“仅支持最新的 `tsrs` 发行版”，但其自身仓库在 `v0.30.2` 时固定使用 `tsrs@0.24.0-ts7.1.0-beta`。Vite+ 按自己的节奏为 lint 更新 `tsrs`。lint 和 pack 共用同一个 `tsrs` 版本。[插件固定的 tsrs 版本](https://github.com/sxzz/rolldown-plugin-dts/blob/v0.30.2/pnpm-workspace.yaml#L35)

- 每次更新 `tsrs` 和声明插件都要视为对 pack 的更改。
- upgrade-deps PR 必须通过下方的声明测试用例。
- 如果更新破坏了声明输出，则同时推迟 lint 和 pack 的更新。不要为 pack 单独分发第二个 `tsrs`。

<a id="selection-rule"></a>

## 选择规则

在 `packages/cli/src/pack-bin.ts` 中，于 `resolveUserConfig()` 之后、`buildWithConfigs()` 之前，对每份解析后的配置应用此规则。此时 tsdown 已确定是否启用声明文件生成，包括根据 `types`、`typings`、`exports.types` 和 `compilerOptions.declaration` 推断出的结果。监听模式下重新加载时，`runBuild` 会重新解析配置，因此会再次应用此规则。[tsdown 的 dts 推断](https://github.com/rolldown/tsdown/blob/v0.23.7/src/config/options.ts#L154-L166)

仅当以下条件全部满足时，才选择 `generator: 'tsrs'`：

1. `config.dts` 是对象，因此已启用声明文件生成。
2. 用户没有设置 `dts.generator`。
3. 实际生效的 tsconfig 没有设置 `compilerOptions.isolatedDeclarations`。这种情况下上游会选择 Oxc，它无需 TypeScript 即可工作。
4. 配置未使用 Vue 或其他自定义语言。Vue 和其他 Volar 语言需要经典 API，上游会报告此要求。其他自定义语言需要 `tsrs.vfs`，该选项只能由用户主动启用。
5. 从声明插件所在位置无法解析 `typescript`。

条件 5 使用与插件相同的解析方式，从 `vite-plus` 内捆绑的 tsdown 查找，不使用项目根目录。插件通过 `createRequire(import.meta.url)` 加载经典编译器，并用 `import.meta.resolve('typescript')` 加载原生 API。如果解析起点不同，结果可能与插件不一致。[经典加载器](https://github.com/sxzz/rolldown-plugin-dts/blob/v0.30.2/src/require.ts#L5)、[原生加载器](https://github.com/sxzz/rolldown-plugin-dts/blob/v0.30.2/src/tsgo.ts#L30-L42)

如果所有条件都满足，但配置设置了 `dts.compilerOptions` 或 `dts.tsconfigRaw`，则不要选择 `tsrs`。应报错并给出诊断信息，指出相关选项和两种解决方式：将它们移入 tsconfig，或安装 `typescript`。原生生成器不会将这些选项应用到编译器程序中。验证时，`dts.compilerOptions.stripInternal: true` 既未生效也未触发警告。这种情况下构建目前就会失败，因此明确报错可以维持当前结果，避免发布不同的类型。

如果没有 tsconfig，则不要选择 `tsrs`，因为原生生成器需要该文件。保留上游错误。

其他情况下保持配置不变。显式指定的生成器字符串或自定义 `Generator` 对象均保留原样。如果检查或输出失败，不要换用其他编译器重试，因为这可能改变发布的类型并掩盖错误。

<a id="compiler-location"></a>

### 编译器位置

将 CLI 自带的 `tsrs` 的文件 URL 作为 `dts.tsrs.moduleUrl` 传入，该 URL 来自 `packages/cli/src/utils/constants.ts` 中的 `resolveBundled('tsrs')`。当 Vite+ 选择 `tsrs` 时，以及用户选择 `generator: 'tsrs'` 但未提供 `moduleUrl` 时，均采用此做法。保留用户为 `dts.tsrs.moduleUrl` 设置的值。

插件相对于该 URL 加载 `tsrs/async`，使 lint 和 pack 使用同一个二进制文件。如果没有这个 URL，插件会从捆绑的 tsdown 回退到 `import.meta.resolve('tsrs')`。严格布局下仍可解析，因为 `vite-plus` 包含该捆绑文件并依赖 `tsrs`（见[打包](#packaging)）。

<a id="tsrs-generator-flow"></a>

### `tsrs` 生成器流程

```mermaid
flowchart TD
  explicit["The config selects generator: 'tsrs'"] --> url{"dts.tsrs.moduleUrl set?"}
  auto["The selection rule selects tsrs"] --> url
  url -- yes --> user["Vite+ keeps the user's tsrs.<br/>The upstream warning stays."]
  url -- no --> bundled["resolveBundled('tsrs') finds the tsrs<br/>that the vite-plus CLI depends on"]
  bundled --> set["Vite+ sets dts.tsrs.moduleUrl<br/>to the file URL of that tsrs"]
  set --> info["One info line replaces<br/>the plugin's experimental warning"]
  user --> load["The bundled declaration plugin loads<br/>tsrs/async relative to dts.tsrs.moduleUrl"]
  info --> load
  load --> emit["tsrs reads the tsconfig<br/>and generates the declarations"]
```

1. 有两种途径会选中 `tsrs`：配置中设置了 `generator: 'tsrs'`，或上述选择规则选中了它。两种情况下接下来都会检查 `dts.tsrs.moduleUrl`。
2. 未设置 `dts.tsrs.moduleUrl` 时，Vite+ 会使用 `resolveBundled('tsrs')` 解析自带的 `tsrs`，先从 CLI 的 `dist` 目录查找，再从工作目录查找。它将该包的文件 URL 作为 `dts.tsrs.moduleUrl` 传入。`vp lint` 和 `vp check` 使用相同的 `tsrs`。保留用户为 `dts.tsrs.moduleUrl` 设置的值。
3. 声明文件插件捆绑在 `vite-plus` 中，相对于 `dts.tsrs.moduleUrl` 加载 `tsrs/async`，不必通过名称解析 `tsrs`。
4. `tsrs` 仅从 tsconfig 文件读取编译器选项。

<a id="hoisting"></a>

### 依赖提升

条件 5 取决于安装布局。如果能从 `vite-plus` 解析到间接依赖的 `typescript`（例如使用 npm 的扁平布局或 pnpm 的隐藏提升），上游会选择 `tsc` 或 `tsgo`。这与上游现有行为一致，但同一项目的生成器可能随依赖树改变而变化。这种 pnpm 行为符合预期，尚未测试。

- 当 Vite+ 选择 `tsrs` 时，每次构建打印一行信息，列出生成器、`tsrs` 版本和选择原因。若用户显式设置了 `generator: 'tsrs'`，而 `tsrs` 由 Vite+ 提供，则打印相同的信息并省略原因。当选中的 `tsrs` 来自用户设置的 `dts.tsrs.moduleUrl` 时，这一行会列出该选项，不显示内置版本。
- 在调试输出中打印找到的 `typescript` 路径。
- 对于需要固定生成器的项目，在文档中介绍显式设置 `generator: 'tsrs'` 的用法。

<a id="experimental-warning"></a>

## 实验性警告

声明插件在每个进程中警告一次：“tsrs 支持处于高度实验阶段，可能随时更改或失效，恕不另行通知。”设置 `failOnWarn: true`，或在 CI 中设置 `'ci-only'` 时，即使成功输出，此警告也会让进程以状态码 1 退出。

`vp pack` 本身默认使用 `failOnWarn: false`，与 tsdown 的默认值相同。`--fail-on-warn` 的帮助文本写着 `default: true`，这是另一个错误。CLI 命令设置了 `ignoreOptionDefaultValue`，因此不会应用该默认值。

当 Vite+ 提供自己的编译器时，在 `resolveUserConfig()` 之前将警告原文加入 `suppressWarnings`。具体条件是配置中没有设置 `dts.tsrs.moduleUrl`，且 `dts.generator` 未设置或为 `'tsrs'`。保留用户已有的条目。tsdown 在解析期间构建日志记录器，因此不能稍后再添加该条目。警告仅在 `tsrs` 运行时触发，所以 Vite+ 未选择 `tsrs` 时该条目不会产生影响。上述信息行会替代该警告。如果用户设置了 `dts.tsrs.moduleUrl`，则保留上游警告，因为该编译器并非由 Vite+ 分发。[tsdown suppressWarnings](https://github.com/rolldown/tsdown/blob/v0.23.7/src/config/types.ts#L495-L507)

## Packaging

这一行为由本地 `vite-plus` 包负责。全局 CLI 继续将执行委托给项目的 `vite-plus`，不提供编译器。

1. `packages/cli` 做 lint、check 和 pack 时依赖 `tsrs`。不要为 pack 再发布另一版 `tsrs`。核心包不依赖 `tsrs`，因此生产环境仅安装核心包、不安装 `vite-plus` 时，不会下载它（4.3 MB，再加上 26 到 39 MB 的原生包）。
2. 不要将 `tsrs` 声明为核心包的 peer。pnpm 会从依赖核心包的软件包解析其 peer，所以 `vite-plus` 的 `tsrs` 依赖只能满足 `vite-plus` 下的核心包。将 `vite` 直接设为核心包的别名时，就会解析出第二个核心包变体，并创建第二个 Vitest 实例（[#3742](https://github.com/voidzero-dev/vite-plus/issues/3742)）。
3. 在工具链元数据中现有的 `tsrs` 条目旁，显示声明插件版本以及 `tsrs` 所针对的 TypeScript 版本。

<a id="compatibility-limits"></a>

## 兼容性限制

- 原生生成器仅从磁盘上的 tsconfig 文件读取程序选项。声明映射也要求在该文件中设置 `compilerOptions.declarationMap`。[原生选项说明](https://github.com/sxzz/rolldown-plugin-dts/blob/v0.30.2/src/options.ts#L100-L122)
- Vue/Volar 和使用经典 API 的工具继续使用 TypeScript 5/6。
- 非 Volar 自定义语言需要 `tsrs.vfs`。内容映射器需要显式启用 `runExternalCode`，且不能与 VFS 结合使用。保留 `runExternalCode: false`。
- `tsrs` 跟随 TypeScript 7.1 测试版。诊断结果和输出的声明可能与 TypeScript 5/6 不同。使用较新声明语法的库可能要求使用方采用更新的 TypeScript。
- 这条规则不会更改 `target`、`lib`、模块解析、polyfill 或编辑器设置。

<a id="release-gates"></a>

## 发布条件

| 领域 | 所需验证结果 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 项目没有编译器 | 在没有 `typescript` 且项目未安装 `tsrs` 时，打包后的 CLI 和 core tarball 都能输出推断声明和显式声明。检查 npm、使用默认提升和 `hoist: false` 的 pnpm、Yarn PnP 和 Bun。 |
| 选择 | 没有 TypeScript 时选用 `tsrs`。TypeScript 5.9 和 6.0 保留 `tsc`。TypeScript 7.1 测试版保留 `tsgo`。`isolatedDeclarations` 保留 Oxc。保留显式指定的生成器。缺少 TypeScript 时设置 `dts.compilerOptions` 会失败并给出诊断信息。 |
| 退出码 | 由 Vite+ 提供的 `tsrs` 无论是自动还是显式选择，在 `failOnWarn: true` 下均以状态码 0 退出。用户设置 `dts.tsrs.moduleUrl` 时保留上游警告。设置 `typecheck: true` 时类型错误仍会导致失败。 |
| 生命周期 | 监听模式在编辑文件和更改配置后重新构建。退出或取消后无 `tsrs` 进程残留。 |
| 平台 | macOS x64/ARM64、Linux x64/ARM64 glibc 和 musl、Windows x64/ARM64。`tsrs` 为这八个目标分别提供了包。在 musl 上检查 `yuku`。 |
| 更新 | 每次更新 `tsrs` 或声明插件时，upgrade-deps PR 都会运行声明测试用例。 |

使用本地注册表将这些用例添加到 [`command_pack_dts_compat`](../crates/vp_cli_snapshots/tests/cli_snapshots/fixtures/command_pack_dts_compat/snapshots.toml)，并在 [`pack.spec.ts`](../packages/cli/src/__tests__/pack.spec.ts) 中为此规则添加单元测试。

实验版不要求进行性能或内存基准测试、与 TypeScript 5/6 对比结果、覆盖 VFS 或内容映射器，也不要求支持同一进程使用多个编译器版本。

<a id="upstream-requests"></a>

## 对上游的请求

1. tsdown：允许在 `tsdownConfigResolved` 中更改 `dts`，或在声明插件启动前添加一个钩子。这样编程接口 `build()` 无需借助 CLI 中的切入点就能获得相同的默认行为。目前钩子文档写明“不支持”更改。[tsdown 插件钩子](https://github.com/rolldown/tsdown/blob/v0.23.7/src/features/plugin.ts#L40-L51)
2. 声明插件：针对最新的 `tsrs` 发行版进行测试，或声明支持的 `tsrs` 范围。
3. 声明插件：为实验性警告提供稳定的代码，使屏蔽警告的操作不依赖警告文本。

## Out of scope

- **依赖升级。** [#3511](https://github.com/voidzero-dev/vite-plus/pull/3511) 升级 tsdown、声明插件、Rolldown 和 Vite。它负责处理以下上游变更：
  - 不再支持 `@typescript/native-preview`（[插件 0.29.0](https://github.com/sxzz/rolldown-plugin-dts/releases/tag/v0.29.0)）。#3511 移除了 core 对它的对等依赖和开发依赖。对于选用了它的 TypeScript 5/6 包，`vp migrate` 会将其迁移到 `NATIVE_DTS_TYPESCRIPT_VERSION` 中指定的 TypeScript 发行版，而非 `tsrs`。当前该发行版为 `7.1.0-beta`，依赖升级会让它保持最新。`command_pack_dts_native_preview` 快照用例改为 `command_pack_dts_typescript_5` 和 `migration_pack_native_preview` 回归测试。
  - `tsgo.path` 在 TypeScript 7.1 上选择 API 服务器可执行文件。`vp migrate` 会报告自定义 `tsgo.path` 以供审查。
  - `mergePackageJson()` 中合并后的 `typescript` 对等依赖范围允许插件使用 TypeScript 7.1 预发布版。
  - 插件改为依赖 `yuku`，不再使用 `yuku-parser@0.19.0`。打包时保留 `yuku` 作为外部依赖。
- **升级后续工作。** #3511 之后仍有以下待处理的上游变更：
  - `dts.entry` 仅筛选构建入口，匹配模式但不属于入口的文件不再生成声明。其匹配模式相对于 tsdown 的 `cwd` 解析。`dts.emitDtsOnly` 和 `dts.dtsInput` 是 `dts.dtsOnly` 已弃用的别名。（[tsdown 0.23.7](https://github.com/rolldown/tsdown/releases/tag/v0.23.7)）
  - 顶层 `dts.vue`、`build`、`incremental`、`parallel`、`eager` 和 `newContext` 已弃用。插件会在运行时将它们移到 `dts.tsc` 下并发出警告，因此迁移时只需消除警告。[插件弃用项](https://github.com/sxzz/rolldown-plugin-dts/blob/v0.30.2/src/options.ts#L411-L435)
  - `@yuku-toolchain/*` 未发布 musl 包，因此需要在 musl 上检查 `yuku` 的加载情况。
- **迁移。** 对于会改变输出布局的重写，例如单独的仅声明文件打包配置或生成的打包 tsconfig，最初只报告发现的问题。
- **模板。** [sxzz/tsdown-templates#20](https://github.com/sxzz/tsdown-templates/pull/20) 将 `vp create` 下载的 `vite:library` 模板迁移到内置的 `tsrs`。它保留 `typescript` 并选择 `generator: 'tsrs'`，需等到包含此更改的 Vite+ 版本发布。其他模板会保留原先选用的生成器，直到满足发布条件。
- 在上游请求 1 落地之前，`vite-plus/pack` 中 `build()` 的**编程接口默认行为**。
- **在一个进程中使用多个 TypeScript 版本。** 插件在每个进程中缓存一个经典编译器。

<a id="design-probe"></a>

## 设计验证

在 macOS ARM64 上使用 Node `24.22.3`，通过 npm 隔离安装 `tsdown@0.23.7`、`rolldown-plugin-dts@0.30.2` 和 `rolldown@1.3.3` 后得到以下结果。安装时禁用了生命周期脚本和自动安装对等依赖。

| 情况 | 结果 |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `dts: true`，无 `typescript` | 失败：“TypeScript is not installed”。 |
| `dts: true`，已安装 `tsrs`，无 `typescript` | 同样失败。上游不会选择 `tsrs`。 |
| `isolatedDeclarations`，无 `typescript` | Oxc 输出声明文件。 |
| 显式指定 `tsrs`，分别使用 `7.1.0-beta.tsrs2`、`7.1.0-beta.tsrs3` 和 `7.1.0-beta.tsrs4` | 输出声明文件、JSDoc 和声明映射。 |
| `tsrs.moduleUrl` 指向独立安装，插件附近没有 `tsrs` | 输出声明文件。 |
| `typecheck: true` 且存在类型错误 | 构建失败。 |
| `dts.compilerOptions.stripInternal: true` | 静默忽略。保留 `@internal` 导出。 |
| `failOnWarn: true` | 输出后因实验性警告以状态码 1 退出。 |
| `failOnWarn: true` 且将警告加入 `suppressWarnings` | 以状态码 0 退出。 |
| 先调用 `resolveUserConfig()`，再设置生成器，然后调用 `buildWithConfigs()`，根据 `types` 推断 dts | 解析后的 `dts` 为 `{}`。屏蔽警告后，构建输出声明文件并以状态码 0 退出。无 `tsrs` 进程残留。 |

这些结果验证了对上游的假设和 CLI 的切入点。它们没有验证 Vite+ 实现、其他包管理器或其他平台。
