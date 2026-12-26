# 远程缓存

::: warning 实验性功能
远程缓存是实验性功能，目前用于**在多次 CI 运行之间**共享任务输出（与开发者机器共享的功能仍在开发中）。配置选项、CLI 选项、环境变量和 HTTP API 都可能变化。
:::

Vite Task 的[本地缓存](/guide/cache)通过避免重复工作来节省时间。它的局限在于只保存在一台机器上（`node_modules/.vite/task-cache`），因此每个全新的 CI 作业都要重复执行相同的代码检查、构建和测试，即使所有任务输入完全相同也一样。

远程缓存可在多次 CI 运行之间共享任务输出和日志，让后续作业直接重放先前 CI 作业的结果，省去重复执行。

## 工作原理 {#how-it-works}

- 本地缓存未命中时，`vp run` 会使用任务指纹、操作系统和 CPU 架构查询远程服务器。如果匹配，就会将保存的输出文件和终端日志下载到本地缓存并重放（`◉ remote cache hit, replaying`）。
- 可信的 CI 作业（例如推送到 `main` 时的作业）使用 `read-write` 模式，在缓存未命中时上传新条目。拉取请求默认保持 `read` 模式，让不受信任的分支可以复用缓存结果，但无法写入共享缓存。
- 远程缓存错误不会中止运行。如果服务器无法访问或拒绝请求，`vp run` 会回退到本地运行任务，并在 `vp run --last-details` 中记录详情。

