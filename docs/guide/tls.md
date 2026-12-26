# TLS 和 CA 证书

`vp` 根据操作系统的信任存储验证 HTTPS 证书。本页介绍各平台从哪里获取可信证书以及如何添加企业 CA。

这些规则适用于 `vp` 自行发送的 HTTPS 请求，包括 Node.js 和包管理器下载、包注册表请求、[远程缓存](/guide/remote-caching)请求及 `vp upgrade`。npm、pnpm 和 Vite 等在 Node.js 上运行的工具则遵循 [Node.js 设置](https://nodejs.org/api/cli.html#node_extra_ca_certsfile)。

## 平台 {#platforms}

| 平台 | 验证方式 | 可信证书 |
| -------- | ------------------ | -------------------------------------------------------------------------- |
| Windows | SChannel | Windows 证书存储 |
| macOS | Security.framework | 系统根证书和钥匙串，以及相应的信任设置 |
| Linux | rustls | 发行版的 CA 文件，例如 `/etc/ssl/certs/ca-certificates.crt` |

在 Windows 和 macOS 上，`vp` 无须额外配置即可信任已安装到系统存储的企业 CA。

## 添加 CA 证书 {#add-a-ca-certificate}

将 `NODE_EXTRA_CA_CERTS` 设为一个 PEM 文件。在所有平台上，`vp` 都会同时信任该文件中的证书和系统信任存储：

```bash
export NODE_EXTRA_CA_CERTS=/path/to/corporate-ca.pem
```

Node.js 也会将这些证书加入自己的默认 CA 列表，但此变量不会让 Node.js 信任系统存储。若要在 Node.js 自带的根证书之外同时信任系统 CA，请使用 [`--use-system-ca`](https://nodejs.org/api/cli.html#--use-system-ca) 或设置 `NODE_USE_SYSTEM_CA=1`。在默认设置下，仅安装在 macOS 钥匙串或 Windows 证书存储中的 CA 可能对 `vp` 有效，但在基于 Node.js 的工具中验证失败。

`SSL_CERT_FILE` 也指定一个 PEM 文件，但作用取决于平台：

- **Windows 和 macOS**：`vp` 同时信任该文件中的证书和系统存储。
- **Linux**：`SSL_CERT_FILE` 和 `SSL_CERT_DIR` 会替换系统存储，与 OpenSSL 和 curl 一致。`vp` 只信任这些位置和 `NODE_EXTRA_CA_CERTS` 提供的证书。

在 Linux 上，如果 `SSL_CERT_FILE` 或 `SSL_CERT_DIR` 没有提供任何证书（例如文件不存在），`vp` 就只信任 `NODE_EXTRA_CA_CERTS` 提供的证书。如果该变量也未提供证书，`vp` 就无法创建 HTTPS 客户端，每个请求都会失败，并报告指明 `SSL_CERT_FILE` 或 `SSL_CERT_DIR` 的错误。此时，下载文件或查询注册表的命令都会失败。如果[远程缓存](/guide/remote-caching)请求失败，`vp run` 会在本地运行任务。

在所有平台上，如果无法读取或解析 `SSL_CERT_FILE` 或 `NODE_EXTRA_CA_CERTS` 指定的文件，`vp` 就会打印警告并跳过该文件。

## 不含 CA 证书的镜像 {#images-without-ca-certificates}

某些精简的 Linux 镜像（例如 `debian:bookworm-slim` 和 `node:24-bookworm-slim`）不包含 `ca-certificates` 包。在 Linux 上找不到 CA 证书时，`vp` 会使用 `vp` 内置的 Mozilla 根证书快照。该列表可能与 Node.js 的列表不同，因此 `vp` 和基于 Node.js 的工具可能接受不同的证书链。Windows 和 macOS 上始终可用系统存储，因此这两个平台的构建不包含这些证书。

以下情况下，`vp` 不使用内置证书：

- 系统存储至少包含一张证书。
- 已设置 `SSL_CERT_FILE` 或 `SSL_CERT_DIR`。
- `NODE_EXTRA_CA_CERTS` 提供了证书。此时 `vp` 只信任该证书。

要改用发行版的信任存储，请安装 `ca-certificates` 包。

## 证书被拒绝 {#rejected-certificates}

`vp` 不会使用其他可信证书重新验证已被拒绝的证书。要诊断 TLS 问题，请设置 `VP_LOG=vp_shared=debug`。此时 `vp` 会在创建 HTTPS 客户端时记录以下消息：

- `added <count> extra root certs from <variable>`，当 `SSL_CERT_FILE` 和 `NODE_EXTRA_CA_CERTS` 提供证书时。
- `system CA store is empty; using the bundled Mozilla root certificates for TLS verification`，当 `vp` 使用内置证书时。

`VP_INSECURE_TLS=1` 会禁用证书验证。仅用于诊断问题，切勿在生产环境中使用。
