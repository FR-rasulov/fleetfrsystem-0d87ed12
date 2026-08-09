import { useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Palette,
  Upload,
  Loader2,
  AlertCircle,
  RefreshCw,
  Trash2,
  Image as ImageIcon,
  CheckCircle2,
} from "lucide-react";
import { OwnerLayout } from "@/components/owner/OwnerLayout";
import { useOwnerAuth } from "@/hooks/useOwnerAuth";
import { useBranding } from "@/store/BrandingContext";
import { DEFAULT_BRAND_NAME } from "@/lib/ownerApi";
import { fileToDataUrl } from "@/lib/fileUtils";
import { toast } from "sonner";

const MAX_LOGO_BYTES = 3 * 1024 * 1024; // 3 MB
const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];

export default function OwnerBranding() {
  const { isAuthenticated } = useOwnerAuth();
  const { branding, update, reset } = useBranding();

  const [name, setName] = useState(branding.name);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Keep the name field in sync with the centralized branding.
  useEffect(() => {
    setName(branding.name);
  }, [branding.name]);

  if (!isAuthenticated) return <Navigate to="/owner/login" replace />;

  const displayedLogo = logoPreview ?? branding.logoUrl;
  const hasChanges = name.trim() !== branding.name || logoPreview !== null;

  const handlePickLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    if (!ALLOWED_TYPES.includes(file.type)) {
      toast.error("Unsupported image type", { description: "Use PNG, JPG, WebP, GIF or SVG." });
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      toast.error("Image too large", { description: "Please use an image under 3 MB." });
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      setLogoPreview(dataUrl);
      setSaved(false);
    } catch {
      toast.error("Could not read image");
    }
  };

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Company name is required");
      return;
    }
    setBusy(true);
    try {
      await update({
        name: trimmed,
        logoDataUrl: logoPreview ?? undefined,
      });
      setLogoPreview(null);
      setSaved(true);
      toast.success("Branding updated", { description: "Changes now apply across the entire app." });
    } catch {
      toast.error("Failed to save branding");
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    try {
      await reset();
      setLogoPreview(null);
      setName(DEFAULT_BRAND_NAME);
      toast.success("Branding reset", { description: "FleetOps branding restored." });
    } catch {
      toast.error("Failed to reset branding");
    } finally {
      setBusy(false);
      setConfirmReset(false);
    }
  };

  return (
    <OwnerLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-3xl mx-auto">
        {/* Header */}
        <div className="flex items-center gap-3 mb-8">
          <div className="h-9 w-9 rounded-lg bg-violet-500/10 border border-violet-500/20 flex items-center justify-center">
            <Palette className="h-4 w-4 text-violet-400" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-white/90 tracking-tight">Company Branding</h1>
            <p className="text-sm text-white/40 mt-0.5">
              Customize the logo and name shown across the entire application
            </p>
          </div>
        </div>

        {saved && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center gap-2 rounded-xl border border-emerald-500/15 bg-emerald-500/5 px-4 py-3 mb-6 text-sm text-emerald-400/80"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Branding saved — all users will see the new logo and name on their next view.
          </motion.div>
        )}

        {/* Logo */}
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-5 mb-6">
          <h2 className="text-sm font-semibold text-white/70 mb-1 flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-white/30" />
            Company Logo
          </h2>
          <p className="text-xs text-white/30 mb-5">
            Used in the sidebar, headers, login screens, the app loader and as the browser favicon.
          </p>

          <div className="flex items-center gap-5">
            <div className="h-20 w-20 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center overflow-hidden shrink-0">
              {displayedLogo ? (
                <img src={displayedLogo} alt="Company logo preview" className="h-full w-full object-contain p-2" />
              ) : (
                <Palette className="h-8 w-8 text-white/15" />
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => fileRef.current?.click()}
                  disabled={busy}
                  className="h-9 px-4 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs text-white/60 hover:text-white/80 hover:bg-white/[0.06] transition-all flex items-center gap-2 disabled:opacity-50"
                >
                  {logoPreview ? <RefreshCw className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />}
                  {logoPreview ? "Choose different image" : "Upload logo"}
                </button>
                {logoPreview && (
                  <button
                    onClick={() => setLogoPreview(null)}
                    disabled={busy}
                    className="h-9 px-3 rounded-lg border border-white/[0.08] text-xs text-white/30 hover:text-red-400 hover:border-red-500/20 hover:bg-red-500/5 transition-all flex items-center gap-1.5 disabled:opacity-50"
                    title="Cancel the selected image"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Cancel
                  </button>
                )}
              </div>
              <p className="text-[11px] text-white/20">PNG, JPG, WebP, GIF or SVG — up to 3 MB</p>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePickLogo}
            />
          </div>
        </div>

        {/* Name */}
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-5 mb-6">
          <h2 className="text-sm font-semibold text-white/70 mb-1">Company / Application Name</h2>
          <p className="text-xs text-white/30 mb-4">
            Replaces the default name in the sidebar, headers, titles and reports.
          </p>
          <input
            type="text"
            value={name}
            onChange={(e) => { setName(e.target.value); setSaved(false); }}
            maxLength={100}
            placeholder="FleetOps"
            className="w-full h-10 bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 text-sm text-white/80 placeholder:text-white/20 outline-none focus:border-violet-500/30 transition-all"
          />
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleSave}
            disabled={busy || !hasChanges || !name.trim()}
            className="h-10 px-6 rounded-lg bg-gradient-to-br from-violet-600 to-violet-700 text-white text-sm font-medium hover:from-violet-500 hover:to-violet-600 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center gap-2 shadow-lg shadow-violet-900/20"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            Save changes
          </button>

          <button
            onClick={() => setConfirmReset(true)}
            disabled={busy || (!branding.logoUrl && branding.name === "FleetOps")}
            className="h-10 px-4 rounded-lg border border-white/[0.08] text-xs text-white/40 hover:text-red-400 hover:border-red-500/20 hover:bg-red-500/5 transition-all flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reset to default
          </button>
        </div>

        {/* Reset confirmation */}
        {confirmReset && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setConfirmReset(false)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              className="w-full max-w-sm rounded-2xl border border-white/[0.08] bg-[#0d0d0e] p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2 mb-3">
                <AlertCircle className="h-4 w-4 text-amber-400" />
                <h3 className="text-sm font-semibold text-white/80">Reset branding?</h3>
              </div>
              <p className="text-xs text-white/40 leading-relaxed mb-5">
                This removes the uploaded logo and restores the default FleetOps name. This cannot be undone.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={handleReset}
                  disabled={busy}
                  className="flex-1 h-9 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-400 hover:bg-red-500/15 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  Reset branding
                </button>
                <button
                  onClick={() => setConfirmReset(false)}
                  className="flex-1 h-9 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs text-white/50 hover:text-white/70 transition-all"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </div>
    </OwnerLayout>
  );
}
