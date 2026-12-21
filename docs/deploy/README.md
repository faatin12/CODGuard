# Production Deploy

Frontend on **Vercel**. Backend on a **VPS without Docker**: Postgres, Django under gunicorn, systemd, Caddy for HTTPS.

```
Browser ──> Vercel (Next.js, https://app.example.com)
              │  rewrite /api/*
              ▼
        VPS: Caddy :443 (https://api.example.com) ──> gunicorn 127.0.0.1:8000 ──> Postgres (localhost)
              ▲
Retell ── webhook ──┘          Django ──> OpenRouter, Retell API
```

The browser only ever talks to the Vercel domain, so cookies are first-party and CORS is not needed. Django sees the requests as coming from Vercel.

Replace `app.example.com` (frontend) and `api.example.com` (backend) with your own domains everywhere below. The guide assumes **Ubuntu 24.04** (Python 3.12, which Django 6.1 needs). Other distros work if they have Python 3.12 or newer.

## 0. Before you start

You need:

- A VPS with a public IPv4, root or sudo access, 1 GB RAM or more.
- A domain you can edit DNS for.
- A Vercel account with the GitHub repo connected.
- An OpenRouter API key (backend `.env`).
- Retell API key, agent id and phone number (voice calls).

Order matters: **backend first** (Vercel needs the API URL at build time), then Vercel, then the two cross-links (CSRF origin, Retell webhook).

---

## 1. DNS

Create one record at your DNS provider:

| Type | Name | Value |
|---|---|---|
| A | `api` | the VPS public IP |

Check from your laptop: `dig +short api.example.com` returns the VPS IP. Caddy cannot get a certificate until this resolves. The `app` record is added later, by Vercel (step 11).

---

## 2. VPS: base setup

SSH in as root (or a sudo user) and run:

```bash
apt update && apt upgrade -y
apt install -y git curl ufw postgresql postgresql-contrib python3 python3-venv python3-dev build-essential libpq-dev debian-keyring debian-archive-keyring apt-transport-https
python3 --version        # must print 3.12 or newer
```

Create a service user that owns the app and cannot log in with a password:

```bash
adduser --system --group --home /srv/codguard --shell /bin/bash codguard
```

Firewall: allow SSH, HTTP (Caddy needs it for certificate checks) and HTTPS only. Postgres and gunicorn stay on localhost and are never exposed.

```bash
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
ufw status
```

---

## 3. Postgres

```bash
PGPASS=$(openssl rand -hex 24)
echo "$PGPASS"     # copy it, you need it in step 5
sudo -u postgres psql <<SQL
CREATE ROLE codguard LOGIN PASSWORD '$PGPASS';
CREATE DATABASE codguard OWNER codguard ENCODING 'UTF8';
SQL
```

The password is hex on purpose: no characters that need escaping in `DATABASE_URL`. The resulting URL is:

```
postgres://codguard:<PGPASS>@127.0.0.1:5432/codguard
```

Check: `PGPASSWORD=<PGPASS> psql -h 127.0.0.1 -U codguard codguard -c 'select 1'`. Postgres listens on localhost only by default; leave it that way.

---

## 4. Code and Python environment

```bash
sudo -u codguard -H bash <<'EOF'
cd /srv/codguard
git clone https://github.com/faatin12/CODGuard.git app
cd app/backend
python3 -m venv .venv
.venv/bin/pip install --upgrade pip
.venv/bin/pip install -r requirements.txt
EOF
```

The repo is cloned to `/srv/codguard/app`, the Django project is `/srv/codguard/app/backend`. For a private repo, add a read-only deploy key to the `codguard` user and clone over SSH instead.

`ml/model.joblib` (the risk model) is committed, so there is no training step. If you retrain, run `python -m ml.train` and commit the file.

---

## 5. Backend environment file

Generate the secrets (run on the VPS, keep the output):

```bash
cd /srv/codguard/app/backend
.venv/bin/python -c "from django.core.management.utils import get_random_secret_key as k; print('SECRET_KEY=' + k())"
.venv/bin/python -c "from cryptography.fernet import Fernet; print('PHONE_ENC_KEY=' + Fernet.generate_key().decode())"
echo "PHONE_HASH_KEY=$(openssl rand -hex 32)"
```

