"""Provision the Windows x64 FFmpeg pair for this process only."""
import hashlib
import os
from pathlib import Path
import platform
import shutil
import tempfile
from urllib.request import urlopen
from zipfile import ZipFile, BadZipFile

URL = 'https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.1-essentials_build.zip'
SHA256 = 'b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd'
TOOLS = ('ffmpeg', 'ffprobe')


def install(folder):
    folder.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        archive = Path(tmp) / 'media.zip'
        digest = hashlib.sha256()
        with urlopen(URL, timeout=60) as response, archive.open('wb') as out:
            while chunk := response.read(1024 * 1024):
                if out.tell() + len(chunk) > 256 * 1024**2:
                    raise ValueError('Unexpected download size')
                digest.update(chunk)
                out.write(chunk)
        if digest.hexdigest() != SHA256:
            raise ValueError('FFmpeg SHA256 mismatch')
        with ZipFile(archive) as bundle:
            for tool in TOOLS:
                name = tool + '.exe'
                member, = [p for p in bundle.namelist() if p.endswith('/bin/' + name)]
                with bundle.open(member) as src, (Path(tmp) / name).open('wb') as dst:
                    shutil.copyfileobj(src, dst)
        for tool in TOOLS:
            name = tool + '.exe'
            (Path(tmp) / name).replace(folder / name)


def ensure_media(root):
    folder = root / '.spike/ffmpeg-bin'
    if all((folder / (tool + '.exe')).is_file() for tool in TOOLS):
        os.environ['PATH'] = str(folder) + os.pathsep + os.environ.get('PATH', '')
    if all(shutil.which(tool) for tool in TOOLS):
        return
    if os.name != 'nt' or platform.machine().lower() not in ('amd64', 'x86_64'):
        raise SystemExit('Add to PATH and restart: ffmpeg, ffprobe')
    print('Downloading and verifying FFmpeg for Windows x64...', flush=True)
    try:
        install(folder)
    except (OSError, ValueError, BadZipFile) as exc:
        raise SystemExit(f'{exc}. Put ffmpeg.exe and ffprobe.exe in {folder} and restart.') from None
    os.environ['PATH'] = str(folder) + os.pathsep + os.environ.get('PATH', '')
