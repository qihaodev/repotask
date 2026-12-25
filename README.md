# RepoTask

面向独立项目和 pnpm 工作区的命令行任务执行器。用 `task exec` 组合包内任务，用 `task workspace` 并行运行各子包的脚本，在同一棵任务树中查看进度、输出和失败位置。

[快速开始](#快速开始) · [工作区演示](#工作区演示) · [内置任务](#内置任务) · [自定义任务](#自定义任务) · [外部命令](#外部命令)

## 快速开始

需要 **Node.js 26+** 和 **pnpm 12+**。RepoTask 从 GitHub 源码构建，安装前在项目根目录的 `pnpm-workspace.yaml` 中允许该仓库执行构建脚本：

```yaml
allowBuilds:
  "@qihaodev/repotask@git+https://github.com/qihaodev/repotask.git": true
```

然后安装 RepoTask：

```sh
pnpm add -D github:qihaodev/repotask
```

在已有 `tsconfig.json` 的项目中，安装示例所需的工具，依次执行类型检查、代码检查和测试：

```sh
pnpm add -D typescript oxlint vitest
pnpm exec task exec typecheck,oxlint:check,vitest
```

`exec` 按逗号分隔的任务列表顺序执行。任一步失败，后续任务不再执行。

## 工作区演示

在 pnpm 工作区中，可以把上面的检查组合写入各子包的 `package.json`：

```json
{
  "scripts": {
    "check": "task exec typecheck,oxlint:check,vitest"
  }
}
```

在工作区根目录运行：

```sh
pnpm exec task workspace check
```

**包间并行，包内串行。** RepoTask 跳过当前包和未定义 `check` 的子包。某个包失败不会中断其他包；所有包执行结束后，只要有一个失败，工作区命令就以非零状态码退出。

根项目和子包使用同一版本的 RepoTask 时，交互式终端会将嵌套任务合并到同一棵任务树中。

<img src="assets/showcase.gif" width="520" alt="根项目检查完成后，api、shared 和 web 三个子包并行执行各自的检查任务" />

## 内置任务

内置任务调用项目中已安装的工具，无需编写 RepoTask 配置。

| 工具       | 任务                             | 用途                                             |
| ---------- | -------------------------------- | ------------------------------------------------ |
| TypeScript | `typecheck`                      | 使用当前包的 `tsconfig.json` 运行 `tsc --noEmit` |
| Vitest     | `vitest`                         | 运行一次测试，不进入监听模式                     |
| Oxlint     | `oxlint:check`、`oxlint:fix`     | 检查或修复代码                                   |
| Oxfmt      | `oxfmt:check`、`oxfmt:fix`       | 检查或格式化代码，不含工作区子包                 |
| Prettier   | `prettier:check`、`prettier:fix` | 检查或格式化代码                                 |
| StyLua     | `stylua:check`、`stylua:fix`     | 检查或格式化 Lua 代码                            |

## 自定义任务

在项目目录或工作区根目录创建 `repotask.config.ts`。固定命令可以直接声明为对象；需要读取当前包信息时，使用同步函数返回命令。以下示例适用于声明了 `"type": "module"` 的项目：

```ts
import { defineConfig } from "@qihaodev/repotask";

export default defineConfig({
  tasks: {
    "test:unit": { executable: "vitest", args: ["run", "unit"] },
    project(context) {
      return {
        executable: "node",
        args: ["-e", "console.log(process.argv[1])", context.project.name],
      };
    },
  },
});
```

自定义任务可以单独运行，也可以与内置任务组合：

```sh
pnpm exec task exec project
pnpm exec task exec typecheck,test:unit
```

### 配置规则

- **命名**：自定义任务不能与内置任务重名。
- **命令**：`executable` 指定可执行文件，`args` 为参数数组，默认为 `[]`。使用 `env` 覆盖环境变量。
- **工作目录**：`cwd` 默认为当前包目录。即使共享同一份配置，相对路径也以当前包目录为基准。
- **配置查找**：从当前包向上查找到工作区根目录，只加载最近的 `repotask.config.ts`，不合并配置。
- **加载时机**：只有按名称执行任务时才加载配置。`workspace` 直接调用子包脚本，脚本中的 `task exec` 可自行加载配置。

> Node.js 会直接执行配置文件，不做类型检查。请仅使用可信配置，并避免使用需要编译转换的 TypeScript 语法。

## 外部命令

临时运行外部命令时，无需注册任务。将命令和参数放在 `--` 后，用 `--name` 指定显示名称：

```sh
pnpm exec task exec --name=build -- node scripts/build.js
```

RepoTask 逐个传递参数，不会将它们拼接成 Shell 表达式。单独运行外部命令时不会加载项目配置。

## 许可证

[MIT](LICENSE)
