import { useEffect, useState, type FormEvent } from 'react';
import {
  Clock,
  ImagePlus,
  QrCode,
  X,
} from 'lucide-react';
import { apiRequest, setMemoryToken } from '../lib/api.ts';
import type { AppPanel, UpiPaymentConfig, UpiPaymentRecord, UserProfile } from '../types.ts';
import { AppLogo } from './AppLogo.tsx';

interface CheckoutModalProps {
  isOpen: boolean;
  user: UserProfile | null;
  apps: AppPanel[];
  selectedApp: AppPanel | null;
  onClose: () => void;
  onSubmitted: (payment: UpiPaymentRecord, updatedUser?: UserProfile) => void;
}

export function CheckoutModal({
  isOpen,
  apps,
  selectedApp,
  onClose,
  onSubmitted,
}: CheckoutModalProps) {
  const [targetAppId, setTargetAppId] = useState<number>(selectedApp?.id ?? apps[0]?.id ?? 0);
  const [config, setConfig] = useState<UpiPaymentConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(false);

  const [utrNumber, setUtrNumber] = useState('');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedPayment, setSubmittedPayment] = useState<UpiPaymentRecord | null>(null);

  const activeApp = apps.find((a) => a.id === targetAppId) || selectedApp || apps[0] || null;

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    if (selectedApp) {
      setTargetAppId(selectedApp.id);
    } else if (!targetAppId && apps[0]) {
      setTargetAppId(apps[0].id);
    }
  }, [isOpen, selectedApp, apps, targetAppId]);

  useEffect(() => {
    if (!isOpen) {
      setConfig(null);
      return;
    }
    let cancelled = false;
    setLoadingConfig(true);
    const qs = activeApp ? `?appId=${activeApp.id}` : '';
    void apiRequest<UpiPaymentConfig>(`/api/payments/config${qs}`)
      .then((res) => {
        if (!cancelled) setConfig(res);
      })
      .catch(() => {
        if (!cancelled) setErrorMsg('Unable to generate UPI QR code right now.');
      })
      .finally(() => {
        if (!cancelled) setLoadingConfig(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeApp?.id]);

  useEffect(() => {
    if (!screenshotFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(screenshotFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [screenshotFile]);

  if (!isOpen) return null;

  const resetAndClose = () => {
    setSubmittedPayment(null);
    setErrorMsg(null);
    setUtrNumber('');
    setScreenshotFile(null);
    onClose();
  };

  const handleSubmitProof = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!activeApp) {
      setErrorMsg('Please select an APK panel to unlock.');
      return;
    }

    if (!utrNumber.trim() && !screenshotFile) {
      setErrorMsg('Enter your 12-digit UTR / Reference Number or upload your payment screenshot.');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('appId', String(activeApp.id));
      if (utrNumber.trim()) fd.append('utrNumber', utrNumber.trim());
      if (screenshotFile) fd.append('screenshot', screenshotFile);

      const res = await apiRequest<{
        token?: string;
        user?: UserProfile;
        payment: UpiPaymentRecord;
        message: string;
      }>('/api/payments/submit-upi', {
        method: 'POST',
        body: fd,
      });

      if (res.token) {
        setMemoryToken(res.token);
      }

      setSubmittedPayment(res.payment);
      onSubmitted(res.payment, res.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit payment proof.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upi-checkout-title"
      onClick={resetAndClose}
    >
      <div
        className="glass-surface-elevated w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl p-6 sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-200/80">
          <div className="flex items-center gap-3.5 min-w-0">
            {activeApp && <AppLogo name={activeApp.name} logoUrl={activeApp.logoUrl} size="sm" />}
            <h2 id="upi-checkout-title" className="text-xl sm:text-2xl font-semibold text-slate-900 truncate">
              {activeApp ? `Unlock ${activeApp.name} APK – ₹199` : 'Unlock APK Download – ₹199'}
            </h2>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close UPI checkout"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-900/5 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submittedPayment ? (
          <div className="mt-6 space-y-6 text-center max-w-lg mx-auto py-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center">
              <Clock className="w-7 h-7 text-indigo-600" />
            </div>
            <div>
              <h3 className="text-xl font-semibold text-slate-900">
                Payment Proof Submitted for Verification
              </h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Your ₹199 UPI transfer details for{' '}
                <span className="font-semibold text-slate-900">
                  {submittedPayment.appName || activeApp?.name || 'this APK'}
                </span>{' '}
                have been sent to the CHANDAN PANNEL STORE administrator. Once verified, this APK will unlock for download.
              </p>
            </div>

            <div className="rounded-xl bg-white/80 border border-slate-200/80 p-4 text-xs space-y-2 text-left">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Submission ID</span>
                <span className="font-mono text-slate-900">#{submittedPayment.id}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Selected APK</span>
                <span className="font-semibold text-slate-900">
                  {submittedPayment.appName || activeApp?.name || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Amount</span>
                <span className="font-mono text-slate-900">₹{submittedPayment.amountInr}</span>
              </div>
              {submittedPayment.utrNumber && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">UTR Reference</span>
                  <span className="font-mono text-slate-900">{submittedPayment.utrNumber}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Screenshot Proof</span>
                <span className="text-slate-800">
                  {submittedPayment.hasScreenshot ? 'Uploaded' : 'Not attached'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Verification Status</span>
                <span className="text-amber-700 font-medium">Pending Admin Review</span>
              </div>
            </div>

            <button
              type="button"
              onClick={resetAndClose}
              className="w-full py-3 px-5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-sm font-semibold text-white transition-all shadow-md shadow-indigo-500/20"
            >
              Done
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            {/* LEFT COLUMN: Scan QR & Unique Code */}
            <div className="md:col-span-5 rounded-2xl bg-white/80 border border-slate-200/80 p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-semibold tracking-wider text-indigo-700 flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>{loadingConfig || !config?.uniqueCode ? '••••••' : config.uniqueCode}</span>
                </span>
                <span className="text-lg font-mono font-semibold tabular-nums text-slate-900">
                  ₹199
                </span>
              </div>

              {/* Scannable High-Contrast UPI QR Code */}
              <div className="bg-white rounded-xl p-3.5 border border-slate-200/80 flex items-center justify-center aspect-square">
                {loadingConfig || !config?.qrDataUrl ? (
                  <div className="w-full h-full rounded-lg bg-slate-100 animate-pulse" />
                ) : (
                  <img
                    src={config.qrDataUrl}
                    alt="Scan UPI QR code to pay ₹199"
                    className="w-full h-full object-contain"
                  />
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: Submit UTR or Payment Screenshot */}
            <div className="md:col-span-7 space-y-4">
              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700"
                >
                  {errorMsg}
                </div>
              )}

              <form onSubmit={handleSubmitProof} className="space-y-4">
                <div>
                  <label htmlFor="upi-utr" className="block text-xs font-medium text-slate-700">
                    UTR / UPI Transaction Reference Number
                  </label>
                  <input
                    id="upi-utr"
                    type="text"
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value)}
                    placeholder="e.g. 423519874512 (12-digit UTR)"
                    className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/90 px-3.5 py-2.5 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 shadow-xs"
                  />
                </div>

                <div>
                  <span className="block text-xs font-medium text-slate-700 mb-1.5">
                    Payment Screenshot (PNG / JPG / WebP)
                  </span>
                  <label className="block rounded-xl bg-white/80 border border-dashed border-slate-300 hover:border-indigo-400 p-4 cursor-pointer transition-colors">
                    {previewUrl ? (
                      <div className="flex items-center gap-3">
                        <img
                          src={previewUrl}
                          alt="Uploaded payment screenshot preview"
                          className="w-14 h-14 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-emerald-700 truncate">
                            {screenshotFile?.name}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Click to replace screenshot
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3 text-slate-700">
                        <ImagePlus className="w-5 h-5 text-indigo-600 shrink-0" />
                        <p className="text-xs font-medium">Upload UPI Payment Screenshot</p>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => setScreenshotFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 px-5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-60 text-sm font-semibold text-white transition-all shadow-md shadow-indigo-500/20"
                >
                  {submitting ? 'Submitting Proof…' : 'Submit ₹199 Proof'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
