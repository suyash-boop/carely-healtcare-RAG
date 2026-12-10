"""S3-compatible object storage (RustFS locally) for scans, reports and knowledge-base files."""

from functools import lru_cache

from minio import Minio

from app.core.config import get_settings


@lru_cache
def get_storage() -> Minio:
    s = get_settings()
    return Minio(
        s.s3_endpoint, access_key=s.s3_access_key, secret_key=s.s3_secret_key, secure=s.s3_secure
    )


def ensure_bucket() -> None:
    """Create the app's bucket if it doesn't exist yet. Blocking: call from a thread."""
    client = get_storage()
    bucket = get_settings().s3_bucket
    if not client.bucket_exists(bucket):
        client.make_bucket(bucket)
