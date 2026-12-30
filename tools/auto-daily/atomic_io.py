"""Atomic local writes and bounded retries for Windows file sharing conflicts."""

import os
from pathlib import Path
import sys
import tempfile
import time


def retry_file(operation, *args, **kwargs):
    for delay in (0.02, 0.05, 0.1, 0.2, 0.35, 0.5, None):
        try:
            return operation(*args, **kwargs)
        except PermissionError as exc:
            if delay is None or getattr(exc, "winerror", None) not in (5, 32, 33):
                raise
            time.sleep(delay)


def atomic_text(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    stream = tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", newline="\n",
                                         dir=path.parent, prefix=path.name + ".", suffix=".tmp",
                                         delete=False)
    temp = Path(stream.name)
    try:
        with stream:
            stream.write(text)
            stream.flush()
            os.fsync(stream.fileno())
        retry_file(os.replace, temp, path)
    except BaseException:
        try:
            retry_file(temp.unlink, missing_ok=True)
        except OSError as cleanup:
            print(f"Temporary file cleanup failed: {cleanup}", file=sys.stderr)
        raise
