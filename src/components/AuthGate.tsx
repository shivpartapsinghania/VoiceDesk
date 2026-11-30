import { useState } from 'react';
import { AlertCircle, BookOpen, Loader2, Mic, ShieldCheck } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { VoiceDeskLogo } from './VoiceDeskLogo.tsx';

export function AuthGate() {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Sign-in was cancelled before completion. Please try again.');
      } else if (code === 'auth/popup-blocked') {
        setError('Pop-up was blocked by your browser. Allow pop-ups for this site and retry.');
      } else {
        setError('Unable to complete Google Sign-In. Please try again.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F8F6] text-slate-900 flex flex-col justify-center px-4 py-10">
      <div className="vd-animate-view max-w-md w-full mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8 space-y-6">
        <div className="pb-1">
          <VoiceDeskLogo size="lg" showTagline />
        </div>

        <div className="space-y-2">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Sign in to your store workspace
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Access your shop&apos;s voice-recorded sales, customer udhaar ledger, and
            live inventory with isolated business accounts.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2.5 bg-[#F8F8F6] border border-slate-200/80 rounded-xl p-4">
          <div className="flex items-start gap-2.5">
            <Mic className="h-4 w-4 text-teal-700 shrink-0 mt-0.5" />
            <p className="text-xs text-slate-700">
              Hindi, Hinglish &amp; English voice billing with human review before save
            </p>
          </div>
          <div className="flex items-start gap-2.5">
            <BookOpen className="h-4 w-4 text-teal-700 shrink-0 mt-0.5" />
            <p className="text-xs text-slate-700">
              Atomic khata balances, partial payments, and immutable reversal entries
            </p>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0 mt-0.5" />
            <p className="text-xs text-slate-700">
              Role-isolated multi-store workspace with verified account access
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleGoogleSignIn()}
          disabled={signingIn}
          className="vd-pressable w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-teal-600"
        >
          {signingIn ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Signing in...</span>
            </>
          ) : (
            <>
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>Continue with Google</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
