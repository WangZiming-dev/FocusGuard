<p align="center">
  <img src="build/icon-source/icon-clean.png" width="180" alt="端坐小管家 FocusGuard 图标">
</p>

<h1 align="center">端坐小管家 FocusGuard 🪑</h1>

<p align="center">
  <img src="https://img.shields.io/badge/Electron-28-47848F?logo=electron&logoColor=white" alt="Electron 28">
  <img src="https://img.shields.io/badge/MediaPipe-Tasks%20Vision-009688" alt="MediaPipe">
  <img src="https://img.shields.io/badge/许可证-MIT-green" alt="MIT License">
  <img src="https://img.shields.io/badge/联网-运行时零联网-orange" alt="离线运行">
</p>

<p align="center">
  纯本地运行的坐姿与专注状态监测桌面应用。摄像头 + MediaPipe + 本地可训练 MLP，<br>
  <strong>运行时零联网</strong>，图像、模型、记录全部只存在你自己电脑里。
</p>

---

## 为什么做这个

写作业坐久了不自觉就趴下去了，提醒自己坐直这件事，交给程序更靠谱。

FocusGuard 用摄像头实时看你的姿态：驼背、前倾、歪斜、离席、低头、离屏、长时间开小差，都会提醒。Webcam 画面只在内存里过一遍，只提取数值特征，不保存原始帧，不上传任何东西。

它还能训练你自己的模型。采集一批样本、打标签、训练、看混淆矩阵、一键切换——整套流程都在本地浏览器里跑。

## 功能

| 能力 | 说明 |
| ---- | ---- |
| 实时检测 | 驼背、前倾、歪斜、离席、低头、离屏、长时间开小差 |
| 实时提醒 | 桌面弹窗 + 本地合成提示音 + 系统通知，可任意组合 |
| 专注计时 | 番茄钟（25 / 45 / 60 分钟），环形进度、暂停 / 重置、完成后提示休息 |
| 护眼提醒 | 20-20-20：监测期间定时提醒看向远处，间隔和时长可配 |
| 今日时间线 | 把当天提醒按时间画成彩色条 |
| 每日目标 | 专注度目标进度 + 连续达标天数 + 近 7 天周小结 |
| 可配置 | 每类异常阈值、判定秒数、冷却时间、每小时上限、稍后提醒 |
| 本地训练 | 采集 → 标注 → 训练 → 评估（混淆矩阵）→ 启用/切换模型 |
| 数据管理 | 历史记录、抓拍缩略图、搜索、备注、CSV 导出、按天清理 |
| 数据统计 | 今日专注度、提醒次数、时段分布、类型分布、7 天趋势 |
| 外观 | 浅色 / 深色 / 跟随系统，命令面板（⌘K），预览画面可模糊 |
| 完全离线 | 运行时不请求任何外部服务，数据只在 `userData` 目录 |

## 快速开始

需要 Node.js 18+。

```bash
git clone https://github.com/WangZiming-dev/FocusGuard.git
cd FocusGuard
npm install       # 自动准备 MediaPipe WASM 并下载两个 landmark 模型（约 9 MB）
npm start
```

首次点「开始监测」时允许摄像头权限 → 坐端正 → 点「校准坐姿」→ 完成。

- 语法自检：`npm run check`
- 资源重新准备：`npm run setup:assets`（模型下载失败时用）

> 模型下载走 Google Storage。如果网络不通，手动把 `face_landmarker.task` 和 `pose_landmarker_lite.task` 放进 `assets/models/` 即可，应用会正常启动。

### 桌面 APP

不想装 Node，直接去 [Releases](../../releases) 下载打包好的版本：

- **macOS Apple 芯片（M1/M2/M3/M4/M5）**：`*-arm64.dmg`（推荐），或 `*-arm64-mac.zip`
- **macOS Intel**：`*-x64.dmg`（推荐），或 `*-x64-mac.zip`
- **Windows**：`.exe` 安装包

macOS 首次打开提示「来自身份不明的开发者」时，**右键图标 → 打开 → 再点打开**。项目没有购买 Apple 开发者签名。

## 怎么用

