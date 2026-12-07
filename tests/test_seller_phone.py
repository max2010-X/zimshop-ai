import unittest

from pydantic import ValidationError

from backend.app.schemas import (
    MarketplaceBusinessUpdate,
    MarketplaceSellerRegister,
    normalise_marketplace_phone,
)


class NormaliseMarketplacePhoneTests(unittest.TestCase):
    def test_local_zimbabwe_numbers_gain_the_country_code(self):
        self.assertEqual(normalise_marketplace_phone("0771234567"), "+263771234567")
        self.assertEqual(normalise_marketplace_phone("077 123 4567"), "+263771234567")
        self.assertEqual(normalise_marketplace_phone("771234567"), "+263771234567")

    def test_numbers_that_already_carry_a_country_code_are_kept(self):
        self.assertEqual(normalise_marketplace_phone("+263771234567"), "+263771234567")
        self.assertEqual(normalise_marketplace_phone("+27 82 123 4567"), "+27821234567")
        self.assertEqual(normalise_marketplace_phone("0044 123 456789"), "+44123456789")

    def test_unusable_numbers_are_rejected(self):
        with self.assertRaises(ValueError):
            normalise_marketplace_phone("123")
        with self.assertRaises(ValueError):
            normalise_marketplace_phone("")


def _register(phone: str) -> MarketplaceSellerRegister:
    return MarketplaceSellerRegister(
        email="seller@example.co.zw",
        password="a-long-enough-password",
        business_name="Nyasha Electronics",
        phone_number=phone,
        location="Harare",
        physical_address="12 Samora Machel Avenue, Harare",
        legal_status="sole_proprietor",
        terms_accepted=True,
    )


class SellerPhoneValidatorTests(unittest.TestCase):
    def test_registration_stores_an_international_number(self):
        self.assertEqual(_register("0771234567").phone_number, "+263771234567")

    def test_registration_rejects_a_number_without_a_country_code(self):
        with self.assertRaises(ValidationError):
            _register("123")


class BusinessPhoneValidatorTests(unittest.TestCase):
    def test_business_update_stores_an_international_number(self):
        updated = MarketplaceBusinessUpdate(
            business_name="Nyasha Electronics",
            phone_number="077 123 4567",
            location="Harare",
            physical_address="12 Samora Machel Avenue, Harare",
            legal_status="sole_proprietor",
        )
        self.assertEqual(updated.phone_number, "+263771234567")


if __name__ == "__main__":
    unittest.main()
