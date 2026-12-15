from sqlalchemy import Engine, inspect


def migrate_account_ownership(engine: Engine) -> None:
    statements = (
        "ALTER TABLE followups ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id)",
        "ALTER TABLE bot_workflows ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id)",
        "ALTER TABLE bot_contacts ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id)",
        "ALTER TABLE followups DROP CONSTRAINT IF EXISTS uq_followup_customer_message",
        "ALTER TABLE bot_contacts DROP CONSTRAINT IF EXISTS bot_contacts_whatsapp_id_key",
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_followup_user_customer_message ON followups(user_id, customer, message)",
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_bot_contact_user_phone_number ON bot_contacts(user_id, phone_number)",
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_bot_workflow_user_id ON bot_workflows(user_id)",
    )
    with engine.begin() as connection:
        for statement in statements:
            connection.exec_driver_sql(statement)


def migrate_sms_schema(engine: Engine) -> None:
    inspector = inspect(engine)
    with engine.begin() as connection:
        if inspector.has_table("bot_contacts"):
            columns = {column["name"] for column in inspector.get_columns("bot_contacts")}
            if "whatsapp_id" in columns and "phone_number" not in columns:
                connection.exec_driver_sql(
                    "ALTER TABLE bot_contacts RENAME COLUMN whatsapp_id TO phone_number"
                )
            elif "phone_number" not in columns:
                connection.exec_driver_sql(
                    "ALTER TABLE bot_contacts ADD COLUMN phone_number VARCHAR(40)"
                )
            if "sms_consent" not in columns:
                connection.exec_driver_sql(
                    "ALTER TABLE bot_contacts ADD COLUMN sms_consent BOOLEAN NOT NULL DEFAULT FALSE"
                )
            if "marketing_consent" not in columns:
                connection.exec_driver_sql(
                    "ALTER TABLE bot_contacts ADD COLUMN marketing_consent BOOLEAN NOT NULL DEFAULT FALSE"
                )
            if "consent_updated_at" not in columns:
                connection.exec_driver_sql(
                    "ALTER TABLE bot_contacts ADD COLUMN consent_updated_at TIMESTAMP WITH TIME ZONE"
                )
            if "interests" not in columns:
                connection.exec_driver_sql(
                    "ALTER TABLE bot_contacts ADD COLUMN interests JSON NOT NULL DEFAULT '[]'"
                )
        if inspector.has_table("bot_workflows"):
            columns = {column["name"] for column in inspector.get_columns("bot_workflows")}
            if "phone_number" not in columns:
                connection.exec_driver_sql(
                    "ALTER TABLE bot_workflows ADD COLUMN phone_number VARCHAR(40)"
                )
            if "gateway_device_id" not in columns:
                connection.exec_driver_sql(
                    "ALTER TABLE bot_workflows ADD COLUMN gateway_device_id VARCHAR(100)"
                )
            if "gateway_last_seen" not in columns:
                connection.exec_driver_sql(
                    "ALTER TABLE bot_workflows ADD COLUMN gateway_last_seen TIMESTAMP WITH TIME ZONE"
                )
            if "sms_mode" not in columns:
                connection.exec_driver_sql(
                    "ALTER TABLE bot_workflows ADD COLUMN sms_mode VARCHAR(20) NOT NULL DEFAULT 'android'"
                )
        if inspector.has_table("bot_conversations"):
            columns = {column["name"] for column in inspector.get_columns("bot_conversations")}
            if "delivery_status" not in columns:
                connection.exec_driver_sql(
                    "ALTER TABLE bot_conversations ADD COLUMN delivery_status VARCHAR(20) NOT NULL DEFAULT 'unknown'"
                )


