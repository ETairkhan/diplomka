# Architecture decision records

Format: context and drivers, options with trade-offs, decision and consequences (M. Nygard, 2011).

- ADR-001. Asynchronous processing through RabbitMQ between a Go API and a Python ML worker (Accepted)
- ADR-002. LLM behind an adapter, with anonymisation, and numbers computed by code (Accepted)
- ADR-003. Language detection per speech segment for mixed English-Russian lessons (Proposed (accepted after RQ1 on real recordings))
- ADR-004. Presigned uploads straight to MinIO and signed links for playback (Accepted)
- ADR-005. Checkpoint after each ML stage (Accepted)

Open decisions: embedding model for topic matching (FR-7.1); whether report texts are rewritten after a teacher correction.