> **Back up `PHONE_ENC_KEY` and `PHONE_HASH_KEY` outside the server (password manager).** Losing the encryption key makes every stored phone number unreadable. Changing the hash key breaks buyer matching, so repeat buyers look new. Never rotate them casually.

Create the file as the app user and lock it down:

```bash
sudo -u codguard -H nano /srv/codguard/app/backend/.env
chmod 600 /srv/codguard/app/backend/.env
```

Contents (this is the full list; the template is `backend/.env.example`):

```ini
# --- Django ---
DEBUG=0
SECRET_KEY=<generated above>
ALLOWED_HOSTS=api.example.com
# The Vercel domain, with https://, no trailing slash. Comma-separate if you add a custom domain later.
CSRF_TRUSTED_ORIGINS=https://app.example.com
DATABASE_URL=postgres://codguard:<PGPASS>@127.0.0.1:5432/codguard

# --- Demo and signup ---
# Same as local: demo account on. Set a real password for it.
DEMO_MODE=1
DEMO_PASSWORD=<choose a password>
REGISTRATION_ENABLED=1

# --- Proxy ---
NUM_PROXIES=1

# --- Phone number protection ---
PHONE_ENC_KEY=<generated above>
PHONE_HASH_KEY=<generated above>

# --- LLM (OpenRouter) ---
OPENROUTER_API_KEY=sk-or-v1-...
OPENROUTER_MODEL=google/gemma-4-26b-a4b-it
OPENROUTER_FALLBACK_MODEL=google/gemini-2.5-flash-lite
LLM_TIMEOUT_SECONDS=5
LLM_VISION_TIMEOUT_SECONDS=30

# --- Voice calls (Retell), leave empty to run without calls ---
RETELL_API_KEY=
RETELL_AGENT_ID=
RETELL_FROM_NUMBER=
# 1 shows "Call buyer's phone". Only after a test call to a BD mobile works.
PHONE_CALLS_ENABLED=0
```

| Variable | Required | What it does |
|---|---|---|
| `DEBUG` | yes | Must be `0`. Turns on secure cookies, the HTTPS proxy header, and the startup checks below. |
| `SECRET_KEY` | yes | Django signing key. The server refuses to start without it when `DEBUG=0`. |
| `ALLOWED_HOSTS` | yes | The API hostname. Empty means every request gets 400. |
| `CSRF_TRUSTED_ORIGINS` | yes | The Vercel origin. Without it every login and POST fails with a CSRF 403, because the browser's `Origin` is the Vercel domain. |
| `DATABASE_URL` | yes | Postgres URL. Empty falls back to a local SQLite file, which you do not want in production. |
| `PHONE_ENC_KEY` | yes | Fernet key that encrypts phone numbers at rest. Server refuses to start without it. |
| `PHONE_HASH_KEY` | yes | Secret for phone hashing (buyer lookup and dedupe). Server refuses to start without it. |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | for AI | Both must be set. If either is missing, chat extraction uses regex only, and screenshot reading answers `503 ai_not_configured`. |
| `OPENROUTER_FALLBACK_MODEL` | no | Second model tried when the first fails. |
| `LLM_TIMEOUT_SECONDS` | no | Text AI call limit. Default 5. |
| `LLM_VISION_TIMEOUT_SECONDS` | no | Screenshot AI call limit. Default 30. |
| `NUM_PROXIES` | yes | Number of proxies in front of Django. `1` (Caddy). See the rate-limit note in step 12. |
| `DEMO_MODE` | no | `1` (as in local) enables the demo account, demo samples and simulated outcomes. Use `0` for a real customer launch. |
| `DEMO_PASSWORD` | no | Password of the demo account when `DEMO_MODE=1`. Empty means the demo account opens only through the demo button. |
| `REGISTRATION_ENABLED` | no | `1` lets anyone sign up. `0` closes signup (the endpoint answers 404). |
| `RETELL_API_KEY` | for calls | Used to create calls and to verify the webhook signature. |
| `RETELL_AGENT_ID` | for calls | The Retell agent that places the confirmation calls. |
| `RETELL_FROM_NUMBER` | phone calls | Caller ID, E.164 (`+8801...`). |
| `PHONE_CALLS_ENABLED` | no | `1` shows "Call buyer's phone" in the UI. Keep `0` until a test call to a BD mobile works. Web calls do not need it. |

Settings are read once at start, so **every change to `.env` needs `systemctl restart codguard`**.

