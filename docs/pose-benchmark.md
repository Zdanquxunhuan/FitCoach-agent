# FitCoach 0.3.0 本机验证

2026-12-14，Windows，i5-8400，CPU 单视频顺序运行。两段项目样本均使用自动识别。表中为单次分析耗时，包含初始化、解码、姿态识别和报告生成，不含上传。每个样本每种模型只运行一次。各模型可见度分数未校准，不可直接横向比较。

| 模型 | v_38_420.mp4（划船） | curl_test_h264.mp4（弯举） |
|---|---|---|
| MediaPipe Lite | 划船，2 次，45.85 秒 | 划船，2 次，44.02 秒 |
| MediaPipe Full | 划船，2 次，45.02 秒 | 划船，2 次，44.48 秒 |
| YOLOX Tiny + RTMPose-m | 划船，2 次，8.83 秒 | 弯举，2 次，6.45 秒 |

本轮把可见的发力和回放配成一次，额外识别到的截断片段不计入次数。测试集没有教练标注的逐次真值。Lite、Full 在这两段中的姿态推理本身只用了约 1.7–3 秒，端到端耗时受本机环境和初始化影响。不能据此推断普遍速度或准确率。RTMPose 框选面积较大的单个训练者，多个相近大小的人物会跳过该帧。YOLOX 只用于人体检测。器械需要用户确认。

## 运行

本机双击根目录 start-fitcoach.cmd，在已安装 ONNX 环境与权重时默认使用 RTMPose。停止原进程后，可在项目根目录运行 start-fitcoach.cmd lite、start-fitcoach.cmd full 或 start-fitcoach.cmd rtm。检查 http://127.0.0.1:8100/healthz 的 model 和 engine。直接用 Python 启动时仍由 FITCOACH_MODEL 指定，未指定时默认 Lite。

本机 Python 3.12 的基础依赖在 .spike/fitcoach-lib。可选依赖 rtmlib==0.0.16、tqdm、protobuf 放在 .spike/rtm-lib，onnxruntime==1.20.1 放在 .spike/ort 并优先加载。此机器试用的 1.32.0 导入时异常。模型和依赖没有纳入 Git。新机器需单独准备这些文件。

| .spike/models 下的文件 | 来源 | 本次文件 SHA-256 |
|---|---|---|
| full-v1.task | [Google Full](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task) | 5134A3AAD27A58B93DA0088D431F366DA362B44E3CCFBE3462B3827A839011B1 |
| rtmpose-m.onnx | [OpenMMLab RTMPose-m](https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/rtmpose-m_simcc-body7_pt-body7_420e-256x192-e48f03d0_20230504.zip) 中的 end2end.onnx | 5C0A4BF67953E6D2AC43CE15E77DC9D5D354AE18430A47D2C5963A7BC5683E3C |
| yolox-tiny.onnx | [OpenMMLab YOLOX](https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/yolox_tiny_8xb8-300e_humanart-6f3252f9.zip) 中的 end2end.onnx | CEB11C07298F95C50D7C5ABEB906D03340C85F23AA79E3E66966E7FB6C307250 |

使用启动脚本中的 Python 与 PYTHONPATH 环境，从根目录执行
```
python -B -m tools.benchmark_pose .spike/compress_test/v_38_420.mp4 .spike/curl_test_h264.mp4
python -B -m unittest tools.test_cycles
node --test tools/miniapp-history.test.js tools/miniapp-upload.test.js
```

## 0.4.0 首页多动作回归（2026-12-14）

在 Linux CPU 环境使用上述 RTMPose-m、YOLOX Tiny、Full 权重及 MediaPipe Lite。OpenCV 4.11、MediaPipe 0.10.21、ONNX Runtime 1.20.1。测试时限制 ONNX 单会话内部线程数为 2，未修改 Windows 的线程设置。样本参与了规则调整，结果只用于回归。

下表为自动识别的动作大类和完整往返次数。每个格子依次列出原片和 FFmpeg 转码片（18 fps、宽 274 像素、目标 420 kbps），转码仅用于测试，不等同于微信真机压缩。三种模型在两档输入上均返回下表所示类别。

| 文件名前缀 | 动作大类 | Lite | Full | RTMPose |
|---|---|---|---|---|
| 092118bc | 弯举 | 2 / 2 | 2 / 2 | 2 / 2 |
| f5830966 | 弯举 | 4 / 4 | 4 / 4 | 4 / 4 |
| f9ccaa65 | 坐姿划船 | 2 / 2 | 2 / 2 | 2 / 2 |
| 97528413 | 反向飞鸟 | 4 / 4 | 4 / 4 | 4 / 4 |
| ce8ca198 | 反向飞鸟 | 5 / 5 | 5 / 5 | 5 / 5 |

另用 Lite 跑通仓库内 pulldown_side、row_side、rf_front 三段示范，各返回对应类别和 1 次往返。缺少真人高位下拉样本和教练逐次标注。模型间一致不能证明计数正确。

### 识别范围

- 启用手机旋转元数据，使用相对肩部的像素位移和躯干尺度，取 10%–90% 分位差。RTMPose 将单人框面积下限从 10% 降至 3%，多人大小相近时仍跳帧。
- 弯举的两个器械候选同分。消费自动识别结果请读取 detected.family，值为 curl 时先确认器械。旧字段 action 保留候选键，不能据此判断器械。规则分数未经概率校准。
- 飞鸟优先使用双腕间距，侧拍使用腕肩水平投影计数。投影不换算为角度，打开和回位幅度待确认。报告的 top、bottom、coverage 和角度参考可为空。
- 无法确认、手选大类不符或无完整往返时返回 422。小程序对不超过 1 MiB 的视频直接上传。

### Windows 复测

1. 保留本地 .spike/videos 中的 5 个 MP4，允许文件名带 (1)、(2) 等重复下载后缀。视频和模型均不随 Git 提交。
2. 关闭旧服务，在根目录运行 `start-fitcoach.cmd rtm`（或 lite、full）。访问 [healthz](http://127.0.0.1:8100/healthz) 核对 engine 为 0.4.0 和模型名。
3. 在另一窗口运行 `.\start-fitcoach.cmd test`。脚本用相同文件名 v.mp4 向本机接口发送 auto 请求，检查五段动作大类、器械确认和至少一次往返，逐条打印结果。缺文件、类别不符或请求失败会返回非零退出码。
4. 重新编译微信小程序，在模拟器首页选择视频。弯举需选择杠铃或绳索，其他器械不保存。真机需确认接口设置指向可达的新服务。

### 对比页实拍帧

训练记录对比和挑战复盘读取本机最近 16 条记录的上半身局部图。分析服务在删除临时视频前从原视频按解码帧序号截取画面，每段选择回放时长接近中位数的一次。主侧肩肘腕使用同一裁剪区域，黄点标记此阶段之前观察到的手腕位置。服务端分析 ID 缓存不保存这些图片。

两组均具备对应帧时可查看发力顶点、回放约 0.25 秒、约 0.5 秒和回放结束。固定时间点允许各偏差 50 毫秒，配对差不超过 60 毫秒。图下显示实际经过时间，点击放大可看原视频时间。条形图统计各组全部完整往返的平均回放时长，和代表帧的单次时间分开显示。时长增加本身不能证明动作质量改善。

以 ce8ca198 和 97528413 依次上传验证，RTMPose 返回 5 次、4 次，平均回放分别为 0.53、0.97 秒。代表帧分别来自第 3、2 次回放后 0.50 秒。旧报告、超出缓存或任一侧缺图时只展示可用数据。不可比较的组合不显示图片和时长差。
