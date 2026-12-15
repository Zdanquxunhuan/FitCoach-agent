"""Local credentials for FitCoach. Never evaluate .env as shell code."""
import os
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return path.read_text(encoding='utf-8-sig').strip() if path.is_file() else ''


def settings(root=ROOT):
    """Return a provider/key pair from a single source to avoid cross-provider leaks."""
    provider = os.getenv('FITCOACH_PROVIDER', '').strip().lower()
    if provider:
        key = os.getenv('DEEPSEEK_API_KEY', '').strip()
    elif (root / '.env').is_file():
        values = {}
        for line in read(root / '.env').splitlines():
            name, _, value = line.partition('=')
            name = name.strip()
            if name in ('FITCOACH_PROVIDER', 'DEEPSEEK_API_KEY'):
                if name in values:
                    raise ValueError('Duplicate setting in .env: ' + name)
                value = value.strip()
                if len(value) >= 2 and value[0] == value[-1] and value[0] in ('"', "'"):
                    value = value[1:-1].strip()
                values[name] = value
        if not values:
            return None
        provider = values.get('FITCOACH_PROVIDER', '').lower()
        key = values.get('DEEPSEEK_API_KEY', '')
    else:
        return None
    if provider not in ('bailian', 'deepseek'):
        raise ValueError('Set FITCOACH_PROVIDER to bailian or deepseek.')
    if not re.fullmatch(r'sk-[!-~]+', key):
        raise ValueError('Set DEEPSEEK_API_KEY to a valid single-line sk- key.')
    return provider, key


def windows_editor(env):
    if os.name == 'nt':
        subprocess.run(['notepad.exe', str(env)], check=True)


def configure(root=ROOT):
    local = root / '.spike'
    env = root / '.env'
    try:
        pair = settings(root)
    except ValueError as exc:
        if os.getenv('FITCOACH_PROVIDER'):
            raise SystemExit(str(exc)) from None
        print(exc)
        pair = None
    else:
        if pair:
            print('FitCoach provider:', pair[0])
            return
        # Keep the old local files and provider-specific environment variables working.
        workspace = local / 'bailian.workspace'
        if not workspace.exists() and (os.getenv('DEEPSEEK_API_KEY') or read(local / 'deepseek.key')):
            print('Using existing DeepSeek configuration.')
            return
        if os.getenv('DASHSCOPE_API_KEY') or read(local / 'bailian.key'):
            if not workspace.exists():
                local.mkdir(exist_ok=True)
                with workspace.open('x', encoding='utf-8') as out:
                    out.write(read(root / 'config/bailian.workspace'))
            print('Using existing Bailian configuration.')
            return
    if not env.exists():
        with env.open('x', encoding='utf-8-sig') as out:
            out.write(read(root / '.env.example') + '\n')
    print('Edit .env: set FITCOACH_PROVIDER and DEEPSEEK_API_KEY, save and close.', flush=True)
    windows_editor(env)
    try:
        pair = settings(root)
    except ValueError as exc:
        raise SystemExit(str(exc) + ' Edit .env and restart.') from None
    if not pair:
        raise SystemExit('Copy the settings from .env.example into .env and restart.')
    print('FitCoach provider:', pair[0])
