import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ImagePlus, Loader2, Send, X } from "lucide-react";
import { Music, Video as VideoIcon } from "lucide-react";
import { absolute, createPost, loadProducts, money, uploadAudio, uploadPhoto, uploadVideo, type FeedPost, type WsProduct } from "../workspace/api";

/** A small card in the middle of the screen. It posts to the public feed. */
export function CreateSheet({ onClose, onPosted }: { onClose: () => void; onPosted: (post: FeedPost) => void }) {
  const [body, setBody] = useState("");
  const [media, setMedia] = useState<string | null>(null);
  const [productId, setProductId] = useState("");
  const [products, setProducts] = useState<WsProduct[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLInputElement | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioName, setAudioName] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [busyFile, setBusyFile] = useState(false);

  useEffect(() => {
    void loadProducts().then(setProducts).catch(() => undefined);
  }, []);

  async function upload(file: File) {
    setUploading(true);
    setError("");
    try {
      setMedia(await uploadPhoto(file));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The photo did not upload.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function submit() {
    if (busy) return;
    if (!body.trim() && !media && !videoUrl.trim() && !audioUrl) {
      setError("Write something, add a photo, a video or a sound.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const post = await createPost({ body: body.trim(), media_url: media, link_url: videoUrl.trim() || null,
        audio_url: audioUrl, audio_title: audioName, product_id: productId || null });
      onPosted(post);
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not post.");
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="sheet-scrim" role="dialog" aria-modal="true" aria-label="Create a post"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="sheet auth-sheet">
        <header className="sheet-head">
          <h2>Create post</h2>
          <button className="icon-button" type="button" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="sheet-body ws">
          <textarea value={body} onChange={(event) => setBody(event.target.value)} rows={4} maxLength={1000}
            placeholder="What are you selling today? Add the price and the town." />
          {media && (
            <div className="composer-photo">
              <img src={absolute(media)} alt="" />
              <button type="button" aria-label="Remove photo" onClick={() => setMedia(null)}>✕</button>
            </div>
          )}
          {audioUrl && (
            <div className="composer-photo">
              <span className="ws-meta">Sound: {audioName || "Added"}</span>
              <button type="button" aria-label="Remove sound" onClick={() => { setAudioUrl(null); setAudioName(""); }}>✕</button>
            </div>
          )}
          {products.length > 0 && (
            <label>Attach a product
              <select value={productId} onChange={(event) => setProductId(event.target.value)}>
                <option value="">No product attached</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>{product.name} · {money(product.price)}</option>
                ))}
              </select>
            </label>
          )}
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden
            onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
          <input ref={audioRef} type="file" accept="audio/mpeg,audio/mp4,audio/ogg,audio/wav" hidden
            onChange={(event) => { const file = event.target.files?.[0]; if (file) void (async () => {
              setBusyFile(true); setError("");
              try { setAudioUrl(await uploadAudio(file)); setAudioName(file.name.replace(/\.[^.]+$/, "")); }
              catch (problem) { setError(problem instanceof Error ? problem.message : "The sound did not upload."); }
              finally { setBusyFile(false); if (audioRef.current) audioRef.current.value = ""; }
            })(); }} />
          <input ref={videoRef} type="file" accept="video/mp4,video/webm,video/quicktime" hidden
            onChange={(event) => { const file = event.target.files?.[0]; if (file) void (async () => {
              setBusyFile(true); setError("");
              try { setVideoUrl(await uploadVideo(file)); }
              catch (problem) { setError(problem instanceof Error ? problem.message : "The video did not upload."); }
              finally { setBusyFile(false); if (videoRef.current) videoRef.current.value = ""; }
            })(); }} />
          <label>Video link (optional)
            <input value={videoUrl} onChange={(event) => setVideoUrl(event.target.value)} placeholder="https://… or upload below" inputMode="url" />
          </label>
          <div className="ws-actions wrap">
            <button className="ws-button ghost small" type="button" disabled={uploading}
              onClick={() => fileRef.current?.click()}>
              {uploading ? <Loader2 className="spin" size={14} /> : <ImagePlus size={14} />} Photo
            </button>
            <button className="ws-button ghost small" type="button" disabled={busyFile}
              onClick={() => videoRef.current?.click()}>
              {busyFile ? <Loader2 className="spin" size={14} /> : <VideoIcon size={14} />} Video (9:16)
            </button>
            <button className="ws-button ghost small" type="button" disabled={busyFile}
              onClick={() => audioRef.current?.click()}>
              {busyFile ? <Loader2 className="spin" size={14} /> : <Music size={14} />} Music / sound
            </button>
            <button className="ws-button small" type="button" disabled={busy || uploading}
              onClick={() => void submit()}>
              {busy ? <Loader2 className="spin" size={14} /> : <Send size={14} />} Post
            </button>
          </div>
          {error && <p className="ws-error">{error}</p>}
          <p className="ws-muted">The post goes to the public feed. Buyers open WhatsApp from the product card.</p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
