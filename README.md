# Relay · AI 项目跟进助手

[![CI](https://github.com/Liu-max-all/relay-followup/actions/workflows/ci.yml/badge.svg)](https://github.com/Liu-max-all/relay-followup/actions/workflows/ci.yml)
[![Deploy](https://github.com/Liu-max-all/relay-followup/actions/workflows/deploy.yml/badge.svg)](https://github.com/Liu-max-all/relay-followup/actions/workflows/deploy.yml)

在 React 工作台里粘贴群聊或会议记录，提取待办、负责人和截止时间。每条候选都带原话，可以编辑、取消选择，再保存到一个项目。空白的负责人或截止时间会标为「待确认」。

## 本地运行

团队版使用内置 SQLite，建议使用已验证的 Node.js 24。

```powershell
npm ci
npm run build
npm start
```

打开 `http://127.0.0.1:4173/` 后创建第一个管理员。首次设置时，可以选择把当前浏览器地址的旧项目、待办和提取历史导入团队。团队数据保存在本机服务的 `.data/relay.sqlite`。

如果 Windows 保留了默认端口，在 PowerShell 中执行 `$env:PORT = '5173'` 后再运行 `npm start`，然后打开 `http://127.0.0.1:5173/`。旧版浏览器工作区按地址保存。

## 角色与分配

| 角色 | 权限 |
| --- | --- |
| 管理员 | 创建和停用员工账号、变更角色、重置密码，并管理团队项目、待办和提取历史 |
| 项目负责人 | 管理团队项目、提取会议记录、分配和编辑待办 |
| 员工 | 查看分给自己的待办，勾选完成或重新打开 |

用管理员创建员工后，在新建待办或核对提取结果时选择「分配给员工」。点击右上角账号设置可修改密码或退出登录。切换为员工账号即可查看其个人任务页。

提取前可选择会议或群聊的实际记录日期，用来换算「周五前」和「月底前」等表达。核对时可调整具体截止日期，待办列表可按截止日期排序和筛选逾期。旧待办中的相对日期会保留原话并等待确认。同一项目的疑似重复任务会在核对时标出，可核对后手动勾选。

## 接入 DeepSeek

将 `.env.example` 复制为 `.env`，填入 `DEEPSEEK_API_KEY`，再重启本地服务。提取卡片会显示 `DeepSeek`。`DEEPSEEK_MODEL` 可选，默认 `deepseek-flash`。密钥由本地服务读取，前端只提交待提取的记录。每条模型结果都经过原文匹配，负责人和期限也需要在引文中出现。

没有配置密钥时，应用使用本地示例规则。打包后的 `dist/` 可作为独立静态体验版使用，数据存于浏览器。团队登录、共享数据和模型密钥由本机 Node.js 服务处理。

## 团队周报与风险预警

管理员和项目负责人在待办页能看到当前的风险条：逾期数量、3 天内到期的数量、负载最高的人。这些数字由服务端计算（`src/insights.mjs`），不经过模型，所以永远准确。

点「生成本周周报」会把**已经算好的统计**交给 DeepSeek 写成一段可复制的周报。没有配置密钥、或者模型超时/截断时，会自动改用本地规则拼出同样的要点，功能不中断。

## 验证

```powershell
npm test
npm run build
```

## 自动部署

推送到 `main` 就会触发 GitHub Actions，依次完成测试、构建和 Pages 发布：

- 在线体验：<https://liu-max-all.github.io/relay-followup/>
- `ci.yml`：每次 push 和 PR 跑测试 + 构建
- `deploy.yml`：push 到 `main` 后构建并发布到 GitHub Pages

Pages 上是浏览器静态体验版：项目、待办和历史都存在浏览器本地，不能多人共享，也没有 DeepSeek 抽取。团队登录、共享数据和模型密钥依赖本机的 Node.js 服务，需要 `npm start` 在本机运行才能用。

构建时 `base` 由工作流按仓库名自动计算（`/relay-followup/`），本地开发默认仍是 `/`，两者互不影响。
