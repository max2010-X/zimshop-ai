import { ArrowLeft } from "lucide-react";

export function Terms() {
  return (
    <div className="wrap">
      <a className="back-link" href="#/"><ArrowLeft size={14} /> Back to Home</a>
      <div className="page-head">
        <span className="eyebrow">Legal</span>
        <h1 className="display">Terms and Conditions</h1>
        <p className="muted">These terms explain how ZimShop AI works for lenders and borrowers. By using the rental features on ZimShop AI, you agree to these terms.</p>
      </div>

      <section className="panel">
        <h2 className="display">1. Lender responsibilities</h2>
        <p className="small">A lender is the person who lists clothing for rent. A lender must:</p>
        <ul className="small" style={{ paddingLeft: 18, margin: "6px 0" }}>
          <li>Post only items they own and have the right to rent out.</li>
          <li>Give true details about the item: size, colour, condition, photos, price per day, deposit and town.</li>
          <li>Keep the item available for the dates that are booked, or update the listing if it is not available.</li>
          <li>Approve or decline rental requests in a reasonable time.</li>
          <li>Hand over the item in the agreed condition and collect it back on time.</li>
          <li>Wash and properly clean the clothing after every return, before renting it out again to another borrower. This is a mandatory hygiene rule on ZimShop AI.</li>
        </ul>
      </section>

      <section className="panel">
        <h2 className="display">2. Borrower responsibilities</h2>
        <p className="small">A borrower is the person who rents clothing. A borrower must:</p>
        <ul className="small" style={{ paddingLeft: 18, margin: "6px 0" }}>
          <li>Use the item with care and only for its normal purpose.</li>
          <li>Return the item on the agreed return date, in the same condition as received.</li>
          <li>Pay the agreed rent and refundable deposit directly to the lender, as agreed.</li>
          <li>Tell the lender about any damage, stain or problem as soon as it happens.</li>
          <li>Not change, alter, dye or repair the item without the lender's permission.</li>
        </ul>
      </section>

      <section className="panel">
        <h2 className="display">3. Rental requests, approvals and rejections</h2>
        <p className="small">A borrower sends a rental request with chosen dates. The first valid request for free dates holds those dates while the lender reviews it. The lender can approve or decline the request. If the dates are taken, the borrower joins the waiting queue automatically. If a request is declined, the dates are freed for the next person.</p>
      </section>

      <section className="panel">
        <h2 className="display">4. Rental periods and return deadlines</h2>
        <p className="small">The minimum rental period on ZimShop AI is 3 days. The borrower must collect and return the item on the dates agreed in the request. The return date is the deadline. Keeping the item past that date is a late return.</p>
      </section>

      <section className="panel">
        <h2 className="display">5. Late returns, damaged items and disputes</h2>
        <p className="small">If an item is returned late, the lender and borrower should agree on extra rent for the extra days. If an item is damaged or stained, the lender and borrower should agree on repair or cleaning costs, or use the refundable deposit if agreed. If they cannot agree, either party can open a dispute on the rental. Staff will review the dispute and may ask for photos and messages.</p>
      </section>

      <section className="panel">
        <h2 className="display">6. Cancellations and platform rules</h2>
        <p className="small">A borrower can cancel a request before the lender approves it. A lender can decline a request at any time before approval. After approval, cancellation should be agreed between both parties. ZimShop AI does not take online payments. Rent and deposit are agreed and paid directly between borrower and lender. ZimShop AI never confirms that a payment was received.</p>
      </section>

      <section className="panel">
        <h2 className="display">7. User conduct and account responsibilities</h2>
        <p className="small">Users must keep their account details true and up to date. Users must not post duplicate, misleading or copied listings. Duplicate listings are blocked by the system. Users must treat other users with respect. Staff can restrict or close accounts that break these rules. Users are responsible for the safety of items during handover and collection.</p>
      </section>

      <section className="panel">
        <h2 className="display">8. Clothing hygiene rule (mandatory)</h2>
        <p className="small"><b>Whenever a borrower returns rented clothing, the lender is responsible for washing and properly cleaning the clothing before renting it out again to another borrower.</b> This rule protects every borrower's health and keeps the marketplace safe. A lender must not rent out an item that has not been cleaned after a previous rental.</p>
      </section>

      <section className="panel">
        <h2 className="display">9. Reports, scams and bans</h2>
        <p className="small">ZimShop AI takes scams and rule-breaking seriously. Users can report any person, listing or message that looks like a scam or that breaks these terms. Staff will review the report. If a user is found to be scamming, or to be breaking these terms on purpose, their account can be restricted, suspended or permanently banned. A banned user may not create a new account to get around the ban. Money lost to a scam is not refunded by ZimShop AI, because rent and deposit are paid directly between users.</p>
      </section>

      <p className="tiny muted center">ZimShop AI is a clothing rental marketplace for Zimbabwe. These terms may be updated from time to time. Please check this page before using rental features.</p>
    </div>
  );
}
