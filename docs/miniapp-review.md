# 微信开发者工具 · 单组复盘

准备 Python 3.10+、FFmpeg 和 ffprobe。只处理自己的可信视频。

首次使用请在 Windows 文件资源管理器中双击 `start-fitcoach.cmd`。首次出现 `Paste Bailian API Key` 时，粘贴对应北京工作空间的百炼密钥，按回车。输入不会显示。脚本把密钥以明文保存在本机 `.spike/bailian.key`，不要分享该目录。以后可以直接双击或在 IDEA 运行。环境变量 `DASHSCOPE_API_KEY` 优先于文件，配置后无需输入。

初次启动从 `config/bailian.workspace` 复制工作空间 ID 到 `.spike/bailian.workspace`。已有本地工作空间优先。若已有 DeepSeek 官方密钥且没有本地工作空间，仍使用官方接口。要切换到百炼，可手动复制工作空间文件到 `.spike` 后重启。详见[本机分析配置](first-video-vlm.md)。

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
- 输入与画面一致的名称，展开核对截图，点图放大。存在问题时默认展开第一项，否则展开第一条亮点。
- 输入不符的动作名，应显示“动作待确认”，可展开计数依据，不显示推测动作、专项建议或挑战。返回可修改名称再提交。
- 训练记录单列最近 10 份本机复盘，超过后自动清理最旧一份。旧版分析、对比与挑战仍使用原服务。新报告只展示挑战目标，不创建挑战。
- 离线单测运行 `python -m unittest discover -s tools -p "test_review_api.py"`。
