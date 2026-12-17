# ADR-001. Asynchronous processing through RabbitMQ between a Go API and a Python ML worker

- Status: Accepted
- Date: December 2026
- Deciders: David Khamitskiy, Tairkhan Yermek, Yermakhan Khamitov

## Context and drivers

A 60-minute lesson needs up to 30 minutes of GPU work (NFR-1.1). Uploads must not wait for it, no job may be lost on restart (NFR-2.1), failed stages are retried (NFR-2.3) and cabinets keep working when ML is down. The backend developer works in Go; speech models live in Python.

## Options

| Option | Benefits | Drawbacks |
|---|---|---|
| Direct REST/gRPC call API -> ML | Simple, one hop | Upload blocks or needs its own job table; jobs lost on restart; cabinets fail with ML |
| Python-only backend (FastAPI) with Celery | One language | Team has no Python backend experience; mixes business logic with ML code |
| Go API + RabbitMQ + Python worker (chosen) | Durable queues, manual ack, retries, more workers by adding instances | One more service to run; message contracts must be kept in sync |

## Decision and consequences

Contracts are JSON schemas in docs/contracts and Pydantic models in ml/contracts.py, checked in CI (test_contracts.py). Each message carries lesson_id for logs (NFR-7.5). The API keeps processing state in processing_events, so a restart resumes from the last stage (NFR-2.2).
