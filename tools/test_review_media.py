import hashlib
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import review_media as media


class MediaTests(unittest.TestCase):
    def test_download_and_hash(self):
        archive = io.BytesIO()
        with ZipFile(archive, 'w') as zipfile:
            for name in ('ffmpeg', 'ffprobe', 'ffplay'):
                zipfile.writestr('release/bin/' + name + '.exe', name)
        raw = archive.getvalue()
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            with patch.object(media, 'urlopen', return_value=io.BytesIO(raw)):
                with self.assertRaisesRegex(ValueError, 'SHA256'):
                    media.install(folder)
            self.assertEqual(list(folder.iterdir()), [])
            with patch.object(media, 'urlopen', return_value=io.BytesIO(raw)), patch.object(
                    media, 'SHA256', hashlib.sha256(raw).hexdigest()):
                media.install(folder)
            self.assertEqual(sorted(p.name for p in folder.iterdir()), ['ffmpeg.exe', 'ffprobe.exe'])
