import { useState } from "react";
import { createProduct, listOrders, waNumber, type OrderRow } from "./api";
import "./sales.css";

const empty = { business_name: "", business_phone: "", name: "", description: "", price: "", currency: "USD",
  stock: "1", image_url: "", harare: "", other: "", pickup: true, max_discount_pct: "0" };

/** Seller dashboard panel: create a sales link, share it, see order enquiries */
export default function SellerSales() {
  const [token, setToken] = useState(""); // kept in memory only, never in browser storage
  const [v, setV] = useState(empty);
  const [link, setLink] = useState("");
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [msg, setMsg] = useState("");
  const set = (k: keyof typeof empty, val: string | boolean) => setV((x) => ({ ...x, [k]: val }));

  async function create(e: React.FormEvent) {
    e.preventDefault(); setMsg(""); setLink("");
    const delivery: Record<string, number> = {};
    if (v.harare !== "") delivery["Harare"] = +v.harare;
    if (v.other !== "") delivery["Other areas"] = +v.other;
    try {
      const r = await createProduct({
        business_name: v.business_name, business_phone: v.business_phone, name: v.name, description: v.description,
        price: +v.price, currency: v.currency, stock: +v.stock, image_url: v.image_url, delivery,
        pickup: v.pickup, max_discount_pct: +v.max_discount_pct,
      }, token);
      // Use this site's origin so the link opens the React sales page
      setLink(`${window.location.origin}/s/${r.slug}`);
    } catch (er) { setMsg((er as Error).message); }
  }
  async function load() {
    setMsg("");
    try { setOrders(await listOrders(token)); } catch (er) { setMsg((er as Error).message); }
  }
  const share = `Order ${v.name} here and chat with our AI assistant: ${link}`;

  return (
    <section className="zs-seller">
      <h2>AI sales links</h2>
      <label>Sales admin token<input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="SALES_ADMIN_TOKEN" /></label>
      <form onSubmit={create}>
        <input required placeholder="Business name" value={v.business_name} onChange={(e) => set("business_name", e.target.value)} />
        <input required placeholder="Business WhatsApp/phone" value={v.business_phone} onChange={(e) => set("business_phone", e.target.value)} />
        <input required placeholder="Product name" value={v.name} onChange={(e) => set("name", e.target.value)} />
        <textarea placeholder="Description (include any mandatory extra charges)" value={v.description} onChange={(e) => set("description", e.target.value)} />
        <div className="row">
          <input required type="number" step="0.01" min="0.01" placeholder="Price" value={v.price} onChange={(e) => set("price", e.target.value)} />
          <select value={v.currency} onChange={(e) => set("currency", e.target.value)}><option>USD</option><option>ZWG</option></select>
          <input required type="number" min="0" placeholder="Stock" value={v.stock} onChange={(e) => set("stock", e.target.value)} />
        </div>
        <input placeholder="Public HTTPS image URL" value={v.image_url} onChange={(e) => set("image_url", e.target.value)} />
        <div className="row">
          <input type="number" min="0" step="0.5" placeholder="Harare delivery fee" value={v.harare} onChange={(e) => set("harare", e.target.value)} />
          <input type="number" min="0" step="0.5" placeholder="Other areas fee" value={v.other} onChange={(e) => set("other", e.target.value)} />
          <input type="number" min="0" max="30" placeholder="Max discount %" value={v.max_discount_pct} onChange={(e) => set("max_discount_pct", e.target.value)} />
        </div>
        <label className="chk"><input type="checkbox" checked={v.pickup} onChange={(e) => set("pickup", e.target.checked)} /> Allow pickup</label>
        <button className="primary" type="submit">Create sales link</button>
      </form>
      {msg && <div role="alert" className="zs-err">{msg}</div>}
      {link && (
        <div className="zs-linkbox">
          <code>{link}</code>
          <button onClick={() => navigator.clipboard.writeText(link)}>Copy link</button>
          <a className="zs-btn wa" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(share)}`}>Share on WhatsApp</a>
        </div>
      )}
      <h3>Order enquiries</h3>
      <button onClick={load}>Refresh orders</button>
      {orders.length === 0 ? <p className="zs-empty">No enquiries yet. Share your link to get started.</p> : (
        <div className="zs-table"><table>
          <thead><tr><th>Ref</th><th>Customer</th><th>Qty</th><th>Total</th><th>Area</th><th></th></tr></thead>
          <tbody>{orders.map((o) => (
            <tr key={o.id}><td>#{o.id}</td><td>{o.customer_name}<br /><small>{o.phone}</small></td><td>{o.qty}</td>
              <td>{o.total.toFixed(2)}</td><td>{o.zone}</td>
              <td><a target="_blank" rel="noopener noreferrer"
                href={`https://wa.me/${waNumber(o.phone)}?text=${encodeURIComponent(`Hi ${o.customer_name}, confirming your order #${o.id}.`)}`}>Reply on WhatsApp</a></td></tr>
          ))}</tbody></table></div>
      )}
    </section>
  );
}
