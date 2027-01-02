# Queue message contracts

Messages between the Backend API and the ML service go through RabbitMQ (architecture.md, section 4).

| Message | Queue | Direction | Schema | Example |
| :-- | :-- | :-- | :-- | :-- |
| `extract_topics` | `ml.tasks` | API → ML | [extract_topics.schema.json](extract_topics.schema.json) | [example](examples/extract_topics.json) |
| `process_lesson` | `ml.tasks` | API → ML | [process_lesson.schema.json](process_lesson.schema.json) | [example](examples/process_lesson.json) |
| `write_reports` | `ml.tasks` | API → ML | [write_reports.schema.json](write_reports.schema.json) | [example](examples/write_reports.json) |
| `status` | `ml.events` | ML → API | [status.schema.json](status.schema.json) | [done](examples/status.json), [failed](examples/status_failed.json) |
| `result` | `ml.events` | ML → API | [result.schema.json](result.schema.json) | [transcript](examples/result_transcript.json), [topics](examples/result_topics.json), [reports](examples/result_reports.json) |

## Rules

- The message body is JSON in UTF-8. The `type` field names the message, so one queue can carry several kinds.
- New backend task messages use `schema_version` `"1.2"`. The backend event consumer accepts ML events at versions `"1.1"` and `"1.2"` for compatibility with already-running workers. Every message has `message_id` (UUID), `created_at` (ISO 8601 with a time zone), and the applicable lesson or material ID.
- `lesson_id` is the id written to the logs of all services (NFR-7.5). A material is not tied to a lesson,
  so in `extract_topics` and in a `result` with topics `lesson_id` is `null` and `material_id` is set.
  This is the same rule as in the `processing_events` table.
- `stage`, `state`, `language` and `role` use the values of the PostgreSQL enums
  (`pipeline_stage`, `stage_state`, `lesson_lang`, `lang_code`, `speaker_role`), so the API saves them as they are.
- Times inside a transcript are in milliseconds, like `start_ms` / `end_ms` in `transcript_segments`.
- `language` of a transcript segment is the language spoken in it (`en` or `ru`), or `null` for any other language.
  `language` of the whole transcript stays the lesson language (`mixed` for a mixed lesson).
- Unknown fields are rejected. A new field means a new `schema_version`.
- A repeated delivery has the same `message_id`; the receiver must ignore a message it has already handled.

| `schema_version` | What changed |
| :-- | :-- |
| 1.0 | First version (SR-33) |
| 1.1 | `language` in transcript segments (SR-39) |
| 1.2 | Subject materials in `process_lesson`; topic locations in material results |

For v1.1 topic results, `location` may be absent. V1.2 topic results include a
non-empty `location` for the source page, slide, or section.

The student report in a `reports` result is an object since SR-73: `title`, `summary` and `topics` with `topic_id` and
`advice`. Before that it was a string. The version stays 1.2, because no service had sent or saved a `reports` result.
`topics` holds every topic from `write_reports.topics`, in the order of the analysis.

`analysis` in `write_reports` is the stored one, with the labels `Teacher` and `Student 1`. The task has no list of names,
so the ML service can not hide a real name there. The report texts also come back with the labels (FR-7.6).

`process_lesson` has an optional `speakers` since SR-76: the roles corrected by the teacher. The API leaves the field out
when nothing was corrected. A worker without SR-76 rejects a task that has it, so update the worker together with the API.

Two rules can not be written in JSON Schema and are checked in code (the Go side should check them too):

1. `status` and `result` have exactly one of `lesson_id` and `material_id`.
2. A `status` with `state: "failed"` has a non-empty `error`.

## Where the schemas come from

The Pydantic models in [src/ml_service/ml/contracts.py](../../src/ml_service/ml/contracts.py) are the source of truth.
After changing them, regenerate the files:

```bash
cd src/ml_service && python -m ml.contracts ../../docs/contracts
```

`tests/ml_service/test_contracts.py` fails when the files here do not match the models,
and checks every example against both the JSON Schema and the Pydantic models.
