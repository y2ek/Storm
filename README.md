# 孤舟 · ADRIFT

![雨夜里的独木舟与海面闪电](cover.jpg)

[下载单文件试玩版](https://github.com/y2ek/Storm/raw/refs/heads/main/index.html) · [下载 1080p 立体声预览](https://github.com/y2ek/Storm/raw/refs/heads/main/Adrift.mp4)

用支持 WebGL 2 和浮点渲染的浏览器打开 `index.html`，点击「进入风暴」即可启用立体声。页面已经包含 Three.js、模型、着色器和音效程序，单独复制这一个文件即可离线运行。建议开启硬件加速。

全程约 24 秒。可以自由操控重心、划桨力度和视角，也可以不操作观看。最后一道近雷过后，划手会被横浪掀出船外，镜头跟着潜入水下。这个结局固定。画面含明亮闪电，右上角闪电按钮可减弱闪光。

## 操作

| 操作 | 桌面 | 触屏 |
| --- | --- | --- |
| 向左或向右倾身 | A、D 或左右方向键 | 按住左右箭头 |
| 加大划桨力度 | 按住空格 | 按住划桨 |
| 环顾 | 拖动画面，松开回正 | 拖动画面 |
| 暂停或继续 | P | 右上角暂停按钮 |
| 静音 | M | 扬声器按钮 |
| 全屏 | F | 浏览器支持时点全屏按钮 |
| 隐藏或显示界面 | H | — |
| 从头重播 | R | 结尾点击再次起航 |

## 修改与导出

视频 `Adrift.mp4` 使用 Git LFS 管理。如需在本地检出视频，安装 Git LFS 后在仓库中执行 `git lfs pull`。运行游戏无需下载视频。

在本目录用 Node.js 执行 `npm ci` 安装构建依赖，用 `npm run build` 重新生成独立的 `index.html`。首次打开已构建的作品无需安装依赖。

- `motion.js` 设定波浪采样、摄影机、雷击地点与落水时刻。`controls.js` 负责输入、暂停和重播。
- `ocean.js` 和 `spectrum.js` 分别模拟长涌浪和频谱风浪。`sky.js`、`weather.js`、`lightning.js`、`post.js` 处理体积云、雨、闪电和镜头效果。
- `canoe.js` 生成船体和划手。船桨脱手后按近似水位漂移。`sound.js` 用 Web Audio 合成风雨、雷声、木船声和水下气泡。
- 已安装 Chrome 时，执行 `npm test` 可检查桌面、模拟触屏、离线播放与重播。执行 `npm run record` 另需 FFmpeg，会生成无界面的 1080p 60 帧立体声预览 `Adrift.mp4` 和封面 `cover.jpg`。

Three.js 使用 MIT 许可，许可全文已附在独立页面中。
