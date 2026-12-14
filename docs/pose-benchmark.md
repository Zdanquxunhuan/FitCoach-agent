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
