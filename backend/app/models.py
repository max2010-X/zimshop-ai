"""All database tables. The definitions live in models_bot, models_shop and
models_accounts so each file stays small; importing this module registers them."""
from .models_bot import Followup, BotWorkflow, BotContact, BotConversation, User, AuthSession, BotCampaign, BotCampaignTarget, BotProduct
from .models_shop import ShopProfile, ShopProduct, ShopOrder, ShopOrderEvent
from .models_accounts import ShopAccount, AccountSession, SavedProduct, ShopReview, FeedPost, FeedLike, FeedComment, ShopVerification, BotLearnedPhrase, BotBusinessProfile, AccountInvite, MediaBlob
