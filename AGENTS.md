# 帮用户部署 ORCAhand DIY CN

## 默认任务是安全地跑通模拟版

1. 先读 README.md、docs/installation.md、docs/hardware.md 和 versions.json。报告系统、CPU、Python、Node、uv 版本。当前验证基线为 macOS、Python 3.12、Node.js 22.17。其他平台先报告差异，不擅自改系统设置或放宽依赖。macOS 的 Terminal 和 fcntl 是当前实现的一部分。
2. 在仓库根目录工作，先检查 git status、现有 .venv、runtime 和端口。不要重置已有工作区、覆盖虚拟环境、改桌面启动项或结束占用端口的进程。已有安装先核对版本和路径。新安装按 docs/installation.md 顺序执行，基础版不需要额外模型或遥操仓库。
3. 只运行 tests/ 下的模拟测试。先 npm ci，再构建前端，最后以 --mock 启动。只监听 127.0.0.1。不要使用 vendor 中的原生 CLI 代替本仓库入口。缺包先检查 Python 和虚拟环境，前端空白先检查 vendor/ui/orca_ui/webui/index.html 是否已构建。
4. 验证 /api/console/health 的 mock 为 true，页面显示“模拟模式”，有七项导航，摄像头页没有启动实物按钮。绝不把模拟成功表述成实机通过。给用户访问地址和退出方式。若为临时测试，停止自己创建的服务。
5. 如果用户只要买零件，直接看 bom/ORCAhand-V2-CN.xlsx，区分实付、随附、备选与实际用量。无需安装任何软件。

## 哪些是原作者个人选择

- 飞特右手 V2.1、17 个舵机、风扇独立电池盒是原作者的组合。不能推断另一只手的型号、接线、电源、方向、行程、零位和温度条件相同。硬件版本不符时停止实机部署并说明差异。
- 网页端默认 900 mA 是项目设置，不能据此认定任何设备都适用。独立程序还有自己的配置。不得为消除报错提高限流、解除保护、绕过卸力检查或跳过校准。
- runtime 是本机私有目录。vendor/ui/orca_ui/mock/model 是上游生成的模拟样例，严禁复制到实机目录。原作者的校准与历史参数不随仓库分发。
- 不要搜索或上传用户电脑中的密钥、购买记录、设备序列号、原始运行日志或校准。分享故障信息前先移除绝对路径、用户名、地址、令牌和影像。

## 实机与更新

仅在设备所有者明确请求后讨论实机。每次需要接入设备、打开摄像头、通电、使能、改写舵机、张紧、校准或运动前，确认具体动作、操作者在场和物理断电措施。默认停在模拟验收。不要自行执行实机测试循环或远程运动。

更新前先保护 runtime 并检查本地改动。不得用示例数据覆盖旧配置，不得静默升级官方版本。官方依赖和本地改动见 THIRD_PARTY_NOTICES.md。可选遥操路径见 docs/hardware.md。独立程序运行时不可同时用另一个进程占用串口。

## 开发检查

- console/app.py 管理会话与任务，console/safety.py 管理网页侧保护，console/original_teleop.py 交接独立程序。主要界面在 vendor/ui/frontend/src/App.tsx。
- 修改翻译后在仓库根目录执行 python3 scripts/build-translations.py 与 node scripts/check-translations.cjs，再构建前端并运行测试。翻译只涉及显示文本。
- 提交前逐项检查 git diff --cached、git ls-files 和新增二进制文件。不要强制加入忽略文件、完整官方仓库、开发备份、运行目录或本机环境。公开版本不包含手套接入或 Windows 开发包。
