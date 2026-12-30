# ORCAhand DIY CN

一只飞特版 ORCAhand V2.1 右手的国内采购记录和中文本地操作台。第一次复刻时，我花了 **3,647.30 元**，累计投入 **69 小时**。这里记录当时实际花费，家中已有工具没有另计。

**[下载 47 项采购记录与工时表](bom/ORCAhand-V2-CN.xlsx)** · [AI 部署说明](AGENTS.md) · [官方脚本对照](docs/official-scripts.md) · [上游与许可](THIRD_PARTY_NOTICES.md)

这是个人复刻项目，与 ORCA 官方团队没有隶属关系。硬件设计、控制算法和原版 UI 来自 [ORCA Hand](https://github.com/orcahand)。本项目整理国内采购规格，提供中文界面、维护流程、测试诊断、备份及独立摄像头启动适配。

## 先体验模拟版

**v0.1.0 是模拟验收预览版。** 已在 macOS、Python 3.12、Node.js 22.17 下安装、构建并检查七个页面。这个发布版本没有完成实机运动、实物校准和摄像头联调。请先拔下机械手 USB 和电源。模拟模式使用官方生成的假数据，不启动外部摄像头遥操。

想让 AI 帮忙，可以把下面这段发给有终端权限的助手。

> 请在新的本地目录中部署 https://github.com/jiemcloold/ORCAhand-DIY-CN 。先读 AGENTS.md 和 README.md，检查平台、依赖和已有文件，按文档完成基础安装、测试并启动模拟版。不要连接设备、使用摄像头、写入实机配置、上传日志或执行任何电机操作。告诉我访问地址、验证结果和停止方式。

手动安装需要 Git、uv、Python 3.12 和 Node.js 22.17（含 npm）。以下命令在 macOS 终端运行。

```bash
git clone https://github.com/jiemcloold/ORCAhand-DIY-CN.git
cd ORCAhand-DIY-CN
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements-backend.lock.txt
npm --prefix vendor/ui/frontend ci
npm --prefix vendor/ui/frontend run build
.venv/bin/python -m pytest -q tests
.venv/bin/python -m console.app --mock --port 5003
```

打开 [本机模拟操作台](http://127.0.0.1:5003)，应看到“模拟模式”。依次检查设备总览、装配维护、手动控制、测试诊断、动作库、摄像头遥操、设置日志。摄像头页在模拟模式下只显示说明。终端按 Ctrl+C 退出。后续在仓库根目录执行最后一条命令即可。部分官方装配媒体需要联网。

## 采购时先核对

- 表中的金额是当时整笔支出，数量沿用原记录。安装数量、包装数量和最小起订量可能不同。先看备注，再按规格搜索。
- 留下了可按商品 ID 定位的淘宝链接，分享口令、短链和跟踪参数已移除。商品价格、库存及选项需自行核对。
- 作者使用飞特右手、17 个舵机、独立供电的风扇。供电和接线请核对实际硬件及[官方设计](https://github.com/orcahand/orcahand_hardware)，不要依据价格表接线。

## 实物适配与限制

涉及硬件的源码供有经验的开发者检查。**本版本不提供实机验收结论。** 左手、其他舵机、Windows 和 Linux 未验证。请阅读[配置与安全边界](docs/hardware.md)，尤其注意独立遥操不继承网页电流上限，关闭网页也不会停止独立进程。

反馈时请提供软件版本、操作系统、复现步骤和脱敏后的错误摘要。请勿上传个人校准、完整日志、包含本机路径的截图或设备标识。

代码与文档分别见 [MIT](LICENSE) 和 [CC BY 4.0](LICENSE-DOCS.md)。第三方文件保留原许可。
