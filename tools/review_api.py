"""Loopback adapter for the WeChat developer tools. Only use trusted local clips."""
import base64
import json
import subprocess
import tempfile
from decimal import Decimal, InvalidOperation
from pathlib import Path
from threading import Lock

import uvicorn
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
import fitcoach_vlm as vlm

app = FastAPI(docs_url=None, redoc_url=None)
busy = Lock()


@app.get('/healthz')
def health():
    return {'service': 'fitcoach-review', 'ok': True}


def check_duration(path):
    probe = subprocess.check_output([
        'ffprobe', '-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov',
        '-select_streams', 'v:0', '-show_entries', 'format=duration:stream=duration',
        '-of', 'json', str(path)], timeout=15)
    info = json.loads(probe)
    for track in (info['format'], info['streams'][0]):
        seconds = Decimal(track['duration'])
        if not seconds.is_finite() or seconds <= 0:
            raise ValueError()
        if seconds > 10:
            raise HTTPException(422, '请手动裁剪到 10 秒以内，尚未发送给模型。')


@app.post('/review')
def review(video: UploadFile = File(...), hint: str = Form(''), x_review: str = Header('')):
    if x_review != 'confirm':
        raise HTTPException(403, '请确认发送画面。')
    if not busy.acquire(False):
        raise HTTPException(409, '上一段仍在分析，请稍后再试。')
    try:
        try:
            hint = vlm.normalize_hint(hint)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        try:
            with tempfile.TemporaryDirectory() as folder:
                path = Path(folder) / 'clip.mp4'
                raw = video.file.read(64 * 1024**2 + 1)
                if len(raw) > 64 * 1024**2:
                    raise HTTPException(413, '视频超过 64 MB，请压缩后重试。')
                path.write_bytes(raw)
                check_duration(path)
                frames = vlm.sample(path, 3)
        except subprocess.CalledProcessError as exc:
            if exc.cmd[0] == 'ffmpeg':
                raise HTTPException(500, 'FFmpeg 抽帧失败，请查看 8101 控制台的解码或参数错误。尚未调用模型。') from exc
            raise HTTPException(422, 'ffprobe 无法读取视频，请确认是可播放的 MP4 或 MOV。') from exc
        except subprocess.TimeoutExpired as exc:
            raise HTTPException(504, '读取视频时长超时，尚未调用模型。') from exc
        except OSError as exc:
            raise HTTPException(500, '本机视频处理失败，请检查 FFmpeg、ffprobe 和临时目录权限。') from exc
        except (ValueError, InvalidOperation, LookupError) as exc:
            raise HTTPException(422, '无法核对视频时长或帧时间戳，请换一段完整的 MP4 或 MOV。') from exc

        try:
            answer, _, _ = vlm.analyze(vlm.payload(frames, action_hint=hint))
            data = vlm.validate(answer, frames, hint)
            check = data.get('hintCheck')
            if check and check['status'] != 'match':
                check['reason'] = ''
            return dict(report=data, hint=hint, frames={
                fid: dict(time=round(t, 2), jpg=base64.b64encode(raw).decode())
                for fid, (t, raw) in frames.items()})
        except (OSError, LookupError, ValueError, TypeError, EOFError):
            raise HTTPException(502, '分析未完成，请检查模型配置和网络后手动重试。')
    finally:
        busy.release()


if __name__ == '__main__':
    uvicorn.run(app, host='127.0.0.1', port=8101)
