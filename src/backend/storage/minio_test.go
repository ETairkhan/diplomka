package storage

import (
	"context"
	"testing"
	"time"
)

func TestPresignedPutUsesPublicEndpoint(t *testing.T) {
	store, err := NewMinIOWithPublicEndpoint(
		"minio:9000",
		"localhost:9000",
		"access",
		"secret",
		"audio",
		false,
	)
	if err != nil {
		t.Fatalf("create MinIO storage: %v", err)
	}

	uploadURL, err := store.PresignedPut(context.Background(), "lessons/object/original.mp4", 15*time.Minute)
	if err != nil {
		t.Fatalf("create presigned upload URL: %v", err)
	}
	if uploadURL.Host != "localhost:9000" {
		t.Fatalf("presigned URL host = %q, want public endpoint", uploadURL.Host)
	}
	if uploadURL.Path != "/audio/lessons/object/original.mp4" {
		t.Fatalf("presigned URL path = %q, want audio bucket and object key", uploadURL.Path)
	}
	if uploadURL.Query().Get("X-Amz-Expires") != "900" {
		t.Fatalf("presigned URL expiry = %q, want 900 seconds", uploadURL.Query().Get("X-Amz-Expires"))
	}
}

func TestPresignedGetUsesPublicEndpointAndExpiration(t *testing.T) {
	store, err := NewMinIOWithPublicEndpoint(
		"minio:9000",
		"localhost:9000",
		"access",
		"secret",
		"audio",
		false,
	)
	if err != nil {
		t.Fatalf("create MinIO storage: %v", err)
	}

	audioURL, err := store.PresignedGet(context.Background(), "lessons/object/original.mp4", 15*time.Minute)
	if err != nil {
		t.Fatalf("create presigned audio URL: %v", err)
	}
	if audioURL.Host != "localhost:9000" {
		t.Fatalf("presigned URL host = %q, want public endpoint", audioURL.Host)
	}
	if audioURL.Path != "/audio/lessons/object/original.mp4" {
		t.Fatalf("presigned URL path = %q, want audio bucket and object key", audioURL.Path)
	}
	if audioURL.Query().Get("X-Amz-Expires") != "900" {
		t.Fatalf("presigned URL expiry = %q, want 900 seconds", audioURL.Query().Get("X-Amz-Expires"))
	}
}
