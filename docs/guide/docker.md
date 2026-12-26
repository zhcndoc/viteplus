# Docker

Vite+ 提供了一个官方 Docker 镜像，并预装了 `vp` CLI：

```bash
ghcr.io/voidzero-dev/vite-plus
```

将其用于构建、CI 和 devcontainers。它不适合作为生产环境运行时镜像。

`vp` 会从你的项目（`.node-version`、`devEngines.runtime` 或 `engines.node`）解析 Node.js 版本，并在安装／构建期间下载该确切版本。这意味着该镜像不需要特定于 Node.js 版本的标签。

在生产环境中，请使用多阶段构建：使用 Vite+ 镜像构建应用，然后只将解析后的 Node.js 二进制文件、构建输出和生产依赖复制到更小的运行时镜像中。

## 镜像标签

标签跟踪 `vp` 版本：

| 标签                                                     | 含义         |
| -------------------------------------------------------- | -------------- |
| `ghcr.io/voidzero-dev/vite-plus:latest`                  | 最新发布版    |
| `ghcr.io/voidzero-dev/vite-plus:<major>`                 | 最新主版本    |
| `ghcr.io/voidzero-dev/vite-plus:<major>.<minor>`         | 最新次版本    |
| `ghcr.io/voidzero-dev/vite-plus:<major>.<minor>.<patch>` | 精确版本      |

示例使用 `:latest` 跟踪最新发布版；如果需要可复现构建，请固定精确标签或摘要。该镜像发布了 `linux/amd64` 和 `linux/arm64` 版本，并默认以非 root 用户 `vp` 运行。该用户拥有无需密码的 `sudo` 权限，因此需要 root 权限的构建／CI 步骤（额外的 apt 软件包、`playwright install --with-deps`）无需更改镜像用户即可运行。

