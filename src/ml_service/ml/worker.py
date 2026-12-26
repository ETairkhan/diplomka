"""Takes tasks from `ml.tasks`, runs them and sends events to `ml.events` (ADR-001).

    cd src/ml_service
    python -m ml.worker

Settings: RABBITMQ_URL, MINIO_* (ml/storage.py), LLM_* (ml/llm/adapter.py), HF_TOKEN, ASR_MODEL and ASR_DEVICE.

One worker does one task at a time. A task is acknowledged only when all its events are accepted by RabbitMQ, so after
a crash it comes again and goes on from the last checkpoint (NFR-2.1, NFR-2.2). The work runs in a second thread: the
main one has to answer the heartbeats of RabbitMQ, or the connection is closed in the middle of a long lesson.

RabbitMQ takes a task back when it is not acknowledged in 30 minutes. For `ml.tasks` the limit must be longer, see
the policy in docker-compose.yml.
"""
from __future__ import annotations

import json
import logging
import os
import sys
import threading
import time
from collections.abc import Callable
from concurrent.futures import Future
from datetime import UTC, datetime
from uuid import UUID, uuid5

from pydantic import ValidationError

from ml.contracts import EVENTS_QUEUE, TASKS_QUEUE, Stage, StageState, Status, parse_task
from ml.pipeline import Pipeline
from ml.storage import Storage

log = logging.getLogger(__name__)

HEARTBEAT_SECONDS = 60
RECONNECT_SECONDS = 5
MAX_DELIVERIES = 5                 # a task that kills the worker must not block the queue for ever
FIRST_STAGE = {"extract_topics": Stage.material_extraction, "process_lesson": Stage.audio_preparation,
               "write_reports": Stage.report_generation}


class ConnectionLost(BaseException):
    """Stops the task at the next event. Not an Exception: the stage must not count it as its own failure."""


def failed_status(body: bytes, error: str) -> Status | None:
    """The status for a task that can not be run, or None when it has no usable id."""
    try:
        data = json.loads(body)
        material = data["type"] == "extract_topics"
        ids = {"lesson_id": None if material else UUID(data["lesson_id"]),
               "material_id": UUID(data["material_id"]) if material else None}
        seed = f"{data.get('created_at')}/rejected"
        return Status(message_id=uuid5(UUID(data["message_id"]), seed), created_at=datetime.now(UTC), **ids,
                      stage=FIRST_STAGE[data["type"]], state=StageState.failed, error=error)
    except (ValueError, KeyError, TypeError, AttributeError):
        return None


def handle(body: bytes, redelivered: bool, storage: Storage, emit: Callable, make_pipeline=Pipeline) -> None:
    """Do one task. Returns when it is done or failed for good, so it can be acknowledged."""
    try:
        task = parse_task(body)
    except ValidationError as e:
        places = sorted({".".join(map(str, x["loc"])) for x in e.errors(include_input=False)})
        log.error("a task does not fit the contract: %s", ", ".join(places)[:300])
        status = failed_status(body, "the task does not fit the message contract")
        if status:
            emit(status)
        return
    log.info("%s %s: started%s", task.message_id, task.type, " again" if redelivered else "")
    if redelivered:
        key = f"checkpoints/deliveries/{task.message_id}.json"
        run = task.created_at.isoformat()
        saved = storage.read_json(key) or {}
        count = saved["count"] + 1 if saved.get("run") == run else 2
        storage.write_json(key, {"run": run, "count": count})
        if count > MAX_DELIVERIES:
            log.error("%s: given up after %d deliveries", task.message_id, count - 1)
            emit(failed_status(body, f"the processing was interrupted {MAX_DELIVERIES} times"))
            return
    done = make_pipeline(storage, emit).run(task)
    log.info("%s %s: %s", task.message_id, task.type, "done" if done else "failed")


class Worker:
    def __init__(self, url: str, storage: Storage, make_pipeline=Pipeline):
        self.url, self.storage, self.make_pipeline = url, storage, make_pipeline
        self.connection = self.channel = self.job = None
        self.lost = threading.Event()

    # ---------- Main thread ----------

    def connect(self) -> None:
        import pika

        parameters = pika.URLParameters(self.url)
        parameters.heartbeat = HEARTBEAT_SECONDS
        self.connection = pika.BlockingConnection(parameters)
        self.channel = self.connection.channel()
        for queue in (TASKS_QUEUE, EVENTS_QUEUE):
            self.channel.queue_declare(queue, durable=True)
        self.channel.confirm_delivery()
        self.channel.basic_qos(prefetch_count=1)
        self.channel.basic_consume(TASKS_QUEUE, self._take)
        self.lost.clear()
        log.info("waiting for tasks")

    def _take(self, _channel, method, _properties, body) -> None:
        args = (method.delivery_tag, body, method.redelivered)
        self.job = threading.Thread(target=self._work, args=args, daemon=True)
        self.job.start()

    def _publish(self, body: bytes, done: Future) -> None:
        import pika

        try:
            self.channel.basic_publish(
                "", EVENTS_QUEUE, body, mandatory=True,
                properties=pika.BasicProperties(content_type="application/json", delivery_mode=2),
            )
            done.set_result(None)
        except Exception as e:
            done.set_exception(e)
            raise

    def run_once(self) -> None:
        """Work until the connection is lost."""
        import pika

        try:
            self.connect()
            while True:
                self.connection.process_data_events(time_limit=1)
                if not self.channel.is_open:
                    raise pika.exceptions.ChannelClosed(0, "the channel is closed")
        finally:
            self.lost.set()
            if self.job:
                self.job.join()                                     # the same task must not run twice at once
                self.job = None
            if self.connection and self.connection.is_open:
                self.connection.close()

    def run(self) -> None:
        import pika

        while True:
            try:
                self.run_once()
            except (pika.exceptions.AMQPError, OSError) as e:
                log.warning("no connection to RabbitMQ (%s), next try in %d s", type(e).__name__, RECONNECT_SECONDS)
                time.sleep(RECONNECT_SECONDS)

    # ---------- Second thread ----------

    def _call(self, function: Callable, *args) -> None:
        """Run in the main thread: a pika channel must not be used from two threads."""
        import pika

        if self.lost.is_set():
            raise ConnectionLost
        try:
            self.connection.add_callback_threadsafe(lambda: function(*args))
        except pika.exceptions.AMQPError as e:
            raise ConnectionLost from e

    def emit(self, event) -> None:
        """Send an event and wait until RabbitMQ has saved it."""
        done: Future = Future()
        self._call(self._publish, event.model_dump_json().encode(), done)
        while not done.done():
            if self.lost.wait(0.05) and not done.done():
                raise ConnectionLost
        if done.exception():
            raise ConnectionLost from done.exception()

    def _work(self, tag: int, body: bytes, redelivered: bool) -> None:
        try:
            handle(body, redelivered, self.storage, self.emit, self.make_pipeline)
            self._call(self.channel.basic_ack, tag)
        except ConnectionLost:
            log.warning("the connection was lost during a task, it will come again")
        except Exception as e:                                      # for example no connection to MinIO
            log.error("the task was interrupted: %s", type(e).__name__)
            time.sleep(RECONNECT_SECONDS)
            try:
                self._call(self.channel.basic_nack, tag)            # back to the queue
            except ConnectionLost:
                pass


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    logging.getLogger("pika").setLevel(logging.ERROR)
    url = os.getenv("RABBITMQ_URL")
    if not url:
        print("error: RABBITMQ_URL is not set", file=sys.stderr)
        return 1
    try:
        Worker(url, Storage()).run()
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    sys.exit(main())
