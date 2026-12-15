"""First-run setup for the local review service. Never log credentials."""
import getpass
import os
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]


def present(path):
    return path.is_file() and bool(path.read_text(encoding='utf-8-sig').strip())


def ask_key():
    if not sys.stdin.isatty():
        raise SystemExit('First setup: double-click start-fitcoach.cmd in Explorer or set DASHSCOPE_API_KEY.')
    try:
        return getpass.getpass('Paste Bailian API Key (hidden, saved locally in .spike/bailian.key): ').strip()
    except (EOFError, KeyboardInterrupt):
        raise SystemExit('Setup cancelled. Double-click start-fitcoach.cmd to try again.')


def configure(root=ROOT):
    local = root / '.spike'
    workspace = local / 'bailian.workspace'
    key = local / 'bailian.key'
    # Preserve explicit DeepSeek setups when there is no local workspace.
    if not workspace.exists() and (os.getenv('DEEPSEEK_API_KEY') or present(local / 'deepseek.key')):
        print('Using existing DeepSeek configuration.')
        return
    source = workspace if workspace.exists() else root / 'config' / 'bailian.workspace'
    value = source.read_text(encoding='utf-8-sig').strip()
    if not re.fullmatch(r'ws-[a-z0-9]+', value):
        raise SystemExit(f'Invalid workspace ID in {source}.')
    local.mkdir(exist_ok=True)
    if not os.getenv('DASHSCOPE_API_KEY') and not present(key):
        secret = ask_key()
        if not re.fullmatch(r'sk-[!-~]+', secret):
            raise SystemExit('Expected a single Bailian key starting with sk-. Nothing saved.')
        with key.open('w' if key.exists() else 'x', encoding='utf-8') as out:
            out.write(secret)
    if not workspace.exists():
        with workspace.open('x', encoding='utf-8') as out:
            out.write(value)
    print('Bailian configuration found. Credentials have not been verified.')
