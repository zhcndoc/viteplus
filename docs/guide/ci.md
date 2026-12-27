# 持续集成 {#continuous-integration}

在 CI 中使用 `voidzero-dev/setup-vp` 安装 Vite+。[Cloudflare Workers Builds](#cloudflare-workers-builds) 已包含全局 `vp` CLI。

## 概述 {#overview}

[`voidzero-dev/setup-vp`](https://github.com/voidzero-dev/setup-vp) 为 GitHub Actions、GitLab CI/CD、Azure Pipelines 和 CircleCI 提供集成。四者都能安装 Vite+、选择项目的 Node.js 版本和安装项目依赖。GitHub Action、Azure Pipelines 模板和 CircleCI orb 还能自动缓存包管理器数据。GitLab CI/CD 使用作业原生的缓存配置。GitLab CI/CD 和 CircleCI 需要 Node.js 来启动设置运行时。

## setup-vp 版本管理 {#setup-vp-versioning}

在每个示例中，将 `<setup-vp-version>` 设置为 [`setup-vp` 发布页面](https://github.com/voidzero-dev/setup-vp/releases)中的确切版本。也可以改用 commit SHA。不要使用 `v1` 标签。`v1` 标签不再接收更新。

运行 `vp migrate`，即可将 GitHub Actions 工作流和 `.github` 下的复合操作中确切的 `voidzero-dev/setup-vp@v1` 引用替换为与你的 Vite+ 版本对应的最新已知确切发布版本。现有的确切版本和 commit SHA 将保持不变。

## 安装期间使用的 Node.js {#nodejs-during-installation}

Vite+ 安装器默认使用仓库 [`.node-version`](https://github.com/voidzero-dev/vite-plus/blob/main/.node-version) 中固定的 Node.js 版本。每个 Vite+ 版本都会在构建时嵌入该版本。依赖升级工作流会持续更新这个固定版本。对于支持 [`VP_SETUP_NODE_VERSION`](/guide/global-cli#vp-setup-node-version) 的版本，`setup-vp` 也可以在安装期间使用项目声明的版本。如果该版本同时满足全局 CLI 和固定版本 `pnpm` 的要求，就无需再次下载 Node.js。

`setup-vp` 会在启动安装器前选择版本。显式指定的 Node.js 版本优先于版本文件输入。如果两者都未指定，它会依据[项目声明的优先顺序](/guide/env#node-js-selection)检查当前工作目录及其父目录。集成会通过 `VP_SETUP_NODE_VERSION` 传递所选版本；安装器本身不会读取项目声明。

未指定版本、禁用了 Node.js 管理，或所选版本不兼容时，安装过程会使用嵌入的默认版本。旧版安装器会保留原有行为。自动发现项目版本不会创建会话覆盖，因此后续命令仍会按目录正常选择版本。

这些集成会自动处理相关安装器变量。在 GitHub Actions、GitLab CI/CD 和 CircleCI 中配置 `node-version` 或 `node-version-file`，在 Azure Pipelines 中则配置 `nodeVersion` 或 `nodeVersionFile`。完整的输入参数参考请参见 [`setup-vp` 文档](https://github.com/voidzero-dev/setup-vp#inputs)。

## GitHub Actions

GitHub Action 会设置 Vite+、所需的 Node.js 版本和包管理器。这意味着通常无需在工作流中单独执行 `setup-node`、包管理器设置、依赖安装或手动依赖缓存步骤。

```yaml [.github/workflows/ci.yml]
- uses: voidzero-dev/setup-vp@<setup-vp-version>
  with:
    node-version: '24'
    cache: true
- run: vp check
- run: vp test
- run: vp build
```

`setup-vp` 默认运行 `vp install`。如果将 `run-install: false`，请确保在运行其他命令前添加 `vp install` 步骤。设置 `cache: true` 后，`setup-vp` 会自动为你处理依赖缓存。

锁文件发生变化后，GitHub Actions 恢复旧 pnpm 存储时，`setup-vp` 可以先移除未使用的包，再保存新缓存。这需要 pnpm `12.16.0` 或更高版本，且须使用项目外的存储执行未经筛选的完整安装。设置 `cache-prune: false` 可跳过清理。所有要求参见[清理 pnpm 存储](https://github.com/voidzero-dev/setup-vp#prune-the-pnpm-store)。

::: tip
`setup-vp` 缓存包管理器数据。若要在多次 CI 运行间复用 Vite Task 的结果，请参见 [GitHub Actions 缓存](/guide/github-actions-cache)或[远程缓存](/guide/remote-caching)。
:::

## GitLab CI/CD

在 GitLab CI/CD 配置中使用可复用的 `setup-vp` 远程模板。将远程 URL 和 `setup-ref` 设置为相同的发布标签或提交 SHA：

```yaml [.gitlab-ci.yml]
include:
  - remote: 'https://raw.githubusercontent.com/voidzero-dev/setup-vp/<setup-vp-version>/gitlab/setup-vp.yml'
    inputs:
      setup-ref: '<setup-vp-version>'

test:
  extends: .setup-vp
  image: node:24
  script:
    - vp check
    - vp test
    - vp build
```

GitLab CI/CD 集成与 GitHub Action 在以下几方面有所不同：

- 启动设置运行时需要 Node.js。请使用如上所示的 Node.js 镜像，或以其他方式在作业中提供 Node.js。使用 `node-version` 或 `node-version-file` 可通过 `vp env use` 选择受管理的项目运行时。
- 使用作业的 GitLab [`cache`](https://docs.gitlab.com/ci/yaml/#cache) 关键字配置依赖缓存。
- 使用带有 Bash 以及 `curl` 或 `wget` 的类 Unix 运行器环境。

如需高级配置和完整的输入参考，请参阅 [`setup-vp` GitLab CI/CD 文档](https://github.com/voidzero-dev/setup-vp#gitlab-cicd)。

## Azure Pipelines

在 Azure Pipelines 配置中使用可复用的 `setup-vp` 步骤模板。创建名为 `github` 的 GitHub 服务连接，然后从 `setup-vp` 仓库引用该模板：

```yaml [azure-pipelines.yml]
resources:
  repositories:
    - repository: setupVp
      type: github
      endpoint: github
      name: voidzero-dev/setup-vp
      ref: refs/tags/<setup-vp-version>

pool:
  vmImage: ubuntu-latest

steps:
  - checkout: self
  - template: azure/setup-vp.yml@setupVp
    parameters:
      setupRef: '<setup-vp-version>'
      nodeVersion: 24.x
      cache: true
      runInstall: true
  - script: vp check
  - script: vp test
  - script: vp build
```

将 `ref` 和 `setupRef` 固定为相同的标签或 commit SHA，以实现严格的可复现性。

Azure Pipelines 模板支持 Microsoft 托管的 Linux、macOS 和 Windows 代理。`UseNode@1` 通过 `bootstrapNodeVersion` 提供启动设置运行时所需的 Node.js。`nodeVersion` 和 `nodeVersionFile` 参数会通过 `vp env use` 选择受管理的项目运行时。`Cache@2` 用于缓存包管理器数据。

如需高级配置和完整的参数参考，请参阅 [`setup-vp` Azure Pipelines 文档](https://github.com/voidzero-dev/setup-vp#azure-pipelines)。

## CircleCI

请在 CircleCI 配置中使用 `setup-vp` 的 [URL orb](https://circleci.com/docs/orbs/use/managing-url-orbs-allow-lists/)。请组织管理员允许 URL orb 前缀 `https://raw.githubusercontent.com/voidzero-dev/setup-vp/`，再将 orb URL 和 `setup-ref` 设为相同的发行标签或提交 SHA：

```yaml [.circleci/config.yml]
version: 2.1

orbs:
  setup-vp: https://raw.githubusercontent.com/voidzero-dev/setup-vp/<setup-vp-version>/circleci/setup-vp.yml

jobs:
  test:
    docker:
      - image: cimg/node:24.11
    steps:
      - checkout
      - setup-vp/setup:
          setup-ref: <setup-vp-version>
          node-version: 24.x
          cache: true
      - run: vp check
      - run: vp test
      - run: vp build

workflows:
  test:
    jobs: [test]
```

CircleCI orb 与 GitHub Action 有以下区别：

- orb 需要 Node.js 来启动设置运行时。可以像上面那样使用 Node.js 镜像，或在作业中另行提供 Node.js。使用 `node-version` 或 `node-version-file`，通过 `vp env use` 选择受管理的项目运行时。
- 设置 `cache: true` 后，`restore_cache` 和 `save_cache` 会缓存包管理器数据。
- 在 CircleCI Cloud 上使用 Linux 或 macOS 执行器，要求有 Bash 以及 `curl` 或 `wget`。

高级配置和完整参数参考请参见 [`setup-vp` 的 CircleCI 文档](https://github.com/voidzero-dev/setup-vp#circleci)。

## Cloudflare Workers Builds

可以在 Worker 的构建、部署和预览命令中直接使用 `vp`。如果项目定义了 `build` 脚本或任务，请在 [**Settings > Build**](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#build-settings) 下将 **Build command** 设为 [`vp run build`](/guide/run#built-in-commands-vs-scripts)。

例如，如果 `build` 脚本是 `vp check && vp test run && vp build`，`vp run build` 会执行全部三个步骤。[`vp build`](/guide/build) 只运行 Vite 生产构建。

Cloudflare 会在构建前自动安装依赖。若要改用 [`vp install`](/guide/package-management/install)，请将构建变量 `SKIP_DEPENDENCY_INSTALL` 设为 `1` 以[禁用自动安装](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/#skip-dependency-install)。如果项目已提交锁文件，请使用下面的 **Build command**。

```bash
vp install --frozen-lockfile && vp run build
```

## 使用上游 Vite 测试 {#testing-with-upstream-vite}

[vite-ecosystem-ci](https://github.com/vitejs/vite-ecosystem-ci) 等项目通过替换下游仓库中的 `vite` 来测试尚未发布的 Vite 版本。要让 Vite+ 项目使用上游 Vite，请在项目中声明 `vite` 并覆盖所有 `vite` 依赖项。以 pnpm 为例：

```yaml [pnpm-workspace.yaml]
overrides:
  vite: 8.4.6
```

然后为启动 Vite 的命令设置 `VP_USE_PROJECT_VITE=1`：

```bash
vp install
VP_USE_PROJECT_VITE=1 vp build
vp test run
vp pack
```

`vp dev`、`vp build` 和 `vp preview` 会运行替代版本的 CLI。覆盖必须作用于 `vite-plus` 内的 `vite` 依赖，这样插件与 Vite+ 才能共用同一个 Vite 包。这三个命令会拒绝不完整的覆盖。`vp pack` 和 `vp test` 不检查这一点：此时 `vp pack` 使用 Vite+ 的 Rolldown，而 `vp test` 可以使用任一 Vite。Bun 不会将覆盖应用到这个依赖。

`vp pack` 不需要设置变量。它会以替代版本中提供的 Rolldown 运行捆绑的 tsdown，因此 `pack.plugins` 接受从 `vite` 导入的内置插件。替代版本必须为 Vite 8 或更新版本，因为更早的版本不依赖 Rolldown。当捆绑的 tsdown 不支持对应 Rolldown 版本时，会发出包含版本号的警告。使用 `--fail-on-warn` 或 `pack.failOnWarn` 时，`vp pack` 会因此失败。此类安装的输出仅用于测试，请勿发布。

## 自动更新版本 {#automatic-version-updates}

Dependabot 和 Renovate 可以更新 GitHub Actions 工作流中的确切版本。

要使用 [Dependabot 版本更新](https://docs.github.com/en/code-security/dependabot/dependabot-version-updates/configuring-dependabot-version-updates)，请将 `github-actions` 条目添加到 `.github/dependabot.yml`：

```yaml [.github/dependabot.yml]
version: 2
updates:
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
```

Dependabot 每周检查 `.github/workflows` 中的 `uses:` 条目。

[Renovate 的 GitHub Actions 管理器](https://docs.renovatebot.com/modules/manager/github-actions/)默认检测 `uses:` 条目。你无需为 `setup-vp` 添加软件包规则。

使用 commit SHA 时，请在注释中添加确切的发布标签。Renovate 会使用该注释查找更新：

```yaml
- uses: voidzero-dev/setup-vp@<commit-sha> # <setup-vp-version>
```

这些设置只适用于 GitHub Actions 工作流。对于 GitLab CI/CD、Azure Pipelines 和 CircleCI，请同时更新两个版本值。

## 简化现有工作流 {#simplifying-existing-workflows}

如果你正在迁移现有的 GitHub Actions 工作流，可以用单个 `setup-vp` 步骤替换大量的 Node、包管理器和缓存设置。

#### 之前： {#before}

```yaml [.github/workflows/ci.yml]
- uses: pnpm/action-setup@v6
  with:
    version: 11

- uses: actions/setup-node@v6
  with:
    node-version: '24'
    cache: pnpm

- run: pnpm ci && pnpm dev:setup
- run: pnpm check
- run: pnpm test
```

#### 之后： {#after}

```yaml [.github/workflows/ci.yml]
- uses: voidzero-dev/setup-vp@<setup-vp-version>
  with:
    node-version: '24'
    cache: true

- run: vp run dev:setup
- run: vp check
- run: vp test
```

## 使用私有注册表运行离线 CI {#offline-ci-with-a-private-registry}

在无法访问公共互联网的环境中，也可以通过 Verdaccio 等私有 npm 注册表安装[项目本地 CLI](/guide/local-cli)。如果已经安装了 Node.js，就无须设置 Node.js 下载镜像。如果还需要 `vp env`，请参见[从私有镜像安装](/guide/global-cli#install-from-private-mirrors)。

在项目的 `.npmrc` 中设置注册表。请将示例 URL 替换为你自己的地址。

```ini [.npmrc]
registry=https://npm.corp.example/
```

如果手动镜像软件包，请运行 `pnpm list --lockfile-only --depth Infinity --json` 列出项目锁定的依赖。请包含开发依赖，并根据 `pnpm-lock.yaml` 中的 `os`、`cpu` 和 `libc` 字段选择适用于当前平台的可选原生包。

::: tip 阻止下载包管理器
使用 `vite-plus` 的 `1.6.x` 和 `1.7.x` 版本时，请在运行 `vp` 前设置 `VP_ENV_FORBIDDEN=1`，以免下载项目固定的包管理器。在 PowerShell 中，请在执行下方命令的同一会话中设置。

```powershell
$env:VP_ENV_FORBIDDEN = '1'
```

此设置会禁用 Vite+ 对 Node.js 和包管理器的管理。请直接运行 `pnpm install`，因为在这些版本中，`vp install` 要求使用受管理的包管理器。

从 `1.8.0` 开始，如果只使用项目本地 CLI，可以省略该变量。它会使用 `PATH` 上的包管理器。
:::

在 Windows 上，请在声明了 `vite-plus` 的包中运行这些命令，确保 `PATH` 上有项目固定的 pnpm，并已提交 `pnpm-lock.yaml`。

```powershell
pnpm install --frozen-lockfile
.\node_modules\.bin\vp.cmd check
.\node_modules\.bin\vp.cmd test
```

### 哪些命令可能访问网络？ {#which-commands-can-use-the-network}

- `vp lint`、`vp fmt --check`、`vp check` 和 `vp test` 使用已安装的工具。请提前安装测试套件需要的测试环境、覆盖率提供程序或浏览器二进制文件。项目配置、插件和测试可能会自行发出请求。
- `vp run` 可以从本地缓存重放任务。缓存未命中时，任务会运行自己的命令，可能访问网络。如果配置了远程缓存，也需要网络访问权限。
- `vp install`、`vp add` 和 `vp dlx` 都可以获取软件包。`vp migrate` 可以安装依赖。使用 `vp create` 时，来源由模板决定。例如，`vite:application` 使用注册表中的 `create-vite@latest`，而 `vite:library` 从 GitHub 下载模板。