def migrate_orders_schema(engine: Engine) -> None:
    """Add the WhatsApp enquiry columns to orders made before this change."""
    inspector = inspect(engine)
    if not inspector.has_table("shop_orders"):
        return
    columns = {column["name"] for column in inspector.get_columns("shop_orders")}
    with engine.begin() as connection:
        if "variant" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE shop_orders ADD COLUMN variant VARCHAR(60) NOT NULL DEFAULT ''"
            )
        if "product_link" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE shop_orders ADD COLUMN product_link VARCHAR(500) NOT NULL DEFAULT ''"
            )
        if "merchant_phone" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE shop_orders ADD COLUMN merchant_phone VARCHAR(40) NOT NULL DEFAULT ''"
            )
        if "enquiry_message" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE shop_orders ADD COLUMN enquiry_message TEXT NOT NULL DEFAULT ''"
            )
    # Old orders become WhatsApp enquiries so the new statuses fit them.
    with engine.begin() as connection:
        connection.exec_driver_sql("UPDATE shop_orders SET status = 'enquiry_sent' WHERE status = 'new'")
        connection.exec_driver_sql("UPDATE shop_orders SET status = 'ready' WHERE status = 'delivering'")
        connection.exec_driver_sql("UPDATE shop_orders SET status = 'completed' WHERE status = 'delivered'")


def migrate_accounts_schema(engine: Engine) -> None:
    """Give older accounts the business or creator type."""
    inspector = inspect(engine)
    if not inspector.has_table("shop_accounts"):
        return
    columns = {column["name"] for column in inspector.get_columns("shop_accounts")}
    if "account_type" in columns:
        return
    with engine.begin() as connection:
        connection.exec_driver_sql(
            "ALTER TABLE shop_accounts ADD COLUMN account_type VARCHAR(10) NOT NULL DEFAULT 'business'"
        )
        connection.exec_driver_sql(
            "UPDATE shop_accounts SET account_type = 'creator' WHERE role = 'buyer'"
        )


def migrate_profile_schema(engine: Engine) -> None:
    """Profile photo, invite count and post sound columns for old tables."""
    inspector = inspect(engine)
    with engine.begin() as connection:
        if inspector.has_table("shop_accounts"):
            cols = {c["name"] for c in inspector.get_columns("shop_accounts")}
            if "avatar_url" not in cols:
                connection.exec_driver_sql("ALTER TABLE shop_accounts ADD COLUMN avatar_url VARCHAR(1000)")
            if "bio" not in cols:
                connection.exec_driver_sql("ALTER TABLE shop_accounts ADD COLUMN bio TEXT NOT NULL DEFAULT ''")
            if "invites_sent" not in cols:
                connection.exec_driver_sql("ALTER TABLE shop_accounts ADD COLUMN invites_sent INTEGER NOT NULL DEFAULT 0")
        if inspector.has_table("feed_posts"):
            cols = {c["name"] for c in inspector.get_columns("feed_posts")}
            if "audio_url" not in cols:
                connection.exec_driver_sql("ALTER TABLE feed_posts ADD COLUMN audio_url VARCHAR(1000)")
            if "audio_title" not in cols:
                connection.exec_driver_sql("ALTER TABLE feed_posts ADD COLUMN audio_title VARCHAR(120) NOT NULL DEFAULT ''")
        if inspector.has_table("feed_comments"):
            cols = {c["name"] for c in inspector.get_columns("feed_comments")}
            if "author_avatar" not in cols:
                connection.exec_driver_sql("ALTER TABLE feed_comments ADD COLUMN author_avatar VARCHAR(1000)")


def migrate_bot_product_image_schema(engine: Engine) -> None:
    inspector = inspect(engine)
    with engine.begin() as connection:
        if inspector.has_table("bot_products"):
            columns = {column["name"] for column in inspector.get_columns("bot_products")}
            if "image_url" not in columns:
                connection.exec_driver_sql(
                    "ALTER TABLE bot_products ADD COLUMN image_url VARCHAR(1000)"
                )
        if inspector.has_table("bot_business_profiles"):
            columns = {column["name"] for column in inspector.get_columns("bot_business_profiles")}
            if "query_retention_days" not in columns:
                connection.exec_driver_sql(
                    "ALTER TABLE bot_business_profiles ADD COLUMN query_retention_days INTEGER DEFAULT 90"
                )
