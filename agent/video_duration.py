"""Read the declared duration of a regular MP4/MOV without loading the movie."""

import struct
from pathlib import Path
from typing import BinaryIO


def _boxes(file: BinaryIO, start: int, end: int):
    """Walk ISO media boxes, skipping media bytes and rejecting broken boundaries."""
    cursor = start
    for _ in range(4096):
        if cursor == end:
            return
        if end - cursor < 8:
            raise ValueError("truncated box")
        file.seek(cursor)
        size, kind = struct.unpack(">I4s", file.read(8))
        header_size = 8
        if size == 1:
            size = struct.unpack(">Q", file.read(8))[0]
            header_size = 16
        elif size == 0:
            size = end - cursor
        if size < header_size or cursor + size > end:
            raise ValueError("invalid box size")
        yield kind, cursor + header_size, cursor + size
        cursor += size
    raise ValueError("too many boxes")


def movie_duration_seconds(path: Path) -> float | None:
    """Return an MP4/MOV movie duration, or None if it cannot be verified."""
    try:
        duration = None
        movie_found = False
        media_found = False
        with path.open("rb") as file:
            for kind, start, end in _boxes(file, 0, path.stat().st_size):
                if kind == b"moof":  # fragmented movie durations can be absent or incomplete
                    return None
                if kind == b"mdat" and start < end:
                    media_found = True
                if kind != b"moov":
                    continue
                if movie_found:
                    return None
                movie_found = True
                for child, left, right in _boxes(file, start, end):
                    if child == b"mvex":
                        return None
                    if child != b"mvhd":
                        continue
                    if duration is not None or right - left < 20:
                        return None
                    file.seek(left)
                    header = file.read(min(32, right - left))
                    if header[0] == 0:
                        timescale, ticks = struct.unpack_from(">II", header, 12)
                        unknown = 0xFFFFFFFF
                    elif header[0] == 1:
                        timescale, ticks = struct.unpack_from(">IQ", header, 20)
                        unknown = 0xFFFFFFFFFFFFFFFF
                    else:
                        return None
                    if not timescale or not 0 < ticks < unknown:
                        return None
                    duration = ticks / timescale
        return duration if media_found else None
    except (OSError, ValueError, struct.error):
        return None
