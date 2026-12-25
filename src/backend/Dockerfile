FROM golang:1.22-alpine AS build

WORKDIR /app
COPY src/backend/go.mod src/backend/go.sum ./
RUN go mod download
COPY src/backend/ ./
COPY docs/consent/site/ ./consent/site/
RUN CGO_ENABLED=0 go build -o /server ./cmd/server

FROM alpine:3.21
RUN apk add --no-cache ca-certificates wget
COPY --from=build /server /server
COPY --from=build /app/consent/site /app/consent/site
ENV CONSENT_TEXT_DIR=/app/consent/site
EXPOSE 8080
ENTRYPOINT ["/server"]
