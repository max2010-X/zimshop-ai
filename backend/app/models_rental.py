from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text, Boolean, Float
from sqlalchemy.orm import relationship

from .db import Base


class Owner(Base):
    __tablename__ = "owners"
    key = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    kind = Column(String, default="individual")
    city = Column(String, default="")
    suburb = Column(String, default="")
    bio = Column(Text, default="")
    avatar_url = Column(String, default="")
    verified = Column(Boolean, default=False)
    rating = Column(Float, default=0.0)
    reviews = Column(Integer, default=0)
    whatsapp = Column(String, default="")
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)


class Listing(Base):
    __tablename__ = "rental_listings"
    id = Column(String, primary_key=True)
    owner_key = Column(String, ForeignKey("owners.key"), nullable=False)
    title = Column(String, nullable=False)
    description = Column(Text, default="")
    category = Column(String, default="")
    size = Column(String, default="")
    colour = Column(String, default="")
    brand = Column(String, default="")
    condition = Column(String, default="Good")
    listing_type = Column(String, default="rent")
    price_per_day = Column(Float, nullable=False)
    deposit_amount = Column(Float, default=0.0)
    retail_value = Column(Float, default=0.0)
    city = Column(String, default="")
    suburb = Column(String, default="")
    delivery = Column(String, default="collection")
    photos = Column(Text, default="")
    is_active = Column(Boolean, default=True)
    featured = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    owner = relationship("Owner")


class RentalRequest(Base):
    __tablename__ = "rental_requests"
    id = Column(String, primary_key=True)
    listing_id = Column(String, ForeignKey("rental_listings.id"), nullable=False)
    renter_key = Column(String, nullable=False)
    renter_name = Column(String, nullable=False)
    start_date = Column(String, nullable=False)
    end_date = Column(String, nullable=False)
    delivery_method = Column(String, default="collection")
    delivery_address = Column(Text, default="")
    note = Column(Text, default="")
    status = Column(String, default="pending")
    created_at = Column(DateTime, default=datetime.utcnow)


class Conversation(Base):
    __tablename__ = "conversations"
    id = Column(String, primary_key=True)
    listing_id = Column(String, nullable=True)
    owner_key = Column(String, nullable=False)
    renter_key = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class Message(Base):
    __tablename__ = "messages"
    id = Column(String, primary_key=True)
    conversation_id = Column(String, ForeignKey("conversations.id"), nullable=False)
    sender_key = Column(String, nullable=False)
    body = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    read_at = Column(DateTime, nullable=True)


class Review(Base):
    __tablename__ = "reviews"
    id = Column(String, primary_key=True)
    listing_id = Column(String, ForeignKey("rental_listings.id"), nullable=False)
    author_key = Column(String, nullable=False)
    author_name = Column(String, nullable=False)
    rating = Column(Integer, nullable=False)
    comment = Column(Text, default="")
    created_at = Column(DateTime, default=datetime.utcnow)
