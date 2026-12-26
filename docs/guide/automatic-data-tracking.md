# 自动数据跟踪

自动数据跟踪是 Vite Task 了解任务需要哪些输入以缓存输出的一种方式，无需显式配置。

当你运行一个启用缓存的任务时，Vite Task 会观察任务的执行过程，并记录读取和写入了哪些文件，以及任务报告的任何元数据。在下一次运行时，Vite Task 会使用记录的指纹来决定是回放缓存还是重新运行任务。

当你需要了解任务为何命中或未命中缓存，或需要决定是否添加 `cache.input`、`cache.output`、`cache.env` 或 `cache.untrackedEnv` 配置时，请参阅本页。

## 跟踪层级

自动数据跟踪分为两个层级：

| 层级         | 适用范围                                     | 记录内容                                                                                                                           |
| -------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 文件系统跟踪 | 所有启用缓存的任务                           | <ul><li>命令读取的文件</li><li>缺失文件探测</li><li>目录列表</li><li>写入的输出文件</li></ul>                                   |
| 协作式跟踪 | 报告缓存信息的工具（`vp build`、`vp pack`、`vp test`） | <ul><li>工具报告的环境变量</li><li>不应作为输入或输出的工具托管路径，例如 `node_modules/.vite-temp`</li></ul> |

Vite Task 会对任何命令先启用文件系统跟踪。报告缓存的工具可以在运行时补充只有工具本身知道的信息。

## 文件系统追踪

文件系统追踪适用于每个启用缓存的任务。如果你省略 [`cache.input`](/config/run#cache-input)，Vite Task 会在命令运行时追踪它读取的文件：

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  run: {
    tasks: {
      build: {
        command: 'tsc',
      },
    },
  },
});
```

对于此任务，Vite Task 会记录源文件、配置文件、命令检查过的缺失文件，以及命令扫描过的目录。后续运行时，当这些被追踪的输入之一发生变化，就会重新执行该任务。

文件系统追踪也会跟踪输出。如果你省略 [`cache.output`](/config/run#cache-output)，Vite Task 会在命令成功运行后归档其写入的文件，并在命中缓存时恢复这些文件。

### 跳过未更改文件的生成器 {#generators-that-skip-unchanged-files}

有些生成器会跳过已是最新的文件。如果填充缓存的那次运行跳过了某个生成文件，自动输出跟踪就不会将该文件放入缓存。之后若删除该文件，即使缓存命中，它也可能仍然缺失。

在 `cache.output` 中保留 `{ auto: true }`，以归档生成器写入的文件。再为生成文件添加一个 glob 模式，让 Vite Task 也归档生成器跳过的匹配文件。如果生成器会检查先前的输出，请将它们从 `cache.input` 中排除，这样删除它们时缓存键也能保持不变。

```ts [vite.config.ts]
tasks: {
  codegen: {
    command: 'paraglide-js compile --project ./project.inlang --outdir ./src/paraglide',
    cache: {
      input: [{ auto: true }, '!src/paraglide/**'],
      output: [{ auto: true }, 'src/paraglide/**'],
    },
  },
}
```

### 可重建输入

有些工具会读写同一个文件：

- 启用 [`exports`](https://tsdown.dev/options/package-exports) 后，tsdown 会读取 `package.json` 并将生成的 `exports` 字段写回该文件。
- 许多构建工具会先列出 `dist` 的内容，删除旧的构建产物，再写入新的产物。
- 有自身缓存的工具会读取并写回缓存，例如 `tsc --incremental` 对 `tsconfig.tsbuildinfo` 的处理。

本节介绍 Vite Task 如何处理任务既读取又写入的文件和文件夹。

Vite Task 将这类文件和文件夹称为**可重建输入**。它们由任务本身生成，因此无须在任务运行前就存在。任务可以重建：

- 它写入的文件，例如 `dist/index.mjs` 或由 tsdown 更新的 `package.json`。
- 所有内容都由任务写入的文件夹，例如 `dist`。

::: warning
可重建输入假定只要输入不变，任务就不会反复更改输出。

例如，每次运行都向文件追加数据的脚本就不满足这一假设，Vite Task 无法检测到这一点。Vite Task 会缓存脚本执行结束时的文件，所以下次运行会命中缓存并还原文件，不会追加任何内容。
:::

任务完成后，Vite Task 会根据任务结束时输入的状态计算指纹。下次运行时：

- 可重建输入可以缺失，例如刚克隆项目后或手动删除后。此时仍能命中缓存，输入会随任务输出一起恢复。
- 如果可重建文件存在，其内容必须与任务结束时一致。如果其他操作更改了该文件，就不会命中缓存。
- 对于源文件等不可重建的输入，仍会进行严格检查。删除或编辑其中任何文件都会导致缓存未命中。

#### 示例：重写源文件的任务

```ts [vite.config.ts]
tasks: {
  build: {
    // `--exports` makes tsdown write the generated `exports` field into package.json.
    command: 'tsdown --exports',
  },
}
```

```
my-lib/
├── src/
│   └── index.ts             # input: tsdown reads it
└── package.json             # rebuildable: tsdown reads it, then writes "exports" into it
```

下次运行时，Vite Task 会将 `package.json` 与 tsdown 写入的文件比较，因此 tsdown 添加的 `exports` 字段不会导致缓存未命中：

```bash
$ vp run build               # first run: tsdown adds "exports" to package.json
$ vp run build               # cache hit
```

自己编辑 `package.json` 仍会导致缓存未命中。这符合预期，因为 tsdown 需要根据你的更改重新运行：

```bash
$ vp pm pkg set version=1.1.0
$ vp run build               # cache miss: 'package.json' modified
```

#### 示例：列出输出文件夹以便删除的任务

```ts [vite.config.ts]
tasks: {
  build: {
    // `--clean` deletes the old build in `dist` before tsdown writes a new one.
    command: 'tsdown --clean',
  },
}
```

```
my-lib/
├── src/
│   └── index.ts             # input
├── package.json             # input
└── dist/                    # rebuildable: the task wrote everything inside
    └── index.mjs            # rebuildable: the task writes it
