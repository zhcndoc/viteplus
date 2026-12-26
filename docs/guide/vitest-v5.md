# 升级至 Vitest 5

Vite+ 内置 Vitest `5.1.2`。CLI 和测试请使用 Node `^22.18.0 || ^24.11.0 || >=26.0.0`。

## 迁移前

手动更新依赖前，请从工作区根目录运行 `vp migrate`。保留原始锁文件和已安装的软件包，以便迁移识别源 Vitest 版本，包括较旧 `vite-plus` 安装中的运行器。

运行此迁移前，请先将低于 Vitest 4 的项目升级到 v4。如果无法确定原始版本，请恢复并安装原始锁文件，然后重新运行 `vp migrate`。

```bash
vp migrate
vp install
vp check
vp test
```

提交结果前，请阅读按文件列出的审查报告。如果 `test.api` 与 `test.browser.api` 设置冲突，或使用了没有受支持替代项的已移除 runtime API，迁移会在更新依赖前停止。解决这些阻塞项后重新运行命令。没有阻塞项时，即使仍有待审查项目，迁移也可以成功完成安全的自动改动。

等价的静态 `test.api` 和 `test.browser.api` 值可以保留，即使对象的属性顺序或引号形式不同也可以。迁移会移除冗余的 `browser.api`。如果值冲突或表达式需要执行才能确定，请选择一项配置；v5 使用一个 API 服务器。

## Node 运行时

安装依赖前，迁移会将不兼容的运行时固定版本升级到最近的受支持最低版本。例如，`20.19.0` 会变为 `22.18.0`，`24.10.0` 会变为 `24.11.0`，`25.9.0` 会变为 `26.0.0`。受支持的固定版本保持不变。无法解析的选择器仍需审查。

库对外的 `engines.node` 约定应与其测试运行时分开。迁移不会更改该约定。最低版本受支持的引擎范围（例如 `>=22.19.0`）或完整受支持主版本范围（例如 `24.x`）无需审查。请使用不低于该主版本受支持最低值的具体运行时固定版本。

Node 兼容性检查涵盖 `.node-version`、`.nvmrc`，以及 `package.json` 中的 `engines.node`、`devEngines.runtime` 和 `volta.node` 声明。CI 工作流、容器和其他文件中的 Node 版本不在这些检查范围内。

<a id="preserve-existing-behavior"></a>

## 保留现有行为

预览构建会链接到 PR 文档站点以查看 Vite+ 指南。正式版本使用 `viteplus.dev`。Vitest 上游文档链接保持不变。

对于 v4 配置，迁移会在缺少相应选项时添加兼容设置。显式设置优先级更高。每项新增设置旁都会附上注释，说明添加原因、采用 v5 行为的方式，以及清理清单和 Vitest 迁移指南的链接：

```ts
test: {
  // Vitest v4 compatibility: preserve mock call history.
  // Remove after tests no longer rely on calls from setup or earlier tests.
  // https://viteplus.dev/guide/vitest-v5#remove-unneeded-compatibility-settings
  // https://vitest.dev/guide/migration/#clearmocks-is-enabled-by-default
  clearMocks: false,
}
```

