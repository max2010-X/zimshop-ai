import { useEffect, useState } from "react";
import { ArrowLeft, BadgeCheck, Loader2, MapPin, MessageCircle, Package, Phone, Star, Store as StoreIcon } from "lucide-react";
import { BottomNav } from "../home/BottomNav";
import { absolute, loadBusiness, money, type BusinessPageData } from "../workspace/api";
import "./business.css";

/** One public business: profile photo, name, contacts and every live product. */
export function BusinessPage({ id, productId }: { id: string; productId?: string }) {
  const [data, setData] = useState<BusinessPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError("");
    void loadBusiness(id)
      .then((body) => live && setData(body))
      .catch((problem: Error) => live && setError(problem.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [id]);

  useEffect(() => {
    if (loading || !data || !productId) return;
    const target = document.getElementById(`biz-product-${productId}`);
    if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [loading, data, productId]);

  return (
    <div className="store biz-page">
      <header className="store-top">
        <div className="store-bar">
          <a className="icon-button biz-back" href="#/store" aria-label="Back to the store"><ArrowLeft size={20} /></a>
          <strong className="biz-title">Business</strong>
          <a className="biz-home" href="#/">ZimShop<i>.</i></a>
        </div>
      </header>

      {loading && <p className="ws-loading biz-loading"><Loader2 className="spin" size={18} /> Loading the business…</p>}
      {error && <p className="home-error">{error}</p>}

      {data && (
        <main className="biz-body">
          <section className="biz-card">
            <div className="biz-photo-circle">
              {data.avatar_url ? <img src={absolute(data.avatar_url)} alt={`${data.shop_name} logo`} /> : <span>{data.shop_name.slice(0, 1).toUpperCase()}</span>}
            </div>
            <div className="biz-details">
              <h1>{data.shop_name}{data.verified && <BadgeCheck className="tick" size={18} />}</h1>
              <p className="biz-line"><MapPin size={14} /> {data.town || "Zimbabwe"}{data.delivery ? ` · ${data.delivery}` : ""}</p>
              {data.phone && <p className="biz-line"><Phone size={14} /> {data.phone}</p>}
              <p className="biz-line"><Star size={14} /> {data.rating.toFixed(1)} · {data.products.length} live product{data.products.length === 1 ? "" : "s"}</p>
            </div>
            <div className="biz-buttons">
              {data.chat_url ? (
                <a className="store-wa" href={data.chat_url} target="_blank" rel="noopener noreferrer">
                  <MessageCircle size={16} /> Message business on WhatsApp
                </a>
              ) : (
                <p className="biz-note">This business has not added a WhatsApp number yet.</p>
              )}
            </div>
          </section>

          <section>
            <h2 className="store-title"><StoreIcon size={16} /> Products <span>{data.products.length}</span></h2>
            {data.products.length === 0 ? (
              <p className="biz-note"><Package size={15} /> No live products yet.</p>
            ) : (
              <div className="store-grid">
                {data.products.map((product) => (
                  <article key={product.id} id={`biz-product-${product.id}`}
                    className={`store-card biz-product ${productId === product.id ? "focus" : ""}`}>
                    <div className="store-art real">
                      {product.photo
                        ? <img src={absolute(product.photo)} alt={`${product.name} product photo`} loading="lazy" />
                        : <span aria-hidden="true">🛍️</span>}
                    </div>
                    <div className="store-info">
                      <p className="store-name">{product.name}</p>
                      <p className="store-retail">
                        {money(product.price)}
                        {product.compare_price && <s>{money(product.compare_price)}</s>}
                      </p>
                      <p className="store-town">{product.town || "Zimbabwe"} · {product.stock > 0 ? `${product.stock} left` : "Confirm stock"}</p>
                      {product.place_url ? (
                        <a className="store-order" href={product.place_url} target="_blank" rel="noopener noreferrer">
                          Place order
                        </a>
                      ) : (
                        <span className="store-order disabled">Ask in WhatsApp</span>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </main>
      )}

      <BottomNav active="store" />
    </div>
  );
}