```

列出 `dist` 的内容会使它成为输入。由于 `dist` 内的所有内容都由该任务写入，整个文件夹都可重建：

```bash
$ vp run build               # first run: tsdown writes dist/
$ rm -rf dist                # as on a fresh clone
$ vp run build               # cache hit: dist/ is restored
```

即使任务会列出 `dist` 的内容来删除旧构建产物并写入新产物，你也无须在 `cache.input` 中加入 `'!dist/**'` 来将 `dist` 排除在任务输入之外。

#### 示例：读写自身缓存的任务

```ts [vite.config.ts]
tasks: {
  typecheck: {
    command: 'tsc --incremental --noEmit',
  },
}
```

```
my-app/
├── src/
│   └── main.ts              # input: tsc reads it
├── tsconfig.json            # input: tsc reads it
└── tsconfig.tsbuildinfo     # rebuildable: tsc reads its cache from it, then writes it back
```

Vite Task 会将 `tsconfig.tsbuildinfo` 与 tsc 写入的文件比较，因此 tsc 对它的更新不会导致缓存未命中。如果文件缺失（例如刚克隆项目后），命中缓存时会将其恢复：

```bash
$ vp run typecheck           # first run: tsc writes tsconfig.tsbuildinfo
$ vp run typecheck           # cache hit
$ rm tsconfig.tsbuildinfo    # as on a fresh clone
$ vp run typecheck           # cache hit: tsconfig.tsbuildinfo is restored
```

#### 避免缓存原地修改文件的任务

重写源文件的任务会使这些文件变得可重建。如果启用了缓存的 `vp fmt` 重写了 `src/utils` 中的每个文件，整个文件夹就会变得可重建：

```
src/
└── utils/                   # rebuildable: vp fmt rewrote everything inside
    ├── a.ts                 # rebuildable: vp fmt rewrote it
    └── b.ts                 # rebuildable: vp fmt rewrote it
