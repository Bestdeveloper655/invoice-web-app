# Playwright's image ships Chromium and its system libraries already.
# Keep this tag in sync with the `playwright` version in requirements.txt —
# a mismatch means the driver looks for a browser build that isn't here.
FROM mcr.microsoft.com/playwright/python:v1.61.0-noble

WORKDIR /srv

# Scripts the base image's fonts don't cover well, Arabic and Urdu above all.
# Without these an invoice in those scripts prints as empty boxes.
RUN apt-get update \
    && apt-get install -y --no-install-recommends fonts-noto-core \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
# So the same image can run the migrations: `alembic upgrade head`.
COPY alembic.ini .
COPY migrations ./migrations

ENV PYTHONUNBUFFERED=1
EXPOSE 8000

# uvicorn has its own handling of X-Forwarded-For, which would replace the client
# address before the app sees it. TRUSTED_PROXY_HOPS is the one place to set this.
# "::" listens on IPv6 as well as IPv4. Railway's private network, which the web
# app uses to reach this API, is IPv6.
CMD ["uvicorn", "app.main:app", "--host", "::", "--port", "8000", "--no-proxy-headers"]
