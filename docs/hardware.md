# 从模拟体验到实机适配

## 配置分离

模拟入口是 `python -m console.app --mock --port 5003`。样例复制到 `runtime/mock/sample/`，使用模拟端口。模拟校准不代表真实行程。不要把它复制到其他目录。

实机默认配置位于 `runtime/models/v2/orcahand-right/`。只有确认硬件为 V2.1 飞特右手、并明确需要准备新配置时，才在根目录运行 `.venv/bin/python scripts/init_config.py`。脚本调用 Core 的 write_standalone_config 合并共享配置，仅生成 config.yaml，不连接设备，不生成校准，遇到非空目录即退出。直接复制上游单个 config.yaml 会缺少共享字段。

原作者沿用的旧关节范围、行程和校准参数与当前官方默认值有差异。每只手都要独立核对、张紧和校准。已有配置先离线备份整个目录，务必保留原版本信息。缺少或不完整的校准不应启用实物控制。备份只用于同一只手的对应硬件状态。

## 独立摄像头遥操依赖

仅用于后续开发，不影响模拟体验。官方遥操源码与模型由使用者按上游条款独立获取。先核对版本和路径，不要把现有目录覆盖掉。下列命令仅准备依赖，不启动摄像头或电机，从仓库根目录执行。

```bash
mkdir -p ../upstream-2026-12-01
git clone https://github.com/orcahand/orca_teleop.git ../upstream-2026-12-01/orca_teleop
git -C ../upstream-2026-12-01/orca_teleop checkout --detach 0a6b459b1f387cc2eafe1025930cc04daee47d40
git clone https://github.com/orcahand/orcahand_description.git vendor/models
git -C vendor/models checkout --detach 78580a550c30cf03e3d984380227eeeca4d06b26
uv venv --python 3.12 ../upstream-2026-12-01/orca_teleop/.venv
uv pip install --python ../upstream-2026-12-01/orca_teleop/.venv/bin/python -r requirements-teleop.lock.txt
../upstream-2026-12-01/orca_teleop/.venv/bin/python scripts/official_teleop.py --help
```

也可把本机仓库路径单独写入 runtime/teleop-path.txt（绝对路径或相对本仓库的路径）。安装时同步调整本地依赖清单中的可编辑路径，重启生效。不要提交本机路径。程序需要 macOS Terminal 以及用户授予的摄像头权限。

## 实物风险

- 按照硬件规格核对供电、风扇及急停方式。手指和腱绳周围留空，电源开关须触手可及。未经受控实机验收，不要让程序无人值守运行。
- 网页停止和独立程序退出都不等于物理断电。发出停止请求后，检查实际状态和终端结果。通信失效、持续出力或无法确认停止时，优先物理切断舵机电源。
- 网页控制失联约 10 秒会请求停止。电脑休眠、系统冻结和断线均会限制软件保护。独立程序接管串口后，网页停止读取实时温度，网页限流和失联保护不适用。关闭网页不会结束独立程序。
- 本版本不提供无人值守实物部署流程。确认实机验收前，请仅使用模拟版。
