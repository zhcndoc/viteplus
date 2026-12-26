# 运行配置

你可以在 `vite.config.ts` 中的 `run` 字段下配置 Vite Task。查看 [`vp run`](/guide/run) 以了解有关运行脚本和任务（使用 Vite+）的更多信息。

`vp run` 读取你导出的 `run` 设置，包括异步配置函数返回的设置。Vite 插件钩子无法添加或更改任务。如果之前通过插件定义任务，请将它们移到 `run.tasks`。

<!-- prettier-ignore -->
```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  run: {
    enablePrePostScripts: true,
    cache: {/* ... */},
    tasks: {/* ... */},
  },
});
```

## `run.enablePrePostScripts`

- **类型:** `boolean`
- **默认值:** `true`

当执行脚本 `X` 时，是否自动运行 `preX`/`postX` package.json 脚本作为生命周期钩子。

启用时（默认），运行类似 `test` 的脚本会在执行前自动运行 `pretest`，执行后自动运行 `posttest`（如果它们存在于 `package.json` 中）。

```ts [vite.config.ts]
export default defineConfig({
  run: {
    enablePrePostScripts: false, // 禁用前/后生命周期钩子
  },
});
```

::: warning
此选项只能在 workspace 根目录的 `vite.config.ts` 中设置。在包的配置中设置会导致错误。
:::

## `run.bail`

- **类型:** `boolean`
- **默认值:** `true`

任务失败时是否停止运行。开启后（默认），一旦某个任务失败，`vp run` 就会终止仍在运行的任务，并且不再启动新任务。

