# API documentation

Machine-readable: run the API and open `/swagger-ui/index.html` (spec at `/v3/api-docs`). Disabled in the `prod` profile or with `SWAGGER_ENABLED=false`.

All responses use `{success, message, data}`. Writes need the `X-XSRF-TOKEN` header (copy of the `XSRF-TOKEN` cookie). `POST /api/bookings` needs `Idempotency-Key`. Authorisation is data-driven: `GET /api/endpoints` lists each rule and the permissions that unlock it.

| Area | Endpoints |
|---|---|
| Auth | POST `/auth/register`, `/auth/login`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`; GET `/auth/me` |
| Catalogue | GET `/stations`, `/stations/search?q=`; POST/PUT `/stations`; trains CRUD + `/trains/{id}/schedules`, `/trains/{id}/runs`, `/trains/{id}/seats` |
| Search | GET `/trains/search`, `/journeys/plan`; POST `/fares/quote`; GET/PUT `/fares` |
| Booking | POST `/bookings`; GET `/bookings`, `/bookings/my`, `/bookings/{id}`, `/bookings/{id}/tracking`; POST `/bookings/{id}/cancel` |
| Payment | POST `/payments/initiate`, `/payments/webhook` (signed) ; GET `/refunds`; POST `/refunds/{id}/process` |
| Profile | GET/PUT `/profile`; GET/POST `/profile/passengers`; DELETE `/profile/passengers/{id}` |
| Notifications | GET `/notifications?before=&size=`; POST `/notifications/{id}/read`, `/notifications/read-all` |
| Operations | POST `/runs/cancel`, `/runs/delay` |
| Reports | GET `/reports/summary`, `/reports/dashboard`, `/reports/export` |
| Admin | users, roles, permissions, endpoints (API rules), audit, outbox (`GET /outbox`, POST `/outbox/{id}/replay`) |

Webhook signature: header `X-Signature` = hex HMAC-SHA256 of the raw body with `PAYMENT_WEBHOOK_SECRET`; body `{eventId, reference, status: SUCCEEDED|FAILED}`.
