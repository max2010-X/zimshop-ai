import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp, Check, Copy, Eye, LayoutGrid, Loader2, Pencil, Plus, Rocket,
  Share2, Sparkles, Trash2, Upload, X, Zap,
} from "lucide-react";
import { WorkspaceShell } from "./Shell";
import { copyText, whatsappShare } from "./share";
import {
  absolute, boostProduct, bulkProducts, createProduct, deleteProduct, duplicateProduct, loadProducts,
  loadShop, makeDescription, money, patchProduct, uploadPhoto,
  type Shop, type WsProduct,
} from "./api";

type Draft = {
  name: string;
  category: string;
  price: string;
  compare_price: string;
  cost: string;
  stock: string;
  town: string;
  delivery: string;
  delivery_fee: string;
  description: string;
  photos: string[];
  status: "live" | "draft";
};

const CATEGORIES = [
  "Phones", "Laptops", "Electronics", "Furniture", "Clothing", "Shoes", "Groceries",
  "Farm produce", "Building", "Beauty", "Other",
];

const emptyDraft = (town: string): Draft => ({
  name: "", category: "Other", price: "", compare_price: "", cost: "", stock: "",
  town, delivery: "Pickup", delivery_fee: "", description: "", photos: [], status: "live",
});

const toDraft = (product: WsProduct): Draft => ({
  name: product.name,
  category: product.category,
  price: String(product.price),
  compare_price: product.compare_price === null ? "" : String(product.compare_price),
  cost: product.cost === null ? "" : String(product.cost),
  stock: String(product.stock),
  town: product.town,
  delivery: product.delivery,
  delivery_fee: String(product.delivery_fee),
  description: product.description,
  photos: product.photos,
  status: product.status,
});

function payloadOf(draft: Draft) {
  return {
    name: draft.name.trim(),
    category: draft.category,
    price: Number(draft.price) || 0,
    compare_price: draft.compare_price ? Number(draft.compare_price) : null,
    cost: draft.cost ? Number(draft.cost) : null,
    stock: Math.max(0, Math.round(Number(draft.stock) || 0)),
    town: draft.town.trim(),
    delivery: draft.delivery,
    delivery_fee: Number(draft.delivery_fee) || 0,
    description: draft.description.trim(),
    photos: draft.photos,
    status: draft.status,
  };
}

