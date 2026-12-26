# RFC：Rolldown 每夜构建

- 工作流：[`rolldown-nightly.yml`](../.github/workflows/rolldown-nightly.yml)

## 摘要

每晚使用 Rolldown 和 Vite 的 `main` 分支构建 Vite+，对构建结果运行生态系统测试，并将其发布为可安装的预览版：`vite-plus@pr-<n>`。仓库外部的测试套件可以安装该预览版，在正式发布前报告 Rolldown 或 Vite 的回归问题。

使用来自 `nightly/rolldown` 分支的一个草稿拉取请求承载该构建。这个拉取请求不会合并。每次运行都会替换它唯一的提交。

## 问题

Vite+ 通过[每日升级](../.github/workflows/upgrade-deps.yml)引入 Rolldown 发行版，需要等到 Vite 和 tsdown 都接受该发行版。Rolldown 1.3.0 花了 26 天才进入 `main`，1.4.0 则用了 6 天。只在 Vite+ 中出现的回归问题，要等到 Rolldown 发布后才会暴露，用户还要再等一个版本才能获得修复。

直接使用 Rolldown 的项目现在就可以测试尚未发布的代码：Rolldown 会在 [pkg.pr.new](https://pkg.pr.new) 上发布 `main` 的构建。Vite+ 用户无法通过覆盖依赖来做到这一点，因为 Vite+ 不会加载 `rolldown` npm 包：

- `packages/core` 打包了 Rolldown 的 JavaScript 代码。
- `packages/cli/binding` 将 Rolldown 的 Rust crate 编译进 Vite+ 的原生绑定。

Vite 也一样：`packages/core` 直接从源码打包 Vite。

在 Vite+ 中测试某个 Rolldown 或 Vite 提交需要从源码完整构建。本 RFC 将构建移到一个定时工作流中，这样使用方只需安装一个包，无需在自己的 CI 中编译 Vite+。

## 工作原理

```mermaid
flowchart TD
  rd["Rolldown main<br>(newest pkg.pr.new build)"]
  vite["Vite main<br>+ changes from rolldown-canary"]
  other["oxc-node main<br>tsdown latest"]
  patches[".github/nightly-patches<br>(Vite+ changes for unreleased code)"]
  subgraph nightly["rolldown-nightly.yml, 22:17 UTC"]
    resolve["resolve<br>select each version, skip if unchanged"]
    build["build<br>patch, pin, sync, compile, unit tests<br>(read-only)"]
    publish["publish<br>check and apply the changes<br>(app token)"]
    report["report<br>open, update, or close one issue"]
  end
  pr["draft PR from nightly/rolldown<br>(one commit on top of main)"]
  preview["publish-preview.yml<br>build 8 platforms"]
  register["publish-preview-register.yml<br>publish to the registry bridge"]
  e2e["e2e-test.yml<br>ecosystem tests on Linux and Windows"]
  bridge["vite-plus@pr-&lt;n&gt;"]
  consumer["external test suite"]

  rd --> resolve
  vite --> resolve
  other --> resolve
  resolve --> build -->|"nightly.patch"| publish --> pr
  patches --> build
  patches --> publish
  build -.-> report
  publish -.-> report
  pr -->|"preview-build label"| preview --> register --> bridge --> consumer
  pr -->|"test: e2e label"| e2e
  preview -.->|"next run"| report
  e2e -.->|"next run"| report
```

### 1. 解析版本

`resolve` 作业选定本次构建要更新的各个版本，并将其写入同一个 JSON 对象。构建、与上一次每夜构建的比较以及报告都读取该对象。

**Rolldown。** 构建需要来自同一提交的 Rolldown 原生绑定。pkg.pr.new 会批量构建推送到 `main` 的提交，不会逐个构建：2026 年 12 月 19 日最新的 12 个提交中有 4 个有对应的构建。因此，该作业会向 pkg.pr.new 查询 `main` 的最新构建，并从响应头 `x-commit-key` 读取 SHA。

**Vite。** 每夜构建使用 `main` 的最新提交。不过，Vite 的 `main` 跟随 Rolldown 正式发行版。为适配尚未发布的 Rolldown，Vite 所需的变更暂存在 `rolldown-canary` 分支上，由 Vite 和 Rolldown 的维护者将其变基到 `main`。如果该分支更改了 `packages/vite` 中除测试之外的文件，每夜构建会将这些更改叠加到 Vite 提交上。变更范围从该分支与 `main` 的分叉处开始，因此只包含该分支的提交。

Rolldown 自身的 CI 会将整个分支变基到 Vite 的 `main`，并运行该分支中的 Vite 测试。每夜构建只取 `packages/vite` 的源文件，排除在两个分支上都频繁变动的测试、锁文件和其他包。因此，两者测试的代码有所不同：该分支上对测试、锁文件或其他包的更改只会进入 Rolldown 的 CI。运行摘要会显示该分支更改的文件数量，以及其中有多少用于构建。

从 2026 年 8 月到 12 月中旬的 137 个夜晚中，该分支有 88 个夜晚存在这类变更。12 月 14 日，这些变更涉及 18 个源文件。

构建将 Vite 链接到固定的 Rolldown 源码，因此 Vite 的 `package.json` 中声明的 Rolldown 版本范围不会生效。

**oxc-node 和 tsdown。** 每夜构建使用 oxc-node `main` 的最新提交以及 tsdown 的最新发行版。原因见[第 2 步](#2-patch-pin-and-build)。

如果没有任何变化，定时运行就会在此停止：`nightly/rolldown` 在 Vite+ `main` 的同一提交上使用相同的版本，且注册表桥接服务已提供完整的预览版。

手动运行指提供了至少一个输入参数的 `workflow_dispatch` 运行。可以指定各个版本，例如用于二分定位回归问题或测试修复：

| 输入参数 | 值 |
| ----------------- | ----------------------------------------------------------------------------------------------------------------- |
| `rolldown-commit` | 有 pkg.pr.new 构建的 Rolldown 提交 |
| `vite-commit` | Vite 提交 |
| `vite-canary` | `rolldown-canary` 分支的 `<base>..<head>` 提交范围，或 `none` |
| `from-nightly` | 较早一次每夜构建的提交。它的各个版本（包括 oxc-node 和 tsdown）会替换本表的默认值。 |

手动运行从第二个拉取请求 `nightly/rolldown-manual` 发布，不会改动[第 4 步](#4-report)中的 issue。这样，`nightly/rolldown` 就始终只向最新版本推进。

不提供输入参数的 `workflow_dispatch` 运行不算手动运行。它与定时运行执行相同的工作：推进 `nightly/rolldown`、替换使用方安装的预览版，并更新 issue。即使没有任何版本变化，也会构建。

<a id="2-patch-pin-and-build"></a>

### 2. 应用补丁、固定版本并构建

**补丁。** Rolldown 的 `main` 分支可能要求更改 Vite+，而这些更改可能无法与已发布的 Rolldown 一起构建，因此无法直接加入 `main` 上的源码。这类更改以补丁文件的形式放在 [`.github/nightly-patches`](../.github/nightly-patches/README.md) 中。`build` 作业会在固定版本前将各个补丁应用到 `main`。

添加补丁的拉取请求会使用该补丁运行 `resolve` 和 `build` 作业，方便审查者确认修复是否有效。将 `main` 升级到该发行版的拉取请求会把补丁应用到源码中，并删除补丁文件。

**固定版本。** `upgrade-deps.ts --rolldown-commit <sha> --vite-commit <sha> --oxc-node-commit <sha> --tsdown-version <version>` 通过选项接收各个版本，并更改必须同步更新的版本：

| 依赖 | 每夜构建版本 | 原因 |
| -------------------------------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Rolldown | 解析出的提交 | 测试对象 |
| Vite | 叠加了 `rolldown-canary` 变更的 `main` | 测试对象 |
| tsdown、`@tsdown/*` | 最新发行版 | 内置 `rolldown-plugin-dts`，后者依赖 Rolldown 的 API |
| oxc-node | `main` | 编译时使用 Rolldown 选定的 Oxc 版本，其发行版可能比 Rolldown 落后数周 |
| Oxc crate 和 `@oxc-project/*` | Rolldown 的版本 | `sync-remote` 已复制这些版本 |
| TypeScript | Vite 根目录 `package.json` 中的范围 | `sync-remote` 已复制该范围 |
| Rolldown 或 Vite 也声明的其他 catalog 条目，例如 `fresh-import` | Rolldown 或 Vite 使用的范围 | `sync-remote` 已复制这些范围 |
| Vitest、Oxlint、Oxfmt 及其他所有依赖 | `main` 固定的版本 | 确保能将失败归因于上述版本 |

脚本随后运行常规升级步骤：安装、`tool sync-remote`、去重和同步内置依赖。这些步骤会重新解析锁文件，因此传递依赖也可能变动。每夜构建的拉取请求会列出上述各版本和所有变动的 catalog 范围。如果在此步骤之后运行失败，`rolldown-nightly` 构件中的 `pr-body.md` 也会包含同一份列表。`build-upstream` 使用 `ci` 配置编译 Linux x64 目标，作业随后运行单元测试。

不会使用 AI 步骤修复失败的构建。每夜构建的目的是检验 Vite+ 的 `main` 能否与下一版 Rolldown 和 Vite 一起构建，任何修复都会掩盖结果。修复来自两个地方：Vite 的 `rolldown-canary` 分支和 Vite+ 的补丁目录，其中每个补丁都要经过审查。

现有流水线有四个部分假定使用已发布的版本。本 RFC 对其做出以下更改：

- **Cargo 依赖。** 仓库中内置的 Rolldown crate 从根 `Cargo.toml` 继承依赖。`sync-remote` 过去只复制 Oxc 版本，因此新增的 Rolldown crate 或注册表依赖会导致 `cargo` 失败，直到有人手动添加。现在它会添加 Rolldown crate 继承的每个依赖，并将低于 Rolldown 要求的版本要求调高。根清单中的特性和所有含运算符的版本要求都会保留，例如 `walkdir = "=2.5.0"`。每日升级也使用相同的代码。
- **构建所用的原生绑定。** Vite+ 的 JavaScript 构建会运行 Rolldown。`download-rolldown-binaries` 过去会按 Rolldown 源码中的版本从 npm 获取绑定，而未发布的提交仍使用上一次发布的版本号。现在，该操作从 `.upstream-versions.json` 读取 `"preview": true`，并从 pkg.pr.new 下载固定提交对应的绑定。只有每夜构建会设置该字段。
- **升级脚本。** `upgrade-deps.ts` 过去会一次为所有依赖选择新版本。现在可以仅将表中列出的部分依赖更新到指定版本。
- **Vite 源码。** 预览版构建会为每个平台各检出一次 Vite，因此每次检出都需要应用相同的更改。`.upstream-versions.json` 中的固定版本信息记录 `rolldown-canary` 的提交范围，`merge-vite-canary.ts` 在每次检出后应用该范围。未记录该范围时，Vite 保持原样。

### 3. 通过拉取请求发布

注册表桥接服务只接受来自 `main` 上 `publish-preview-register.yml` 的包。该工作流要求存在一个带 `preview-build` 标签且处于打开状态的拉取请求。每夜构建沿用这一路径，不新增发布方：

1. 在 `main` 的基础上应用来自 `main` 的补丁和 `build` 作业的更改，更新 `nightly/rolldown` 拉取请求。
2. 移除 `preview-build` 标签再重新添加。`publish-preview.yml` 由 `labeled` 事件启动，而 GitHub 不会为已存在的标签发送该事件。
3. `publish-preview.yml` 为所有平台构建，由 `publish-preview-register.yml` 负责发布。两个工作流在第一次试运行中总计用时 33 分钟，第二次用时 20 分钟。

桥接服务分两个阶段接收预览版的包，并在第二阶段结束后移动该拉取请求的 `pr-<n>` 标签。因此，这个标签指向最近一次完整的每夜构建。

分支名称固定，分支头是最近一次成功构建并通过单元测试的提交。如果某晚构建失败，分支会保持原样。

**生态系统测试。** 工作流为每夜构建的拉取请求添加 `test: e2e` 标签。随后 [`e2e-test.yml`](../.github/workflows/e2e-test.yml) 在 Linux 和 Windows 上构建每个每夜版本，并运行生态系统项目。预览版不会等待这些测试。下一次运行会报告测试结果。

`ci.yml` 和 `vp-binary-size.yml` 按确切名称跳过两个每夜构建分支。每夜构建已执行构建和单元测试，而完整矩阵会与其他拉取请求争用运行器。对于固定到未发布提交的其他所有分支（包括 `main`），`ci.yml` 都会失败，`release.yml` 也会阻止发布含有此类固定版本的发行版。因此，每夜构建的提交不会在无人察觉的情况下留在 `main` 上或发布到 npm。

<a id="4-report"></a>

### 4. 报告

`report` 作业最多保留一个带 `rolldown-nightly` 标签的开放 issue：

| 结果 | 操作 |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| 有作业失败 | 创建 issue 或添加评论，列出失败的步骤以及自上次每夜构建以来变动的各个版本 |
| 定时运行未找到上次每夜构建的完整预览版 | 创建 issue 或添加评论，本次运行会再次请求生成预览版 |
| 上次每夜构建的生态系统测试或预览版构建失败 | 创建 issue 或添加评论，附上每个失败作业的链接以及该次每夜构建的各个版本 |
| 没有作业失败，上次每夜构建有完整预览版且生态系统测试通过 | 添加评论并关闭 issue |
| 没有作业失败，但上次每夜构建的两项结果中有一项尚不明确 | 让 issue 保持原状 |

每夜构建的预览版构建和生态系统测试会在工作流运行结束后才完成，因此由下一次运行报告结果。第三行涵盖生态系统项目失败和预览版在某个平台（如 Windows）上构建失败的情况。作业超时视为失败。该行不考虑拉取请求的其他检查，例如安全分析，因为它们可能因与每夜构建更改无关的原因而失败。

`publish` 作业成功只说明该次运行已请求生成预览版，因此不会关闭 issue。只有当注册表中已有上次每夜构建的标签，且该版本最近一次生态系统测试通过时，作业才会关闭 issue，即使本次运行因输入没有变化而跳过了构建也是如此。在其他未发生失败的情况下，issue 保持不变：注册表桥接服务无响应、测试仍在运行，或者该提交未运行过测试。如果同一提交的后续运行尚在进行中，之前的运行失败仍视为问题。若此前还没有每夜构建，则成功发布一次构建就会关闭 issue。

每夜构建失败有两种可能：某个输入出现了回归问题，或 Vite+ 需要适配其中一项变更。对于后者，如果修复也能与当前发行版配合使用，就将它合入 `main` 上的源码。其他修复则放入补丁目录。

`report` 作业将每个新 issue 分配给 [hyfdev](https://github.com/hyfdev)，由其进行分类，并报告或修复来自 Rolldown 的每个回归问题。

## 使用方约定

使用方主动拉取每夜构建。本仓库无需知道哪些测试套件在使用它。

1. 查找每夜构建的拉取请求编号。只要拉取请求保持打开，该编号就不会改变：

   ```bash
   pr=$(gh api 'repos/voidzero-dev/vite-plus/pulls?state=open&head=voidzero-dev:nightly/rolldown' --jq '.[0].number')
   ```

2. 读取 `pr-<n>` 标签对应的版本。该标签始终指向完整构建：桥接服务收到某次每夜构建的全部包后才会移动标签，如果某晚失败，标签仍指向最近一次有完整预览版的每夜构建。

   ```bash
   version=$(npm view "vite-plus@pr-$pr" version --registry https://registry-bridge.viteplus.dev)
   ```

3. 安装该构建。项目需要将 `vite-plus` 以及指向 `@voidzero-dev/vite-plus-core` 的 `vite` 别名同时设为这一精确版本。若仅安装 `vite-plus`，`vp test` 和每次导入 `vite` 都会使用已发布的 Vite 和 Rolldown，测试套件就无法测试每夜构建。

   `vp migrate` 会同时设置两者。使用 `VP_PR_VERSION=$pr` 安装[全局 `vp` 预览版](../docs/guide/upgrade.md#global-vp-preview)，然后在项目中[运行 `vp migrate`](../docs/guide/upgrade-project.md#preview-builds)。测试前，在每个声明了 `vite` 的包目录中检查结果：

   ```bash
   test "$(node -p "require('./node_modules/vite/package.json').version")" = "$version"
   ```

4. 将上游版本和测试结果记录在一起。版本号以该次每夜构建的提交结尾，该提交的 `pnpm-workspace.yaml` 中包含 tsdown 版本：

   ```bash
   sha=${version#0.0.0-commit.}
   curl -fsS "https://raw.githubusercontent.com/voidzero-dev/vite-plus/$sha/packages/tools/.upstream-versions.json" |
     jq '{ rolldown: .rolldown.hash, vite: .vite.hash, canary: .vite.canary, "oxc-node": ."oxc-node".hash }'
   ```

不要将每夜构建版本提交到项目中。桥接服务会在 90 天后删除对应提交的构建。

### 查找失败原因

使用三种构建运行同一项目：

| 最新的 Vite+ 发行版 | 与每夜构建使用相同提交的原版 Vite 和 Rolldown | Vite+ 每夜构建 | 排查对象 |
| -------------------- | ---------------------------------------------- | ------------- | -------------------------------------------------------- |
| 通过 | 失败 | 失败 | Rolldown 或 Vite |
| 通过 | 通过 | 失败 | Vite+ 的 `main`，或 Rolldown 和 Vite 的集成 |
| 失败 | 任意 | 失败 | 项目或环境，每夜构建未提供额外信息 |

第二列需要一个不依赖 Vite+ 就能构建的项目。将该项目固定在已知提交上，以便每次运行时仅改变上游包。pkg.pr.new 为 `main` 上的提交提供这两个包。如果固定的 Vite 版本带有 `canary` 范围，则应用这些更改后从源码构建 Vite。

如果符合第一行的情况，手动发起一次运行，将 `from-nightly` 设为最近一次正常的每夜构建，并指定一个较新的版本，例如 `rolldown-commit`。如果符合第二行的情况，可以使用近期 Vite+ 拉取请求的预览版来区分两种原因：该预览版包含 Vite+ 的 `main` 以及已发布的 Rolldown 和 Vite。

## 安全性

`build` 作业运行的上游代码未经本仓库的任何人审查。该作业只有一个只读令牌，不含任何密钥。

定时运行属于 `main`，而 `main` 上的作业可以写入后续作业使用的两种缓存：

- **`main` 作用域内的 GitHub 缓存。** 发布构建会还原这些缓存。作业中的代码可以使用自行选择的键保存缓存，因此不同的缓存键无法保护发布构建。为此，`build` 作业设置了 `cache-mode: read`：GitHub 为其提供的缓存令牌只能还原缓存，无法保存缓存。该作业会还原 `main` 上的 CI 构建保存的 Cargo 缓存，不会自行保存任何缓存。
- **Namespace 运行器配置的缓存卷。** 每个使用该配置的作业都会挂载该卷，包括 `main` 上的 CI，且该卷不受 `cache-mode` 控制。因此，`build` 作业在 GitHub 托管的运行器上运行。发布构建和预览版构建均使用不带卷的运行器。

与其他拉取请求一样，每夜构建的预览版构建和生态系统测试会在 Namespace 运行器上运行上游代码。运行器配置中的设置决定了哪些分支能更新其卷。这些设置位于仓库之外，必须仅允许 `main` 更新。

`publish` 作业持有应用令牌。它使用三项输入，不会安装或运行其中的任何内容：

- `.github/nightly-patches` 中的补丁。该作业从自己检出的 `main` 中读取这些已通过审查的补丁。
- `build` 作业的变更。只接受对包含固定版本、锁文件和生成绑定的八个文件的变更，其他任何文件的变更都会被拒绝。因此，上游代码无法更改本仓库的工作流、操作或 CI 脚本。
- 来自 `build` 作业的 `pr-body.md`。其内容用作拉取请求的正文。

这八个文件仍然决定着预览版包含什么，因为固定版本或锁文件可以选择其他代码。此检查保护的是本仓库及其令牌，不涵盖预览版的内容。

`merge-vite-canary.ts` 只接受由两个完整提交 SHA 组成的范围。

与这两个项目在 pkg.pr.new 上的构建一样，预览包含有未发布的 Rolldown 和 Vite 代码。`publish-preview-register.yml` 将这些包发布到注册表桥接服务，并和其他预览版一样，将带 `pr-<n>` 标签的 Docker 镜像推送至 GHCR。这些包绝不会发布到 npm，镜像也绝不会获得 `latest` 标签。

复刻仓库无法通过分支名称跳过 CI。`ci.yml` 中的条件还会检查源仓库是否为本仓库。

## 成本

每晚需要：

- 一次包含单元测试的 Linux 构建
- 一次涵盖 8 个平台的预览版构建，包括注册和 Docker 镜像
- 在 Linux 和 Windows 上运行一次生态系统测试
- 每个拉取请求都会运行的其他工作流，例如安全分析

每夜构建安排在 UTC 00:00 的每日升级之前运行。

预览版会在对应拉取请求的作用域中为每个平台保存 20 到 25 MB 的原生构建缓存。其他拉取请求会在关闭时释放缓存。每夜构建的拉取请求一直处于打开状态，因此由 `publish` 作业删除上一个预览版的缓存。

## 限制

- **Vite+ 的变更。** Rolldown 升级 Oxc 后，Vite+ Rust 代码使用的 AST 可能发生变化。无法与当前 Rolldown 发行版一起编译的修复需要补丁文件，在有人添加补丁之前，每夜构建会一直失败。自 2026 年 6 月以来的 27 次 Rolldown 升级中，多达 9 次需要更改 Vite+ 的 Rust 代码或构建脚本。
- **tsdown 和 oxc-node。** 每次运行都会更新这两者，因此它们也可能导致失败。tsdown 0.23.11 更改了一个 TypeScript 对等依赖范围，Vite+ 的一项单元测试就在该版本发布当天失败了。报告会列出所有变动的版本。
- **TypeScript 和 catalog 范围。** 它们跟随 Vite 和 Rolldown，也可能导致失败。Vite 的 `main` 中引入的 TypeScript 7.1 更改了 Vite+ 某个单元测试调用的 API，在每日升级将 TypeScript 7.1 和新的测试代码引入 `main` 前，每夜构建都未能通过。每夜构建的拉取请求会列出所有变动的范围。
- **oxc-node 的滞后。** 构建使用 Rolldown 所依赖的 Oxc 版本编译 oxc-node。如果 Oxc 更改了 oxc-node 使用的 API，每夜构建会在 oxc-node 完成适配前持续失败。从 2026 年 10 月底到 12 月中旬，Rolldown 有 8 次 Oxc 升级，其中 7 次 oxc-node 在 7 到 83 小时后跟进。它跳过了 Oxc 0.161，落后了 7 天。
- **Cargo 特性。** `sync-remote` 不会更改根清单已声明的依赖特性。需要新特性的 crate 会在补丁文件添加该特性前一直编译失败。
- **Rust 工具链。** 每夜构建沿用 Vite+ 的工具链。如果 Rolldown 需要更新的工具链，就会失败。
- **Vite 补丁。** 当 Vite 更改了打过补丁的行时，`brand-vite` 会失败。每日升级也有同样的限制。
- **与 `rolldown-canary` 的冲突。** 如果该分支上的变更与 Vite 的 `main` 冲突，每夜构建会失败，直到有人对该分支进行变基。上述 88 个夜晚中有 1 次出现这种情况。
- **测试范围。** 只有在 Linux x64 上通过单元测试后才会构建预览版。生态系统测试在工作流请求预览版之后才会在 Linux 和 Windows 上运行，因此使用方可能会安装一个未通过这些测试的每夜构建。没有作业会运行其他平台的二进制文件。
- **每天运行一次。** 每夜构建测试当天最后的版本。issue 会列出各项输入的范围，手动运行可以在以下限制内进行二分查找：
  - pkg.pr.new 只为约一半的 Rolldown 提交提供了构建，因此二分查找最终只能定位到一段提交范围。
  - 每次运行都会重新解析锁文件，因此传递依赖可能与之前的每夜构建不同。
  - 添加新标签会取消正在进行的预览版构建，因此请等当前预览版构建完成后再开始下一次手动运行。
  - `main` 的源码和补丁文件仅支持最新版本。手动运行时如果使用较早的 Vite 或 Rolldown 提交，可能会因 `main` 已适配的变更而失败，此时不会发布预览版。以引入 TypeScript 7.1 前的 Vite 提交为例：TypeScript 范围跟随 Vite，而 `exports` 映射的单元测试调用了 7.1 的 API。

## 备选方案

**通过 npm 的依赖覆盖注入 Rolldown 预览版。** Vite+ 不从 `node_modules` 解析 `rolldown`，因此覆盖不会生效。

**在各使用方的 CI 中构建 Vite+。** 每个使用方都需要维护源码同步、Rust 工具链和针对上游变更的修复。

**扩展 `upgrade-deps.yml`。** 该工作流选择发行版、更新所有依赖，并通过 AI 步骤修复结果。其拉取请求是要合并的。再引入第二种模式就会把两个目标混在同一分支中。

**从每夜构建工作流发布。** 注册表桥接服务就必须额外信任一个运行未发布上游代码的工作流。

**每晚新建一个拉取请求。** 这种方式无需反复切换标签，也能释放缓存，但每年会产生约 365 个拉取请求。

**使用最新的 Vite 发行版。** 这样，两次运行之间只有 Rolldown 会改变，便于确定失败原因。但已发布的 Vite 缺少为下一版 Rolldown 所做的更改，因此每夜构建测试的组合不会有用户实际用到，而且可能持续失败直到 Vite 发布。

**使用 Vite 的 `main` 而不加入 `rolldown-canary`。** 每夜构建可能因 Vite 已在该分支上解决的问题而连续失败数周。

**构建 `rolldown-canary` 的最新提交。** 这样无需合并，但该分支可能落后 `main` 三周。上述 88 个夜晚中，有 23 次该分支基于比 Vite+ `main` 所用版本更早的 Vite 发行版，这会让每夜构建报告 Vite 已经修复的错误。

**依赖 [vite-ecosystem-ci](https://github.com/vitejs/vite-ecosystem-ci)。** 它会将 Vite 的 `main` 和 Rolldown 的 `main` 一起测试，但不包含 Vite+ 的绑定、打包和命令。

**在 Rolldown 或 Vite 的 CI 中将 Vite+ 作为一个测试套件运行。** 这样可以在合并前发现回归问题，并在问题源头进行排查。这需要得到对应项目的同意，会为其 CI 增加约 8 分钟的 Rust 构建时间，且不提供可安装的构建。借助 `upgrade-deps.ts` 的选项，日后可在每夜构建之外增加这种方式。

**在 `main` 上固定版本，在拉取请求中构建并测试。** `main` 上的工作流仅更新固定版本，每夜构建的拉取请求在自己的缓存作用域内运行构建和测试。这样，上游代码就永远不会在 `main` 的缓存作用域内运行，每晚也能少构建一次。但即使某晚构建失败，分支也会向前推进，因此只有 `pr-<n>` 标签能指向正常的构建。这可以作为下一步的选择。

**将 Vite+ 的修复保存在分支上。** `nightly/rolldown-fixes` 分支可以使用普通提交和差异。但按照设计，该分支上的修复无法通过常规 CI，分支需要单独的保护规则和定期变基，且升级拉取请求无法在同一次变更中将其删除。`main` 上的补丁文件可以沿用现有的审查、分支保护和测试流程。

**在每夜构建提交中存储合并后的 Vite 变更。** 每次检出只需应用一个文件，无需获取两个提交。该文件会包含上游代码，`publish` 作业需要在原有八个文件之外额外接受该文件。

**要求生态系统测试通过后才发布预览版。** 这样使用方就只会拿到通过测试的每夜构建。但要查明某个项目失败的原因，就必须有人安装同一次每夜构建，而预览版是其唯一可安装的形式。issue 会列出每个失败项目和该次每夜构建使用的版本。

**通过 `repository_dispatch` 通知使用方。** 这样比轮询启动得更快，但需要为每个使用方提供一个令牌。每天只运行一次的使用方无法从中获益。

## 推出步骤

1. 合并工作流。GitHub 只在默认分支上运行 `schedule`，而且只有在 `main` 上运行才会发布和生成报告。更改工作流的拉取请求会运行 `resolve` 和 `build` 作业，供审查者在合并前检查补丁。
2. 通过 `workflow_dispatch` 启动工作流，不提供输入参数。这次运行会执行定时运行的工作，因此会推进 `nightly/rolldown` 并更新 issue。检查拉取请求、预览版、生态系统测试和 issue 处理情况。
3. 将第一个外部测试套件指向 `pr-<n>` 标签。