---

## 6. Database, static files, first user

```bash
sudo -u codguard -H bash <<'EOF'
cd /srv/codguard/app/backend
.venv/bin/python manage.py check --deploy
.venv/bin/python manage.py migrate
.venv/bin/python manage.py collectstatic --noinput
EOF
```

`check --deploy` may warn about HSTS and similar. Those are optional. It must not error. An error like `PHONE_HASH_KEY must be set when DEBUG=0` means a variable is missing in `.env`.

Create the admin user (used for `/admin`):

```bash
sudo -u codguard -H /srv/codguard/app/backend/.venv/bin/python /srv/codguard/app/backend/manage.py createsuperuser
```

A superuser has no seller profile, so it cannot use the app screens. Sellers sign up on the site (or you create them in `/admin`).

Creates the demo account and sample orders (needs `DEMO_MODE=1` in `.env`, as set above):

```bash
sudo -u codguard -H /srv/codguard/app/backend/.venv/bin/python /srv/codguard/app/backend/manage.py seed_demo
```

---

## 7. gunicorn under systemd

Create `/etc/systemd/system/codguard.service`:

```ini
[Unit]
Description=CODGuard Django API
After=network.target postgresql.service
Requires=postgresql.service

[Service]
User=codguard
Group=codguard
WorkingDirectory=/srv/codguard/app/backend
ExecStart=/srv/codguard/app/backend/.venv/bin/gunicorn config.wsgi \
    --bind 127.0.0.1:8000 \
    --workers 3 \
    --timeout 90 \
    --access-logfile - \
    --error-logfile -
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

Why these numbers: `--workers 3` suits a 1 to 2 core VPS (rule of thumb: 2 x cores + 1). `--timeout 90` is longer than gunicorn's default 30 s because a screenshot call can take up to 30 s on the first model and another 30 s on the fallback. With the default, gunicorn would kill the worker mid-call.

```bash
systemctl daemon-reload
systemctl enable --now codguard
systemctl status codguard --no-pager
curl -s http://127.0.0.1:8000/api/health        # {"ok": true}
```

If it fails: `journalctl -u codguard -n 50 --no-pager`.

---

## 8. Caddy (HTTPS and reverse proxy)

Install from the official repository:

```bash
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
apt update && apt install -y caddy
```

Replace `/etc/caddy/Caddyfile` with:

```caddyfile
api.example.com {
	encode gzip

	# Django admin CSS and JS (collectstatic output). The API itself needs no static files.
	handle_path /static/* {
		root * /srv/codguard/app/backend/staticfiles
		file_server
	}

	reverse_proxy 127.0.0.1:8000
}
```

Caddy runs as the `caddy` user, so it must be able to read the static folder:

```bash
chmod o+x /srv/codguard /srv/codguard/app /srv/codguard/app/backend
chmod -R o+rX /srv/codguard/app/backend/staticfiles
```

```bash
caddy validate --config /etc/caddy/Caddyfile
systemctl reload caddy
curl -s https://api.example.com/api/health      # {"ok": true}, over a valid certificate
```

Caddy fetches and renews the Let's Encrypt certificate by itself. If the curl fails with a certificate error, check that DNS resolves (step 1) and that ports 80 and 443 are open (step 2). Logs: `journalctl -u caddy -n 50 --no-pager`.

Caddy forwards `X-Forwarded-Proto: https` automatically, which is what `SECURE_PROXY_SSL_HEADER` in Django relies on.

---

## 9. Vercel (frontend)

1. In Vercel, **Add New → Project**, import the GitHub repo.
2. **Root Directory:** `frontend`. Framework preset: Next.js (auto-detected). Leave build and output commands at their defaults (`next build`). Node 20 or newer (the Vercel default is fine).
3. **Environment Variables** (Production, and Preview if you use previews):

| Variable | Value | Notes |
|---|---|---|
| `BACKEND_URL` | `https://api.example.com` | No trailing slash. Used by the `/api/*` rewrite in `next.config.ts`. |
| `NEXT_PUBLIC_DEMO` | `1` | `1` shows the "Use demo account" button on the login page and the sample chats on New order. Keep it equal to the backend `DEMO_MODE`. |

4. **Deploy.**

`BACKEND_URL` is read **at build time** (the rewrite is baked into the build). If you change it, or `NEXT_PUBLIC_DEMO`, you must **redeploy** (Deployments → ⋯ → Redeploy). Editing the variable alone does nothing.

There are no secrets in the frontend. Never put the OpenRouter or Retell keys in Vercel.

---

## 10. Connect the two sides

Once Vercel gives you a URL (for example `codguard.vercel.app`, or your custom domain from step 11):

1. On the VPS, set `CSRF_TRUSTED_ORIGINS=https://codguard.vercel.app` in `backend/.env`. Use the exact origin the browser shows, with `https://`. If you use both the `*.vercel.app` URL and a custom domain, list both, comma-separated.
2. `systemctl restart codguard`.

Skipping this is the most common failure: login returns 403 "CSRF verification failed".

---

## 11. Custom domain on Vercel (optional)

Project → **Settings → Domains → Add** `app.example.com`. Vercel shows a DNS record (a CNAME for a subdomain, usually `cname.vercel-dns.com`). Add it at your DNS provider. After it verifies, put the new origin into `CSRF_TRUSTED_ORIGINS` (step 10) and restart the backend.

---

## 12. Retell webhook (only if you use voice calls)

In the Retell dashboard, set the agent's webhook URL to:

```
https://api.example.com/api/hooks/retell
```

Use the API domain directly, not the Vercel one, so the signature check sees the untouched body. Django verifies the `x-retell-signature` header with `RETELL_API_KEY`, so the key in `.env` must be the same Retell account's key. The call outcome (confirmed, cancelled, wrong address) arrives through this webhook. If it is wrong, calls will start but orders stay in "calling".

Then test one **web call** from an order page before turning on `PHONE_CALLS_ENABLED=1`.

**Rate limits and the proxy chain.** The sign-up throttle (5 per hour) and the store-webhook throttle are keyed by client IP. Requests pass through Vercel and then Caddy, so with `NUM_PROXIES=1` Django may see Vercel's address instead of the visitor's. That would put all visitors in one bucket. I have not verified which address Django receives in your setup. After deploy, sign up from two networks, or log `request.META["HTTP_X_FORWARDED_FOR"]`, and adjust `NUM_PROXIES` if the buckets are shared. Logged-in endpoints (screenshot reading) are limited per user, not per IP.

---

## 13. Verify end to end

Run these in order. Each depends on the one before.

```bash
# 1. API alive, valid certificate
curl -s https://api.example.com/api/health                 # {"ok": true}

# 2. The Vercel rewrite reaches the API
curl -s https://app.example.com/api/health                 # {"ok": true}

# 3. Only the safe hosts are accepted
curl -s -o /dev/null -w "%{http_code}\n" -H "Host: evil.test" http://127.0.0.1:8000/api/health   # 400 (run on the VPS)
```

In the browser on `https://app.example.com`:

1. Sign up (or use the demo button when `DEMO_MODE=1`). A 403 here means step 10 is wrong.
2. **New order → Paste chat**: paste a sample chat, press "Read the chat". Fields appear. If `llm_used` is false in the response (Network tab), the OpenRouter variables are missing or wrong.
3. **New order → drop a screenshot** (for example `dataset/chat-images/orders/c02/chat.png`). Fields appear within about 5 seconds. The message "Reading screenshots is not set up on the server" means `OPENROUTER_API_KEY` or `OPENROUTER_MODEL` is empty. A very large screenshot failing only on the Vercel domain but working on the API domain would point to a body size limit on the rewrite; I have not tested this limit, so check it once with a real 3 to 4 MB image.
4. Create the order. The assessment and the recommendation appear.
5. `https://api.example.com/admin/` loads with styles (proves the static files route).

---

## 14. Updating the app

```bash
sudo -u codguard -H bash <<'EOF'
cd /srv/codguard/app
git pull --ff-only
cd backend
.venv/bin/pip install -r requirements.txt
.venv/bin/python manage.py migrate
.venv/bin/python manage.py collectstatic --noinput
EOF
chmod -R o+rX /srv/codguard/app/backend/staticfiles
systemctl restart codguard
```

The frontend redeploys by itself on every push to the branch Vercel watches. Backend and frontend are deployed separately: when an API change needs a matching UI change, deploy the backend first (additive changes are safe), then push the frontend.

**Rollback:** `git log --oneline`, `git checkout <good-commit>` in `/srv/codguard/app`, restart. A migration that already ran is not undone by this. Vercel: Deployments → pick the old deployment → **Promote to Production**.

---

## 15. Backups and operations

Daily database backup (as root):

```bash
mkdir -p /var/backups/codguard
cat > /etc/cron.daily/codguard-backup <<'EOF'
#!/bin/sh
sudo -u postgres pg_dump codguard | gzip > /var/backups/codguard/codguard-$(date +%F).sql.gz
find /var/backups/codguard -name '*.sql.gz' -mtime +14 -delete
EOF
chmod +x /etc/cron.daily/codguard-backup
```

Copy these dumps off the server too (another machine or object storage). A backup on the same disk does not survive losing the VPS. Restore: `gunzip -c dump.sql.gz | sudo -u postgres psql codguard` into an empty database. The dump is useless without `PHONE_ENC_KEY`, so keep that key backed up as well.

| Task | Command |
|---|---|
| API logs | `journalctl -u codguard -f` |
| Caddy logs | `journalctl -u caddy -f` |
| Restart API | `systemctl restart codguard` |
| Security updates | `apt install unattended-upgrades` |
| Disk and memory | `df -h`, `free -m` |

---

## 16. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Login or any POST returns 403 "CSRF verification failed" | `CSRF_TRUSTED_ORIGINS` lacks the exact browser origin (scheme included), or the backend was not restarted after editing. |
| Every request 400 "Bad Request (400)" | `ALLOWED_HOSTS` does not contain the API hostname. |
| `/api/...` on Vercel returns 404 or hits localhost | `BACKEND_URL` was missing or wrong at build time. Fix it and **redeploy**. |
| 502 from Vercel or Caddy | gunicorn is down: `systemctl status codguard`, then the journal. |
| Service will not start: "PHONE_HASH_KEY must be set when DEBUG=0" (or `PHONE_ENC_KEY`, `SECRET_KEY`) | Missing variable in `.env`. |
| Screenshot reading answers "not set up" | `OPENROUTER_API_KEY` or `OPENROUTER_MODEL` empty, or the service was not restarted after editing `.env`. |
| Screenshot reading answers "could not read text" | The AI call failed or the image has no readable chat. Check `journalctl -u codguard` for `OpenRouter call failed` (bad key, no credit, model id wrong). |
| Gunicorn "WORKER TIMEOUT" during a screenshot | `--timeout` is below the AI time limits. Keep it at 90. |
| Admin page has no styling | `collectstatic` not run, or the Caddy `/static/*` block or file permissions are wrong (step 8). |
| Call finishes but the order stays "calling" | The Retell webhook URL is wrong or the signature check fails (`RETELL_API_KEY` from another account). |
| Certificate error on the API domain | DNS does not point at the VPS yet, or ports 80 and 443 are closed. |

---

## 17. Production checklist

- [ ] `DEBUG=0`, long random `SECRET_KEY`
- [ ] `ALLOWED_HOSTS` and `CSRF_TRUSTED_ORIGINS` set, backend restarted
- [ ] `PHONE_ENC_KEY` and `PHONE_HASH_KEY` backed up off the server
- [ ] `DEMO_MODE` and `NEXT_PUBLIC_DEMO` match (both `1` for a demo site, both `0` for real customers)
- [ ] `REGISTRATION_ENABLED` chosen on purpose
- [ ] `.env` mode 600, owned by `codguard`; never committed
- [ ] Postgres and gunicorn listen on localhost only; firewall allows only 22, 80, 443
- [ ] Daily database dump, copied off the server
- [ ] `PHONE_CALLS_ENABLED=0` until a BD test call works (web calls work without it)
- [ ] OpenRouter key has spending limits set in the OpenRouter dashboard

## Why it is set up this way

- **No Docker:** requested for this deploy. `backend/Dockerfile` stays in the repo but this guide does not use it.
- **Caddy, not nginx:** one short config file and automatic certificates.
- **Postgres on the same VPS:** one machine to run for a small app. Move to a managed database when you need failover; only `DATABASE_URL` changes.
- **Vercel rewrite instead of calling the API domain from the browser:** keeps cookies first-party and avoids CORS. The cost is that Django sees Vercel as the client (see the note in step 12).
- **No whitenoise:** the only static files are for `/admin`, so Caddy serves them and nothing is added to the app.
