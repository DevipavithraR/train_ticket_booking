# Security

| Control | Status |
|---|---|
| Authentication | BCrypt, session cookie (HttpOnly, SameSite=Lax, Secure under the `prod` profile), session id rotated on login |
| Account protection | 5 failed logins lock 15 min; timing-equalised unknown-email path; per-address rate limit on auth endpoints |
| Password reset | 256-bit random token, only its SHA-256 stored, 30 min expiry, single use, same response for unknown emails; token never logged |
| CSRF | Spring Security `csrf.spa()`; only the HMAC-signed webhook is exempt |
| Authorisation | Deny by default from the database; resource checks (owner / station / all) on bookings; saved passengers and notifications are always scoped to the caller (another user's id returns 404) |
| Escalation | `PrivilegeGuard` blocks granting what the caller does not hold |
| Injection | Parameterised SQL only; tests send SQL fragments in parameters |
| Headers | `X-Content-Type-Options`, frame denial, `Referrer-Policy: no-referrer`, API CSP `frame-ancestors 'none'`; nginx adds a full CSP for the UI |
| CSV export | cells starting with `= + - @` are neutralised |
| Secrets | From the environment only; the default database password was removed; compose requires `.env` values |
| Payment data | No card data is stored or processed (mock gateway) |
| Audit | Privileged actions write `security_audit_logs` |
| Tests | Role-by-endpoint probe for every seed role and every registered endpoint (forbidden must be 403, anonymous 401) |

## Not done
CAPTCHA, Argon2id, dependency scan results (CI step is advisory until an NVD key is configured), log scrubbing review, TLS termination config, encryption at rest (a deployment concern: use disk or tablespace encryption, or your cloud provider's).