export function MyProducts() {
  const [products, setProducts] = useState<WsProduct[]>([]);
  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [town, setTown] = useState("All");
  const [category, setCategory] = useState("All");
  const [stockFilter, setStockFilter] = useState("All");
  const [sort, setSort] = useState("new");
  const [editing, setEditing] = useState<WsProduct | "new" | null>(null);
  const [copied, setCopied] = useState("");
  const [notice, setNotice] = useState("");
  const bulkRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let live = true;
    void Promise.all([loadProducts(), loadShop()])
      .then(([next, nextShop]) => {
        if (!live) return;
        setProducts(next);
        setShop(nextShop);
      })
      .catch((problem: Error) => live && setError(problem.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, []);

  const towns = useMemo(() => ["All", ...new Set(products.map((item) => item.town).filter(Boolean))], [products]);
  const categories = useMemo(() => ["All", ...new Set(products.map((item) => item.category).filter(Boolean))], [products]);

  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const list = products.filter((item) => {
      const haystack = `${item.name} ${item.description} ${item.category}`.toLowerCase();
      if (words.length && !words.every((word) => haystack.includes(word))) return false;
      if (town !== "All" && item.town !== town) return false;
      if (category !== "All" && item.category !== category) return false;
      if (stockFilter === "Low" && !(item.stock > 0 && item.stock < 5)) return false;
      if (stockFilter === "Out" && item.stock > 0) return false;
      if (stockFilter === "In" && item.stock <= 0) return false;
      return true;
    });
    const sorted = [...list];
    if (sort === "price") sorted.sort((a, b) => a.price - b.price);
    else if (sort === "stock") sorted.sort((a, b) => a.stock - b.stock);
    else if (sort === "name") sorted.sort((a, b) => a.name.localeCompare(b.name));
    return sorted;
  }, [products, query, town, category, stockFilter, sort]);

  function replace(product: WsProduct) {
    setProducts((current) => [product, ...current.filter((item) => item.id !== product.id)]);
  }

  async function toggleStatus(product: WsProduct) {
    try {
      replace(await patchProduct(product.id, { status: product.status === "live" ? "draft" : "live" }));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not change the product.");
    }
  }

  async function remove(product: WsProduct) {
    if (!window.confirm(`Delete ${product.name}?`)) return;
    try {
      await deleteProduct(product.id);
      setProducts((current) => current.filter((item) => item.id !== product.id));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not delete the product.");
    }
  }

  async function duplicate(product: WsProduct) {
    try {
      replace(await duplicateProduct(product.id));
      setNotice("Copy saved as a draft.");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not copy the product.");
    }
  }

  async function boost(product: WsProduct) {
    try {
      replace(await boostProduct(product.id));
      setNotice(`${product.name} is boosted for 3 days.`);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not boost the product.");
    }
  }

  async function share(product: WsProduct) {
    const text = `${product.name} - ${money(product.price)}${product.town ? ` in ${product.town}` : ""}. Order on ZimShop AI.`;
    if (await copyText(`${text} ${product.share_url}`)) {
      setCopied(product.id);
      window.setTimeout(() => setCopied(""), 1400);
    }
  }

  async function bulk(file: File) {
    try {
      const text = await file.text();
      const items = text.split(/\r?\n/)
        .map((line) => line.split(",").map((cell) => cell.trim()))
        .filter((cells) => cells[0] && !/^name$/i.test(cells[0]))
        .map((cells) => ({
          name: cells[0],
          price: Number(cells[1]) || 0,
          stock: Math.round(Number(cells[2]) || 0),
          town: cells[3] || shop?.town || "",
          category: cells[4] || "Other",
          status: "live" as const,
        }));
      if (items.length === 0) {
        setError("Add one product per line: name, price, stock, town.");
        return;
      }
      const result = await bulkProducts(items);
      setProducts(await loadProducts());
      setNotice(`${result.created} product(s) added.`);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not read that file.");
    } finally {
      if (bulkRef.current) bulkRef.current.value = "";
    }
  }

  return (
    <WorkspaceShell title="My Products" subtitle="Add, edit and share everything you sell.">
      <div className="ws-body">
        {error && <p className="ws-error">{error}</p>}
        {notice && <p className="ws-ok">{notice}</p>}

        <div className="toolbar">
          <input className="search" value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder="Search products" aria-label="Search products" />
          <div className="toolbar-row">
            <select value={town} onChange={(event) => setTown(event.target.value)} aria-label="Filter town">
              {towns.map((item) => <option key={item}>{item === "All" ? "All towns" : item}</option>)}
            </select>
            <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter category">
              {categories.map((item) => <option key={item}>{item === "All" ? "All categories" : item}</option>)}
            </select>
            <select value={stockFilter} onChange={(event) => setStockFilter(event.target.value)} aria-label="Filter stock">
              <option value="All">Any stock</option>
              <option value="In">In stock</option>
              <option value="Low">Low stock</option>
              <option value="Out">Out of stock</option>
            </select>
            <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort products">
              <option value="new">Newest</option>
              <option value="price">Price</option>
              <option value="stock">Stock</option>
              <option value="name">Name</option>
            </select>
          </div>
          <div className="toolbar-row">
            <button className="ws-button" type="button" onClick={() => setEditing("new")}>
              <Plus size={16} /> Add Product
            </button>
            <button className="ws-button ghost" type="button" onClick={() => bulkRef.current?.click()}>
              <Upload size={15} /> Bulk Upload
            </button>
            <input ref={bulkRef} type="file" accept=".csv,text/csv,text/plain" hidden
              onChange={(event) => { const file = event.target.files?.[0]; if (file) void bulk(file); }} />
          </div>
        </div>

        {loading ? (
          <p className="ws-loading"><Loader2 className="spin" size={18} /> Loading products…</p>
        ) : shown.length === 0 ? (
          <div className="ws-empty">
            <LayoutGrid size={26} />
            <h3>{products.length === 0 ? "No products yet" : "No product matches"}</h3>
            <p>{products.length === 0
              ? "Tap Add Product to put your first item in the shop."
              : "Change the search or the filters."}</p>
          </div>
        ) : (
          <div className="product-list">
            {shown.map((product) => (
              <article key={product.id} className="ws-product">
                <div className="ws-product-photo">
                  {product.photos[0]
                    ? <img src={absolute(product.photos[0])} alt="" loading="lazy" />
                    : <span aria-hidden="true">🛍️</span>}
                  {product.boosted && <span className="boost-pill"><Zap size={11} /> Boosted</span>}
                </div>
                <div className="ws-product-info">
                  <div className="ws-product-top">
                    <h3>{product.name}</h3>
                    <span className={`stock-badge ${product.stock <= 0 ? "out" : product.stock < 5 ? "low" : "in"}`}>
                      {product.stock <= 0 ? "Out" : product.stock < 5 ? `Low · ${product.stock}` : `In stock · ${product.stock}`}
                    </span>
                  </div>
                  <p className="ws-price">
                    {money(product.price)}
                    {product.compare_price ? <s>{money(product.compare_price)}</s> : null}
                  </p>
                  <p className="ws-meta">{[product.town, product.category].filter(Boolean).join(" · ")}</p>
                  <p className="ws-mini"><Eye size={13} /> {product.views} views · {product.orders} orders</p>

                  <div className="ws-actions wrap">
                    <button type="button" className="ws-button ghost small" onClick={() => setEditing(product)}>
                      <Pencil size={13} /> Edit
                    </button>
                    <button type="button" className="ws-button ghost small" onClick={() => void duplicate(product)}>
                      <Copy size={13} /> Duplicate
                    </button>
                    <button type="button" className="ws-button ghost small" onClick={() => void share(product)}>
                      {copied === product.id ? <Check size={13} /> : <Share2 size={13} />} Share
                    </button>
                    <button type="button" className="ws-button ghost small" onClick={() => void boost(product)}>
                      <Rocket size={13} /> Boost
                    </button>
                    <button type="button" className="ws-button ghost small danger" onClick={() => void remove(product)}>
                      <Trash2 size={13} /> Delete
                    </button>
                    <button type="button" className="ws-button ghost small" onClick={() => void toggleStatus(product)}>
                      {product.status === "live" ? "Live" : "Draft"}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {editing && (
        <Editor
          product={editing === "new" ? null : editing}
          defaultTown={shop?.town ?? ""}
          onClose={() => setEditing(null)}
          onSaved={(product) => { replace(product); setEditing(null); setNotice("Product saved."); }}
        />
      )}
    </WorkspaceShell>
  );
}

function Editor({ product, defaultTown, onClose, onSaved }: {
  product: WsProduct | null;
  defaultTown: string;
  onClose: () => void;
  onSaved: (product: WsProduct) => void;
}) {
  const [draft, setDraft] = useState<Draft>(product ? toDraft(product) : emptyDraft(defaultTown));
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function addPhotos(files: FileList) {
    setUploading(true);
    setError("");
    try {
      const room = 4 - draft.photos.length;
      const picked = Array.from(files).slice(0, room);
      const urls: string[] = [];
      for (const file of picked) urls.push(await uploadPhoto(file));
      set("photos", [...draft.photos, ...urls]);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The photo did not upload.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function describe() {
    if (!draft.name.trim()) {
      setError("Type the product name first.");
      return;
    }
    setAiBusy(true);
    setError("");
    try {
      const result = await makeDescription(draft.name, draft.price ? money(Number(draft.price)) : "", draft.town, draft.category);
      set("description", result.description);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not write the description.");
    } finally {
      setAiBusy(false);
    }
  }

  async function save() {
    if (!draft.name.trim()) {
      setError("The product needs a name.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const body = payloadOf(draft);
      onSaved(product ? await patchProduct(product.id, body) : await createProduct(body));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save the product.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sheet-scrim" role="dialog" aria-modal="true" aria-label={product ? "Edit product" : "Add product"}>
      <div className="sheet">
        <header className="sheet-head">
          <h2>{product ? "Edit product" : "Add product"}</h2>
          <button className="icon-button" type="button" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </header>

        <div className="sheet-body">
          <section>
            <h3 className="label">Photos (up to 4)</h3>
            <div className="photo-row">
              {draft.photos.map((photo, index) => (
                <div key={index} className="photo-slot">
                  <img src={absolute(photo)} alt="" />
                  <button type="button" aria-label="Remove photo"
                    onClick={() => set("photos", draft.photos.filter((_, spot) => spot !== index))}>
                    <X size={12} />
                  </button>
                </div>
              ))}
              {draft.photos.length < 4 && (
                <button className="photo-add" type="button" onClick={() => fileRef.current?.click()} disabled={uploading}>
                  {uploading ? <Loader2 className="spin" size={18} /> : <Plus size={18} />}
                  <span>Photo</span>
                </button>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden
              onChange={(event) => { if (event.target.files) void addPhotos(event.target.files); }} />
          </section>

          <label>Name
            <input value={draft.name} onChange={(event) => set("name", event.target.value)} placeholder="Dell Latitude laptop" />
          </label>

          <label>Category
            <select value={draft.category} onChange={(event) => set("category", event.target.value)}>
              {CATEGORIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>

          <div className="field-row">
            <label>Price
              <input inputMode="decimal" value={draft.price} onChange={(event) => set("price", event.target.value)} placeholder="180" />
            </label>
            <label>Compare price
              <input inputMode="decimal" value={draft.compare_price} onChange={(event) => set("compare_price", event.target.value)} placeholder="220" />
            </label>
          </div>
          <div className="field-row">
            <label>Cost
              <input inputMode="decimal" value={draft.cost} onChange={(event) => set("cost", event.target.value)} placeholder="140" />
            </label>
            <label>Stock
              <input inputMode="numeric" value={draft.stock} onChange={(event) => set("stock", event.target.value)} placeholder="3" />
            </label>
          </div>

          <label>Town
            <input value={draft.town} onChange={(event) => set("town", event.target.value)} placeholder="Masvingo" />
          </label>

          <div className="field-row">
            <label>Delivery
              <select value={draft.delivery} onChange={(event) => set("delivery", event.target.value)}>
                <option>Pickup</option>
                <option>Delivery</option>
                <option>Courier</option>
              </select>
            </label>
            <label>Delivery fee
              <input inputMode="decimal" value={draft.delivery_fee} onChange={(event) => set("delivery_fee", event.target.value)} placeholder="2" />
            </label>
          </div>

          <label>Description
            <textarea rows={4} value={draft.description} onChange={(event) => set("description", event.target.value)}
              placeholder="Say what it is, its condition and what is included." />
          </label>
          <button className="ws-button ghost small" type="button" onClick={() => void describe()} disabled={aiBusy}>
            {aiBusy ? <Loader2 className="spin" size={14} /> : <Sparkles size={14} />} AI Generate Description
          </button>

          <label>Status
            <select value={draft.status} onChange={(event) => set("status", event.target.value as "live" | "draft")}>
              <option value="live">Live</option>
              <option value="draft">Draft</option>
            </select>
          </label>

          {preview && (
            <article className="ws-product preview">
              <div className="ws-product-photo">
                {draft.photos[0] ? <img src={absolute(draft.photos[0])} alt="" /> : <span aria-hidden="true">🛍️</span>}
              </div>
              <div className="ws-product-info">
                <h3>{draft.name || "Product name"}</h3>
                <p className="ws-price">{draft.price ? money(Number(draft.price)) : "$0"}</p>
                <p className="ws-meta">{[draft.town, draft.category].filter(Boolean).join(" · ")}</p>
                <p className="ws-muted">{draft.description || "No description yet."}</p>
              </div>
            </article>
          )}

          {error && <p className="ws-error">{error}</p>}
        </div>

        <footer className="sheet-foot">
          <button className="ws-button ghost" type="button" onClick={() => setPreview(!preview)}>
            <Eye size={15} /> {preview ? "Hide preview" : "Preview"}
          </button>
          <button className="ws-button" type="button" onClick={() => void save()} disabled={busy}>
            {busy ? <Loader2 className="spin" size={16} /> : <ArrowUp size={16} />} {product ? "Save product" : "Publish"}
          </button>
        </footer>
      </div>
    </div>
  );
}

export function orderOnWhatsApp(phone: string, message: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export const productWhatsApp = (product: WsProduct) =>
  whatsappShare(`${product.name} - ${money(product.price)} on ZimShop AI. ${product.share_url}`);
