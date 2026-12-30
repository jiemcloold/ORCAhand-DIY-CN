# 来源与许可

感谢 ORCA 团队公布硬件设计、模型和软件。仓库根目录 MIT 许可适用于本项目新增代码。第三方代码、图形和品牌保留各自权利，本项目未获得官方背书。

| 来源 | 采用方式 | 主要改动 |
| --- | --- | --- |
| [orca_core 4d7cd9a](https://github.com/orcahand/orca_core/tree/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4) | [MIT 原文](vendor/core/LICENSE)，保留运行所需源码 | 飞特通信适配，省略上游开发环境和独立工具 |
| [orca_ui a1b9607](https://github.com/orcahand/orca_ui/tree/a1b9607b2dd621296662bf01780a10452891bd5c) | [MIT 原文](vendor/ui/LICENSE)，保留运行源码、界面资源和模拟样例 | 中文化、导航、维护与遥操入口、状态和安全提示，移除内置输入选项 |
| [orca_teleop 0a6b459](https://github.com/orcahand/orca_teleop/tree/0a6b459b1f387cc2eafe1025930cc04daee47d40) | 可选外部依赖，未打包其源码或环境 | 通过独立进程调用官方摄像头程序 |
| [orcahand_description 78580a5](https://github.com/orcahand/orcahand_description/tree/78580a550c30cf03e3d984380227eeeca4d06b26) | 可选外部模型，按上游 MIT 条款获取 | 不附带完整模型仓库 |
| [ORCA Hand by ORCA Dexterity, Inc.](https://github.com/orcahand/orcahand_hardware) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | 参考官方硬件清单，按国内采购经历补充规格、价格和说明，未打包整套 CAD |

前端和 Python 第三方依赖在安装时获取。版本见 vendor/ui/frontend/package-lock.json、requirements-backend.lock.txt 和 requirements-teleop.lock.txt。官方装配媒体由上游提供，外部服务可用性及资源许可由各自权利人决定。若另行分发构建产物、依赖或模型，请随附相应许可并核对分发条件。
