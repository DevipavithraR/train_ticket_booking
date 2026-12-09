# Operations

## Run
`cp .env.example .env` (edit every value), then `docker compose up --build` -> UI on http://localhost:8000. With monitoring: `docker compose --profile monitoring up` (Prometheus :9090, Grafana :3000, dashboard "Train Booking" provisioned).
*Compose and Dockerfiles were written but could not be built here: the Docker daemon was not running.*

## Health and metrics
Port 8081: `/actuator/health/liveness`, `/actuator/health/readiness`, `/actuator/prometheus`. Business metrics: `booking_attempts_total{result}`, `booking_holds_expired_total`, `booking_waitlist_promoted_total`, `payment_outcome_total{result}`, `outbox_pending`, `outbox_dead`, plus HTTP and Hikari metrics. Traces export is off unless `OTLP_TRACES_ENABLED=true`. The `prod` profile writes ECS JSON logs.

## Backup and restore
```
pg_dump -U <user> -h <host> -Fc train_booking_db > train_booking_$(date +%F).dump
createdb -U <user> train_booking_restore
pg_restore -U <user> -h <host> -d train_booking_restore --no-owner train_booking_$(date +%F).dump
```
Restore test: restore into a new database, start the API with `DB_URL` pointing at it (Flyway validates the schema history), run the consistency query in `concurrency-design.md`. This procedure was not executed as a formal drill.
