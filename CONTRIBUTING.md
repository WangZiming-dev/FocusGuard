# 贡献指南

欢迎来改 FocusGuard。不用拘束，issue、PR、想法都算贡献。

## 开发前

1. Node.js 18+（推荐 20/22）
2. `git clone <你的仓库地址>` 然后 `cd FocusGuard`
3. `npm install` —— 会自动准备 MediaPipe WASM 并下载两个 landmark 模型（约 9 MB）
4. `npm run check` 语法自检
5. `npm start` 启动

模型下载失败就手动跑 `npm run setup:assets`。资源没准备好时应用会进引导模式，不会崩。

## 代码怎么放

```
src/main/          主进程：窗口、IPC、通知、托盘、本地协议
src/preload/       安全 API 白名单（contextBridge）
src/renderer/js/   渲染进程：检测、训练、页面逻辑
  detector.js      特征抽取 + 规则引擎 + 模型推理
  mlp.js           本地 TinyMLP，纯 JS 实现
  pages/           六个页面各一个文件
```

改主进程要同步看 `src/preload/preload.js`，新增 IPC 必须走白名单，别在渲染进程直接摸 Node API。

## 提交规范

```
feat: 新功能
fix: 修 bug
docs: 文档
style: 样式调整
refactor: 重构
test: 测试
chore: 杂项
```

例子：`fix: 修正离屏判定的冷却时间计算`

## PR 检查清单

- [ ] `npm run check` 通过
- [ ] 没有把本地绝对路径、个人信息、训练数据写进代码
- [ ] 新增依赖说明为什么需要，优先零依赖
- [ ] 改动涉及检测逻辑时，说明用什么场景验证的
- [ ] 一个 PR 做一件事，别把重构和功能混一起

## 报告问题

issue 里带上：系统版本、Node 版本、复现步骤、控制台报错（Help 页面可以复制诊断信息）。涉及摄像头权限的问题，先确认系统设置里已经给 Electron 授权。

## 隐私底线

这是给普通人用的本地工具。任何改动都不能把摄像头画面、特征数据、训练样本偷偷发到外部。新增网络请求一律要写清楚用途，并且默认关闭。
