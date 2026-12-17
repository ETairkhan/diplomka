# ADR-004. Presigned uploads straight to MinIO and signed links for playback

- Status: Accepted
- Date: December 2026
- Deciders: David Khamitskiy, Tairkhan Yermek, Yermakhan Khamitov

## Context and drivers

Recordings are up to 2 GB (FR-4.1), are personal data stored encrypted in Kazakhstan (NFR-3.6, NFR-4.1) and may be opened only through a link valid 15 minutes (NFR-3.5). The API must stay under 500 ms for typical requests (NFR-1.3).

## Options

| Option | Benefits | Drawbacks |
|---|---|---|
| Upload through the Go API | One entry point | Large files hold API workers and memory |
| Public bucket with random names | Simple | Breaks NFR-3.5 |
| Presigned PUT for upload and presigned GET for playback (chosen) | API stays light; access time-limited | Upload completion must be confirmed by the API |

## Decision and consequences

MinIO is reachable only inside the Docker network and through nginx /media; the API checks rights before issuing a link. MinIO is used only through the S3 API with a pinned image, so it can be replaced by SeaweedFS (Technology Comparison, decision 4).
