.PHONY: up down logs migrate-up migrate-down pgadmin

up:
	docker compose up --build -d

down:
	docker compose down

logs:
	docker compose logs -f --tail=100

migrate-up:
	docker compose run --rm migrate up

migrate-down:
	docker compose run --rm migrate down

pgadmin:
	docker compose --profile database-tools up -d postgres pgadmin
