from pydantic import BaseModel, Field

from app.schemas.invoice import Invoice


class ExtractTextRequest(BaseModel):
    text: str = Field(min_length=1, max_length=20_000)


class ExtractResponse(BaseModel):
    """A draft, explicitly labelled as one.

    `confidence` and `warnings` ride alongside the invoice rather than being
    folded into it, so the UI can show the user what to check. An extraction
    presented as finished is the failure mode worth designing against — the
    numbers look authoritative whether or not they were read correctly.
    """

    invoice: Invoice
    confidence: str
    warnings: list[str]
    quota_remaining: int


class AiStatus(BaseModel):
    configured: bool
    model: str
    monthly_quota: int
    quota_remaining: int | None = None
    max_upload_mb: float
