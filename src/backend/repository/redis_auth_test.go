package repository

import (
	"context"
	"testing"
	"time"

	"knowledge-control/backend/models"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
)

func TestRedisLoginLockoutExpiresAfterFifteenMinutes(t *testing.T) {
	server := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: server.Addr()})
	t.Cleanup(func() {
		if err := client.Close(); err != nil {
			t.Errorf("close Redis client: %v", err)
		}
	})
	store := NewRedisAuthStore(client)

	for attempt := 1; attempt <= maxLoginFailure; attempt++ {
		locked, err := store.RecordFailedLogin(context.Background(), "user@example.com")
		if err != nil {
			t.Fatalf("record failed login %d: %v", attempt, err)
		}
		if locked != (attempt == maxLoginFailure) {
			t.Fatalf("attempt %d: unexpected locked state %v", attempt, locked)
		}
	}
	ttl, err := store.LoginLockTTL(context.Background(), "user@example.com")
	if err != nil {
		t.Fatalf("read lock TTL: %v", err)
	}
	if ttl != loginWindow {
		t.Fatalf("expected lock TTL %s, got %s", loginWindow, ttl)
	}

	server.FastForward(loginWindow)
	ttl, err = store.LoginLockTTL(context.Background(), "user@example.com")
	if err != nil {
		t.Fatalf("read expired lock TTL: %v", err)
	}
	if ttl != 0 {
		t.Fatalf("expected lock to expire, got TTL %s", ttl)
	}
}

func TestRedisRefreshTokenIsSingleUse(t *testing.T) {
	server := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: server.Addr()})
	t.Cleanup(func() {
		if err := client.Close(); err != nil {
			t.Errorf("close Redis client: %v", err)
		}
	})
	store := NewRedisAuthStore(client)
	ctx := context.Background()

	if err := store.StoreRefreshToken(ctx, "token-hash", "user-id", 30*24*time.Hour); err != nil {
		t.Fatalf("store refresh token: %v", err)
	}
	userID, err := store.RefreshTokenUser(ctx, "token-hash")
	if err != nil || userID != "user-id" {
		t.Fatalf("read refresh token: user=%q err=%v", userID, err)
	}
	userID, err = store.ConsumeRefreshToken(ctx, "token-hash")
	if err != nil || userID != "user-id" {
		t.Fatalf("consume refresh token: user=%q err=%v", userID, err)
	}
	if _, err := store.RefreshTokenUser(ctx, "token-hash"); err != models.ErrNotFound {
		t.Fatalf("expected consumed token to be unavailable, got %v", err)
	}
}
