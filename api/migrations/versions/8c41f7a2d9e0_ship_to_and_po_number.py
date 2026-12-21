"""ship to and po number

Revision ID: 8c41f7a2d9e0
Revises: 340b5bb355c2
Create Date: 2026-12-21 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '8c41f7a2d9e0'
down_revision: Union[str, Sequence[str], None] = '340b5bb355c2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('invoices', sa.Column('po_number', sa.String(length=80), server_default='', nullable=False))
    op.add_column('invoices', sa.Column('ship_to', sa.Text(), server_default='', nullable=False))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('invoices', 'ship_to')
    op.drop_column('invoices', 'po_number')
