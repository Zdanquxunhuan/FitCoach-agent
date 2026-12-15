# 在本机分析第一段视频

对应[纯大模型设计稿](fitcoach-platform-v1-onlyLargeModel-design.md)。独立运行，无需启动后端、小程序或姿态识别服务。

## 先做本地检查

需要 Python 3.10+、FFmpeg 和 ffprobe，均可从命令行启动。Python 只用标准库。在仓库根目录打开 PowerShell，将路径换成本机原片。

```powershell
$video = ".spike/videos/f9ccaa658ef45ea6ec6205f43c03c2c1.mp4"
python tools/fitcoach_vlm.py "$video"
```

默认只显示请求规模。先自己记录动作、完整次数、首尾残段和一处表现。用可信本地视频，建议不超过 30 秒。每秒约取 3 帧，另保留首尾，帧号旁的时间来自视频显示时间戳。只做媒体处理，动作与次数交给模型判断。

## 先检查认证

密钥按顺序从环境变量 `DEEPSEEK_API_KEY`、项目根目录下的 `.spike/deepseek.key`、交互终端读取。若使用本地文件，仅写入一行密钥，不加引号或变量名。该目录已由 Git 忽略，切换电脑或新克隆仓库需要单独配置。请勿分享该目录。

```powershell
python tools/fitcoach_vlm.py --check-key
```

此命令只请求官方模型列表，不读取视频。若返回 401，请先核对密钥来源和有效性。如果更新了文件仍失败，注意环境变量优先。认证成功后再发送视频画面。

## 授权一次真实分析

仅在有权将画面发送给 DeepSeek、愿意承担 API 费用并保存本地报告时运行。不要把密钥写进命令、仓库或聊天。

```powershell
python tools/fitcoach_vlm.py "$video" --send
```

一次请求向 DeepSeek 官方接口发送提示词、帧号、时间和 JPEG。文件名、原视频、音轨和人工答案均不发送。失败时不会自动重试或换模型。若关键转折漏拍，可另行加 `--fps 6` 重试一次，会再次计费。

终端打印报告路径。每次成功在用户主目录的 `FitCoach/reports` 下新建独立目录。

- 打开 `report.html`，先看两张图是否同人、同阶段，再展开计数依据核对起点、转折与返回。页面会隐藏无效引用和有冲突的总次数。
- `result.json` 保留模型原答、帧时间、请求与返回模型名、耗时和用量。接口如果只返回别名，请在控制台核对实际版本与账单。两份文件都属于私人数据，用完可删除整个结果目录。

## 首片记录

样本 `f9ccaa65` 约 4.93 秒。已在本地验证 3 帧/秒取 16 张，6 帧/秒取 31 张。仅完成抽帧、请求构造与报告检查。DeepSeek 的动作、计数、证据、建议、耗时及费用待真实调用后按[首段验收](fitcoach-platform-v1-onlyLargeModel-design.md#accept)填写。离线测试不会发起联网请求。

```powershell
python -m unittest discover -s tools -p "test_fitcoach_vlm.py"
```
