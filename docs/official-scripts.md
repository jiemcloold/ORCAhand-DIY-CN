# 操作台与官方脚本对照表

适用于飞特 V2.1 右手。版本以 [versions.json](../versions.json) 为准。表中脚本用于定位官方实现，操作台部分功能直接调用底层接口。

摄像头遥操通过 [启动适配器](../scripts/official_teleop.py) 调用官方 CLI。实物控制前，操作台先释放串口，由独立程序接管。虚拟预览使用同一入口并传入 `--dry-run`。关闭网页不会停止独立程序。

## 底层控制（Core）

| 官方脚本或模块 | 用途 | 操作台入口或限制 |
| --- | --- | --- |
| [`detect.py`](https://github.com/orcahand/orca_core/blob/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4/scripts/detect.py) | 识别串口和硬件。 | 设备总览 → 连接 / 重新连接 |
| [`configure_motor_chain.py`](https://github.com/orcahand/orca_core/blob/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4/scripts/configure_motor_chain.py) | 逐个给舵机分配 ID，避免多个舵机同时响应同一个名字。 | 手动控制：舵机链配置 |
| [`tension.py`](https://github.com/orcahand/orca_core/blob/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4/scripts/tension.py) | 让电机保持位置，你手动收紧绳索，并按官方流程额外收线。 | 装配维护：普通张紧 |
| [`guided_tension.py`](https://github.com/orcahand/orca_core/blob/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4/scripts/guided_tension.py) | 逐关节引导你活动手指，再提示哪些线轴需要收紧。 | 装配维护：引导张紧 |
| [`calibrate.py`](https://github.com/orcahand/orca_core/blob/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4/scripts/calibrate.py) | 测出关节两端对应的电机位置，建立角度与电机位置之间的换算。 | 装配维护：自动 / 手动校准 |
| [`measure_travel.py`](https://github.com/orcahand/orca_core/blob/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4/scripts/measure_travel.py) | 比较关节行程、记录基线，判断行程是否异常或绳索松动。 | 维护中的张力扫描和基线；独立 CLI 未接入 |
| [`manual_control.py`](https://github.com/orcahand/orca_core/blob/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4/scripts/manual_control.py) | 用滑块指定关节角度，让手指到达指定姿态。 | 手动控制 |
| [`neutral.py`](https://github.com/orcahand/orca_core/blob/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4/scripts/neutral.py) | 移动到配置定义的中立姿态。 | 手动控制：回中 |
| [`zero.py`](https://github.com/orcahand/orca_core/blob/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4/scripts/zero.py) | 移动到关节零角度，和中立姿态不一定相同。 | 手动控制：回零 |
| [`check_motor.py`](https://github.com/orcahand/orca_core/blob/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4/scripts/check_motor.py) | 小幅来回转动单个舵机，检查它是否响应。 | 测试诊断：单舵机测试（网页适配） |
| [`stress_test.py`](https://github.com/orcahand/orca_core/blob/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4/scripts/stress_test.py) | 反复张开与抓握，观察温度及动作稳定性。 | 测试诊断：压力测试（限时网页适配） |
| [`setup.py`](https://github.com/orcahand/orca_core/blob/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4/scripts/setup.py) | 串联装配后的检查、张紧与校准流程。 | 维护分项入口；完整 CLI 向导未单独开放 |
| [`check_sensors.py`](https://github.com/orcahand/orca_core/blob/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4/scripts/check_sensors.py) | 检查编码器或触觉板有没有正确返回数据。 | 需要对应传感器；未接入 |
| [`monitor_sensors.py`](https://github.com/orcahand/orca_core/blob/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4/scripts/monitor_sensors.py) | 持续查看传感器数据变化。 | 需要对应传感器；未接入 |
| [`check_encoder_signs.py`](https://github.com/orcahand/orca_core/blob/4d7cd9a3820a5b566023d92d99c67e6305c0c3a4/scripts/check_encoder_signs.py) | 检查编码器正负方向，避免闭环控制越纠正越偏。 | 需要关节编码器；未接入 |

## 遥操作（Teleop）

| 官方脚本或模块 | 用途 | 操作台入口或限制 |
| --- | --- | --- |
| [`teleop_hand.py`](https://github.com/orcahand/orca_teleop/blob/0a6b459b1f387cc2eafe1025930cc04daee47d40/scripts/teleop_hand.py) | 将摄像头识别的右手动作映射到机械手。 | 摄像头遥操 → 启动实物控制。独立程序接管串口。 |
| [`teleop_urdf.py`](https://github.com/orcahand/orca_teleop/blob/0a6b459b1f387cc2eafe1025930cc04daee47d40/scripts/teleop_urdf.py) | 只驱动数字模型，供检查姿态和映射。 | 未直接调用。操作台的虚拟预览使用官方实物控制入口的预览模式。 |
| [`preview_cameras.py`](https://github.com/orcahand/orca_teleop/blob/0a6b459b1f387cc2eafe1025930cc04daee47d40/scripts/preview_cameras.py) | 检查相机画面和设备编号。 | 未接入。相机窗口由独立遥操程序打开。 |
| [`record_cameras.py`](https://github.com/orcahand/orca_teleop/blob/0a6b459b1f387cc2eafe1025930cc04daee47d40/scripts/record_cameras.py) | 保存相机视频，方便之后分析。 | 独立录影 CLI 未接入；网页不自动保存视频 |
| [`landmarks_from_video.py`](https://github.com/orcahand/orca_teleop/blob/0a6b459b1f387cc2eafe1025930cc04daee47d40/scripts/landmarks_from_video.py) | 从录好的视频中提取手部关键点。 | 离线分析，未接入 |
| [`multiview_landmarks.py`](https://github.com/orcahand/orca_teleop/blob/0a6b459b1f387cc2eafe1025930cc04daee47d40/scripts/multiview_landmarks.py) | 利用多个视角研究关键点定位与遮挡。 | 需要多摄像头，未接入 |
| [`fidelity_inspector.py`](https://github.com/orcahand/orca_teleop/blob/0a6b459b1f387cc2eafe1025930cc04daee47d40/scripts/fidelity_inspector.py) | 比较映射前后姿态，找出动作哪里不像。 | 高级分析工具，未接入 |
| [`retargeter_diagnostics.py`](https://github.com/orcahand/orca_teleop/blob/0a6b459b1f387cc2eafe1025930cc04daee47d40/scripts/retargeter_diagnostics.py) | 查看映射器内部结果，帮助定位拇指或捏合误差。 | 高级分析工具，未接入 |
| [`record_dataset.py`](https://github.com/orcahand/orca_teleop/blob/0a6b459b1f387cc2eafe1025930cc04daee47d40/scripts/record_dataset.py) | 把操作过程整理成后续训练可用的数据集。 | 需要学习环境，未接入 |
| [`replay_dataset.py`](https://github.com/orcahand/orca_teleop/blob/0a6b459b1f387cc2eafe1025930cc04daee47d40/scripts/replay_dataset.py) | 重播采集的数据集，检查内容与动作。 | 数据集回放未接入；网页动作库使用官方 UI 轨迹格式 |
| [`teleop_sim.py`](https://github.com/orcahand/orca_teleop/blob/0a6b459b1f387cc2eafe1025930cc04daee47d40/scripts/teleop_sim.py) | 遥控物理仿真中的机械手，观察接触与物体运动。 | 需要 orca_sim 环境，未接入 |
| [`run_lerobot_policy_sim.py`](https://github.com/orcahand/orca_teleop/blob/0a6b459b1f387cc2eafe1025930cc04daee47d40/scripts/run_lerobot_policy_sim.py) | 让训练好的策略操纵虚拟机械手。 | 需要 LeRobot 策略与仿真，未接入 |

## 操作界面（UI）

| 官方脚本或模块 | 用途 | 操作台入口或限制 |
| --- | --- | --- |
| run_in / demo / replay | 磨合、官方姿态演示与轨迹播放共用官方播放器。 | 装配维护 / 动作库 |
| record / poses / trajectories | 保存姿态，录制连续或分步轨迹，编辑和回放轨迹。 | 动作库 |
| slack_test / tension_sweep | 检测松绳与张力扫描，保留检查结果并比较历史。 | 装配维护 |
| motor registers / gains / profiles | 读写舵机参数、控制增益、速度与加速度。 | 手动控制：高级电机面板 |
| tactile / number_fingertip | 触觉清零、数据可视化和指尖编号。 | 需要触觉硬件，未接入 |

## 仿真（Sim）

| 官方脚本或模块 | 用途 | 操作台入口或限制 |
| --- | --- | --- |
| MuJoCo 环境 / random_policy.py | 用数字机械手与物体测试动作，随机策略可用于检查仿真环境。 | 独立仿真环境，未接入 |

## 模型与硬件

| 官方脚本或模块 | 用途 | 操作台入口或限制 |
| --- | --- | --- |
| URDF、MJCF、CAD、BOM 与装配说明 | 分别描述数字模型、物理仿真、可打印零件、采购清单与装配过程。 | 模型预览 / 官方装配指南；CAD 编辑未接入 |
