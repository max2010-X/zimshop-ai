import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, LargeBinary, Numeric, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import JSON

from .database import Base


class ShopProfile(Base):
    """Seller shop settings for one browser (client id)."""
    __tablename__ = "shop_profiles"

    client_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    shop_name: Mapped[str] = mapped_column(String(120), nullable=False, default="My Shop")
    town: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    phone: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    logo_url: Mapped[str | None] = mapped_column(String(1000))
    rating: Mapped[float] = mapped_column(Float, nullable=False, default=5.0)
    sales: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    ecocash: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    delivery: Mapped[str] = mapped_column(String(40), nullable=False, default="Pickup")
    hours: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

class ShopProduct(Base):
    __tablename__ = "shop_products"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    client_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(String(60), nullable=False, default="Other")
    price: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    compare_price: Mapped[float | None] = mapped_column(Float)
    cost: Mapped[float | None] = mapped_column(Float)
    stock: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    town: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    delivery: Mapped[str] = mapped_column(String(40), nullable=False, default="Pickup")
    delivery_fee: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    photos: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="live")
    views: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    orders: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    boosted_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

class ShopOrder(Base):
    __tablename__ = "shop_orders"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    seller_client_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    buyer_client_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    product_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    product_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    product_image: Mapped[str | None] = mapped_column(String(1000))
    price: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    variant: Mapped[str] = mapped_column(String(60), nullable=False, default="")
    total: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    payment: Mapped[str] = mapped_column(String(20), nullable=False, default="WhatsApp")
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="enquiry_sent")
    product_link: Mapped[str] = mapped_column(String(500), nullable=False, default="")
    merchant_phone: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    enquiry_message: Mapped[str] = mapped_column(Text, nullable=False, default="")
    buyer_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    buyer_phone: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    buyer_town: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    shop_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    seller_phone: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    rating: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

class ShopOrderEvent(Base):
    """One step in the enquiry history: who changed the status and why."""
    __tablename__ = "shop_order_events"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("shop_orders.id", ondelete="CASCADE"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(30), nullable=False)
    actor: Mapped[str] = mapped_column(String(10), nullable=False, default="seller")
    note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
