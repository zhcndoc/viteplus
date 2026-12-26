# 任务缓存

Vite 任务可以自动跟踪依赖关系，并缓存通过 `vp run` 执行的任务。

## 概述

当一个任务成功运行（退出代码 0）时，其终端输出（stdout/stderr）和所有写入的文件（输出文件）都会被保存。在下一次运行时，Vite Task 会检查是否有任何变化：

1. **参数：** 传递给任务的[附加参数](/guide/run#additional-arguments)是否发生了变化？
2. **环境变量：** 任何[指纹化的环境变量](/config/run#cache-env)是否发生了变化？
3. **输入：** 命令读取的任何输入文件是否发生了变化？

当所有检查都匹配时，Vite Task 会重放缓存的终端输出，恢复已保存的输出文件，并跳过该命令。

当发生缓存未命中时，Vite Task 会准确告诉你原因：

```
$ vp lint ○ cache miss: 'src/utils.ts' modified, executing
$ vp build ○ cache miss: env 'VITE_GREETING' changed, executing
$ vp test ○ cache miss: args changed, executing
```

## 何时启用缓存？

由 `vp run` 运行的命令可以是 `vite.config.ts` 中定义的**任务**，也可以是 `package.json` 中定义的**脚本**。任务名称和脚本名称不能重叠。默认情况下，**任务会被缓存，而脚本不会**。

任务缓存共有三种控制方式，按优先级顺序如下：

### 1. 每个任务的 `cache: false`

任务可以设置 [`cache: false`](/config/run#cache) 选项以选择退出缓存。这不能被任何其他缓存控制标志覆盖。

### 2. CLI 标志

`--no-cache` 会为该次运行中的每个任务和脚本禁用缓存。`--cache` 会为任务和脚本都启用缓存，这等同于在该次调用中设置 [`run.cache: true`](/config/run#run-cache)。

### 3. 工作区配置

根目录 `vite.config.ts` 中的 [`run.cache`](/config/run#run-cache) 选项控制每个类别的默认行为：

| 设置 | 默认值 | 效果 |
| --------------- | ------- | --------------------------------------- |
| `cache.tasks` | `true` | 缓存 `vite.config.ts` 中定义的任务 |
| `cache.scripts` | `false` | 缓存 `package.json` 脚本 |

## 自动数据追踪

Vite Task 使用[自动数据追踪](/guide/automatic-data-tracking)来了解每个任务进行缓存时所需的内容，因此你无需手动配置。自动数据追踪分为两个层级：

- **文件系统追踪：** Vite Task 会记录每个启用缓存的任务的文件读取、缺失文件探测、目录列表以及写入的输出文件。
- **协作式跟踪：** 支持报告缓存信息的工具可提供文件系统跟踪无法推断的元数据。例如，`vp build`、`vp pack` 和 `vp test` 都支持协作式跟踪。

当任务需要手动追踪规则时，请使用 [`cache.input`](/config/run#cache-input) 或 [`cache.output`](/config/run#cache-output)。`input` 控制哪些变化会使缓存失效，`output` 控制 Vite Task 在命中缓存时恢复哪些文件。

```ts [vite.config.ts]
tasks: {
  build: {
    command: 'node build.mjs',
    cache: {
      input: [{ auto: true }, '!dist/**'],
      output: ['dist/**'],
    },
  },
}
```

<a id="environment-variables"></a>

## 环境变量

启用缓存后，任务和 `package.json` 脚本会在干净的环境中运行。只有少量常用变量（例如 `PATH`、`HOME` 和 `CI`）会被透传。其他环境变量对任务不可见，也不会计入缓存指纹。关闭缓存的任务和脚本（例如使用 `--no-cache` 时）会获得完整环境。

要将环境变量添加到缓存键中，请将其添加到 [`cache.env`](/config/run#cache-env)。更改其值会触发缓存失效：

```ts [vite.config.ts]
tasks: {
  build: {
    command: 'webpack --mode production',
    cache: {
      env: ['NODE_ENV'],
    },
  },
}
```

要在**不**影响缓存行为的情况下将变量传递给任务，请使用 [`cache.untrackedEnv`](/config/run#cache-untrackedenv)。这适用于 `CI` 或 `GITHUB_ACTIONS` 等变量：它们应在任务中可用，但不应影响缓存行为。

`package.json` 脚本不能设置 `cache.env` 或 `cache.untrackedEnv`。使用[协作式跟踪](/guide/automatic-data-tracking#cooperative-tracking)的工具（例如 `vp build` 和 `vp pack`）仍会跟踪它们报告的变量，因此启用缓存的 `vp build` 或 `vp pack` 脚本无须单独定义任务。如果缓存脚本中的命令必须直接继承其他变量，请将命令从 `package.json` 移到显式设置了 `command` 的[任务](/config/run#run-tasks)中。任务名和脚本名不能重复。

有关通配符模式和自动传递变量的完整列表，请参阅[运行配置](/config/run#cache-env)。

## 缓存共享

Vite 任务的缓存是基于内容的。如果两个任务使用相同的输入运行相同的命令，它们会共享同一个缓存条目。这在多个任务包含共同步骤时自然发生，无论是作为独立任务还是作为[复合命令](/guide/run#复合命令)的一部分：

```json [package.json]
{
  "scripts": {
    "check": "vp lint && vp build",
    "release": "vp lint && vp run deploy"
  }
}
```

```ts [vite.config.ts]
tasks: {
  deploy: {
    command: 'deploy-script',
    cache: false,
  },
}
```

启用缓存后（例如通过 `--cache` 或 [`run.cache.scripts: true`](/config/run#run-cache)），如果先运行 `check`，`release` 中的 `vp lint` 步骤就能立即命中缓存，因为两者会对相同的文件运行同一条命令。`deploy` 任务设置了 `cache: false`，因此每次都会运行。

## 跨 CI 运行缓存 {#caching-across-ci-runs}

Vite+ 提供两种实验性方案，可在多次 CI 运行之间复用 `vp run` 任务结果：

| | [GitHub Actions 缓存](/guide/github-actions-cache) | [远程缓存](/guide/remote-caching) |
| -------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **传输方式** | 每个作业保存和恢复一次整个 `node_modules/.vite/task-cache` 文件夹 | 按需获取和上传单个任务条目 |
| **基础设施** | GitHub Actions 内置（`actions/cache`） | 自托管 Cloudflare Worker（Workers + D1 + R2）或自定义 HTTP 服务器 |
| **CI 提供程序** | 仅限 GitHub Actions | 任意 CI 提供程序（GitHub Actions 支持零配置 OIDC，其他平台使用自定义请求头） |
| **增长和范围** | 目录随时间增长，受 GitHub 每个仓库 10 GB 的限制和分支规则约束 | 按条目保留，每个键可保留多条历史记录，支持跨 PR 和分支共享 |

如果 GitHub Actions 工作流不想依赖外部服务，可使用 [GitHub Actions 缓存](/guide/github-actions-cache)。[远程缓存](/guide/remote-caching)适合较大的缓存、只运行部分任务的作业或其他 CI 提供程序。目前还不支持与开发者机器共享远程缓存条目（开发中）。

## 清除缓存

当需要清除缓存的任务结果时，请使用 `vp cache clean`：

```bash
vp cache clean
```

任务缓存存储在项目根目录的 `node_modules/.vite/task-cache` 中。`vp cache clean` 会删除该缓存目录。
