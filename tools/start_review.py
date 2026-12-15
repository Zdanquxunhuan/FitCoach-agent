"""Start the local review service without changing the legacy Python environment."""
import json
from pathlib import Path
import shutil
import socket
import subprocess
import sys
from review_setup import configure
from urllib import request

ROOT = Path(__file__).resolve().parents[1]
ADDRESS = ('127.0.0.1', 8101)


def running():
    try:
        with socket.create_connection(ADDRESS, timeout=1):
            pass
    except ConnectionRefusedError:
        return False
    except OSError:
        # Some platforms time out on a closed local port. Confirm it is free.
        with socket.socket() as probe:
            probe.bind(ADDRESS)
        return False
    try:
        opener = request.build_opener(request.ProxyHandler({}), NoRedirect())
        with opener.open('http://127.0.0.1:8101/healthz', timeout=3) as response:
            data = json.loads(response.read(1024))
        if isinstance(data, dict) and data.get('service') == 'fitcoach-review' and data.get('ok') is True:
            return True
    except (OSError, ValueError):
        pass
    raise SystemExit('Port 8101 is occupied or unresponsive. Check the existing window before restarting.')


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def dependencies():
    check = [sys.executable, '-c', 'import fastapi, uvicorn; from multipart.multipart import parse_options_header']
    if subprocess.run(check, stderr=subprocess.DEVNULL).returncode:
        target = ROOT / '.spike' / 'review-lib'
        print('Installing review dependencies in', target, flush=True)
        subprocess.run([sys.executable, '-m', 'pip', 'install', '--upgrade', '--target', str(target),
                        'fastapi', 'uvicorn', 'python-multipart'], check=True)
        subprocess.run(check, check=True)


def main():
    if running():
        print('FitCoach Review is already running on 8101.')
        return 0
    if sys.version_info < (3, 10):
        raise SystemExit('FitCoach Review requires Python 3.10 or newer.')
    missing = [tool for tool in ('ffmpeg', 'ffprobe') if not shutil.which(tool)]
    if missing:
        raise SystemExit('Add to PATH and restart: ' + ', '.join(missing))
    dependencies()
    configure()
    print('Starting FitCoach Review at http://127.0.0.1:8101. Keep this window open.', flush=True)
    return subprocess.call([sys.executable, str(ROOT / 'tools' / 'review_api.py')], stdin=subprocess.DEVNULL)


if __name__ == '__main__':
    sys.exit(main())
