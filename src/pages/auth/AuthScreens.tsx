import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  RefreshCw,
  User,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { BRAND_HERO_IMAGE } from '../../data/defaults';
import { DeliveryLocationPicker } from '../../components/maps/GoogleMapsWidgets';
import { BrandLogo } from '../../components/ui/Primitives';
import firebaseConfig from '../../../firebase-applet-config.json';

type AuthTab = 'signin' | 'signup' | 'reset';

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function SignInScreen({ onBackToShop }: { onBackToShop?: () => void }) {
  const { settings, signInWithGoogle, signInWithEmail, signUpWithEmail, sendPasswordReset } = useApp();
  const [tab, setTab] = useState<AuthTab>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busyGoogle, setBusyGoogle] = useState(false);
  const [busyEmail, setBusyEmail] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setFormError(null);
    setResetSent(false);
  };

  const handleGoogle = async () => {
    setFormError(null);
    setBusyGoogle(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
    } finally {
      setBusyGoogle(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setResetSent(false);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }

    if (tab === 'reset') {
      setBusyEmail(true);
      try {
        await sendPasswordReset(trimmedEmail);
        setResetSent(true);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Unable to send password reset email.');
      } finally {
        setBusyEmail(false);
      }
      return;
    }

    if (password.length < 6) {
      setFormError('Password must be at least 6 characters long.');
      return;
    }

    if (tab === 'signup') {
      if (!fullName.trim()) {
        setFormError('Please enter your full name.');
        return;
      }
      if (password !== confirmPassword) {
        setFormError('Passwords do not match.');
        return;
      }
    }

    setBusyEmail(true);
    try {
      if (tab === 'signin') {
        await signInWithEmail(trimmedEmail, password);
      } else {
        await signUpWithEmail(fullName.trim(), trimmedEmail, password);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusyEmail(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] dark:bg-[#101114]">
      <header className="w-full bg-white dark:bg-[#191B20] border-b border-[#E9EBEF] dark:border-[#30333A] px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-8">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <BrandLogo src={settings.logoUrl} brandName={settings.brandName} size="sm" />
          <span className="text-base sm:text-lg font-display font-bold tracking-tight">
            {settings.brandName}
          </span>
        </div>
        <div className="hidden md:flex items-center gap-6 text-sm text-[#858B95]">
          <span className="whitespace-nowrap">Wholesale Distribution</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">Cash Ledger Accounting</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">Route Dispatch</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onBackToShop && (
            <button
              type="button"
              onClick={onBackToShop}
              className="px-3.5 sm:px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Back to Shopping</span>
              <span className="sm:hidden">Shop</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => switchTab(tab === 'signup' ? 'signin' : 'signup')}
            className="px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
          >
            {tab === 'signup' ? 'Sign In' : 'Register Shop'}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6 lg:py-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26 }}
          className="lg:col-span-5 card-shell p-5 sm:p-8 flex flex-col justify-between gap-6"
        >
          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#858B95] dark:text-[#A1A5AE]">
                Admin & Registered Shop Portal
              </p>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight leading-[1.15]">
                {tab === 'signin'
                  ? 'Sign in to your account'
                  : tab === 'signup'
                  ? 'Create a wholesale account'
                  : 'Reset your password'}
              </h1>
              <p className="text-xs sm:text-sm text-[#858B95] dark:text-[#A1A5AE] leading-relaxed">
                {tab === 'reset'
                  ? 'Enter your account email and we will send a password reset link.'
                  : 'Sign in with Google or your email and password. Both administrator and shop accounts access their dedicated cloud workspace here.'}
              </p>
            </div>

            {tab !== 'reset' && (
              <>
                <div
                  role="tablist"
                  aria-label="Authentication mode"
                  className="grid grid-cols-2 p-1 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'signin'}
                    onClick={() => switchTab('signin')}
                    className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                      tab === 'signin'
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                        : 'text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'signup'}
                    onClick={() => switchTab('signup')}
                    className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                      tab === 'signup'
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                        : 'text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void handleGoogle()}
                  disabled={busyGoogle || busyEmail}
                  className="w-full py-3 px-4 rounded-xl text-sm font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] flex items-center justify-center gap-2.5 disabled:opacity-60 transition-colors"
                >
                  <GoogleMark />
                  <span>{busyGoogle ? 'Connecting to Google...' : 'Continue with Google Account'}</span>
                </button>

                <div className="relative flex items-center gap-3">
                  <div className="h-px flex-1 bg-[#E9EBEF] dark:bg-[#30333A]" />
                  <span className="text-[11px] text-[#858B95]">or enter your details</span>
                  <div className="h-px flex-1 bg-[#E9EBEF] dark:bg-[#30333A]" />
                </div>
              </>
            )}

            <form onSubmit={handleEmailSubmit} className="space-y-3.5" noValidate>
              {tab === 'signup' && (
                <div>
                  <label htmlFor="auth-fullname" className="block text-xs font-medium mb-1">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#858B95] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-fullname"
                      type="text"
                      autoComplete="name"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Aarav Nair"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#858B95] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@business.com"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                </div>
              </div>

              {tab !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="auth-password" className="block text-xs font-medium">
                      Password
                    </label>
                    {tab === 'signin' && (
                      <button
                        type="button"
                        onClick={() => switchTab('reset')}
                        className="text-[11px] font-medium text-[var(--accent)] hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#858B95] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={tab === 'signup' ? 'Minimum 6 characters' : 'Enter your password'}
                      className="w-full pl-10 pr-10 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#858B95] hover:text-[#17191C] dark:hover:text-white"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {tab === 'signup' && (
                <div>
                  <label htmlFor="auth-confirm-password" className="block text-xs font-medium mb-1">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#858B95] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                    />
                  </div>
                </div>
              )}

              {formError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl text-xs bg-red-50 dark:bg-red-950/35 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/50 leading-relaxed space-y-2"
                >
                  <p>{formError}</p>
                  {formError.includes('Email/Password') && (
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold underline text-red-800 dark:text-red-200"
                    >
                      Open Firebase Console → Enable Email/Password Sign-In
                    </a>
                  )}
                </div>
              )}

              {resetSent && (
                <div
                  role="status"
                  className="p-3 rounded-xl text-xs bg-emerald-50 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/50 leading-relaxed"
                >
                  Password reset instructions have been sent to {email.trim()}.
                </div>
              )}

              <button
                type="submit"
                disabled={busyEmail || busyGoogle}
                className="w-full py-3 px-5 rounded-xl text-sm font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-95 transition-opacity flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <span>
                  {busyEmail
                    ? 'Please wait...'
                    : tab === 'signin'
                    ? 'Sign In with Email'
                    : tab === 'signup'
                    ? 'Create Account'
                    : 'Send Password Reset Link'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {tab === 'reset' && (
                <button
                  type="button"
                  onClick={() => switchTab('signin')}
                  className="w-full py-2 text-xs font-medium text-[#858B95] hover:text-[#17191C] dark:hover:text-white"
                >
                  Back to Sign In
                </button>
              )}
            </form>
          </div>

          <div className="pt-4 border-t border-[#E9EBEF] dark:border-[#30333A] flex items-start gap-2.5 text-xs text-[#858B95]">
            <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#858B95]" />
            <p className="leading-relaxed">
              Every registered user receives an isolated Cloud Firestore workspace. New public registrations receive the Shop role; Super Admin access is locked to the verified primary administrator email.
            </p>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, delay: 0.05 }}
          className="lg:col-span-7 relative rounded-2xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] shadow-sm min-h-[380px] flex flex-col justify-end"
        >
          <img
            src={BRAND_HERO_IMAGE}
            alt="Modern wholesale supply distribution warehouse and showroom"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/82 via-black/32 to-transparent" />
          <div className="relative z-10 p-8 sm:p-10 text-white space-y-4">
            <p className="text-xs font-medium text-white/75">{settings.businessAddress}</p>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight max-w-xl">
              One central hub for inventory, shop ledgers, offline cash sales, and optimized delivery routes.
            </h2>
            <div className="grid grid-cols-3 gap-4 pt-3 border-t border-white/15 max-w-lg text-xs">
              <div>
                <div className="font-mono-num text-lg font-semibold">100%</div>
                <div className="text-white/75">Cash & COD Ledger</div>
              </div>
              <div>
                <div className="font-mono-num text-lg font-semibold">Atomic</div>
                <div className="text-white/75">Stock Reservations</div>
              </div>
              <div>
                <div className="font-mono-num text-lg font-semibold">Isolated</div>
                <div className="text-white/75">Per-User Cloud Data</div>
              </div>
            </div>
          </div>
        </motion.div>
      </main>
    </div>
  );
}

export function EmailVerificationScreen() {
  const { pendingVerificationEmail, resendVerificationEmail, refreshEmailVerification, logout } = useApp();
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);

  const handleCheck = async () => {
    setChecking(true);
    try {
      await refreshEmailVerification();
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    try {
      await resendVerificationEmail();
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="max-w-md w-full card-shell p-8 space-y-6 text-center">
        <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mx-auto">
          <Mail className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-semibold tracking-tight">Verify your email address</h1>
          <p className="text-sm text-[#858B95] leading-relaxed">
            We sent a verification link to{' '}
            <strong className="text-[#17191C] dark:text-[#F5F5F5]">{pendingVerificationEmail}</strong>. Click the link in your inbox, then continue below to unlock your Cloud Firestore workspace.
          </p>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleCheck()}
            className="w-full py-3 px-4 rounded-xl text-sm font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-95 disabled:opacity-60 inline-flex items-center justify-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{checking ? 'Checking verification status...' : "I've Verified My Email"}</span>
          </button>

          <button
            type="button"
            disabled={resending}
            onClick={() => void handleResend()}
            className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{resending ? 'Sending link...' : 'Resend Verification Email'}</span>
          </button>

          <button
            type="button"
            onClick={() => void logout()}
            className="w-full py-2 text-xs font-medium text-[#858B95] hover:text-red-600"
          >
            Sign Out & Use Another Account
          </button>
        </div>
      </div>
    </div>
  );
}

export function ShopProfileSetupScreen() {
  const { currentUser, completeShopProfile, logout, settings } = useApp();
  const [shopName, setShopName] = useState(currentUser?.shopName || '');
  const [ownerName, setOwnerName] = useState(currentUser?.ownerName || currentUser?.fullName || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [contactPerson, setContactPerson] = useState(currentUser?.contactPerson || currentUser?.fullName || '');
  const [shopAddress, setShopAddress] = useState(currentUser?.shopAddress || '');
  const [deliveryAddress, setDeliveryAddress] = useState(currentUser?.deliveryAddress || '');
  const [deliveryLat, setDeliveryLat] = useState(currentUser?.deliveryLat ?? settings.depotLat);
  const [deliveryLng, setDeliveryLng] = useState(currentUser?.deliveryLng ?? settings.depotLng);
  const [gstNumber, setGstNumber] = useState(currentUser?.gstNumber || '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopName.trim() || !ownerName.trim() || !phone.trim() || !shopAddress.trim() || !deliveryAddress.trim()) {
      setError('Please complete all mandatory shop fields and confirm your delivery map location.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await completeShopProfile({
        shopName: shopName.trim(),
        ownerName: ownerName.trim(),
        fullName: ownerName.trim(),
        phone: phone.trim(),
        contactPerson: contactPerson.trim() || ownerName.trim(),
        shopAddress: shopAddress.trim(),
        deliveryAddress: deliveryAddress.trim(),
        deliveryLat,
        deliveryLng,
        gstNumber: gstNumber.trim(),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#101114] py-10 px-4">
      <div className="max-w-3xl mx-auto card-shell p-6 sm:p-10 space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#E9EBEF] dark:border-[#30333A] pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs text-[var(--accent)] font-semibold mb-1">
              <Building2 className="w-4 h-4" />
              <span>Mandatory Shop Registration</span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">Complete Your Shop Profile</h1>
            <p className="text-sm text-[#858B95] mt-1">
              Set your business contact details and verified delivery pin before ordering wholesale inventory.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="text-xs font-medium text-[#858B95] hover:text-red-600"
          >
            Sign Out
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1.5" htmlFor="setup-shop-name">
                Shop / Business Name *
              </label>
              <input
                id="setup-shop-name"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="e.g. Banyan Provisions"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" htmlFor="setup-owner">
                Owner Name *
              </label>
              <input
                id="setup-owner"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" htmlFor="setup-phone">
                Contact Phone *
              </label>
              <input
                id="setup-phone"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98450 00000"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" htmlFor="setup-contact">
                Receiving Contact Person *
              </label>
              <input
                id="setup-contact"
                required
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1.5" htmlFor="setup-address">
                Registered Shop Address *
              </label>
              <input
                id="setup-address"
                required
                value={shopAddress}
                onChange={(e) => setShopAddress(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" htmlFor="setup-gst">
                GST Number (Optional)
              </label>
              <input
                id="setup-gst"
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value)}
                placeholder="29AABCU9603R1ZM"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-[#E9EBEF] dark:border-[#30333A]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <MapPin className="w-4 h-4 text-[var(--accent)]" />
                <span>Delivery Map Location (Mandatory)</span>
              </div>
              {deliveryAddress && deliveryAddress !== shopAddress && (
                <button
                  type="button"
                  onClick={() => setShopAddress(deliveryAddress)}
                  className="text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  Copy pinned address to shop address
                </button>
              )}
            </div>
            <DeliveryLocationPicker
              lat={deliveryLat}
              lng={deliveryLng}
              address={deliveryAddress}
              heightClass="h-72 sm:h-80"
              accentColor={settings.accentColor || '#2563EB'}
              pinLabel={shopName || 'Shop Gate'}
              depotCoords={{
                lat: settings.depotLat,
                lng: settings.depotLng,
                label: `${settings.brandName} Central Hub`,
              }}
              onChange={(next) => {
                setDeliveryLat(next.lat);
                setDeliveryLng(next.lng);
                setDeliveryAddress(next.address);
                if (!shopAddress.trim() && next.address.trim()) {
                  setShopAddress(next.address);
                }
              }}
            />
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1" htmlFor="setup-delivery-addr">
                Delivery Address & Unloading Gate Landmark *
              </label>
              <input
                id="setup-delivery-addr"
                required
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Building, street, floor, or unloading gate note"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>
          </div>

          {error && <p className="text-xs text-red-600 font-medium">{error}</p>}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-3 rounded-xl text-sm font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-95 transition-opacity"
            >
              {saving ? 'Saving Profile...' : 'Save & Open Shop Dashboard'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
