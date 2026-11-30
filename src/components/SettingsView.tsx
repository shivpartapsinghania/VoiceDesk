import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Store } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { ShopProfile, VoiceDeskStateResponse, VoiceLocale } from '../types/voicedesk.ts';

interface SettingsViewProps {
  shop: ShopProfile | null;
  onStateUpdated: (state: VoiceDeskStateResponse) => void;
}

export function SettingsView({ shop, onStateUpdated }: SettingsViewProps) {
  const [name, setName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [receiptNote, setReceiptNote] = useState('');
  const [voiceLang, setVoiceLang] = useState<VoiceLocale>('en-IN');

  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (shop) {
      setName(shop.name);
      setOwnerName(shop.ownerName);
      setCity(shop.city);
      setPhone(shop.phone);
      setGstin(shop.gstin);
      setReceiptNote(shop.receiptNote);
      setVoiceLang(shop.voiceLang);
    }
  }, [shop]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedOk(false);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          ownerName,
          city,
          phone,
          gstin,
          receiptNote,
          voiceLang,
        }),
      });
      const data = (await res.json()) as VoiceDeskStateResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to update settings.');
      onStateUpdated(data);
      setSavedOk(true);
      window.setTimeout(() => setSavedOk(false), 3000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <section
        aria-label="Shop Business Profile and Voice Preferences"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center gap-2.5">
          <Store className="h-4.5 w-4.5 text-teal-600 shrink-0" />
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Business Profile & Receipt Settings
            </h2>
            <p className="text-xs text-slate-500">
              Details shown on digital customer receipts and WhatsApp bill summaries.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-shop-name"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Shop / Store Name
              </label>
              <input
                id="settings-shop-name"
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              />
            </div>

            <div>
              <label
                htmlFor="settings-owner-name"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Owner Name
              </label>
              <input
                id="settings-owner-name"
                required
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              />
            </div>

            <div>
              <label
                htmlFor="settings-city"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                City & State
              </label>
              <input
                id="settings-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              />
            </div>

            <div>
              <label
                htmlFor="settings-phone"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Business Phone
              </label>
              <input
                id="settings-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              />
            </div>

            <div>
              <label
                htmlFor="settings-gstin"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                GSTIN (Optional)
              </label>
              <input
                id="settings-gstin"
                type="text"
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-600 mb-1">
                Live Speech Dictation Language
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setVoiceLang('en-IN')}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                    voiceLang === 'en-IN'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  English / Hinglish
                </button>
                <button
                  type="button"
                  onClick={() => setVoiceLang('hi-IN')}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                    voiceLang === 'hi-IN'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Hindi (Devanagari)
                </button>
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="settings-receipt-note"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Receipt Footer Message
            </label>
            <input
              id="settings-receipt-note"
              type="text"
              value={receiptNote}
              onChange={(e) => setReceiptNote(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="vd-animate-view flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="text-xs min-h-[20px]">
              {savedOk && (
                <span className="vd-animate-view inline-flex items-center gap-1.5 font-medium text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Settings saved to store profile</span>
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="vd-pressable w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50 transition-colors"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Save Business Profile</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
