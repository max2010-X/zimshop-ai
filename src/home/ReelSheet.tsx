import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ImagePlus, Loader2, Music, Send, X } from "lucide-react";
import { absolute, loadProducts, money, uploadAudio, uploadPhoto, uploadVideo, type WsProduct } from "../workspace/api";
import { createReel, type Reel } from "./reelsApi";

/** A small card that adds one reel: a video or a photo, an optional sound, a caption and a product. */
export function ReelSheet({ onClose, onPosted }: { onClose: () => void; onPosted: (reel: Reel) => void }) {
  const [caption, setCaption] = useState("");
  const [video, setVideo] = useState("");
  const [poster, setPoster] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioName, setAudioName] = useState("");
  const [productId, setProductId] = useState("");
  const [products, setProducts] = useState<WsProduct[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const videoRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void loadProducts().then(setProducts).catch(() => undefined);
  }, []);

  async function upload(file: File) {
    setUploading(true);
    setError("");
    try {
      setPoster(await uploadPhoto(file));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The photo did not upload.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function uploadVideoFile(file: File) {
    setUploadingVideo(true);
    setError("");
    try {
      setVideo(await uploadVideo(file));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The video did not upload.");
    } finally {
      setUploadingVideo(false);
      if (videoRef.current) videoRef.current.value = "";
    }
  }

  async function uploadAudioFile(file: File) {
    setUploadingAudio(true);
    setError("");
    try {
      setAudioUrl(await uploadAudio(file));
      setAudioName(file.name.replace(/\.[^.]+$/, ""));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The sound did not upload.");
    } finally {
      setUploadingAudio(false);
      if (audioRef.current) audioRef.current.value = "";
    }
  }

  async function submit() {
    if (busy) return;
    if (!caption.trim() && !poster && !video.trim()) {
      setError("Add a cover photo, a caption or a video.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const reel = await createReel({
        caption: caption.trim(),
        poster_url: poster,
        video_url: video.trim() || null,
        audio_url: audioUrl,
        audio_title: audioName,
        product_id: productId || null,
      });
      onPosted(reel);
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not post the reel.");
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="sheet-scrim" role="dialog" aria-modal="true" aria-label="New reel"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="sheet auth-sheet">
        <header className="sheet-head">
          <h2>New reel</h2>
          <button className="icon-button" type="button" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="sheet-body ws">
          <label>Caption
            <textarea value={caption} onChange={(event) => setCaption(event.target.value)} rows={3}
              maxLength={400} placeholder="Show the item. Say the price and the town." />
          </label>
          {poster && (
            <div className="composer-photo">
              <img src={absolute(poster)} alt="" />
              <button type="button" aria-label="Remove photo" onClick={() => setPoster(null)}>✕</button>
            </div>
          )}
          <label>Video (plays with sound)
            <div className="ws-actions wrap">
              <input ref={videoRef} type="file" accept="video/mp4,video/webm,video/quicktime" hidden
                onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadVideoFile(file); }} />
              <button className="ws-button ghost small" type="button" disabled={uploadingVideo}
                onClick={() => videoRef.current?.click()}>
                {uploadingVideo ? <Loader2 className="spin" size={14} /> : <ImagePlus size={14} />} Upload video (9:16)
              </button>
              {video && <span className="ws-meta">Video ready</span>}
            </div>
            <input value={video} onChange={(event) => setVideo(event.target.value)}
              placeholder="Or paste a video link (https://…)" inputMode="url" />
          </label>
          <label>Music / sound (for a photo reel)
            <div className="ws-actions wrap">
              <input ref={audioRef} type="file" accept="audio/mpeg,audio/mp4,audio/ogg,audio/wav" hidden
                onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadAudioFile(file); }} />
              <button className="ws-button ghost small" type="button" disabled={uploadingAudio}
                onClick={() => audioRef.current?.click()}>
                {uploadingAudio ? <Loader2 className="spin" size={14} /> : <Music size={14} />} Upload music
              </button>
              {audioUrl && (
                <button className="ws-button ghost small" type="button"
                  onClick={() => { setAudioUrl(null); setAudioName(""); }}>
                  Sound: {audioName || "Added"} ✕
                </button>
              )}
            </div>
          </label>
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
          <div className="ws-actions wrap">
            <button className="ws-button ghost small" type="button" disabled={uploading}
              onClick={() => fileRef.current?.click()}>
              {uploading ? <Loader2 className="spin" size={14} /> : <ImagePlus size={14} />} Cover photo
            </button>
            <button className="ws-button small" type="button" disabled={busy || uploading}
              onClick={() => void submit()}>
              {busy ? <Loader2 className="spin" size={14} /> : <Send size={14} />} Post reel
            </button>
          </div>
          {error && <p className="ws-error">{error}</p>}
          <p className="ws-muted">A reel plays full screen like TikTok (9:16). Upload a video with sound, or a photo with music. MP4 works best.</p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