在 [GitHub 包页面](https://github.com/voidzero-dev/vite-plus/pkgs/container/vite-plus) 浏览所有已发布的版本和摘要。

## 生产环境：SSR / Node.js 服务端应用

对于在生产环境中运行 Node.js 的应用（SvelteKit、Nuxt、自定义 Vite SSR 服务器等），请使用工具链镜像进行构建，并将解析后的 Node.js 和构建好的应用复制到精简的运行时阶段：

```dockerfile [Dockerfile]
# syntax=docker/dockerfile:1

# --- build stage: the official Vite+ toolchain image ---
FROM ghcr.io/voidzero-dev/vite-plus:latest AS build
WORKDIR /app

# Install dependencies first so this layer is cached across source changes.
COPY --chown=vp:vp package.json pnpm-lock.yaml pnpm-workspace.yaml .node-version* ./
RUN vp install --frozen-lockfile

# Build. vp reads .node-version and provisions that exact Node.js automatically.
COPY --chown=vp:vp . .
RUN vp build

# Export the exact resolved Node.js binary for the runtime stage.
RUN cp "$(vp env which node | head -1)" /tmp/node

# --- deps stage: production-only dependencies ---
# A separate, fresh `--prod` install so devDependencies (including the vite-plus
# toolchain) are excluded. Running `--prod` over the full install above would not
# prune the already-installed devDependencies.
FROM ghcr.io/voidzero-dev/vite-plus:latest AS deps
WORKDIR /app
COPY --chown=vp:vp package.json pnpm-lock.yaml pnpm-workspace.yaml .node-version* ./
RUN vp install --frozen-lockfile --prod

# --- runtime stage: small, glibc, no vp ---
FROM debian:bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

# Official Node.js Linux builds started loading libatomic.so.1 in 25.0.0
# (nodejs/node#60790), and Debian slim images do not include it. The step is
# harmless for Node.js 24 and older.
RUN apt-get update \
  && apt-get install -y --no-install-recommends libatomic1 \
  && rm -rf /var/lib/apt/lists/*

# The exact Node.js from .node-version (official, signature-verified build).
COPY --from=build /tmp/node /usr/local/bin/node
# Fail the build if this image cannot start Node.js (a missing shared library).
RUN node --version

COPY --from=build /app/dist ./dist
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/package.json ./

USER nobody
EXPOSE 3000
CMD ["node", "dist/server.js"]
```

部署后的镜像只包含 Node.js、你的应用和生产依赖，并且与 `.node-version` 完全匹配。它比默认的 `node:*` 镜像小得多；如需最小化结果，请参阅下面的 distroless 提示。

::: warning 在单独的阶段中裁剪生产依赖
如上所示，在单独的 `deps` 阶段中安装生产依赖。在同一阶段中完成完整的 `vp install` 后再运行 `vp install --prod`，不会移除已经安装的 devDependencies，因此 `vite-plus` 工具链会被复制到运行时镜像中。如果你的服务器 bundle 完全自包含（没有未打包的运行时依赖），则可以完全跳过复制 `node_modules`
:::

::: tip 进一步缩小体积
若需要不含 Shell 且尽量减少 CVE 的运行环境，请使用 distroless（`gcr.io/distroless/cc-debian13`）作为运行时基础镜像。它基于 glibc，因此复制过来的 Node.js 二进制文件仍能兼容。它不含 Shell 或包管理器，因此不能在其中执行 `apt-get` 步骤。请将运行阶段开头从 `FROM` 行到 `node --version` 检查的部分替换为以下内容，其余部分保持不变：

```dockerfile [Dockerfile]
FROM gcr.io/distroless/cc-debian13 AS runtime
WORKDIR /app
ENV NODE_ENV=production

# distroless has no apt-get, so take libatomic.so.1 from the build stage.
# The wildcard matches the x86_64 or aarch64 library directory.
COPY --from=build /usr/lib/*-linux-gnu/libatomic.so.1 /usr/lib/

# The exact Node.js from .node-version (official, signature-verified build).
COPY --from=build /tmp/node /usr/local/bin/node
# Exec form, because the image has no shell.
RUN ["/usr/local/bin/node", "--version"]
```

工具链镜像包含 `libatomic.so.1`，因此构建阶段可以提供该文件。`CMD` 已采用无 Shell 镜像所需的 exec 形式。

:::

## 生产环境：静态 SPA / SSG

静态网站在运行时不需要 Node.js；使用任意静态服务器提供构建输出：

```dockerfile [Dockerfile]
FROM ghcr.io/voidzero-dev/vite-plus:latest AS build
WORKDIR /app
COPY --chown=vp:vp package.json pnpm-lock.yaml pnpm-workspace.yaml .node-version* ./
RUN vp install --frozen-lockfile
COPY --chown=vp:vp . .
RUN vp build

FROM nginx:alpine AS runtime
COPY --from=build /app/dist /usr/share/nginx/html
```

## 持续集成

在基于容器的 CI（GitLab CI、Buildkite、CircleCI、Jenkins 等）中直接使用该镜像：

```yaml [.gitlab-ci.yml]
build:
  image: ghcr.io/voidzero-dev/vite-plus:latest
  script:
    - vp install --frozen-lockfile
    - vp check
    - vp test
    - vp build
```

在 GitHub Actions 中，建议使用 [`setup-vp`](./ci) 而不是该镜像。

<a id="browser-mode-tests-vitest-playwright"></a>

## 浏览器模式测试（Vitest / Playwright）

以非 root 用户 `vp` 运行正适合浏览器：Chromium 会保留其沙箱（以 root 用户运行浏览器会禁用沙箱）。在任务中安装浏览器及其系统库。`playwright install --with-deps` 需要 root 权限才能通过 `apt-get install` 安装这些库。`vp` 用户拥有无需密码的 `sudo` 权限，因此 Playwright 可以使用它来安装这些库，而无需更改镜像用户：

```yaml [.gitlab-ci.yml]
test:
  image: ghcr.io/voidzero-dev/vite-plus:latest
  script:
    - vp install --frozen-lockfile
    - vp exec playwright install --with-deps chromium
    - vp test
```

`vp exec` 运行项目自己的 Playwright（来自你的 lockfile），因此它会安装测试所需的浏览器版本。优先使用它，而不是 `vpx playwright install`，后者会下载最新版本的 Playwright，并可能获取不同的浏览器版本。

如果要将浏览器及其库预先构建到派生镜像中，而不是每次运行时都安装，请先安装项目依赖，使预先构建的浏览器与 lockfile 匹配，然后使用项目的 Playwright 进行安装（通过 `sudo` 可获得 root 权限）：

```dockerfile [Dockerfile]
FROM ghcr.io/voidzero-dev/vite-plus:latest
WORKDIR /app
COPY --chown=vp:vp package.json pnpm-lock.yaml pnpm-workspace.yaml .node-version* ./
RUN vp install --frozen-lockfile
RUN vp exec playwright install --with-deps chromium
```

如果 Chromium 在 CI 负载下崩溃，请通过 `--ipc=host` 为容器提供更多共享内存；请参阅 [Playwright Docker 文档](https://playwright.dev/docs/docker)。

## Devcontainers

将该镜像作为开箱即用的开发容器，其中已预装工具链：

```jsonc [.devcontainer/devcontainer.json]
{
  "image": "ghcr.io/voidzero-dev/vite-plus:latest",
}
```

## 临时使用

在不将 vp 安装到本机的情况下，对项目运行任意 `vp` 命令：

```bash
docker run --rm -it -v "$PWD:/app" -w /app ghcr.io/voidzero-dev/vite-plus vp build
```

## 备注

- **Node.js 版本**：在构建时从 `.node-version`、`engines.node` 或 `devEngines.runtime` 提供，因此不存在特定于 Node.js 的镜像标签。依赖项的 `COPY` 使用 `.node-version*` glob，因此该文件是可选的：通过 `engines.node`／`devEngines.runtime` 固定版本的项目无需 `.node-version`，而使用该文件的项目会在每个阶段都提供该文件。
- **非 root 用户**：该镜像以非 root 用户 `vp` 运行，因此应如示例所示使用 `COPY --chown=vp:vp ...` 复制源文件。否则，`COPY` 会写入 root 所有的文件，`vp install` 无法更新这些文件（权限被拒绝）。`vp` 用户拥有无需密码的 `sudo` 权限，可执行偶尔需要的 root 步骤（安装额外的 apt 软件包或运行 `playwright install --with-deps`），因此你很少需要切换镜像用户。生产运行时阶段使用独立的、不含 vp 的基础镜像，因此这一便利不会进入已部署的镜像。
- **原生插件**：该镜像包含 C／C++ 构建工具链（`build-essential`、`python3`），因此 `better-sqlite3` 等原生依赖会在 `vp install` 期间编译。
- **glibc**：该镜像基于 glibc，因此使用官方、经过签名验证的 Node.js 构建版本。
- **libatomic**：从 Node.js 25.0.0 起，官方 Node.js Linux 构建会加载 `libatomic.so.1`（[BUILDING.md](https://github.com/nodejs/node/blob/v26.14.0/BUILDING.md#official-binary-platforms-and-toolchains)、[nodejs/node#60790](https://github.com/nodejs/node/issues/60790)）。在缺少该库的基础镜像中，`node` 会报 `error while loading shared libraries: libatomic.so.1` 错误并退出。工具链镜像自带该库，运行阶段也会安装它。Node.js 24 及更早版本不会加载它。要检查你的 Node.js 版本是否需要此步骤，可以移除该步骤。如果缺少所需的库，`node --version` 检查会使构建失败。
- **CA 证书**：如果基础镜像没有 `ca-certificates` 包（如 `debian:bookworm-slim`），`vp` 会使用内置的 Mozilla 根证书验证 HTTPS。参见 [TLS 和 CA 证书](/guide/tls#images-without-ca-certificates)。
- **自定义基础镜像**：如果要将 `vp` 添加到自己的基础镜像，请运行安装器 `curl -fsSL https://vite.plus | bash`（可设置 `VP_VERSION` 来固定版本）。如果基础镜像缺少 `libatomic`，也请安装它（Debian 和 Ubuntu 使用 `libatomic1`，Fedora 和 RHEL 使用 `libatomic`）。即使没有该库安装器也能执行完毕，但 Node.js 25 及更高版本将无法启动。
