"""Files in MinIO: recordings and materials to read, checkpoints of the stages to write (ADR-005).

Settings are the same as in the Backend API: MINIO_ENDPOINT, MINIO_ACCESS_KEY, MINIO_SECRET_KEY,
MINIO_USE_SSL, MINIO_BUCKET (materials) and MINIO_AUDIO_BUCKET (recordings and checkpoints).
"""
from __future__ import annotations

import io
import json
import os
from pathlib import Path


class MissingFile(RuntimeError):
    """The object is not in the storage: a repeat will not help."""


class Storage:
    def __init__(self, client=None):
        if client is None:
            from minio import Minio

            client = Minio(
                os.getenv("MINIO_ENDPOINT", "localhost:9000"),
                access_key=os.getenv("MINIO_ACCESS_KEY", ""), secret_key=os.getenv("MINIO_SECRET_KEY", ""),
                secure=os.getenv("MINIO_USE_SSL", "false").lower() == "true",
            )
        self.client = client
        self.materials = os.getenv("MINIO_BUCKET", "materials")
        self.audio = os.getenv("MINIO_AUDIO_BUCKET", "audio")

    def download(self, bucket: str, key: str, path: Path) -> Path:
        from minio.error import S3Error

        try:
            self.client.fget_object(bucket, key, str(path))
        except S3Error as e:
            if e.code in ("NoSuchKey", "NoSuchBucket"):
                raise MissingFile("the uploaded file is not in the storage") from e
            raise
        return path

    def read_json(self, key: str) -> dict | None:
        """A checkpoint, or None when it does not exist."""
        from minio.error import S3Error

        try:
            response = self.client.get_object(self.audio, key)
        except S3Error as e:
            if e.code == "NoSuchKey":
                return None
            raise
        try:
            return json.loads(response.read())
        finally:
            response.close()
            response.release_conn()

    def write_json(self, key: str, data: dict) -> None:
        body = json.dumps(data, ensure_ascii=False).encode()
        self.client.put_object(self.audio, key, io.BytesIO(body), len(body), content_type="application/json")
