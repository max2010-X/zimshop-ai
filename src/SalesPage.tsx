import { useEffect, useRef, useState } from "react";
import { chat, getProduct, placeOrder, type ChatMsg, type OrderResult, type Product } from "./api";
import "./sales.css";

type Line = { me?: boolean; text: string; order?: OrderResult };
const QUICK: [string, string][] = [
  ["Price?", "How much does it cost?"], ["In stock?", "Is it available?"],
  ["Delivery?", "Do you offer delivery?"], ["Discount?", "Can I get a discount?"],
  ["Why this one?", "What makes this product better?"],
];

/** Customer-facing AI sales page, served at /s/:slug */
export default function SalesPage({ slug }: { slug: string }) {
  const [p, setP] = useState<Product | null>(null);
  const [missing, setMissing] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [hist, setHist] = useState<ChatMsg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(false);
  const [f, setF] = useState({ name: "", phone: "", address: "", zone: "", qty: 1 });
  const [err, setErr] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getProduct(slug).then((d) => {
      setP(d);
      document.title = d.name;
      const zones = [...Object.keys(d.delivery), ...(d.pickup ? ["Pickup"] : [])];
      setF((x) => ({ ...x, zone: zones[0] ?? "" }));
      setLines([{ text: `Hi! I'm the assistant for ${d.business_name}. Ask me anything about the ${d.name}, or tap Order now.` }]);
    }).catch(() => setMissing(true));
  }, [slug]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [lines]);

  async function send(t: string) {
    if (!t.trim() || busy) return;
    const next: ChatMsg[] = [...hist, { role: "user", content: t }];
    setHist(next); setLines((l) => [...l, { me: true, text: t }]); setBusy(true);
    try {
      const d = await chat(slug, next);
      setHist([...next, { role: "assistant", content: d.reply }]);
      setLines((l) => [...l, { text: d.reply, order: d.order ?? undefined }]);
    } catch (e) {
      setLines((l) => [...l, { text: (e as Error).message }]);
    } finally { setBusy(false); }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    try {
      const o = await placeOrder(slug, { customer_name: f.name, phone: f.phone, address: f.address, zone: f.zone, qty: f.qty });
      setForm(false);
      setLines((l) => [...l, { text: o.message, order: o }]);
    } catch (er) { setErr((er as Error).message); }
  }

  if (missing) return <main className="zs"><p className="zs-empty">This product link isn't active. Ask the seller for a new one.</p></main>;
  if (!p) return <main className="zs"><p className="zs-empty">Loading…</p></main>;
  const fee = f.zone === "Pickup" ? 0 : p.delivery[f.zone] ?? 0;
  const total = p.price * f.qty + fee;

  return (
    <main className="zs">
      <header className="zs-head">
        {p.image_url && <img src={p.image_url} alt={p.name} />}
        <div>
          <h1>{p.name}</h1>
          <div className="zs-price">{p.currency} {p.price.toFixed(2)}</div>
          <small>{p.business_name} · {p.stock > 0 ? `${p.stock} in stock` : "Out of stock"}</small>
        </div>
      </header>
      <section className="zs-log" aria-live="polite">
        {lines.map((l, i) => (
          <div key={i} className={`zs-msg ${l.me ? "me" : ""}`}>
            {l.text}
            {l.order && (
              <>
                <a className="zs-btn wa" href={l.order.wa_link} target="_blank" rel="noopener noreferrer">Order via WhatsApp</a>
                <a className="zs-btn" href={l.order.sms_link}>Place Order via SMS</a>
              </>
            )}
          </div>
        ))}
        {busy && <div className="zs-msg">Typing…</div>}
        <div ref={end} />
      </section>
      <div className="zs-chips">
        {QUICK.map(([a, b]) => <button key={a} onClick={() => send(b)}>{a}</button>)}
        <button className="primary" disabled={p.stock < 1} onClick={() => setForm(true)}>Order now</button>
      </div>
      {form && (
        <form className="zs-form" onSubmit={submit}>
          <strong>Your order</strong>
          <input required placeholder="Full name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <input required inputMode="tel" placeholder="Phone, e.g. 0771234567" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          <select value={f.zone} onChange={(e) => setF({ ...f, zone: e.target.value })}>
            {Object.keys(p.delivery).map((z) => <option key={z}>{z}</option>)}
            {p.pickup && <option>Pickup</option>}
          </select>
          {f.zone !== "Pickup" && <input placeholder="Delivery address" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />}
          <input type="number" min={1} max={p.stock} value={f.qty} onChange={(e) => setF({ ...f, qty: Math.max(1, +e.target.value || 1) })} />
          <div>Estimated total: {p.currency} {total.toFixed(2)} (delivery {fee.toFixed(2)})</div>
          {err && <div role="alert" className="zs-err">{err}</div>}
          <div className="row"><button className="primary" type="submit">Create order message</button><button type="button" onClick={() => setForm(false)}>Cancel</button></div>
          <small>The seller confirms availability, final price and delivery. This is an enquiry, not a completed purchase.</small>
        </form>
      )}
      <form className="zs-input" onSubmit={(e) => { e.preventDefault(); const t = text; setText(""); send(t); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask about price, stock, delivery…" aria-label="Message" />
        <button className="primary" disabled={busy}>Send</button>
      </form>
    </main>
  );
}