| 新增设置                                                                                                                    | 移除前需要检查的行为                                                                                                                    |
| --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| [`test.clearMocks: false`](https://vitest.dev/guide/migration/#clearmocks-is-enabled-by-default)                            | 检查是否有断言依赖设置阶段、`beforeAll` 或之前测试中的 mock 调用。V5 会在每个测试前清除这些记录。                                        |
| [`test.sharedViteServer: false`](https://vitest.dev/guide/migration/#inline-projects-share-the-vite-server-by-default)      | 检查共享服务器下的插件和配置钩子。V5 会为符合条件的内联项目初始化一次。                                                                  |
| 内联 `extends: false`（[说明](https://vitest.dev/guide/migration/#inline-projects-inherit-the-root-config-by-default)）       | 检查继承的根选项、插件和设置文件。V5 会合并数组，请避免重复设置。                                                                        |
| [`browser.locators.exact: false`](https://vitest.dev/guide/migration/#locators-are-strict-by-default)                       | 更新定位器以进行完整且区分大小写的匹配，或在单个定位器上选择退出。                                                                      |
| Glob 阈值 `perFile: true`（[说明](https://vitest.dev/guide/migration/#glob-coverage-thresholds-no-longer-inherit-perfile)）  | 若要按文件强制执行覆盖率要求，请保留此设置。移除后会将匹配文件作为一组进行检查。                                                          |
| [`fakeTimers.toNotFake: ['Temporal']`](https://vitest.dev/guide/migration/#fake-timers-and-setsystemtime-now-mock-temporal) | 检查使用全局 Temporal polyfill 和 fake timer 的测试。若要使用模拟时间，只移除 `Temporal`，保留其他排除项。                                |

只有能直接从配置读取你的选项时，迁移才会添加设置，以免覆盖你的原有设置。如果使用了 `mergeConfig`、能够设置 `test` 选项的展开语法或自定义包装函数，就不会添加这些设置。若 `coverage` 或 `thresholds` 是变量或包含展开语法，也不会为 glob 添加 `perFile`。并非所有这些情况都会产生审查项，因此迁移后请对照此表检查配置。

新项目使用 v5 默认值。某些生成的兼容设置可能无需改动代码或只需少量局部修复即可移除。移除前请完成下方检查。这些选项在 v5 中仍受支持；如果移除需要大量测试改动，请暂时保留兼容设置。

迁移不会改动现有设置和注释。由于无法区分早期迁移添加的设置与用户自己的选择，因此不会为这些设置添加注释。重复运行不会复制注释，也不会恢复已删除的注释。

如果项目没有测试配置，可以直接使用 v5 默认值，无需审查提示或新增兼容配置。合并 lint 配置等其他迁移步骤可能会创建 `vite.config.ts`；同一次迁移也会将 v4 兼容设置应用到该新配置。

升级到 v5 后，可以重新运行 `vp migrate`，而不会再次应用 v4 兼容默认值，即使项目没有配置文件也是如此。重新运行迁移前，请完成依赖安装。

丢弃原始依赖前，请先解决或保存首次运行的审查报告。后续运行会使用当前 Vitest 版本和文件，因此可能不会重复那些依赖原始 v4 行为的审查项。

### 移除不需要的兼容设置

首先，在保留兼容设置的情况下验证迁移后的项目。然后使用迁移差异和 `Vitest v4 compatibility` 注释，找出根配置、工作区配置和内联项目配置中的新增项。保留原有用户设置，以及来源不明确的设置。

每次只移除一项新增设置。检查移除后项目实际使用的值，包括继承选项、插件和设置文件。首先在不改动代码的情况下运行受影响的测试套件。适用时也要运行浏览器和覆盖率测试；Node 测试通过并不能证明浏览器定位器正确。对于 `fakeTimers.toNotFake`，只移除新增的 `Temporal` 项，保留其他排除项。

可以进行少量局部的应用、测试或设置修复，同时保持测试意图，例如修正定位器或调整少数测试中的 mock 设置。保留断言和测试覆盖，并审查所有快照变化。如果移除需要大范围修改测试或重构共享设置，请暂时保留兼容设置并记录后续工作。

只有受影响的测试通过、运行相同测试集且没有新增跳过项，并且结果行为符合预期时，才保留移除结果。同时删除生成的注释。如果验证仍失败、必需的测试套件无法运行，或结果仍不确定，请恢复设置及其注释。只撤销清理过程中进行的试验性改动；保留已完成的迁移修复和无关工作。区分暂缓改写和无法验证的设置。

测试通过并不能证明覆盖率约束没有变化。除非你打算从逐文件阈值改为汇总检查，否则请保留生成的 glob 阈值 `perFile: true` 设置。代理应先就该变更征求你的批准。请参阅 [Vitest 覆盖率阈值迁移说明](https://vitest.dev/guide/migration/#glob-coverage-thresholds-no-longer-inherit-perfile)。

完成单项检查后，将已接受的移除合并并运行完整验证套件。逐项报告候选设置的配置路径、移除决定、代码改动、验证命令及结果，以及剩余工作。如果作为项目选择保留某个选项，请将兼容性注释替换为相应原因。

## 源码变更

迁移会基于语法和导入绑定执行针对性改动。对于动态选项、含义不明确的包装函数，或契约不允许使用 `async` 的回调，会生成待审查项。

```ts
// Before
test.sequential('result', () => {
  expect(result).resolves.toBe(42);
});

// After
test('result', { concurrent: false }, async () => {
  await expect(result).resolves.toBe(42);
});
```

在浏览器测试中，v4 的字符串和正则表达式断言会使用 `toMatchTextContent`。v4 的字符串匹配器接受部分文本，因此 fixture 中存在相同文本，并不能证明你希望采用 v5 的精确匹配。若要使用新的语义，请自行改用 `toHaveTextContent`。

Node 测试中的 `@testing-library/jest-dom` 断言保持不变。在同时包含 Node 和浏览器测试的包中，迁移会先检查静态项目成员关系，再重命名匹配器。你必须审查共享文件、动态配置和命令行浏览器覆盖项。通过 `expect.element()` 发起的调用可明确识别浏览器断言。

从 `vitest-browser-vue` 和 `vitest-browser-svelte` 导入的 `render` 必须先等待完成，再查询其结果。将 `toThrow('')` 和 `toThrowError('')` 替换为 `/^$/`，以保留对空消息的断言。

以编程方式加载配置时，将 `{ viteConfig, vitestConfig }` 解构替换为 `resolveConfig()` 的返回值及其 `.test` 属性。迁移的直接 `vitest list` 命令会添加 `--no-static-parse`；受支持的 `Vitest.collect(filters, options)` 调用会添加 `{ staticParse: false }`。如果希望使用 v5 的静态收集行为，请保留显式的静态解析选项。

## 基准测试

请使用直接的 `bench` 调用，并传入内联的零参数回调或未改动的本地函数引用。可以使用动态名称；迁移会在注册时捕获一次名称。迁移会保留工作负载回调，并在测试中通过 v5 `bench` fixture 运行。简单的 `bench.skip`、`bench.only` 和 `bench.todo` 调用会转换为对应的测试修饰符。普通 `describe` 和 `suite` 回调中的调用会保留其外围作用域。

```ts
// Before
import { bench } from 'vitest';
bench('parse', () => JSON.parse('{"value":1}'));

// After
import { test } from 'vitest';
test('parse', async ({ bench }) => {
  await bench('parse', () => JSON.parse('{"value":1}')).run();
});
```

请确保基准测试文件仍匹配 `benchmark.include`。`vitest bench` 和 `vp test bench` 命令仍受支持，迁移不会移除它们。

内置的 `benchmark.reporters` 设置（`default` 和 `verbose`），以及字面量 `benchmark.outputFile` 或 `benchmark.outputJson` 路径，可以迁移到顶层 reporter。现有 reporter 目标优先于拟迁移的设置：请手动处理路径冲突、终端 reporter 选择和 JSON 标准输出使用方。项目特定设置、配置合并以及自定义或动态 reporter 也需要审查。在 v5 中，普通测试和基准测试共用 reporter。

对于 `vitest bench --outputJson=bench.json` 这样的字面量命令，迁移会选择 JSON reporter 并保留文件路径。v5 JSON 报告包含测试结果以及每个测试的基准数据。如果在 Vitest 之外读取这些报告，请更新仍按 v4 格式解析的读取程序。

审查带有基准选项、导入或重新赋值的回调、回调参数或包装函数的调用。基线 `compare` 设置和 `--compare` 标志仍属于阻塞项。请设置每个基准的结果存储，并在测试中显式执行比较。替代方式请参阅 [Vitest 基准测试迁移指南](https://vitest.dev/guide/migration/#benchmarking-api-rewrite)和[基准测试指南](https://vitest.dev/guide/benchmarking)。若需比较多个工作负载并生成表格，请使用 `bench.compare()`。

<a id="entry-points-and-packages"></a>

## 入口和软件包

使用 `vite-plus/test` 提供的断言和受支持的运行器 API。覆盖率提供程序和 `@vitest/ui` 的版本应与内置运行器完全一致，即 `5.1.2`。如果项目使用 `@vitest/web-worker`，也请保持版本一致。

| v4 导入                                 | v5 导入或处理方式                                                            |
| ---------------------------------------- | --------------------------------------------------------------------------- |
| `vitest/coverage`, `vitest/reporters`    | `vite-plus/test/node`                                                       |
| `vitest/environments`, `vitest/snapshot` | `vite-plus/test/runtime`                                                    |
| `vitest/mocker`                          | `vite-plus/test/mocker`                                                     |
| `vitest/runners`, `vitest/suite`         | 检查 `vite-plus/test` 中的 `TestRunner` 及其静态方法。                        |
| 与根入口兼容的 `@vitest/expect` 符号       | 使用 `vite-plus/test`；审查不受支持的辅助方法。                               |
| `@vitest/runner`                         | 将受支持的符号迁移到根 API，并审查其余导入。                                  |
| `vitest/internal/module-runner`          | 重新设计集成；目前没有公开的替代方案。                                        |
| `@vitest/ws-client`                      | 如有需要则保留；上游不再为 v5 添加功能。                                      |

Vite+ 1.0 移除了 `vite-plus/test/coverage`、`/reporters`、`/environments` 和 `/snapshot`。运行 `vp migrate` 可将现有 Vite+ 导入重写为上表所示的 `node` 或 `runtime` 入口。Vite+ 保留 `vite-plus/test/mocker`，供独立的 `@vitest/mocker` API 使用。它不提供部分运行器或 expect 插件 shim。

## 社区 WebdriverIO 提供程序

Vite+ 1.0 移除了 `vite-plus/test/browser-webdriverio` 导出。请使用 `@vitest/browser-webdriverio`，并选择支持项目测试的提供程序版本和框架 peer。此软件包由社区独立维护，按自己的发布节奏更新。

`vp migrate` 会将旧版提供程序导入改为 `@vitest/browser-webdriverio`，并确保提供程序版本至少为 `5.0.0`。如果缺少提供程序，会添加 `^5.0.0`；同时升级旧版本，并收窄仍允许 v4 的范围。它也会更新引用的 catalog 条目，并移除强制使用旧提供程序的 override。已经高于此最低版本的版本和范围保持不变。迁移会确保安装必需的 `webdriverio` peer，但不会升级现有框架版本。

对于使用此提供程序的项目，`vp migrate` 会添加与捆绑 Vitest 版本匹配的 `@vitest/browser` override。Yarn 使用 `resolutions`。这样可以避免提供程序的版本范围导致锁文件继续保留较旧的浏览器软件包。

迁移完成后，提供程序升级由你自行管理；Vite+ 不会使社区版本与 Vitest 保持同步。现有的社区软件包导入保持不变。对于迁移器无法验证的自定义依赖，请先解决诊断项，再重试迁移。请参阅[上游软件包迁移指南](https://vitest.dev/guide/migration/#package-migration)。

旧版 Vite+ WebdriverIO 的 `/context` 导入会移至 `vite-plus/test/browser/context`。runtime 浏览器 API 请继续使用此共享入口；社区提供程序的 `/context` 入口只包含类型。

可选 peer 声明仍遵循 Vitest 的依赖元数据。它不会提供 Vite+ 导出，也不会同步提供程序的版本发布。

## Cloudflare Workers 测试 {#cloudflare-workers-tests}

`@cloudflare/vitest-pool-workers` 不支持 Vitest 5。Cloudflare 已将它重命名为 `@cloudflare/vitest-plugin`，从 `1.4.3` 起支持 Vite+ 中的 Vitest 版本。使用工厂函数调用 `vi.mock()` 的测试需要 `1.6.1`。

如果 Vitest 4 项目的 `dependencies` 或 `devDependencies` 中仍有旧包，或已安装了较早版本的插件，`vp migrate` 就会停止。要替换旧包，请先确保工作树干净，在工作区根目录运行一次 Cloudflare 的 codemod，安装依赖，然后再次运行迁移：

```bash
npx @cloudflare/codemods vitest:pool-workers-to-vitest-plugin
vp install
vp migrate
```

codemod 不会重命名目录条目。如果版本来自目录，请在安装前将对应条目改为 `'@cloudflare/vitest-plugin': ^1.6.1`。

如果同一个 `package.json` 同时列出两个包，codemod 就会失败。此时请将其余导入改为 `@cloudflare/vitest-plugin`，并手动移除旧包。

要更新较旧的插件，请将其版本设为 `^1.6.1`，安装依赖并重新运行迁移。

参见 Cloudflare 的[新包指南](https://developers.cloudflare.com/workers/testing/vitest-integration/migration-guides/migrate-to-vitest-plugin/)。对于使用 Vitest 4 之前版本的项目，另请参见[从 Vitest 3 迁移到 4](https://developers.cloudflare.com/workers/testing/vitest-integration/migration-guides/migrate-from-vitest-3-to-vitest-4/)。

如果测试使用 MSW，还请阅读 [Cloudflare 更新日志中的 MSW 说明](https://github.com/cloudflare/workers-sdk/blob/main/packages/vitest-plugin/CHANGELOG.md#0220)。如果使用 MSW 2 的 `msw/node` 的测试仍然失败，请改为从 `msw/native` 导入 `setupServer`。

## 报告和截图

如果改动只影响标题格式、报告输出、产物路径或依赖弃用，迁移不会修改或报告这些内容。它会保留常规 reporter 设置，也不会添加 `stdout: true`。已移除的基准测试 API 和标志仍需迁移，以确保命令可以运行。

如果在 Vitest 之外使用生成的报告或产物，请检查以下路径。只要文件仍位于旧目录，就保留对应的 ignore 条目。迁移会将 `.vitest/` 添加到 `.gitignore`，但不会删除旧条目。

| 输出                | v4 默认值                     | v5 默认值                                 |
| ------------------- | ----------------------------- | ------------------------------------------ |
| 附件                | `.vitest-attachements/`       | `.vitest/attachments/`                     |
| 失败截图            | `__screenshots__/`            | `.vitest/attachments/failure-screenshots/` |
| Blob 报告           | `.vitest-reports/blob-*.json` | `.vitest/blob/blob-*.json`                 |
| HTML                | `html/index.html`             | `.vitest/index.html`                       |
| JSON                | stdout                        | `.vitest/json/output.json`                 |
| JUnit               | stdout                        | `.vitest/junit/output.xml`                 |

HTML reporter 选项现在使用 `outputDir`，而不再使用表示文件路径的 `outputFile`。需要自定义目标目录时，请自行设置 `outputDir`。其他 reporter 仍支持 `outputFile`。请参阅[上游报告变更说明](https://vitest.dev/guide/migration/#generated-reports-and-artifacts-use-the-vitest-directory)。

将自定义的 `browser.screenshotDirectory` 移至 `browser.expect.toMatchScreenshot.screenshotDirectory`。移动或重新生成参考图像前请先审查；v4 可能会将它们保存到意料之外的位置。默认参考截图目录仍为 `__screenshots__`。

<a id="resolve-migration-findings"></a>

## 处理迁移发现项

Vitest v5 的每个 `BLOCK` 或 `REVIEW` 项都包含一个 `Docs` 链接。请通过链接查看相应的 API 变更或迁移规则。如果无法访问 `vitest.dev` 或 `viteplus.dev`（例如离线或沙箱中的编程代理），请改为阅读随包提供的本地指南 `node_modules/vite-plus/docs/guide/vitest-v5.md`。如果本地文件存在，`vp migrate` 还会在检查报告末尾打印一行 `Local guide (works offline):`。阻塞项会中止依赖更新，审查项需要你检查结果，但不会阻止安全的编辑。迁移以 `0` 退出表示已应用更改，**不代表**已解决审查项。

对于动态配置或共享文件，请在编辑前确定 Vitest 项目实际生效的设置。解析配置函数、展开属性和外部继承关系，或手动进行兼容性改动。在混合运行器项目中，确认未导入的全局变量属于哪个运行器。

对于解析器失败或改动重叠，请保留原文件并手动应用文档说明的变更。解决问题后重新运行 `vp migrate`。即使命令成功退出，也可能仍有审查项；请保留报告，直到完成手动改动。

<a id="review-checklist"></a>

## 审查清单

根据迁移报告中的文件位置审查这些改动。除 Node 测试外，也请运行浏览器和覆盖率测试套件。

要在运行时注册 jest-dom 匹配器，请在 `test.setupFiles` 列出的文件或每个使用它们的测试文件中添加 `import '@testing-library/jest-dom/vitest'`。根入口 `@testing-library/jest-dom` 面向 Jest。对于类型检查，请将 TypeScript 初始化文件包含在 `tsconfig.json` 中。如果 TypeScript 排除了初始化文件（例如设置了 `allowJs: false` 的 JavaScript 文件），请将 `@testing-library/jest-dom/vitest` 添加到 `compilerOptions.types`。这只会加载声明。更改共享 Jest/Vitest 配置中的类型条目之前，请先审查这些配置。

如果在 `skipLibCheck: false` 下将 `@testing-library/jest-dom` `< 8.0.0` 与 Vitest `5.1.x` 一起加载，TypeScript 也会报告 `TS2428`（“`Assertion` 的所有声明都必须有相同的类型参数”）。这是因为 jest-dom `6.x` 和 `7.x` 声明的是 `interface Assertion<T = any>`，而 Vitest 5 声明的是 `interface Assertion<R extends void | Promise<void> = void, T = unknown>`。此问题既会出现在仅使用 Node 的项目中（通过 `compilerOptions.types` 或 `.ts` 初始化文件中的 `@testing-library/jest-dom/vitest` 引入），也会出现在 `node_modules/vitest` 和 `node_modules/@vitest/browser` 的 `.d.ts` 文件内，因此仅调整导入顺序无法解决。

所有 jest-dom 版本（包括 `8.0.0`）还会与 `@vitest/browser` 冲突，因为后者在 `Assertion` 上声明了自己的 jest-dom 匹配器。`toContainElement`、`toHaveClass`、`toHaveDisplayValue`、`toHaveStyle` 和 `toHaveTextContent` 的签名均有差异。即使项目没有浏览器测试，对从 `vite-plus` 导入 `defineConfig` 的 `vite.config.ts` 进行类型检查时，也会加载浏览器类型。运行 `tsc --noEmit --listFiles` 可查看项目是否加载了 `@vitest/browser/matchers.d.ts`。冲突会产生两种影响：

- 设置 `skipLibCheck: false` 时，TypeScript 会在 Vitest 的 `.d.ts` 文件中报告 `TS2320`（“接口 `Assertion<R, T>` 不能同时扩展多个类型”）。
- TypeScript 使用最先加载的签名。如果先加载浏览器类型，即使设置了 `skipLibCheck: true`，也会拒绝 `toHaveTextContent(/pattern/)` 以及 `toHaveStyle()` 中的 CSS 自定义属性。

请依次尝试以下解决方法：

1. **将 `@testing-library/jest-dom` 升级到 `8.0.0` 或更高版本**，消除其 `TS2428` 错误（由于 `peerDependencies.vitest: ">=5 <6"`，请先升级 Vitest，或让 `vp migrate` 在安装 jest-dom 8 之前升级 Vitest。将 jest-dom 8 安装到 Vitest 4 项目会导致 npm 对等依赖解析失败，报 `ERESOLVE` 错误）。请保留上文介绍的运行时导入和匹配器声明。
2. **如果 `tsc --noEmit` 仍在 `.d.ts` 文件中报告 `TS2428`/`TS2320`**（上文提到的 `@vitest/browser` 冲突，或自定义 `interface Assertion<...>` 扩展与其他合并的 `Assertion` 声明的类型参数默认值不同），请设置 `compilerOptions.skipLibCheck: true`，并通过 `.ts` 源文件或测试文件验证匹配器类型（TypeScript 的 `skipLibCheck` 只会跳过 `.d.ts`，不会跳过 `.ts` 文件）。使用 `vite-plus/test` 提供的 `expectTypeOf(result).toEqualTypeOf<void>()` 检查同步匹配器结果。这会拒绝 `any`。对于参数类型错误的调用，请使用 `// @ts-expect-error`。
3. **如果 TypeScript 在 Node 测试中拒绝有效的 jest-dom 调用**，请先加载 jest-dom 类型，再加载浏览器类型。如果项目只对 Node 测试进行类型检查，请在 `files` 中列出初始化文件，TypeScript 会先加载它再加载 `include`：

   ```json [tsconfig.json]
   {
     "files": ["test/setup.ts"],
     "include": ["**/*"]
   }
   ```

   在 `compilerOptions.types` 中添加条目不会改变顺序，因为 TypeScript 在项目文件之后才加载它。

   如果包中还有浏览器测试，请用单独的 `tsconfig` 文件检查它们，并排除 jest-dom 初始化文件。在共享项目中，先加载 jest-dom 会拒绝有效的浏览器断言，例如不带参数的 `toHaveTextContent()`，或在 `toContainElement()` 中使用定位器。它还会接受浏览器匹配器不支持的 `toHaveTextContent(/pattern/)`。

**自定义匹配器泛型（`assertion-types`）。** Vitest 5 的接口为 `Assertion<R extends void | Promise<void> = void, T = unknown>` 和 `Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown>`，**返回类型 `R` 在前，接收值的类型 `T` 在后**。同步匹配器返回 `R`。始终异步运行的匹配器返回 `Promise<void>`，即使直接在 `expect(value)` 上调用也一样。两个参数都有默认值。如果方法不需要 `T`，请使用 `Matchers<R>`。如果所有方法都返回 `Promise<void>`，请使用 `Matchers`。下例展示完整签名。

```ts
// Before (Vitest 4)
import 'vitest';
declare module 'vitest' {
  interface Assertion<T = any> {
    toBeWithinRange(floor: number, ceiling: number): T;
  }
}

// After (Vitest 5 without a direct vitest dependency)
import 'vite-plus/test';
declare module 'vite-plus/test' {
  interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown> {
    toBeWithinRange(floor: number, ceiling: number): R;
  }
}
```

要移除对 `vitest` 的直接依赖，请按上例将导入和匹配器扩展都改为 `vite-plus/test`。`vp migrate` 会重写导入，但会保留 `declare module 'vitest'`。若保留该扩展目标，包含声明的包就需要直接依赖 `vitest`，并将其固定到 Vite+ 内置的确切版本。参见[何时直接需要 Vitest](./migrate-rules.md#when-vitest-is-directly-required)。

如果 `vite.config.*` 中有 `lint` 块，`vite-plus/vitest-matcher-types` 会默认检查这些声明，报告旧式 Jest 命名空间、错误的泛型形式，以及返回接收值类型而非结果类型的匹配器方法。这补充了常规的 `tsc --noEmit` 检查，后者可能允许丢弃类型为 `unknown` 的匹配器结果。如何禁用此规则以及兼容性包的处理方式，参见[代码检查指南](/guide/lint#vitest-custom-matcher-types)。

**全局类型。** 如果测试使用全局变量（`test.globals: true`），请将 `tsconfig.json` 的 `compilerOptions.types` 中的 `'vitest/globals'` 替换为 `'vite-plus/test/globals'`（由 `vite-plus` 导出为 `dist/test/globals.d.ts`）。若保留 `'vitest/globals'`，就需要直接依赖 `vitest`，且版本必须与内置版本一致。

| 范围                  | 必需审查内容                                                                                                                                                                               |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 测试选择                | 完整测试名称使用 `>` 分隔。检查跨越套件边界的名称筛选；单段筛选无需审查。                                                                                                                    |
| 提升的 mock             | 检查被捕获的变量后，将嵌套的 `vi.mock`、`vi.unmock` 和 `vi.hoisted` 调用移至顶层。                                                                                                             |
| 浏览器自动 mock         | 不带 factory 的 mock 会保留 mock 默认值。需要真实实现时，请选择 `{ spy: true }`。                                                                                                              |
| 构造函数 mock           | 检查 `vi.fn`、`vi.spyOn` 和 `mockImplementation` 的原型、方法及 `instanceof` 行为。                                                                                                             |
| 基准测试                | 审查迁移无法转换的基准调用、比较组和已移除的报告选项。保留 `benchmark.enabled` 和 `benchmark.include` 等受支持选项。                                                                               |
| 异步断言 | 等待或返回 `resolves`、`rejects`、文件快照、轮询、浏览器断言以及包含这些操作的回调。检查 `expect.poll` 的超时设置，避免通过延长超时来掩盖失败。 |
| 匹配器类型 | 将旧的 `Assertion<T>`、`Matchers<T>` 和 `jest.Matchers` 声明更新为 `<R, T>`（返回类型 `R` 在前，接收值类型 `T` 在后。建议使用 `Matchers<R, T>`，避免默认类型不匹配导致 `TS2428`）。 |
| 浏览器命令              | 使用 `SerializedLocator` 对象，而不是选择器字符串。                                                                                                                                           |
| 浏览器 UI               | 使用 Vitest 打印的 URL，包括 UI token 和 orchestrator `sessionId`。在固定 viewport 下检查有头和无头截图。                                                                                       |
| 项目配置                | 检查动态项目、根配置合并、嵌套项目，以及假设每个项目只运行一次服务器或配置的钩子。                                                                                                               |
| 测试收集                | 审查动态命令包装器，以及需要手动修改静态解析选项的编程式 `collect()` 调用。                                                                                                                       |
| 覆盖率                  | 对比配置的 `coverage.include` 和 `coverage.exclude` 在 v4/v5 中解析出的文件集合。相对路径匹配可能改变统计范围。                                                                                   |
| Worker ID              | 审查基于 `VITEST_POOL_ID` 或 `VITEST_WORKER_ID` 的算术和索引；ID 从 1 开始。                                                                                                                     |
| 自定义环境              | 使用 `Object.defineProperty` 恢复 `populateGlobal().originals` 条目；此映射包含属性描述符。                                                                                                      |
| DOM 全局变量            | 检查 jsdom/happy-dom 测试中的赋值；全局变量赋值也会更新 window。                                                                                                                                |
| Temporal               | 审查使用 Temporal 和 `vi.setSystemTime()` 的作用域。没有启用 fake timer 时，`toNotFake` 不会保留原有行为。                                                                                       |
| 已移除 API              | 更新软件包前替换不受支持的运行器和内部导入。类型专用引用仍需审查和类型检查。                                                                                                                       |

## 在配置目录的子目录中运行

Vitest v5 不再向父目录查找配置。从子目录运行时，同时传入父目录中的配置和目标测试目录：

```bash
vp test --config ../vite.config.ts --dir .
```

API 示例和新的基准测试设计请参阅 [Vitest 5 上游迁移指南](https://vitest.dev/guide/migration/)。
