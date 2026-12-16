# 微信开发者工具 · 单组复盘

准备 Python 3.10+。在 Windows 10 x64 上，双击根目录的 `start-fitcoach.cmd` 即可。只处理自己的可信视频。

首次没有配置时，启动器会创建根目录的 `.env` 并打开记事本。填好下面两项，保存并关闭记事本。以后直接双击启动。也可在 IDEA 的运行配置中设置同名的两个环境变量。

```dotenv
FITCOACH_PROVIDER=bailian
DEEPSEEK_API_KEY=
```

- 通过百炼调用 DeepSeek 时保留 `bailian`，填对应北京工作空间的百炼密钥。默认工作空间来自 `config/bailian.workspace`，已有 `.spike/bailian.workspace` 优先。
- 使用 DeepSeek 官方密钥时改成 `deepseek`。两项需在同一处配置。优先使用带 FITCOACH_PROVIDER 的进程环境变量，其次读取 .env。未设置这两种配置时沿用旧版密钥文件或环境变量。若已使用旧版配置，可复制 .env.example 为 .env 主动切换。改动后重启服务。
- .env 为明文文件，已由 Git 忽略。不要提交或分享。不要在 .env.example 里填写密钥。
- Windows x64 找不到 FFmpeg 时，会下载 Gyan FFmpeg 9.1 Essentials，校验 SHA256 后仅提取两个程序到 `.spike/ffmpeg-bin`，不修改系统 PATH。若下载失败也可自行把 ffmpeg.exe 和 ffprobe.exe 放到该目录。

双击仓库根目录的 `start-fitcoach.cmd`，或在 IDEA 中不带参数运行。默认只启动新版复盘服务，日志和错误直接显示在当前窗口。看到 `Uvicorn running on http://127.0.0.1:8101` 后再提交视频。如果提示服务已运行，请保留原来的服务窗口。

| PowerShell 命令 | 用途 |
|---|---|
| `.\start-fitcoach.cmd` 或 `.\start-fitcoach.cmd review` | 启动新版 8101，仅本机访问 |
| `.\start-fitcoach.cmd legacy` | 按需启动旧版 8100，沿用原来的模型自动选择逻辑 |
| `.\start-fitcoach.cmd full` 或 `.\start-fitcoach.cmd rtm` | 指定旧版模型启动 8100 |
| `.\start-fitcoach.cmd test` | 运行旧版视频测试 |

需要同时使用两版时，在另一个终端运行 legacy。旧版会监听局域网地址。

首次运行若缺少 Web 依赖，脚本会用 pip 安装到 `.spike/review-lib`，需要网络。保留 8101 窗口，访问 http://127.0.0.1:8101/healthz 看到 fitcoach-review 即表示本地服务已启动。健康检查不会调用模型或验证余额。若此前手动启动了没有健康检查的旧版 8101，请先在旧窗口按 Ctrl+C 停止，再双击。

微信开发者工具打开 miniapp，在本地设置中允许调试时不校验合法域名。选择视频，预览后可输入动作名。点击确认会将视频发到 127.0.0.1:8101，服务在本地抽帧并删除临时片段，然后调用配置的模型一次。模型请求可能计费。超时后不自动重发。仅支持本机开发调试，不能在普通真机上使用该回环地址。请勿把此服务暴露到公网。

## 验收

- 选择 10 秒以内 MP4 或 MOV（最大 64 MB），留空动作名，不显示名称核对区。超过 10 秒需手动裁剪，部分微信版本需在相册处理。
- 输入与画面一致的名称，展开核对截图，点图放大。总评、亮点解释和下一组建议直接显示，点击时间标签可查看关键帧。
- 输入不符的动作名，应显示“动作待确认”，可展开计数依据，不显示推测动作、专项建议或挑战。返回可修改名称再提交。
- 训练记录单列最近 10 份本机复盘，超过后自动清理最旧一份。旧版分析、对比与挑战仍使用原服务。新报告只展示挑战目标，不创建挑战。
- 离线单测运行 `python -m unittest discover -s tools -p "test_review_api.py"`。

## 单组复盘 coach-v2

- 动作识别区默认显示名称、英文名、次数和主要肌群，展开查看别名、辅助肌群、类型及目的。
- 六项主观技术分各为 0～10。六项都有依据时等权换算为百分制，少一项就隐藏总分。动作一致性要求至少两个完整往返的同阶段帧。分数只代表当前视频的估计。
- 最多展示三条亮点、三条优化建议。节奏用已核对的起点、转折和返回帧时间计算各段平均值，转折停顿未单独测量。参考节奏和训练安排均为示例。
- 旧记录保留原有内容，不补造缺失字段。重新分析才会请求新结构。动作名不匹配或无法核对时不展示专项评分和练法。
- 离线回归可运行 `python -m unittest discover -s tools` 和 `node tools/test_review_page.js`。
