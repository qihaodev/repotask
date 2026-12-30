# RepoTask

面向独立项目和 pnpm 工作区的命令行任务执行器。
用 `task exec` 在包内依次执行任务，用 `task workspace` 在子包间并行运行同名脚本。
在交互式终端里，可以从同一棵任务树查看进度、输出和失败位置。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/showcase-dark.webp">
  <img src="assets/showcase-light.webp" width="100%" alt="RepoTask 终端演示：api、shared 和 web 三个包并行执行，各包依次完成类型检查、代码检查和测试。">
</picture>

[快速开始](#快速开始) · [内置任务](#内置任务) · [工作区](#工作区) · [自定义任务](#自定义任务)

## 快速开始

需要 **Node.js 26+** 和 **pnpm 12+**。RepoTask 从 GitHub 源码构建。
安装前，在项目根目录的 `pnpm-workspace.yaml` 中允许该仓库执行构建脚本：

```yaml
allowBuilds:
  '@qihaodev/repotask@git+https://github.com/qihaodev/repotask.git': true
```

在已有 `package.json` 的项目中安装。若要将依赖添加到工作区根包，改用 `pnpm add -Dw`。

```sh
pnpm add -D github:qihaodev/repotask
```

以 Oxlint 和 Oxfmt 为例，安装两个工具后，依次检查代码和格式：

```sh
pnpm add -D oxlint oxfmt
pnpm exec task exec oxlint:check,oxfmt:check
```

把常用的任务组合写入 `package.json`：

```json
{
  "scripts": {
    "check": "task exec oxlint:check,oxfmt:check",
    "fix": "task exec oxlint:fix,oxfmt:fix"
  }
}
```

```sh
pnpm check  # 检查代码和格式
pnpm fix    # 自动修复并格式化，会修改文件
```

## 内置任务

内置任务调用项目中已安装的工具，无需编写 RepoTask 配置。
`exec` 接收逗号分隔的任务名，逗号两侧不加空格。启动前会解析整份列表，
有未知任务时一个也不会启动。执行中一旦失败，后续任务不再运行。

| 工具       | 任务                             | 用途                                |
| ---------- | -------------------------------- | ----------------------------------- |
| TypeScript | `typecheck`                      | 按当前包的 `tsconfig.json` 检查类型 |
| Vitest     | `vitest`                         | 运行一次测试                        |
| Oxlint     | `oxlint:check`、`oxlint:fix`     | 检查或修复代码                      |
| Oxfmt      | `oxfmt:check`、`oxfmt:fix`       | 检查或格式化代码                    |
| Prettier   | `prettier:check`、`prettier:fix` | 检查或格式化代码                    |
| StyLua     | `stylua:check`、`stylua:fix`     | 检查或格式化 Lua 代码               |

在工作区中，Oxlint、Oxfmt、Prettier 和 StyLua 任务会排除当前包下的其他工作区包。

## 外部命令

把命令放在 `--` 后，可用 `--name=名称` 指定显示名称。例如，类型检查通过后才构建：

```sh
pnpm exec task exec --name=build typecheck -- node scripts/build.js
```

RepoTask 逐个传递参数，不会将它们拼接成 Shell 表达式。
省略任务列表时只运行外部命令，不加载 `repotask.config.ts`。

## 工作区

`workspace` 接收的是 **`package.json` 脚本名**，不是 RepoTask 任务名。
子包可以沿用已有的 `check` 脚本，也可以使用[快速开始](#快速开始)中的定义。
确保子包能调用所需的工具，然后在工作区根目录运行：

```sh
pnpm exec task workspace check
```

- **范围**：只在当前包的子包中运行，跳过未定义 `check` 的包。根包需要单独检查。
  脚本名后的参数会传给各子包脚本。
- **并行**：各子包同时运行，单个包失败不会中断其他包。
  所有脚本结束后，只要有一个失败，命令就以非零状态退出。
- **展示**：根包和子包使用同一版本的 RepoTask 时，交互式终端会合并嵌套任务树。

## 自定义任务

在当前包或工作区根目录创建 `repotask.config.ts`。以下示例适用于声明了
`"type": "module"` 的项目。固定命令直接写成对象；需要当前包信息时，用同步函数返回命令。

> Node.js 直接执行配置文件，不做类型检查。只使用可信配置，避免需要编译转换的 TypeScript 语法。

```ts
import { defineConfig } from '@qihaodev/repotask';

export default defineConfig({
  tasks: {
    version: { executable: 'node', args: ['--version'] },
    project(context) {
      return {
        executable: 'node',
        args: ['-e', 'console.log(process.argv[1])', context.project.name],
      };
    },
  },
});
```

```sh
pnpm exec task exec version,project
```

- **查找**：从当前包向上查找到工作区根目录，只加载最近的一份配置，不合并。
  `workspace` 本身不加载配置，子包脚本中的 `task exec` 按名称执行任务时才加载。
- **命名**：任务名不能全为空白、以 `-` 开头、包含逗号或与内置任务重名。
- **命令**：`executable` 指定可执行文件，`args` 为字符串数组，默认 `[]`。用 `env` 覆盖环境变量。
- **目录**：`cwd` 默认为当前包目录。相对路径以当前包为基准，而不是配置文件所在目录。

## 许可证

[MIT](LICENSE)
