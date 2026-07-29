# Playwright's image ships Chromium and its system libraries already.
# Keep this tag in sync with the `playwright` version in requirements.txt —
# a mismatch means the driver looks for a browser build that isn't here.
FROM mcr.microsoft.com/playwright/python:v1.58.0-noble

WORKDIR /srv

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

ENV PYTHONUNBUFFERED=1
EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
