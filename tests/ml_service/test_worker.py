import io
import json
import os
import queue
import threading
import time
import uuid
from types import SimpleNamespace

import pika
import pytest
from test_pipeline import EXTRACT, Memory, Model

from ml.contracts import EVENTS_QUEUE, TASKS_QUEUE, parse_event
from ml.llm.adapter import LLMAdapter
from ml.pipeline import Pipeline
from ml.storage import MissingFile, Storage
from ml.worker import Worker

ANSWER = {"topics": [{"title": "Корни", "description": "Сколько их.", "parts": [1]}]}


class Broker:
    """The part of a pika connection that the worker uses. Channel calls from a wrong thread are errors."""

    def __init__(self, *tasks, fail_after=None):
        self.tasks, self.calls = list(tasks), queue.Queue()
        self.events, self.acked, self.returned = [], [], []
        self.is_open, self.fail_after, self.owner = True, fail_after, threading.get_ident()

    def channel(self):
        return self

    def queue_declare(self, name, durable):
        assert durable

    def confirm_delivery(self):
        self.confirmed = True

    def basic_qos(self, prefetch_count):
        assert prefetch_count == 1

    def basic_consume(self, name, callback):
        assert name == TASKS_QUEUE
        self.callback = callback

    def add_callback_threadsafe(self, call):
        self.calls.put(call)

    def process_data_events(self, time_limit):
        if self.tasks:
            body, redelivered = self.tasks.pop(0)
            self.callback(self, SimpleNamespace(delivery_tag=7, redelivered=redelivered), None, body)
        try:
            self.calls.get(timeout=0.2)()
        except queue.Empty:
            pass
        if self.acked:
            raise pika.exceptions.ConnectionClosed(0, "end of the test")

    def basic_publish(self, exchange, name, body, properties, mandatory):
        assert threading.get_ident() == self.owner and name == EVENTS_QUEUE and self.confirmed
        assert properties.delivery_mode == 2
        if self.fail_after is not None and len(self.events) >= self.fail_after:
            raise pika.exceptions.StreamLostError("lost")
        self.events.append(parse_event(body))

    def basic_ack(self, tag):
        assert threading.get_ident() == self.owner
        self.acked.append(tag)

    def close(self):
        self.is_open = False


def pipeline(storage, emit):
    return Pipeline(storage, emit, LLMAdapter(Model(ANSWER)), lambda s: None)


def run(broker, monkeypatch):
    monkeypatch.setattr(pika, "BlockingConnection", lambda parameters: broker)
    worker = Worker("amqp://localhost/", Memory({"m/a.txt": "Корни уравнения".encode()}), pipeline)
    with pytest.raises(pika.exceptions.AMQPError):
        worker.run_once()
    assert worker.job is None and worker.lost.is_set()


def test_task_is_acknowledged_after_its_events(monkeypatch):
    broker = Broker((json.dumps(EXTRACT).encode(), False))
    run(broker, monkeypatch)
    assert broker.acked == [7] and len(broker.events) == 5
    assert broker.events[-1].payload.kind == "topics"


def test_lost_connection_stops_the_task_without_acknowledgement(monkeypatch):
    broker = Broker((json.dumps(EXTRACT).encode(), False), fail_after=2)
    run(broker, monkeypatch)
    assert broker.acked == [] and len(broker.events) == 2


def test_storage_reads_checkpoints_and_reports_a_missing_file(tmp_path):
    from minio.error import S3Error

    class Client:
        def __init__(self):
            self.objects = {}

        def _get(self, key):
            if key not in self.objects:
                raise S3Error(None, "NoSuchKey", "", "", "", "")
            return self.objects[key]

        def put_object(self, bucket, key, data, length, content_type):
            self.objects[key] = data.read(length)

        def get_object(self, bucket, key):
            body = self._get(key)
            return SimpleNamespace(read=lambda: body, close=lambda: None, release_conn=lambda: None)

        def fget_object(self, bucket, key, path):
            self._get(key)

    storage = Storage(Client())
    assert storage.read_json("a") is None
    storage.write_json("a", {"text": "ё"})
    assert storage.read_json("a") == {"text": "ё"}
    with pytest.raises(MissingFile):
        storage.download("audio", "b", tmp_path / "b")


@pytest.mark.skipif(not os.getenv("WORKER_TEST_RABBITMQ_URL"), reason="needs real RabbitMQ and MinIO, runs in CI")
def test_with_real_rabbitmq_and_minio():
    storage = Storage()
    for bucket in (storage.materials, storage.audio):
        if not storage.client.bucket_exists(bucket):
            storage.client.make_bucket(bucket)
    material = str(uuid.uuid4())
    key = f"{material}/a.txt"
    text = "Корни уравнения".encode()
    storage.client.put_object(storage.materials, key, io.BytesIO(text), len(text))
    storage.write_json(f"checkpoints/{material}.json", {"a": "ё"})
    assert storage.read_json(f"checkpoints/{material}.json") == {"a": "ё"}
    assert storage.read_json(f"checkpoints/{material}/no.json") is None

    url = os.environ["WORKER_TEST_RABBITMQ_URL"]
    connection = pika.BlockingConnection(pika.URLParameters(url))
    channel = connection.channel()
    for name in (TASKS_QUEUE, EVENTS_QUEUE):
        channel.queue_declare(name, durable=True)
        channel.queue_purge(name)
    task = {**EXTRACT, "message_id": material, "material_id": material, "object_key": key}
    channel.basic_publish("", TASKS_QUEUE, json.dumps(task).encode())
    threading.Thread(target=Worker(url, storage, pipeline).run, daemon=True).start()

    events, deadline = [], time.time() + 30
    while time.time() < deadline and not (events and events[-1].type == "result"):
        _, _, body = channel.basic_get(EVENTS_QUEUE, auto_ack=True)
        if body:
            events.append(parse_event(body))
        else:
            time.sleep(0.1)
    assert [e.type for e in events] == ["status"] * 4 + ["result"]
    assert {str(e.material_id) for e in events} == {material}
    connection.close()
