# 常见问题排查

## macOS 打开提示「文件已损坏」

**这不是文件真损坏。** APP 没有 Apple 签名，从浏览器下载后会被 macOS 打上隔离标记（quarantine），Gatekeeper 验证失败就误报「已损坏」。

### 解决（二选一）

**方法 1：终端一行命令**

```bash
xattr -cr "/Applications/端坐小管家 FocusGuard.app"
```

如果 app 还在下载目录，把路径换成实际位置。

**方法 2：右键打开**

在访达里右键点 app → 打开 → 弹窗里再点一次「打开」。之后就能正常双击。

### 验证文件是否真的损坏

Release 附件上传前做过 sha256 校验，确认与本地修复版一致。如果上面两个方法都无效，先验证 zip：

```bash
unzip -t FocusGuard-1.0.1-arm64-mac.zip
```

输出 `No errors detected` 就是完好的，重新解压即可。若报错，说明下载中断，重新下载。

## 摄像头权限

首次启动会请求摄像头权限，点「允许」。如果误点了「拒绝」：
系统设置 → 隐私与安全性 → 摄像头 → 找到 FocusGuard → 打开开关。

## 检测报错 Packet timestamp mismatch

已修复（v1.0.1）。如果从旧源码运行仍报错，把 `src/renderer/js/detector.js` 的 `_loop()` 里局部 `let ts = 0` 改为实例级 `this._lastTs` 持续累加。