```

此时删除 `src/utils` 仍会命中缓存，并将该文件夹写回。

请在启用缓存的代码检查和格式化任务中关闭自动修复：

```ts [vite.config.ts]
tasks: {
  lint: 'vp lint', // instead of `vp lint --fix`
  format: 'vp fmt --check', // instead of `vp fmt`
}
```

### 限制

Vite Task 无法跟踪对环境变量的读取，并且它也并不总能判断哪些被追踪的路径是稳定输入、生成的输出，或者不应成为输入或输出的工具管理缓存路径。

当文件系统追踪包含了不应影响缓存的文件、遗漏了应当影响缓存的文件，或者恢复了错误的输出时，请使用 [覆盖输入和输出](#override-inputs-and-outputs)。

当命令需要的环境变量应影响缓存时，请使用 [`cache.env`](/config/run#cache-env)；如果该值不应影响缓存，则使用 [`cache.untrackedEnv`](/config/run#cache-untrackedenv)。

这些限制不适用于 `vp build`，Vite 会自动报告[协作式跟踪](#cooperative-tracking)元数据，包括 `VITE_*`、`NODE_ENV`，以及不应成为输入或输出的 Vite 托管缓存路径。标准的 `vp build` 任务无须手动设置 `input`、`output` 或 `env`。`vp pack` 会报告与其[环境变量前缀](/config/pack#environment-variables)匹配的变量。如果配置或插件从 `process.env` 读取变量，任务仍需通过 `env` 指定这些变量。

### 覆盖输入和输出 {#override-inputs-and-outputs}

[`cache.input`](/config/run#cache-input) 决定哪些变化会使缓存失效。[`cache.output`](/config/run#cache-output) 决定 Vite Task 在命中缓存时恢复哪些文件。

这两个选项使用相同的语法，并且可以分别配置。

- 省略该选项以保留自动追踪。
- 添加 `{ auto: true }` 以在保留自动追踪的同时添加 glob 规则。
- 使用字符串 glob 来包含路径。
- 使用 `!` glob 来排除路径。
- 使用 `[]` 将自动追踪替换为空列表。

```ts [vite.config.ts]
tasks: {
  build: {
    command: 'node build.mjs',
    cache: {
      // 保留自动输入追踪，但将 `dist` 从输入中排除。
      input: [{ auto: true }, '!dist/**'],
      // 禁用自动输出追踪，并且在命中缓存时仅恢复 `dist/**`。
      output: ['dist/**'],
    },
  },
}
```

仅当你清楚命令的完整输入集时，才使用显式的 `input` glob。这个 lint 任务只覆盖输入，因此输出追踪仍保持自动：

```ts [vite.config.ts]
tasks: {
  lint: {
    command: 'vp lint',
    cache: {
      // 禁用自动输入追踪，并且只对这些文件进行指纹识别。
      input: ['src/**', 'vite.config.ts'],
    },
  },
}
```

当没有文件应影响缓存指纹时，设置 `input: []`。这很少有用。例如，如果同一个 URL 始终提供相同的文件，下载任务就可以被缓存。此任务不应对任何输入文件进行指纹识别，但更改 URL 仍会使缓存失效：

```ts [vite.config.ts]
tasks: {
  downloadSchema: {
    command: 'curl -O https://example.com/schema.json',
    cache: {
      input: [],
    },
  },
}
```

当命中缓存时不应恢复任何文件，请设置 `output: []`。

## 协作式跟踪 {#cooperative-tracking}

文件系统跟踪会记录访问情况。它无法知道某个工具为什么使用了某个路径。

`vp build` 比 Vite Task 仅通过文件访问推断出来的信息更多。 当 `vp build` 在启用缓存时运行，Vite 会将这些元数据报告给 Vite Task。Vite Task 会将该报告与文件系统跟踪结果合并，以构建更准确的缓存指纹。

对于标准的 Vite 构建，你无需自行添加这些条目，因为 Vite 会在运行时自动报告它们：

- `env: ['VITE_*']` 或 `env: ['NODE_ENV']`
- 对 `node_modules/.vite-temp` 之类的临时路径的输入或输出排除

`dist` 等构建输出会由自动文件写入跟踪捕获，并在命中缓存时恢复。

你只需要使用 `vp build` 来定义任务：

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  run: {
    tasks: {
      frontendBuild: 'vp build',
    },
  },
});
```

使用 `vpr frontendBuild` 或 `vp run frontendBuild` 运行此任务。

手动配置会覆盖已报告的元数据。当项目存在 Vite 无法报告的行为时，请添加 `cache.input`、`cache.output`、`cache.env` 或 `cache.untrackedEnv`。

Vite+ 支持对 `vp build`、`vp pack` 和 `vp test` 进行协作式跟踪。`vp pack` 会报告与其[环境变量前缀](/config/pack#environment-variables)匹配的变量，默认前缀为 `VITE_PACK_*` 和 `TSDOWN_*`。`vp test` 会报告 Vitest 在磁盘上的缓存路径（`node_modules/.vitest-cache` 和 Vite 缓存目录下的结果缓存），使它们既不会导致任务缓存失效，也不会被恢复到任务中。未来会有更多第一方工具支持这一功能。第三方工具可通过 [`@voidzero-dev/vite-task-client`](https://npmx.dev/package/@voidzero-dev/vite-task-client) 报告缓存元数据。

## 何时添加手动配置

当项目存在命令或工具无法获知的行为时，请添加配置。这些选项应放在任务的 [`cache`](/config/run#cache) 对象中。

| 情况                                                              | 示例                                                                                         |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 将输出目录从输入中排除                           | `input: [{ auto: true }, '!dist/**']`                                                           |
| 将临时生成的文件从输入和输出跟踪中排除 | `input: [{ auto: true }, '!.tmp/config.mjs']`<br>`output: [{ auto: true }, '!.tmp/config.mjs']` |
| 避免对某个任务进行自动文件跟踪                          | `input: ['src/**']`<br>`output: ['dist/**']`                                                    |
| 恢复任务可能跳过的生成文件 | `output: [{ auto: true }, 'src/paraglide/**']` |
| 跟踪并传递环境变量                                         | `env: ['NODE_ENV']`                                                                             |
| 传递环境变量但不对其进行指纹识别                         | `untrackedEnv: ['GITHUB_ACTIONS']`                                                              |
