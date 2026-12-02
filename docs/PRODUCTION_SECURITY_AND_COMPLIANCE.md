# ACADEX Production Security, Infrastructure & Compliance Runbook

This runbook operationalizes the production hardening controls for **ACADEX**, a multi-tenant school management ERP handling minors' personal, medical, academic, and financial records under **Zimbabwe CDPA**, **POPIA**, and **GDPR** principles.

---

## 1. First-Time Hardened Production Deployment (Caddy Auto-TLS)

1. **Generate strong 256-bit secrets** (never reuse dev credentials or commit `.env`):
   ```bash
   chmod +x deploy/scripts/*.sh
   ./deploy/scripts/generate-secrets.sh .env
   ```
2. **Edit `.env`** and fill in:
   - `APP_DOMAIN` (e.g. `app.yourschool.co.zw`) and `ACME_EMAIL`
   - `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`
   - `GEMINI_API_KEY` (paid tier / Vertex AI under a signed Google Cloud DPA)
   - `PAYNOW_INTEGRATION_ID`, `PAYNOW_INTEGRATION_KEY` (keep `ALLOW_PAYNOW_SIMULATION=false`)
   - `BACKUP_AGE_RECIPIENT` (from `age-keygen -o /root/acadex-backup.key`)
3. **Firewall rules (host):** Allow ONLY TCP `22` (SSH, key-only), `80`, `443`, and UDP `443` (HTTP/3). Ports `5432`, `6379`, and `5000` are strictly internal to `acadex_internal` Docker network.
4. **Launch the stack:**
   ```bash
   # Standard hardened stack:
   docker compose -f docker-compose.prod.yml up -d --build

   # With ClamAV malware scanning enabled (also set CLAMAV_HOST=clamav and CLAMAV_REQUIRED=true in .env):
   docker compose -f docker-compose.prod.yml --profile clamav up -d --build
   ```
5. **Same-Origin Cookie Guarantee:** Caddy proxies `/api/*` and serves the SPA on `https://${APP_DOMAIN}`, ensuring `HttpOnly; Secure; SameSite=Lax` auth cookies remain first-party across Chrome, Safari/iOS, and Firefox.

---

## 2. PostgreSQL Defense-in-Depth (`NOBYPASSRLS` + 245-Table RLS)

Every time you add new Prisma models with `schoolId`, regenerate the RLS SQL file:
```bash
node backend/scripts/generate-rls.js
```

Apply the `acadex_app` (`NOSUPERUSER NOBYPASSRLS`) role and RLS policies once after initial migrations (using the migrator credential):
```bash
source .env
docker compose -f docker-compose.prod.yml exec -T db \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -v app_password="'$POSTGRES_APP_PASSWORD'" \
  -f /dev/stdin < backend/prisma/rls/setup_rls.sql
```

### Prisma-Safe Pooling Rules
- `DATABASE_URL` uses `acadex_app` with explicit pool limits (`?connection_limit=20&pool_timeout=15`).
- `DATABASE_MIGRATE_URL` uses `acadex_migrator` **only** during `prisma migrate deploy`.
- `acadex_app` enforces `statement_timeout = '15s'` and `idle_in_transaction_session_timeout = '30s'`.
- Always use `withTenantRLS(schoolId, tx => ...)` or `withSystemRLS(tx => ...)` in [prisma.ts](../backend/src/lib/prisma.ts) for transaction-local `set_config(..., true)` scoping — never `SET SESSION`, which leaks across pooled connections.

---

## 3. Zero-Downtime Secret & QR Key Rotation SOP

| Secret | Rotation Frequency | Zero-Downtime Procedure |
| :--- | :--- | :--- |
| `JWT_SECRET` | Quarterly or immediately on suspected compromise | Update `JWT_SECRET` in `.env` and restart `backend`. All active users will cleanly re-authenticate. |
| `QR_SIGNING_SECRET` / `GATE_SECRET` | Semi-annually | Move current value into `QR_SIGNING_SECRET_PREVIOUS` (comma-separated list), set a new 32-byte hex value in `QR_SIGNING_SECRET`, and restart `backend`. New documents sign with the new key while previously printed receipts, report cards, and ID cards continue verifying via `QR_SIGNING_SECRET_PREVIOUS`. |
| `POSTGRES_PASSWORD` / `POSTGRES_APP_PASSWORD` / `REDIS_PASSWORD` | Semi-annually | Update DB/Redis user password first, then update `.env` and restart `backend`. |

---

## 4. Encrypted Daily Backups & Monthly Restore Drills

1. **Create an `age` keypair** (store the private key `/root/acadex-backup.key` offline in a password manager as well as root-only `0400` on a restore host):
   ```bash
   age-keygen -o /root/acadex-backup.key
   chmod 400 /root/acadex-backup.key
   # Put the `age1...` public key in .env as BACKUP_AGE_RECIPIENT
   ```
2. **Schedule daily backups & monthly restore tests via cron:**
   ```cron
   # Daily encrypted PostgreSQL backup at 02:15 UTC
   15 2 * * * /opt/acadex/deploy/scripts/backup-db.sh >> /var/log/acadex-backup.log 2>&1

   # Monthly automated restore verification on the 1st at 04:00 UTC
   0 4 1 * * BACKUP_AGE_IDENTITY=/root/acadex-backup.key /opt/acadex/deploy/scripts/verify-restore.sh >> /var/log/acadex-restore-verify.log 2>&1
   ```
3. **Offsite Immutability:** Configure `BACKUP_RCLONE_REMOTE` pointing to Backblaze B2 or AWS S3 with **Object Lock (WORM)** enabled so ransomware cannot delete historical backups.

---

## 5. Zimbabwe CDPA / POPIA / GDPR Compliance Checklist

1. **Controller / Processor DPA:** Execute a Data Processing Agreement with each onboarded school defining the school as *Data Controller* and ACADEX as *Data Processor*, covering parental/guardian consent for minors' records, clinic/medical records, and campus gate logs.
2. **AI / Google Gemini (`GEMINI_API_KEY`):**
   - Production MUST use **Google Gemini Paid Tier or Vertex AI** with a signed Google Cloud DPA and zero-data-retention (never free tier, which may use prompts for model training).
   - [ai.ts](../backend/src/services/ai.ts) automatically scrubs Zimbabwe National IDs, emails, and phone numbers from user prompts before calling Gemini and strips HTML/script tags from responses.
3. **Data Retention & Minimization:**
   - Enable `RETENTION_ENABLED=true` in `.env` to activate [data-retention.job.ts](../backend/src/jobs/data-retention.job.ts) (purges expired `UserSession` >30d, processed `BiometricRawLog` >90d, completed `NotificationQueue` >180d).
   - **Statutory Safeguard:** Financial ledgers (`JournalEntry`, `StudentPayment`, `Fee`, `Invoice`, `Receipt`) are **never** purged by the retention job (7-year ZIMRA statutory retention).
   - Keep `AuditLog` append-only for at least **12 months** (365+ days).
4. **Incident & Breach Response (24–72 Hour Window):**
   - Monitor `AuditLog` for `SUPER_ADMIN_IMPERSONATE`, anomalous failed login bursts, and 403/500 spikes.
   - On confirmed unauthorized access to minors' data:
     1. Rotate `JWT_SECRET` immediately and revoke affected `UserSession` records.
     2. Preserve `AuditLog` and reverse-proxy logs for forensics.
     3. Notify affected schools (Data Controllers) immediately and report to **POTRAZ** (Zimbabwe CDPA — within 24 hours) / **Information Regulator** (POPIA) / supervisory authority (GDPR — within 72 hours) as applicable.

