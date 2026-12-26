# RFC：在 `VP_USER_AGENT` 中报告 `command/create`

## 动机

[Issue #3589](https://github.com/voidzero-dev/vite-plus/issues/3589) 提出，初始化工具如何区分 `vp create vue` 和 `vp dlx create-vue`。使用 `vp create` 时，初始化工具可以把安装提示和最后的操作说明交给 Vite+。使用 `vp dlx` 时，这些步骤由初始化工具自行处理。

之前，这两个命令都会设置 `VP_USER_AGENT=vp/<version>`。无论哪种情况，包管理器都可能替换 `npm_config_user_agent` 并报告 `npm_command=dlx`。

## 设计

在 `VP_USER_AGENT` 中预留一个以空格分隔的 `command/<name>` 字段。只有 `vp create` 会为其模板和生成器追加这个字段。

| 调用方式 | 初始化工具看到的值 |
| ------------------- | ----------------------------- |
| `vp create vue`     | `vp/1.11.1 command/create`    |
| `vp dlx create-vue` | `vp/1.11.1`                   |

第一个字段标识运行命令的 CLI，如果全局 CLI 将执行委托给项目本地的 CLI，则标识后者。命令字段不包含参数、包名或路径。此更改不会影响 `npm_config_user_agent` 和 HTTP 请求头。

### 委托和继承

每次调用 `vp`、`vpr` 或 `vpx` 都会将 `VP_USER_AGENT` 重置为 `vp/<version>`。JavaScript CLI 会为 `vp create` 追加 `command/create`。本地生成器继承该值。

对于远程模板，`vp create` 会向自己的 `dlx` 入口点传递一个私有标志。该标志告知 `dlx` 在运行模板前恢复 `command/create`。若模板自行启动 `vp dlx`，则那次调用会继承相同的值，但不会收到该标志。

### 该信号的局限

`command/create` 表示启动当前进程或其任一祖先进程的最近一条显式 Vite+ 命令是 `vp create`。

- 如果外层初始化工具通过 `vp dlx` 启动另一个初始化工具，内层初始化工具只会看到 `vp/<version>`。使用 `npx` 或 `pnpm dlx` 时，内层初始化工具会继承 `command/create`。
- 进程的存活时间可能比模板更长。例如，模板打开的编辑器可能将 `command/create` 传递给它的终端。新调用的 `vp` 会为自己的子进程重置该值。

### 读取该值

读取第一个字段来获取产品和版本。按完整字段匹配 `command/create`，忽略未知字段。

```js
const fromCreate = process.env.VP_USER_AGENT?.split(' ').includes('command/create') ?? false;
```

如果该字段不存在（包括使用旧版本时），请保留初始化工具惯用的默认设置。始终尊重用户的显式选择。该字段无法保证 Vite+ 会安装依赖或安装一定成功。

## 先例和备选方案

[npm](https://docs.npmjs.com/cli/v11/using-npm/config/#user-agent) 在用户代理中包含 `workspaces/false` 等执行上下文信息。[AWS CLI](https://github.com/aws/aws-cli/blob/2.15.0/tests/unit/customizations/test_commands.py#L213-L222) 用 `command/s3.cp` 表示 `aws s3 cp`。Vite+ 通过环境在本地提供该字段。

如果采用专用的 `VP_CREATE` 或通用的 `VP_COMMAND`（类似 [pnpm 的 `npm_command`](https://pnpm.io/cli/run#environment)），每次新调用都需要重置第二个变量。扩展 `VP_USER_AGENT` 可以将版本与命令放在一起。比较整个字符串的使用方必须改为读取各个字段。

## 后续工作

CLI 不会输出以下值。目前还没有已知的使用方需要它们。

| 调用方式 | 将来可能使用的值 |
| ----------------------------- | --------------------------- |
| `vp dlx create-vue`           | `vp/1.11.1 command/dlx`     |
| `vp exec eslint`              | `vp/1.11.1 command/exec`    |
| `vp run build` 或 `vpr build` | `vp/1.11.1 command/run` |
| `vp migrate`                  | `vp/1.11.1 command/migrate` |
| `vp format src`               | `vp/1.11.1 command/fmt`     |
| `vp -C app i`                 | `vp/1.11.1 command/install` |
| `vp pm list`                  | `vp/1.11.1 command/pm`      |
| `vpx script.ts`               | `vp/1.11.1 command/vpx`     |

添加更多名称之前，先解决以下问题。

- 如果命令移位或改名，哪些名称可以保持稳定？`vp node` 应该报告 `node` 还是 `env`？`vp pm list` 应该报告命令组还是子命令？
- 任务运行器不启动新的 CLI 进程就运行 `vp build` 这类命令时，应该如何标识命令？
- 如何让所有子进程收到正确的值？使用 `spawn` 或 `spawn_blocking` 创建的 Tokio 任务不会继承任务局部状态。
