package repository

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"time"

	"knowledge-control/backend/models"

	"github.com/redis/go-redis/v9"
)

const (
	loginWindow     = 15 * time.Minute
	maxLoginFailure = 5
)

var recordFailedLoginScript = redis.NewScript(`
local failures = redis.call("INCR", KEYS[1])
if failures == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
if failures >= tonumber(ARGV[2]) then
  redis.call("SET", KEYS[2], "1", "EX", ARGV[1])
  return 1
end
return 0
`)

type RedisAuthStore struct {
	client *redis.Client
}

func OpenRedis(ctx context.Context, connectionURL string) (*RedisAuthStore, error) {
	options, err := redis.ParseURL(connectionURL)
	if err != nil {
		return nil, fmt.Errorf("parse Redis connection URL: %w", err)
	}
	client := redis.NewClient(options)
	if err := client.Ping(ctx).Err(); err != nil {
		_ = client.Close()
		return nil, fmt.Errorf("connect to Redis: %w", err)
	}
	return &RedisAuthStore{client: client}, nil
}

func NewRedisAuthStore(client *redis.Client) *RedisAuthStore {
	return &RedisAuthStore{client: client}
}

func (s *RedisAuthStore) LoginLockTTL(ctx context.Context, email string) (time.Duration, error) {
	ttl, err := s.client.TTL(ctx, loginLockKey(email)).Result()
	if err != nil {
		return 0, fmt.Errorf("read login lock expiry: %w", err)
	}
	if ttl == -2 {
		return 0, nil
	}
	if ttl == -1 {
		return loginWindow, nil
	}
	return ttl, nil
}

func (s *RedisAuthStore) RecordFailedLogin(ctx context.Context, email string) (bool, error) {
	result, err := recordFailedLoginScript.Run(
		ctx,
		s.client,
		[]string{loginFailureKey(email), loginLockKey(email)},
		int64(loginWindow/time.Second),
		maxLoginFailure,
	).Int64()
	if err != nil {
		return false, fmt.Errorf("record failed login: %w", err)
	}
	return result == 1, nil
}

func (s *RedisAuthStore) ClearFailedLogins(ctx context.Context, email string) error {
	if err := s.client.Del(ctx, loginFailureKey(email), loginLockKey(email)).Err(); err != nil {
		return fmt.Errorf("clear failed login attempts: %w", err)
	}
	return nil
}

func (s *RedisAuthStore) StoreRefreshToken(ctx context.Context, tokenHash, userID string, ttl time.Duration) error {
	if err := s.client.Set(ctx, refreshKey(tokenHash), userID, ttl).Err(); err != nil {
		return fmt.Errorf("store refresh token: %w", err)
	}
	return nil
}

func (s *RedisAuthStore) RefreshTokenUser(ctx context.Context, tokenHash string) (string, error) {
	userID, err := s.client.Get(ctx, refreshKey(tokenHash)).Result()
	if errors.Is(err, redis.Nil) {
		return "", models.ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("get refresh token: %w", err)
	}
	return userID, nil
}

func (s *RedisAuthStore) ConsumeRefreshToken(ctx context.Context, tokenHash string) (string, error) {
	userID, err := s.client.GetDel(ctx, refreshKey(tokenHash)).Result()
	if errors.Is(err, redis.Nil) {
		return "", models.ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("consume refresh token: %w", err)
	}
	return userID, nil
}

func (s *RedisAuthStore) DeleteRefreshToken(ctx context.Context, tokenHash string) error {
	if err := s.client.Del(ctx, refreshKey(tokenHash)).Err(); err != nil {
		return fmt.Errorf("delete refresh token: %w", err)
	}
	return nil
}

func (s *RedisAuthStore) Close() error {
	return s.client.Close()
}

func loginFailureKey(email string) string {
	return "auth:login:failures:" + hashKey(email)
}

func loginLockKey(email string) string {
	return "auth:login:lock:" + hashKey(email)
}

func refreshKey(tokenHash string) string {
	return "auth:refresh:" + tokenHash
}

func hashKey(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}
