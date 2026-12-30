# 在 macOS 上运行中文操作台

[返回首页](../README.md) · [给 AI 的部署说明](../AGENTS.md) · [实机配置与安全](hardware.md)

只想看采购清单？[直接下载 Excel](https://github.com/jiemcloold/ORCAhand-DIY-CN/releases/download/v0.1.0/ORCAhand-V2-CN.xlsx)，无需安装。

## 首次安装

以下步骤只启动模拟模式。先断开机械手 USB 和电源，无需摄像头、遥操模型或个人校准文件。Windows 和 Linux 尚未验证。

准备好 Git、uv、Python 3.12 和 Node.js 22.17（含 npm）。打开终端，在准备存放项目的目录执行以下命令。已有仓库可直接进入根目录，从创建虚拟环境开始，先确认不会覆盖已有环境。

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

## 验证与退出

打开 [本机模拟操作台](http://127.0.0.1:5003)，应看到“模拟模式”。依次检查设备总览、装配维护、手动控制、测试诊断、动作库、摄像头遥操、设置日志。摄像头页在模拟模式下只显示说明。终端按 Ctrl+C 退出。后续在仓库根目录执行最后一条命令即可。部分官方装配媒体需要联网。

## 遇到问题

- **页面打不开**　先看终端里服务是否仍在运行。若 5003 端口被占用，换一个空闲端口，并同步修改浏览器地址。
- **页面空白**　检查前端构建是否成功，以及 `vendor/ui/orca_ui/webui/index.html` 是否存在。
- **没有显示模拟模式**　按 Ctrl+C 停止服务，检查启动命令是否带有 `--mock`。不要连接实物来排查。

如果仍有问题，请在 [Issues](https://github.com/jiemcloold/ORCAhand-DIY-CN/issues) 提供版本、系统、复现步骤和脱敏错误摘要。请勿上传个人校准、完整日志、设备标识或带有本机路径的截图。
