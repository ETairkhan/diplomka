module knowledge-control/backend-tests

go 1.22

require knowledge-control/backend v0.0.0

require (
	github.com/go-chi/chi/v5 v5.2.1 // indirect
	github.com/golang-jwt/jwt/v5 v5.2.1 // indirect
	github.com/rabbitmq/amqp091-go v1.10.0 // indirect
	golang.org/x/crypto v0.31.0 // indirect
)

replace knowledge-control/backend => ../../src/backend
