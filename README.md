# 小鱿-HUD

一个用于守望先锋（Overwatch）的 Electron 透明叠加层（HUD）工具，带控制面板用于拖拽/排版图片图层、管理本地与远程（小鱿）预设，并通过全局快捷键控制 HUD 显隐。

作者 Bilibili： https://space.bilibili.com/73687595

## 功能亮点
- 透明置顶 HUD 叠加层，按屏幕比例渲染图层，且不拦截鼠标
- 控制面板工作区：拖拽、缩放、选中、置顶/置底、图层列表与状态栏
- 预设管理：
  - 本地预设：保存/列表/加载/删除，自动管理图片资产
  - 小鱿预设：启动时自动拉取远程社区皮肤（非官方），一键加载
- 图片来源支持：本地文件、`data:`、`http(s)://` 网络图片
- 全局快捷键切换 HUD 显隐（默认 `Alt+H`，可在面板中变更）
- 主题切换（暗/亮）、参照背景开关、赞赏支持弹窗

## 系统要求
- 操作系统：Windows 10/11
- Node.js：建议 18+（用于开发与打包）
- 网络：访问小鱿预设需要可用网络（接口：`https://ow.mapleqaq.top/api/hud/skin`）

## 快速开始（开发）
```bash
# 安装依赖
npm install

# 启动开发
npm start
```

## 打包发布（Windows）
```bash
# 生成 Windows 便携版可执行文件
npm run build:win
```
- 产物位于 `dist/`，示例：`dist\小鱿-HUD-0.0.2.exe`

## 使用说明
- 启动后会打开控制面板（HUD 默认隐藏）。
- 面板顶部可切换主题、打开赞赏支持弹窗。
- 在“工作区”：
  - 添加图片：点击“添加图片”或拖拽文件到画布
  - 选择图层：点击画布图层或图层列表
  - 拖拽/缩放：直接在画布上操作，支持“等比例缩放”开关
  - 前后顺序：使用“置顶/置底”，按 `zIndex` 重排
  - 参照背景：在“参照背景”开关中启用/关闭（来自 `asset/background.png`）
- 预设管理：
  - 本地预设：输入名称 → “保存画布为预设”；在列表中点击可加载；右侧“删除”可移除
  - 小鱿预设：切换到“小鱿预设”标签 → 点击列表项加载；网络错误会在面板提示
- HUD 显示：使用面板左侧的“HUD 显示”滑块或设置全局快捷键切换显隐
- 快捷键：在“快捷键”输入框中录入（例如 `Ctrl+Shift+X`），点击“应用”即可生效

## 预设文件格式（示例）
本地预设保存在 Electron 用户数据目录（`userData/presets`）中，结构如下：
```json
{
  "name": "我的预设",
  "width": 1920,
  "height": 1080,
  "layers": [
    {
      "id": 1693312345678,
      "src": "file:///C:/.../presets/assets/preset-16933.png",
      "x": 40,
      "y": 40,
      "width": 300,
      "height": 200,
      "opacity": 1,
      "zIndex": 0
    }
  ]
}
```
- 保存本地预设时，应用会把图片资产（本地文件或 `data:`）拷贝/写入到 `presets/assets` 并将 `src` 标准化为 `file://`。
- 加载时会保留 `file:/data:/http(s):` 的来源；其他相对路径会解析为 `presets/assets` 下的本地文件。

## 目录结构
```
E:\code\xiaoyou-HUD
├── asset\
│   ├── appreciation.png        # 赞赏支持图片
│   └── background.png          # 工作区参照背景
├── dist\                       # 打包输出（构建后）
├── main.js                     # 主进程：窗口、IPC、预设与设置管理
├── renderer-control\
│   └── index.html              # 控制面板 UI 与交互逻辑
├── renderer-hud\
│   └── index.html              # HUD 叠加层渲染器（接收组合并渲染）
├── presets\                    # 用户数据（开发态示例；实际位于 userData）
│   └── assets\                 # 预设图片资产
├── package.json                # 构建配置与脚本
└── settings.json               # 热键设置（位于 userData；本仓库示例）
```

## 数据与持久化
- 用户数据目录（Electron `userData`）：存放 `settings.json` 与 `presets/`
- 设置：当前全局快捷键，示例为 `Ctrl+D`
- 迁移：应用在启动时会尝试将旧版 exe 同目录的数据迁移至 `userData`

## 开发说明（技术概览）
- 主进程（`main.js`）
  - 创建 HUD 与控制面板窗口、注册全局快捷键、统一 IPC 处理
  - 本地预设：列表、保存（含资产复制与文件名规范化）、加载、删除（含资产清理）
  - 小鱿预设：启动时拉取，提供 `list-xiaoyou-presets`/`load-xiaoyou-preset` IPC
  - 组合下发：`apply-composition` → `HUD_COMPOSITION`（HUD 侧按屏幕比例渲染）
- 控制面板（`renderer-control/index.html`）
  - 使用 Moveable（CDN）实现拖拽/缩放，记录并实时应用图层属性
  - 管理本地/远程预设、主题、参照背景、快捷键录入与应用
- HUD 渲染器（`renderer-hud/index.html`）
  - 监听 `HUD_COMPOSITION`，按 `x/y/width/height/opacity/zIndex/src` 渲染图层

## 常见问题（FAQ）
- 小鱿预设无法加载/列表为空？
  - 检查网络连接；出现“服务器返回数据格式错误/解析失败/连接失败/请求超时”时会在面板提示
- 网络图片无法显示？
  - 本应用在两个窗口均设置 `webSecurity: false` 以允许跨域资源；请确保图片链接有效
- HUD 不响应快捷键？
  - 在面板重新录入并应用快捷键；特殊键位在 Electron Accelerator 中采用 `Ctrl/Shift/Alt/Super` 形式

## 安全与版权说明
- `webSecurity: false` 用于允许加载网络图片与跨源资源，请在可信来源下使用
- 使用的图片、皮肤需确保拥有合法版权或授权
- 小鱿预设为远程社区皮肤集合（非官方来源），请自行甄别并遵守版权

## 鸣谢
- [Electron](https://www.electronjs.org/)
- [Moveable](https://github.com/daybrush/moveable)
- [electron-builder](https://www.electron.build/)
- Trae AI（强力 IDE 与助手）
- JetBrains WebStorm（感谢支持）

## 许可证
- 本项目使用 MIT 许可证，可自由使用与二次开发