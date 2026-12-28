package storage

import (
	"context"
	"errors"
	"io"
	"net/url"
	"strings"
	"time"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
)

var ErrObjectNotFound = errors.New("object not found")

type MinIO struct {
	client        *minio.Client
	presignClient *minio.Client
	bucket        string
}

func NewMinIO(endpoint, accessKey, secretKey, bucket string, useSSL bool) (*MinIO, error) {
	return NewMinIOWithPublicEndpoint(endpoint, endpoint, accessKey, secretKey, bucket, useSSL)
}

func NewMinIOWithPublicEndpoint(endpoint, publicEndpoint, accessKey, secretKey, bucket string, useSSL bool) (*MinIO, error) {
	client, err := minio.New(endpoint, &minio.Options{
		Creds:  credentials.NewStaticV4(accessKey, secretKey, ""),
		Secure: useSSL,
	})
	if err != nil {
		return nil, err
	}
	presignClient := client
	if publicEndpoint != endpoint {
		// MinIO defaults to us-east-1; avoid querying the browser-only endpoint from the API container.
		presignClient, err = minio.New(publicEndpoint, &minio.Options{
			Creds:  credentials.NewStaticV4(accessKey, secretKey, ""),
			Secure: useSSL,
			Region: "us-east-1",
		})
		if err != nil {
			return nil, err
		}
	}
	return &MinIO{client: client, presignClient: presignClient, bucket: bucket}, nil
}

func (s *MinIO) Put(ctx context.Context, key, contentType string, reader io.Reader, size int64) error {
	_, err := s.client.PutObject(ctx, s.bucket, key, reader, size, minio.PutObjectOptions{
		ContentType: contentType,
	})
	return err
}

func (s *MinIO) Remove(ctx context.Context, key string) error {
	return s.client.RemoveObject(ctx, s.bucket, key, minio.RemoveObjectOptions{})
}

func (s *MinIO) PresignedPut(ctx context.Context, key string, expires time.Duration) (*url.URL, error) {
	return s.presignClient.PresignedPutObject(ctx, s.bucket, key, expires)
}

func (s *MinIO) PresignedGet(ctx context.Context, key string, expires time.Duration) (*url.URL, error) {
	return s.presignClient.PresignedGetObject(ctx, s.bucket, key, expires, nil)
}

func (s *MinIO) RemovePrefix(ctx context.Context, prefix string) error {
	directory := strings.TrimSuffix(strings.TrimPrefix(prefix, "checkpoints/"), "/")
	if !strings.HasPrefix(prefix, "checkpoints/") || !strings.HasSuffix(prefix, "/") ||
		strings.Count(prefix, "/") != 2 || directory == "" {
		return errors.New("object prefix must identify one checkpoints directory")
	}
	for object := range s.client.ListObjects(ctx, s.bucket, minio.ListObjectsOptions{
		Prefix:    prefix,
		Recursive: true,
	}) {
		if object.Err != nil {
			return object.Err
		}
		if err := s.Remove(ctx, object.Key); err != nil {
			return err
		}
	}
	return nil
}

type ObjectInfo struct {
	Size        int64
	ContentType string
}

func (s *MinIO) Stat(ctx context.Context, key string) (ObjectInfo, error) {
	info, err := s.client.StatObject(ctx, s.bucket, key, minio.StatObjectOptions{})
	if err != nil {
		response := minio.ToErrorResponse(err)
		if response.Code == "NoSuchKey" || response.Code == "NotFound" {
			return ObjectInfo{}, ErrObjectNotFound
		}
		return ObjectInfo{}, err
	}
	return ObjectInfo{Size: info.Size, ContentType: info.ContentType}, nil
}