将其设为 `false` 可继续运行其他任务，效果与 [`vp run --no-bail`](/guide/run#failures) 相同。依赖失败任务的任务仍不会运行，整次运行也仍会以非零状态退出。

```ts [vite.config.ts]
export default defineConfig({
  run: {
    bail: false, // Keep running other tasks after a task fails
  },
});
```

`--bail`、`--no-bail` 和环境变量 `VP_RUN_BAIL` 可以覆盖此选项。

::: warning
此选项只能在 workspace 根目录的 `vite.config.ts` 中设置。在包的配置中设置会导致错误。
:::

## `run.cache`

- **类型：** `boolean | { scripts?: boolean, tasks?: boolean, remote?: { url?: string, headers?: Record<string, string | undefined> } }`
- **默认值:** `{ scripts: false, tasks: true }`

控制是否在后续运行中缓存并重放任务结果。

```ts [vite.config.ts]
export default defineConfig({
  run: {
    cache: {
      scripts: true, // Cache package.json scripts (default: false)
      tasks: true, // Cache task definitions (default: true)
      remote: {
        url: 'https://cache.example.com/projects/my-app',
      },
    },
  },
});
```

`cache: true` 同时启用任务和脚本缓存，`cache: false` 则禁用两者。

启用缓存的 `package.json` 脚本使用默认缓存设置。脚本不能设置 `cache.env` 或 `cache.untrackedEnv`，因此命令只继承[默认不跟踪的环境变量](#cache-untrackedenv)。采用[协作式跟踪](/guide/automatic-data-tracking#cooperative-tracking)的工具仍会跟踪它们报告的变量。例如，启用缓存的 `vp build` 脚本会跟踪 `VITE_*` 和 `NODE_ENV`，启用缓存的 `vp pack` 脚本会跟踪其[环境变量前缀](/config/pack#environment-variables)，因此两者都可保留在 `package.json` 中。如果命令必须直接继承其他变量，请将它从 `package.json` 移到显式设置了 `command` 的[任务](#run-tasks)中。

::: warning
不要缓存 `package.json` 中有副作用的脚本，例如 `publish` 或 `deploy`。命中缓存时，Vite Task 会跳过命令并重放其终端输出。请通过 `vp run --no-cache <script>` 运行这些脚本，或将其定义为设置了 [`cache: false`](#cache) 的任务。
:::

::: warning
此选项只能在 workspace 根目录的 `vite.config.ts` 中设置。在包的配置中设置会导致错误。
:::

### `run.cache.remote`

- **类型：** `{ url?: string, headers?: Record<string, string | undefined> }`

::: warning 实验性功能
远程缓存是实验性功能，目前用于在多次 CI 运行之间共享任务输出（暂不支持与开发者的机器共享）。配置选项、运行时行为和 HTTP API 都可能变化。
:::

配置[远程缓存](/guide/remote-caching)，使 `vp run` 能在多次 CI 运行之间共享缓存的任务输出。

通过 `run.cache.remote.url` 或 `VP_REMOTE_CACHE_URL` 配置远程端点后，`vp run` 默认使用 `read` 模式（下载命中的缓存，不上传）。在可信 CI 中可通过 `VP_REMOTE_CACHE=read-write` 或 `--remote-cache read-write` 启用上传，或使用 `off` 关闭远程缓存。远程缓存错误不会中止运行，可通过 `vp run --last-details` 查看详情。

```ts [vite.config.ts]
export default defineConfig({
  run: {
    cache: {
      remote: {
        url: 'https://cache.example.com/projects/my-app',
        headers: {
          'CF-Access-Client-Id': process.env.CF_ACCESS_CLIENT_ID,
          'CF-Access-Client-Secret': process.env.CF_ACCESS_CLIENT_SECRET,
        },
      },
    },
  },
});
```

### `run.cache.remote.url`

- **类型:** `string`

远程缓存的 HTTP 或 HTTPS 命名空间端点（例如 `https://cache.example.com/projects/my-app`）。

如果已在环境中设置 `VP_REMOTE_CACHE_URL`，则此项可选。两者都设置时，`VP_REMOTE_CACHE_URL` 会覆盖 `run.cache.remote.url`。

### `run.cache.remote.headers`

- **类型：** `Record<string, string | undefined>`

所有远程缓存请求（读和写）都会发送的额外 HTTP 请求头。值为 `undefined` 的条目会被省略，空字符串（`''`）则会保留。

切勿将密钥硬编码到 `vite.config.ts` 中。对于凭据，可以直接传入 `VP_REMOTE_CACHE_HEADER_<NAME>` 环境变量，也可以在 `process.env` 中读取 `vite.config.ts`（未设置的变量求值为 `undefined`，会自动省略）：

```ts [vite.config.ts]
headers: {
  'CF-Access-Client-Id': process.env.CF_ACCESS_CLIENT_ID,
  'CF-Access-Client-Secret': process.env.CF_ACCESS_CLIENT_SECRET,
  Authorization: process.env.REMOTE_CACHE_TOKEN
    ? `Bearer ${process.env.REMOTE_CACHE_TOKEN}`
    : undefined,
}
```

也可以通过 `VP_REMOTE_CACHE_HEADER_<NAME>` 环境变量设置或覆盖请求头，下划线会映射为连字符（例如 `VP_REMOTE_CACHE_HEADER_CF_ACCESS_CLIENT_ID` 会发送 `CF-Access-Client-Id`）。环境变量指定的请求头会覆盖 `run.cache.remote.headers` 中对应的条目。

设置 `Authorization` 请求头会禁用自动 GitHub Actions OIDC 身份验证。由于 HTTP 传输或消息分帧请求头（例如 `Host`、`Content-Type`、`Content-Length` 或 `Transfer-Encoding`）由 HTTP 客户端管理，设置它们会导致配置错误。

## `run.tasks`

- **类型:** `Record<string, Task | string | string[]>`

定义可以通过 `vp run <task>` 运行的任务。

作为简写，任务值可以直接是命令字符串或命令字符串数组：

```ts [vite.config.ts]
tasks: {
  build: 'vp build',
  check: ['vp lint', 'vp build'],
}
```

这等价于仅在任务配置中设置 `command`：

```ts [vite.config.ts]
tasks: {
  build: { command: 'vp build' },
  check: { command: ['vp lint', 'vp build'] },
}
```

当任务需要 `cache`、`dependsOn` 或 `cwd` 等其他字段时，请使用对象形式。

### `command`

- **类型:** `string | string[]`

定义要为该任务运行的命令。

::: info
Vite Task 会自行解析简单命令和 `&&` 链，而不会将它们交给 shell，因此它们在各个平台上的行为一致。管道符或重定向等其他 shell 语法在不同平台上的行为可能不同。
:::

```ts [vite.config.ts]
tasks: {
  build: {
    command: 'vp build',
  },
}
```

数组会按顺序将每一项作为单独的命令运行，等同于用 `&&` 连接。它**不是**将一个命令拆分为 argv 参数的方式——`['vp', 'build']` 会尝试先运行一个名为 `vp` 的命令且不带参数，然后再运行一个名为 `build` 的命令，而不是 `vp build`。

```ts [vite.config.ts]
tasks: {
  check: {
    // 两个命令，按顺序运行
    command: ['vp lint', 'vp build'],
  },
  bad: {
    // 错误：这不是 `vp build`；而是先执行 `vp`，再执行 `build`
    command: ['vp', 'build'],
  },
}
```

在 `vite.config.ts` 中定义的每个任务都必须包含自己的 `command`。你不能在 `vite.config.ts` 和 `package.json` 中定义同名任务。

数组项以及不含其他 shell 语法的 `&&` 链会自动拆分为可独立缓存的子任务。参见[复合命令](/guide/run#compound-commands)。

### `dependsOn`

- **类型:** `Array<string | { task: string, from: DependsOnFrom }>`
- **默认值:** `[]`

`from` 接受依赖类型 `"dependencies"`、`"devDependencies"`、`"peerDependencies"`，或者这些值的数组，例如 `["dependencies", "devDependencies"]`。

这些依赖项必须在此任务开始前成功完成。

```ts [vite.config.ts]
tasks: {
  deploy: {
    command: 'deploy-script --prod',
    dependsOn: ['build', 'test'],
  },
}
```

依赖项可以使用 `package#task` 格式引用其他包中的任务：

```ts [vite.config.ts]
dependsOn: ['@my/core#build', '@my/utils#lint'];
```

使用对象形式 `{ task: string, from: DependsOnFrom }` 引用所有依赖中的任务：

```ts [vite.config.ts]
tasks: {
  test: {
    command: 'vp test',
    dependsOn: [{ task: 'build', from: ['dependencies', 'devDependencies'] }],
  },
}
```

对于上面的示例，Vite Task 会读取声明包的直接 `dependencies` 和 `devDependencies`，并在每个定义了 `build` 任务的依赖中运行该任务。没有 `build` 的包会被跳过。

有关显式依赖和拓扑依赖如何交互的详细信息，请参见[任务依赖](/guide/run#task-dependencies)。

### `cache`

- **类型：** `boolean | { env?: string[], untrackedEnv?: string[], input?: Array<...>, output?: Array<...>, remote?: boolean }`
- **默认值:** `true`

是否缓存此任务以及如何缓存。省略 `cache`、将其设为 `true` 或 `{}` 时，都会使用默认设置启用缓存。

使用对象配置任务的缓存方式，可设置 [`cache.env`](#cache-env)、[`cache.untrackedEnv`](#cache-untrackedenv)、[`cache.input`](#cache-input)、[`cache.output`](#cache-output) 和 [`cache.remote`](#cache-remote)：

```ts [vite.config.ts]
tasks: {
  build: {
    command: 'node build.mjs',
    cache: {
      env: ['NODE_ENV'],
      input: [{ auto: true }, '!dist/**'],
    },
  },
}
```

对于不应缓存的任务（例如开发服务器），请将 `cache` 设为 `false`：

```ts [vite.config.ts]
tasks: {
  dev: {
    command: 'vp dev',
    cache: false,
  },
}
```

### `cache.env`

- **类型:** `string[]`
- **默认值:** `[]`

包含在缓存指纹中的环境变量。当任何列出的变量值发生变化时，缓存将失效。

```ts [vite.config.ts]
tasks: {
  build: {
    command: 'node build.mjs',
    cache: {
      env: ['NODE_ENV'],
    },
  },
}
```

支持通配符模式和 `!` 排除模式：`VITE_*` 匹配所有以 `VITE_` 开头的变量，`!VITE_SECRET` 会将 `VITE_SECRET` 变量从匹配中排除。

对于 `vp build`，Vite 通过[自动跟踪](/guide/automatic-data-tracking#cooperative-tracking)报告 Vite 环境变量。对于标准 Vite 构建，除非项目有 Vite 无法报告的额外构建行为，否则请勿在此处添加 `VITE_*` 或 `NODE_ENV`。`vp pack` 也会以相同方式报告与其[环境变量前缀](/config/pack#environment-variables)匹配的变量。

```bash
$ NODE_ENV=development vp run build    # 首次运行
$ NODE_ENV=production vp run build     # 缓存未命中：`NODE_ENV` 已更改
```

### `cache.untrackedEnv`

- **类型:** `string[]`
- **默认值:** 见下文

传递给任务进程但**不**包含在缓存指纹中的环境变量。更改这些值不会使缓存失效。

```ts [vite.config.ts]
tasks: {
  build: {
    command: 'node build.mjs',
    cache: {
      untrackedEnv: ['CI', 'GITHUB_ACTIONS'],
    },
  },
}
```

`untrackedEnv` 接受与 [`env`](#cache-env) 相同的通配符和 `!` 排除模式。

如果某个变量的值会改变任务结果，就不要把它放入 `untrackedEnv`。如果某个缓存报告工具已通过[自动跟踪](/guide/automatic-data-tracking#cooperative-tracking)覆盖了该变量，请不要将其放入 `env` 和 `untrackedEnv` 中。

默认情况下，常用的系统、工具和 `VP_*` 环境变量会直接透传，不作跟踪。完整列表请参见 [`DEFAULT_UNTRACKED_ENV`](https://github.com/voidzero-dev/vite-task/blob/e551e4071492ff8558eed5aa3e86c9b61c64a0dc/crates/vt_graph/src/config/mod.rs#L477) 和 [`vp_untracked_env_vars`](https://github.com/voidzero-dev/vite-plus/blob/main/packages/cli/binding/src/cli/mod.rs#L270)。

默认列表不含平台、容器或凭据变量，例如 `GITHUB_*`、`VERCEL_*`、`NEXT_*`、`DOCKER_*` 或 `*_TOKEN`。对于任务读取的每个变量，如果其值影响任务结果，请将它加入 `env`，否则加入 `untrackedEnv`。

`FORCE_COLOR`、`NO_COLOR`、`COLORTERM`、`TERM` 和 `TERM_PROGRAM` 等颜色变量需要在 `env` 或 `untrackedEnv` 中显式声明。如果未列出 `FORCE_COLOR`，Vite Task 会设置 `FORCE_COLOR=1`，以便缓存日志保持彩色。当终端无法渲染颜色时，显示时会移除颜色。

### `cache.input`

- **类型:** `Array<string | { auto: boolean } | { pattern: string, base: "workspace" | "package" }>`
- **默认值:** `[{ auto: true }]`（自动推断）

Vite Task 会自动检测命令使用了哪些文件。有关详细信息以及何时添加手动配置，请参见[自动数据跟踪](/guide/automatic-data-tracking)。

**从自动跟踪中排除文件**：

```ts [vite.config.ts]
tasks: {
  build: {
    command: 'vp build',
    cache: {
      // 使用 `{ auto: true }` 进行自动指纹识别（默认）。
      // Keep the build task's `dist` folder from affecting this task.
      input: [{ auto: true }, '!dist/**'],
    },
  },
}
```

**仅指定显式文件而不进行自动跟踪**：

```ts [vite.config.ts]
tasks: {
  build: {
    command: 'vp build',
    cache: {
      input: ['src/**/*.ts', 'vite.config.ts'],
    },
  },
}
```

**使用对象形式将模式解析为相对于工作区根目录**：

```ts [vite.config.ts]
tasks: {
  build: {
    command: 'vp build',
    cache: {
      input: [
        { auto: true },
        { pattern: 'shared-config/**', base: 'workspace' },
      ],
    },
  },
}
```

`base` 字段是必需的，并控制 glob 模式的解析方式：

- `"package"`：相对于包目录
- `"workspace"`：相对于工作区根目录

**完全禁用文件跟踪，仅根据命令/环境变化缓存**：

```ts [vite.config.ts]
tasks: {
  greet: {
    command: 'node greet.mjs',
    cache: {
      input: [],
    },
  },
}
```

::: tip
字符串通配符模式默认相对于包目录解析。使用对象形式并设置 `base: "workspace"` 可将解析基准设为工作区根目录。
:::

### `cache.output`

- **类型:** `Array<string | { auto: boolean } | { pattern: string, base: "workspace" | "package" }>`
- **默认值:** 自动写入跟踪

Vite Task 会自动归档成功任务运行生成的文件，并在缓存命中时恢复这些文件。

如果省略 `output`，Vite Task 会通过自动跟踪写入操作来选择这些文件。`dist/**` 等输出 glob 模式会捕获任务结束时存在的所有匹配文件。对于[跳过未更改文件的生成器](/guide/automatic-data-tracking#generators-that-skip-unchanged-files)，请使用 glob 模式。

```ts [vite.config.ts]
tasks: {
  build: {
    command: 'node build.mjs',
    cache: {
      output: ['dist/**', '!dist/cache/**'],
    },
  },
}
```

使用 `{ auto: true }` 可以在添加显式输出 glob 的同时保留自动写入跟踪。

这在任务会写入不应从缓存恢复的文件时很有用，例如调试日志：

```ts [vite.config.ts]
tasks: {
  build: {
    command: 'node build.mjs',
    cache: {
      output: [{ auto: true }, '!build.log'],
    },
  },
}
```

如果任务写入到了其自身包之外，请使用带有 `base: "workspace"` 的对象形式：

```ts [vite.config.ts]
tasks: {
  build: {
    command: 'node build.mjs',
    cache: {
      output: [
        'dist/**',
        { pattern: 'shared-artifacts/**', base: 'workspace' },
      ],
    },
  },
}
```

将 `output: []` 设为空数组，可为缓存任务禁用输出恢复：

```ts [vite.config.ts]
tasks: {
  report: {
    command: 'node scripts/report.mjs',
    cache: {
      output: [],
    },
  },
}
```

与 `cache: false` 不同，`output: []` 仍然允许 Vite Task 对任务进行指纹识别。在缓存命中时，Vite Task 会跳过命令并回放其终端输出。当任务的输出文件已经存在且不需要恢复时，可在本地缓存场景中使用此配置。

### `cache.remote`

- **类型:** `boolean`
- **默认值:** `true`

配置了远程缓存时，此任务是否使用实验性的[远程缓存](/guide/remote-caching)。

设置 `remote: false` 可让任务只在本地缓存，不读取或写入远程缓存：

```ts [vite.config.ts]
tasks: {
  'local-setup': {
    command: 'node scripts/local-setup.mjs',
    cache: {
      remote: false,
    },
  },
}
```

### `cwd`

- **类型:** `string`
- **默认值:** 包根目录

任务的工作目录，相对于包根目录。

```ts [vite.config.ts]
tasks: {
  'test-e2e': {
    command: 'vp test',
    cwd: 'tests/e2e',
  },
}
```