1. 打开「实时监控」，点开始监测，允许摄像头权限。
2. 坐直，点「校准坐姿」建立你自己的基准。
3. 在「设置」里调阈值、提醒方式和冷却时间。
4. 想更准就去「训练管理」采集样本、打标签、训练模型，然后启用它。
5. 「数据统计」和「历史记录」看效果。

快捷键：`⌘K / Ctrl+K` 命令面板，`Ctrl/Cmd + 1~6` 切页面，`S` 稍后提醒。

## 技术架构

**画面处理**：`getUserMedia` 的视频帧送进 MediaPipe FaceLandmarker（478 点）和 PoseLandmarker（33 点），只提取数值特征（脸部中心、面积、眼线倾角、俯仰/偏航指数、肩线、头肩距离等）。原始帧不落盘。

**两套判定引擎**：

- 内置规则引擎：以校准时的姿态为基准，各维度偏离超过阈值就判定异常。
- 本地 MLP：14 维特征 → 24 神经元隐藏层 → 8 类 Softmax，Adam 优化，浏览器里训练，模型以 JSON 存本地，一键切换。

**稳定性**：连续 N 帧异常才判定（默认 5 帧）；离席、走神按秒数累计；同类提醒有冷却和每小时上限。

**打包**：`extraResources` 把模型和 WASM 放到 `Resources/fg-assets/`，主进程用 `focusguard://` 自定义协议映射给渲染进程，asar 打包后照样能加载。

## 项目结构

```
FocusGuard/
├── package.json                  # 依赖 + electron-builder 打包配置
├── LICENSE / CONTRIBUTING.md / CHANGELOG.md
├── assets/                       # 随包分发的本地模型资源
│   ├── models/*.task             # MediaPipe 人脸 / 姿态 landmark 模型
│   └── wasm/*                    # MediaPipe WASM 运行时
├── build/                        # 图标资源
│   ├── icon-source/icon-clean.png
│   └── icon.icns / icon.ico / icon.png
├── scripts/
│   ├── setup-assets.js           # 准备 WASM + 下载模型
│   ├── make-icons.py             # 由源图生成全平台图标
│   └── check.js                  # 语法自检
└── src/
    ├── main/
    │   ├── index.js              # 窗口 / 协议 / IPC / 通知 / 弹窗 / 托盘
    │   ├── persistence.js        # 本地存储
    │   └── constants.js          # 状态定义与默认设置
    ├── preload/preload.js        # contextBridge 安全 API 白名单
    └── renderer/
        ├── index.html            # 六大页面骨架
        ├── css/                  # 样式
        ├── vendor/               # MediaPipe bundle
        └── js/
            ├── detector.js       # ★ 检测引擎
            ├── mlp.js            # ★ 本地 TinyMLP
            ├── alerts.js         # 提醒去重与限频
            ├── charts.js         # 零依赖 Canvas 图表
            └── pages/            # 六个页面
```

## 数据存在哪

所有文件在 Electron 的 `userData` 目录：

- macOS：`~/Library/Application Support/端坐小管家 FocusGuard/`
- Windows：`%APPUSERDATA%\端坐小管家 FocusGuard\`

```
settings.json     # 设置与坐姿基准
records.json      # 提醒记录
dataset/*.json    # 训练样本（特征 + 标签 + 图片路径）
dataset/images/   # 训练图片
models/*.json     # 训练好的模型
snapshots/        # 异常抓拍
```

设置页有「打开数据目录」按钮。卸载应用不会自动删这些文件，需要你自己处理。

## 打包

```bash
npm run dist        # 全平台
npm run dist:mac    # macOS dmg + zip
npm run dist:win    # Windows nsis + zip
npm run dist:linux  # Linux AppImage
```

图标改完重新生成：`python3 scripts/make-icons.py`（需要 Pillow，macOS 还需要 `iconutil`）。

## 边界说明

- 识别依赖光线和摄像头角度，光照不足或只拍到半张脸会明显变差；重新校准或训练自己的模型能改善。
- 「视线方向」是用头部俯仰/偏航指数近似，不是真正的眼球追踪。
- 专注度统计基于当前会话的逐帧累计，退出程序后从零开始。
- 这是学习习惯辅助工具，不是医疗或人体工学诊断设备。

## 贡献

看 [CONTRIBUTING.md](CONTRIBUTING.md)。issue 和 PR 都欢迎。

## 许可

MIT © 2026 小码同学。第三方组件见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