如果只需要在 GitHub Actions 上使用无须自建服务器的方案，请参见[跨 CI 运行缓存](/guide/cache#caching-across-ci-runs)，了解远程缓存与 [GitHub Actions 缓存](/guide/github-actions-cache)的区别。

::: tip 共享缓存之前
- **先验证本地缓存：** 远程缓存和本地缓存使用相同的指纹。启用远程缓存之前，请确认每个任务在立即执行第二次时都能命中本地缓存（参见[自动数据跟踪](/guide/automatic-data-tracking)）。
- **注意任务打印和写入的内容：** 终端日志会和输出文件一起缓存，而默认的 Cloudflare 部署允许公开读取缓存。请将 `read-write` 限定在可信分支，并通过 `cache: { remote: false }` 让敏感任务退出远程缓存。
:::

## 快速开始 {#quick-start}

部署 Cloudflare 参考后端之前，请确保已具备：

- 已创建的**公开 GitHub.com 仓库**（设置过程会读取其默认分支，以授权 GitHub Actions OIDC 上传。缓存可公开读取，参考后端不支持私有仓库）。
- 已启用 [R2](https://developers.cloudflare.com/r2/) 并配置了 [`workers.dev` 子域名](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)的 **Cloudflare 账户**。
- 授权范围限定为你账户的 **Cloudflare API 令牌**，需拥有 **Workers**（Admin，或旧版的 Workers Scripts: Edit）、**D1: Edit** 和 **Workers R2 Storage: Edit** 权限（通过 CLI 部署时，`pnpm operator` 直接读取 `CLOUDFLARE_ACCOUNT_ID` 和 `CLOUDFLARE_API_TOKEN`）。

### 1. 部署远程缓存服务器 {#_1-deploy-a-remote-cache-server}

在 Cloudflare Workers、D1 和 R2 上部署自托管的参考后端 [`voidzero-dev/vite-plus-remote-cache-cloudflare`](https://github.com/voidzero-dev/vite-plus-remote-cache-cloudflare)：

- **一键部署：** 使用[自托管指南](https://github.com/voidzero-dev/vite-plus-remote-cache-cloudflare/blob/main/docs/self-hosting.md#quick-start-deploy-to-cloudflare)中的 **Deploy to Cloudflare** 按钮，将 `CACHE_REPOSITORY` 设为你的公开 GitHub 仓库（例如 `your-org/my-app`）。
- **通过 CLI 部署：** 克隆仓库，按照 [CLI 部署](https://github.com/voidzero-dev/vite-plus-remote-cache-cloudflare/blob/main/docs/self-hosting.md#cli-deployment)中的说明运行 `pnpm operator setup`。

部署完成后，复制打印出的命名空间端点 URL（不带末尾的斜杠）：

```text
https://my-cache.<your-subdomain>.workers.dev/projects/my-app
```

也可以为服务配置自定义域名，或实现[远程缓存 HTTP API 协议](https://github.com/voidzero-dev/vite-plus-remote-cache-cloudflare/blob/main/docs/README.md#protocol)（`POST /fetch`、`GET /blob/{blob_id}` 和 `POST /store`），自行托管服务器。

### 2. 配置端点 {#_2-configure-the-endpoint}

将 `run.cache.remote.url` 添加到**工作区根目录**的 `vite.config.ts` 中：

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  run: {
    cache: {
      remote: {
        url: 'https://cache.example.com/projects/my-app',
      },
    },
    tasks: {
      lint: 'vp lint',
      build: 'vp build',
      test: 'vp test run',
    },
  },
});
```

设置 `url` 后，`vp run` 默认使用 `read` 模式。如果希望本地运行时完全离线，请在 `vite.config.ts` 中省略 `url`，改为在 CI 中设置 `VP_REMOTE_CACHE_URL`。

### 3. 在可信 CI 中启用上传 {#_3-enable-uploads-in-trusted-ci}

在 GitHub Actions 中，为可信构建（例如推送到 `main` 时的构建）授予 `id-token: write` 权限，并设置 `VP_REMOTE_CACHE: read-write`。拉取请求仍保持 `read` 模式：

将下方的 `<setup-vp-version>` 替换为 [`setup-vp` 发行版页面](https://github.com/voidzero-dev/setup-vp/releases)中的确切版本（或提交 SHA）。

```yaml [.github/workflows/ci.yml]
name: CI

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      # Enables automatic GitHub Actions OIDC authentication for uploads
      id-token: write
    env:
      VP_REMOTE_CACHE: ${{ github.event_name == 'push' && github.ref == 'refs/heads/main' && 'read-write' || 'read' }}
    steps:
      - uses: actions/checkout@v4

      - uses: voidzero-dev/setup-vp@<setup-vp-version>
        with:
          node-version: '24'
          cache: true

      - run: vp run lint
      - run: vp run build
      - run: vp run test
```

无须静态上传密钥，`vp run` 会自动签发一个短期有效的 GitHub OIDC 令牌，其受众与端点 URL 匹配。如果完全不想为拉取请求运行授予 `id-token: write` 权限，请将 `push` 和 `pull_request` 拆分为独立的作业或工作流。

### 4. 验证 {#_4-verify}

使用以下命令查看 `vp run` 将执行的操作，并检查远程缓存活动或诊断信息：

```bash
# Preview tasks and cache status without running commands or uploading
vp run --dry-run build

# Show hit/miss details during a run
vp run -v build

# Inspect the last run's summary and any non-fatal remote cache warnings
vp run --last-details
```

## 模式和覆盖选项 {#modes-and-overrides}

配置远程缓存端点后，`vp run` 默认使用 `read` 模式（未设置端点时为 `off`）。可以通过 CLI 或环境变量控制模式并覆盖设置：

- **`--remote-cache <mode>`**（放在任务名称之前）：仅在本次运行中覆盖 `VP_REMOTE_CACHE`（例如 `vp run --remote-cache off build`）。
- **`VP_REMOTE_CACHE`**：将模式设为 `off`、`read` 或 `read-write`。
- **`VP_REMOTE_CACHE_URL`**：设置或覆盖 `run.cache.remote.url`。
- **`VP_REMOTE_CACHE_HEADER_<NAME>`**：发送额外的 HTTP 请求头（`_` 映射到 `-`），并覆盖 `run.cache.remote.headers` 中对应的条目。

| 模式 | 行为 | 典型用途 |
| ------------ | ---------------------------------------------------- | ------------------------------------------------------ |
| `off` | 禁用远程缓存读写（仍保留本地缓存） | 未设置端点时的默认值，适合本地开发或调试 |
| `read` | 下载命中的远程缓存，从不上传 | 设置端点后的默认值，适合拉取请求或不受信任的 CI |
| `read-write` | 下载命中的远程缓存，未命中时上传条目 | 可信 CI 构建（例如推送到 `main`） |

完整配置参考请参见运行配置中的 [`run.cache.remote`](/config/run#run-cache-remote)。

## 身份验证与自定义请求头 {#authentication-and-custom-headers}

在拥有 `id-token: write` 权限的 GitHub Actions 中，上传会自动通过 GitHub OIDC 进行身份验证。

如果服务器位于访问代理（如 Cloudflare Access）之后，或在其他 CI 提供程序上使用令牌认证，请通过 `VP_REMOTE_CACHE_HEADER_<NAME>` 环境变量（例如 `VP_REMOTE_CACHE_HEADER_CF_ACCESS_CLIENT_ID` 或 `VP_REMOTE_CACHE_HEADER_AUTHORIZATION`）传入自定义请求头，或在 `run.cache.remote.headers` 中从 `process.env` 读取它们：

```ts [vite.config.ts]
export default defineConfig({
  run: {
    cache: {
      remote: {
        url: 'https://cache.example.com/projects/my-app',
        headers: {
          // Unset env vars evaluate to undefined and are omitted automatically
          'CF-Access-Client-Id': process.env.CF_ACCESS_CLIENT_ID,
          'CF-Access-Client-Secret': process.env.CF_ACCESS_CLIENT_SECRET,
          Authorization: process.env.REMOTE_CACHE_TOKEN
            ? `Bearer ${process.env.REMOTE_CACHE_TOKEN}`
            : undefined,
        },
      },
    },
  },
});
```

切勿将密钥硬编码到 `vite.config.ts` 中。

每个远程缓存请求（包括读取和上传）都会发送自定义请求头（例如 Cloudflare Access 凭据）。自动 GitHub OIDC 认证仅在上传（`read-write` 模式）时添加。如果通过 `headers` 或 `VP_REMOTE_CACHE_HEADER_AUTHORIZATION` 设置了自己的 `Authorization` 请求头，所有请求都会发送该请求头，同时禁用自动 GitHub OIDC 认证。

## 对特定任务禁用远程缓存 {#opting-out-specific-tasks}

如果要保留任务的本地缓存，但不读取或写入远程缓存，请设置 [`cache.remote: false`](/config/run#cache-remote)：

```ts [vite.config.ts]
export default defineConfig({
  run: {
    tasks: {
      'local-setup': {
        command: 'node scripts/local-setup.mjs',
        cache: {
          remote: false,
        },
      },
    },
  },
});
```
