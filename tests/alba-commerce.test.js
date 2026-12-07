import test from "node:test";
import assert from "node:assert/strict";
import AlbaCommerce from "../public/alba-express/commerce.js";

test("local Zimbabwe numbers become wa.me-ready with the default country code", () => {
  assert.equal(AlbaCommerce.normalizeWhatsAppNumber("0771234567"), "263771234567");
  assert.equal(AlbaCommerce.normalizeWhatsAppNumber("77 123 4567"), "263771234567");
  assert.equal(AlbaCommerce.normalizeWhatsAppNumber("+263771234567"), "263771234567");
});

test("numbers that already carry a country code are kept", () => {
  assert.equal(AlbaCommerce.normalizeWhatsAppNumber("+27821234567"), "27821234567");
  assert.equal(AlbaCommerce.normalizeWhatsAppNumber("0044123456789"), "44123456789");
  assert.equal(AlbaCommerce.normalizeWhatsAppNumber("263771234567"), "263771234567");
});

test("unusable numbers return an empty string", () => {
  assert.equal(AlbaCommerce.normalizeWhatsAppNumber(""), "");
  assert.equal(AlbaCommerce.normalizeWhatsAppNumber("123"), "");
});

test("order reference is short and quotable", () => {
  assert.match(AlbaCommerce.createOrderReference(new Date("2026-12-07T00:00:00Z")), /^AE-\d{6}-[A-Z0-9]{4}$/);
});

test("order message is itemised, professional and branded", () => {
  const message = AlbaCommerce.buildOrderMessage({
    sellerName: "Nyasha Electronics",
    items: [{ name: "Wireless Headphones", price: 280, currency: "USD", qty: 2 }],
    customer: { name: "Tariro Moyo", phone: "+263771234567" },
    fulfillment: "Delivery",
    location: "Highlands, Harare",
    notes: "Please call before delivering.",
    reference: "AE-261207-AB12",
    productUrl: "https://www.zimshopai.co.zw/alba-express/?p=abc&from=tiktok",
  });

  assert.match(message, /^NEW ORDER REQUEST · ALBA EXPRESS/);
  assert.match(message, /Order reference: AE-261207-AB12/);
  assert.match(message, /Hello Nyasha Electronics,/);
  assert.match(message, /2 x Wireless Headphones/);
  assert.match(message, /Listed subtotal: USD 560\.00/);
  assert.match(message, /Estimated goods total: USD 560\.00/);
  assert.match(message, /Fulfilment: Delivery/);
  assert.match(message, /Delivery \/ collection location: Highlands, Harare/);
  assert.match(message, /Name: Tariro Moyo/);
  assert.match(message, /Contact number: \+263771234567/);
  assert.match(message, /Order notes: Please call before delivering\./);
  assert.match(message, /Please confirm stock availability, the final total/);
  assert.match(message, /No payment has been made through Alba Express\./);
  assert.match(message, /Alba Express · Powered by ZimShop AI\./);
  assert.match(message, /https:\/\/www\.zimshopai\.co\.zw\/alba-express\/\?p=abc&from=tiktok$/);
});

test("items without a listed price are still ordered and never invented", () => {
  const message = AlbaCommerce.buildOrderMessage({
    sellerName: "Kombi Spares",
    items: [{ name: "Gearbox", qty: 1 }],
    reference: "AE-261207-CD34",
  });
  assert.match(message, /1 x Gearbox — price to confirm/);
  assert.match(message, /Estimated goods total: to be confirmed/);
});
