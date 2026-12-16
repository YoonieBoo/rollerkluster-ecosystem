'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useUiStore } from '@/lib/ui-store';
import { CREATIVE_FOCUS, EXPERIENCE_LEVELS, STUDY_YEARS, calculateStartingRank, onboardingContentCategories, onboardingPlatforms, type AdditionalPlatform, type OnboardingPlatform } from '@/lib/creator-onboarding';
import { cn } from '@/lib/utils';
import { useCategoryLabel, useL, useLanguage, useT } from '@/lib/language-context';

type SignInRole = 'admin' | 'creator';

function LoadingLabel() {
  const t = useT();
  return <>{t.loading}</>;
}

function LoadingScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background">
      <div className="relative" style={{ width: 110, height: 95 }}>
        <div
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            width: 88,
            height: 78,
            background: 'linear-gradient(135deg, #C96AE7 0%, #7E5FD0 50%, #2550B7 100%)',
            animation: 'blobMorph 2.8s ease-in-out infinite',
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            width: 26,
            height: 26,
            borderRadius: '50%',
            background: '#C96AE7',
            animation: 'dotFloat 2.8s ease-in-out infinite',
          }}
        />
      </div>
      <p className="text-[13px] font-semibold text-muted-foreground"><LoadingLabel /></p>
    </div>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { authHydrated, hydrateAuth, isAuthenticated, activeRole, creatorProfile } = useUiStore();
  const pathname = usePathname();
  const router = useRouter();
  const isAuthEntryRoute = pathname === '/' || pathname === '/login' || pathname === '/signup';
  // Public pages anyone can open without an account (Meta / TikTok app
  // review links to the privacy policy).
  // Public media kits (/m/<slug>) are shared with brands as links.
  const isPublicPage = pathname === '/privacy' || pathname === '/terms' || pathname.startsWith('/m/');

  useEffect(() => {
    void hydrateAuth();
  }, [hydrateAuth]);

  useEffect(() => {
    if (!authHydrated || isPublicPage) return;
    if (!isAuthenticated && !isAuthEntryRoute) {
      router.replace('/login');
      return;
    }
    if (
      isAuthenticated &&
      isAuthEntryRoute &&
      !(activeRole === 'creator' && !creatorProfile?.onboardingCompleted)
    ) {
      router.replace(activeRole === 'creator' ? '/dashboard' : '/creators');
    }
  }, [activeRole, authHydrated, creatorProfile?.onboardingCompleted, isAuthenticated, isAuthEntryRoute, isPublicPage, pathname, router]);

  if (isPublicPage) return children;

  if (!authHydrated) {
    return <LoadingScreen />;
  }

  if (!isAuthenticated) {
    if (pathname === '/signup') return <SignUpScreen />;
    if (pathname === '/' || pathname === '/login') return <SignInScreen />;
    return <LoadingScreen />;
  }

  if (activeRole === 'creator' && !creatorProfile?.onboardingCompleted) {
    return <CreatorOnboardingScreen />;
  }

  if (isAuthEntryRoute) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="rounded-xl border border-border bg-white px-5 py-4 text-sm font-semibold text-muted-foreground shadow-sm">
          Opening your workspace
        </div>
      </div>
    );
  }

  return children;
}

function SignInScreen() {
  const t = useT();
  const { authError, signInWithPassword, sendPasswordReset } = useUiStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLocalError('');
    if (!email.trim() || !password) {
      setLocalError('Enter your email and password to continue.');
      return;
    }
    setSubmitting(true);
    await signInWithPassword(email.trim(), password);
    setSubmitting(false);
  };

  const forgotPassword = async () => {
    setLocalError('');
    setResetSent(false);
    if (!email.trim()) {
      setLocalError('Enter your email first, then request a password reset.');
      return;
    }
    await sendPasswordReset(email.trim());
    setResetSent(true);
  };

  return (
    <AuthShell>
      <div className="flex min-h-full flex-col justify-center px-6 py-8 sm:px-10 lg:px-12">
        <div className="mx-auto w-full max-w-[370px]">
          <AuthFormBrand />
          <div className="mt-9">
            <h1 className="text-3xl font-semibold tracking-normal text-foreground sm:text-4xl">{t.welcomeBack}</h1>
            <p className="mt-2 text-xs font-medium text-muted-foreground">{t.enterDetails}</p>
          </div>

          <form onSubmit={submit} className="mt-8 grid gap-5">
            <AuthField label={t.email} value={email} onChange={setEmail} placeholder="you@company.edu" type="email" />
            <AuthField label={t.password} value={password} onChange={setPassword} placeholder="Enter password" type="password" />

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
              <label className="inline-flex items-center gap-2 font-medium">
                <input type="checkbox" className="size-3.5 rounded border-border accent-primary" />
                {t.rememberMe}
              </label>
              <button type="button" className="font-semibold text-muted-foreground hover:text-foreground" onClick={() => void forgotPassword()}>
                {t.forgotPassword}
              </button>
            </div>

            {(localError || authError) && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                {localError || authError}
              </p>
            )}
            {resetSent && !authError && (
              <p className="rounded-lg border border-primary/20 bg-primary/10 px-3 py-2 text-sm font-medium text-primary">
                If an account exists for this email, Supabase will send a reset link.
              </p>
            )}

            <Button type="submit" className="mt-1 h-12 rounded-full bg-primary text-white hover:bg-primary/90" disabled={submitting}>
              {submitting ? t.signingIn : t.logIn}
            </Button>
            <div className="text-center text-xs text-muted-foreground">
              {t.noAccount}{' '}
              <Link href="/signup" className="font-semibold text-foreground hover:text-primary">{t.signUp}</Link>
            </div>
          </form>
          <BackToWebsiteLink />
        </div>
      </div>
    </AuthShell>
  );
}

function SignUpScreen() {
  const t = useT();
  const { authError, signUpWithPassword } = useUiStore();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    role: 'creator' as SignInRole,
    university: '',
  });
  const [localError, setLocalError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const role = new URLSearchParams(window.location.search).get('role');
    if (role === 'brand' || role === 'admin') {
      setForm(current => ({ ...current, role: 'admin' }));
    }
    if (role === 'creator') {
      setForm(current => ({ ...current, role: 'creator' }));
    }
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLocalError('');
    setSuccess('');
    if (!form.fullName.trim() || !form.email.trim() || !form.password) {
      setLocalError('Complete your name, email, and password.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }
    if (form.password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }
    if (form.role === 'admin' && !form.university) {
      setLocalError(t.universityRequired);
      return;
    }

    setSubmitting(true);
    const signedUp = await signUpWithPassword({
      fullName: form.fullName.trim(),
      email: form.email.trim(),
      password: form.password,
      role: form.role,
      university: form.role === 'admin' ? form.university : undefined,
    });
    setSubmitting(false);
    if (signedUp) {
      setSuccess('Account created. If email confirmation is enabled, check your inbox before signing in.');
    }
  };

  return (
    <AuthShell>
      <div className="flex min-h-full flex-col justify-center px-6 py-8 sm:px-10 lg:px-12">
        <div className="mx-auto w-full max-w-[390px]">
          <AuthFormBrand />
          <div className="mt-8">
            <h1 className="text-3xl font-semibold tracking-normal text-foreground sm:text-4xl">{t.createAccount}</h1>
            <p className="mt-2 text-xs font-medium text-muted-foreground">{t.createAccountSub}</p>
          </div>

          <form onSubmit={submit} className="mt-7 grid gap-4">
            <AuthField label={t.fullName} value={form.fullName} onChange={(fullName) => setForm(current => ({ ...current, fullName }))} placeholder="Yoonie" />
            <AuthField label={t.email} value={form.email} onChange={(email) => setForm(current => ({ ...current, email }))} placeholder="you@company.edu" type="email" />
            <AuthField label={t.password} value={form.password} onChange={(password) => setForm(current => ({ ...current, password }))} placeholder="Create password" type="password" />
            <AuthField label={t.confirmPassword} value={form.confirmPassword} onChange={(confirmPassword) => setForm(current => ({ ...current, confirmPassword }))} placeholder="Confirm password" type="password" />
            <label className="grid gap-2">
              <span className="text-xs font-semibold text-muted-foreground">{t.accountType}</span>
              <Select value={form.role} onValueChange={(role) => { if (role) setForm(current => ({ ...current, role: role as SignInRole })); }}>
                <SelectTrigger className="h-11 rounded-none border-x-0 border-t-0 border-border bg-white px-0 shadow-none focus:ring-0">
                  <SelectValue placeholder="Select account type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="creator">{t.creatorSide}</SelectItem>
                  <SelectItem value="admin">{t.brandSide}</SelectItem>
                </SelectContent>
              </Select>
            </label>

            {form.role === 'admin' && (
              <OnboardingSelect
                label={t.university}
                value={form.university}
                onChange={(university) => setForm(current => ({ ...current, university }))}
                placeholder={t.university}
                options={SIGNUP_UNIVERSITIES}
              />
            )}

            {(localError || authError) && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                {localError || authError}
              </p>
            )}
            {success && !authError && (
              <p className="rounded-lg border border-primary/20 bg-primary/10 px-3 py-2 text-sm font-medium text-primary">
                {success}
              </p>
            )}

            <Button type="submit" className="mt-1 h-12 rounded-full bg-primary text-white hover:bg-primary/90" disabled={submitting}>
              {submitting ? t.creatingAccount : t.createAccount}
            </Button>
            <div className="text-center text-xs text-muted-foreground">
              {t.alreadyHaveAccount}{' '}
              <Link href="/login" className="font-semibold text-foreground hover:text-primary">{t.logIn}</Link>
            </div>
          </form>
          <BackToWebsiteLink />
        </div>
      </div>
    </AuthShell>
  );
}

function BackToWebsiteLink() {
  const t = useT();
  return (
    <a
      href="https://rollerkluster.com/"
      className="mt-5 block text-center text-xs font-semibold text-muted-foreground hover:text-foreground"
    >
      {t.backToWebsite}
    </a>
  );
}

function AuthShell({ children }: { children: ReactNode }) {
  const { lang, toggleLang } = useLanguage();
  return (
    <main className="min-h-screen overflow-y-auto bg-[#e5e5e3] px-3 py-5 sm:px-6 sm:py-8">
      <div className="mx-auto mb-3 flex w-full max-w-[1080px] justify-end">
        <button
          type="button"
          onClick={toggleLang}
          className="flex items-center gap-1 rounded-md bg-white px-3 py-1.5 text-[12px] font-bold text-muted-foreground shadow-sm transition hover:text-primary"
        >
          <span className={cn(lang === 'en' ? 'text-primary' : 'opacity-40')}>EN</span>
          <span className="opacity-30">/</span>
          <span className={cn(lang === 'th' ? 'text-primary' : 'opacity-40')}>TH</span>
        </button>
      </div>
      <section className="mx-auto grid w-full max-w-[1080px] overflow-hidden rounded-[28px] bg-white p-3 shadow-sm sm:rounded-[34px] lg:min-h-[620px] lg:grid-cols-[1.04fr_0.96fr]">
        <AuthVisualPanel />
        {children}
      </section>
    </main>
  );
}

function AuthVisualPanel() {
  return (
    <div className="flex min-h-[250px] items-center justify-center overflow-hidden rounded-[24px] bg-white sm:min-h-[330px] lg:min-h-full">
      <img
        src="/auth-social-stack.svg"
        alt="Social creator platform icons"
        className="h-auto w-[78%] max-w-[360px] object-contain sm:w-[70%] lg:w-[76%]"
      />
    </div>
  );
}

function AuthFormBrand() {
  return (
    <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
      <img src="/brand/rk-icon-128.png" alt="" width={24} height={24} className="size-6" />
      RollerKluster
    </div>
  );
}

function AuthField({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  type?: 'text' | 'email' | 'password';
}) {
  return (
    <label className="grid gap-2">
      <span className="text-xs font-semibold text-muted-foreground">{label}</span>
      <Input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="h-11 rounded-none border-x-0 border-t-0 border-border bg-white px-0 shadow-none focus-visible:ring-0"
      />
    </label>
  );
}

function CreatorOnboardingScreen() {
  const categoryLabel = useCategoryLabel();
  const t = useT();
  const { saveCreatorOnboarding } = useUiStore();
  const searchParams = useSearchParams();
  const hasAppliedSignupParams = useRef(false);
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    platform: 'Instagram' as OnboardingPlatform,
    socialHandle: '',
    socialProfileUrl: '',
    followerCount: '',
    engagementRate: '',
    creatorName: '',
    university: '', // no default — a KKU student skipping this used to be saved as AU
    faculty: '',
    bio: '',
    categories: [] as string[],
    isScholarshipStudent: false,
    language: '',
    province: '',
    country: '',
    // Merged in from the rollerkluster.com sign-up form.
    nickname: '',
    studyYear: '',
    phoneNumber: '',
    lineId: '',
    creativeFocus: [] as string[],
    experienceLevel: '',
    hoursAvailable: '',
    portfolioLinks: '',
    contribution: '',
    otherPlatform: '' as OnboardingPlatform | '',
    otherHandle: '',
    otherFollowers: '',
  });
  const L = useL();
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const suggestedRank = useMemo(() => calculateStartingRank(Number(form.followerCount) || 0), [form.followerCount]);
  const totalSteps = 3;

  useEffect(() => {
    if (hasAppliedSignupParams.current) return;

    const platform = normalizeOnboardingPlatform(searchParams.get('platform'));
    const followers = searchParams.get('followers')?.trim() ?? '';
    const handle = searchParams.get('handle')?.trim() ?? '';
    const profileUrl = searchParams.get('profileUrl')?.trim() ?? '';

    if (!platform && !followers && !handle && !profileUrl) return;

    hasAppliedSignupParams.current = true;
    setForm(current => ({
      ...current,
      platform: platform ?? current.platform,
      followerCount: current.followerCount || followers,
      socialHandle: current.socialHandle || handle,
      socialProfileUrl: current.socialProfileUrl || profileUrl,
    }));
  }, [searchParams]);

  const validateStep = () => {
    setError('');
    if (step === 1) {
      if (!form.followerCount.trim() || Number.isNaN(Number(form.followerCount))) return t.validationFollowerCount;
    }
    if (step === 1 && form.otherPlatform && !form.otherHandle.trim()) {
      return L('กรุณากรอกชื่อบัญชีของแพลตฟอร์มที่สอง หรือเลือก "ไม่มี"', 'Add the handle for your second platform, or choose "None".');
    }
    if (step === 1 && form.otherFollowers.trim() && Number.isNaN(Number(form.otherFollowers))) {
      return L('จำนวนผู้ติดตามของแพลตฟอร์มที่สองต้องเป็นตัวเลข', 'Followers on your second platform must be a number.');
    }
    if (step === 2 && (!form.creatorName.trim() || !form.nickname.trim() || !form.university || !form.faculty.trim() || !form.studyYear)) {
      return L('กรุณากรอกชื่อ ชื่อเล่น มหาวิทยาลัย คณะ และชั้นปี', 'Add your name, nickname, university, faculty and year.');
    }
    if (step === 2 && !form.phoneNumber.trim() && !form.lineId.trim()) {
      return L('กรุณากรอกเบอร์โทรหรือ LINE ID อย่างน้อยหนึ่งช่องทาง', 'Add a phone number or LINE ID so the team can reach you.');
    }
    if (step === 3 && form.categories.length === 0) return t.validationCategories;
    if (step === 3 && !form.experienceLevel) return L('กรุณาเลือกระดับประสบการณ์', 'Choose your experience level.');
    if (step === 3 && form.hoursAvailable.trim() && Number.isNaN(Number(form.hoursAvailable))) {
      return L('ชั่วโมงต่อสัปดาห์ต้องเป็นตัวเลข', 'Hours per week must be a number.');
    }
    if (step === 3 && !form.bio.trim()) return L('กรุณาเขียนแนะนำตัวสั้น ๆ', 'Add a short bio.');
    return '';
  };

  const goNext = () => {
    const validationError = validateStep();
    if (validationError) {
      setError(validationError);
      return;
    }
    setStep(current => Math.min(totalSteps, current + 1));
  };

  const submit = async () => {
    setError('');
    const validationError = validateStep();
    if (validationError) {
      setError(validationError);
      return;
    }
    const followerCount = Number(form.followerCount);
    const engagementRate = form.engagementRate ? Number(form.engagementRate) : undefined;
    if (Number.isNaN(followerCount)) return;

    setSaving(true);
    try {
      await saveCreatorOnboarding({
        platform: form.platform,
        socialHandle: form.socialHandle.trim(),
        socialProfileUrl: form.socialProfileUrl.trim(),
        followerCount,
        engagementRate: typeof engagementRate === 'number' && !Number.isNaN(engagementRate) ? engagementRate : undefined,
        proofFile: proofFile ?? undefined,
        creatorName: form.creatorName.trim(),
        university: form.university.trim(),
        faculty: form.faculty.trim(),
        bio: form.bio.trim(),
        contentCategories: form.categories,
        isScholarshipStudent: form.isScholarshipStudent,
        language: form.language.trim() || undefined,
        province: form.province.trim() || undefined,
        country: form.country.trim() || undefined,
        additionalPlatforms: form.otherPlatform && form.otherHandle.trim()
          ? [{
              platform: form.otherPlatform,
              handle: form.otherHandle.trim(),
              url: '',
              followers: Number(form.otherFollowers) || 0,
            } satisfies AdditionalPlatform]
          : undefined,
        nickname: form.nickname.trim(),
        studyYear: form.studyYear,
        phoneNumber: form.phoneNumber.trim(),
        lineId: form.lineId.trim(),
        creativeFocus: form.creativeFocus.join(', '),
        experienceLevel: form.experienceLevel,
        hoursAvailable: form.hoursAvailable.trim() ? Math.round(Number(form.hoursAvailable)) : undefined,
        portfolioLinks: form.portfolioLinks.trim(),
        contribution: form.contribution.trim(),
      });
    } catch (onboardingError) {
      console.error('CREATOR ONBOARDING FORM SUBMIT FAILED', onboardingError);
      setError(onboardingError instanceof Error ? onboardingError.message : 'Could not save creator onboarding. Check Supabase table, storage bucket, and RLS setup.');
    } finally {
      setSaving(false);
    }
  };

  const stepContent = {
    1: (
      <div className="grid min-w-0 gap-6 xl:grid-cols-[0.82fr_1.18fr] xl:items-start">
        <div className="min-w-0 rounded-[18px] border border-primary/10 bg-primary/5 p-5 text-center sm:p-6">
          <div className="mx-auto flex size-20 items-center justify-center rounded-[18px] bg-white text-primary shadow-sm sm:size-24">
            <Trophy className="size-10 sm:size-12" />
          </div>
          <p className="mt-5 text-sm font-semibold uppercase text-primary">{t.rankPreview}</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-normal text-foreground sm:text-4xl">{suggestedRank}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{Number(form.followerCount || 0).toLocaleString()} {t.followersEntered}</p>
        </div>
        <div className="min-w-0 space-y-5">
          <div>
            <h2 className="text-xl font-semibold tracking-normal sm:text-2xl">{t.addSocialProfile}</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{t.rankExplainer}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-2">
              <span className="text-sm font-semibold text-foreground">{t.primaryPlatform}</span>
              <Select value={form.platform} onValueChange={(platform) => { if (platform) setForm(current => ({ ...current, platform: platform as OnboardingPlatform })); }}>
                <SelectTrigger className="h-11 w-full bg-white"><SelectValue placeholder={t.choosePlatform}>{form.platform}</SelectValue></SelectTrigger>
                <SelectContent>{onboardingPlatforms.map(platform => <SelectItem key={platform} value={platform}>{platform}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <OnboardingField label={t.estimatedFollowerCount} value={form.followerCount} onChange={(followerCount) => setForm(current => ({ ...current, followerCount }))} placeholder="15000" inputMode="numeric" />
            <OnboardingField label={t.usernameHandle} value={form.socialHandle} onChange={(socialHandle) => setForm(current => ({ ...current, socialHandle }))} placeholder="@yourhandle" />
            <OnboardingField label={t.profileUrl} value={form.socialProfileUrl} onChange={(socialProfileUrl) => setForm(current => ({ ...current, socialProfileUrl }))} placeholder="https://instagram.com/yourhandle" />
          </div>
          <label className="grid gap-2">
            <span className="text-sm font-semibold text-foreground">{t.screenshotLabel(form.platform)}</span>
            <Input
              type="file"
              accept="image/png,image/jpeg,image/jpg,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                if (file && file.size > 5 * 1024 * 1024) {
                  setProofFile(null);
                  setError('That screenshot is over 5MB. Choose a smaller image, or continue without uploading one for now.');
                  event.currentTarget.value = '';
                  return;
                }
                setError('');
                setProofFile(file);
              }}
              className="h-11 bg-white file:mr-3 file:rounded-md file:border-0 file:bg-primary/10 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-primary"
            />
            {proofFile && <span className="text-xs font-semibold text-primary">{proofFile.name}</span>}
          </label>
          <div className="grid gap-4 border-t border-border pt-5 sm:grid-cols-3">
            <label className="grid gap-2">
              <span className="text-sm font-semibold text-foreground">{L('แพลตฟอร์มอื่น', 'Other platform')}</span>
              <Select value={form.otherPlatform || 'none'} onValueChange={(value) => { if (value) setForm(current => ({ ...current, otherPlatform: value === 'none' ? '' : value as OnboardingPlatform })); }}>
                <SelectTrigger className="h-11 w-full bg-white"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{L('ไม่มี', 'None')}</SelectItem>
                  {onboardingPlatforms.filter(platform => platform !== form.platform).map(platform => <SelectItem key={platform} value={platform}>{platform}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            {form.otherPlatform && (
              <>
                <OnboardingField label={L('ชื่อบัญชี', 'Handle')} value={form.otherHandle} onChange={(otherHandle) => setForm(current => ({ ...current, otherHandle }))} placeholder="@yourhandle" />
                <OnboardingField label={L('ผู้ติดตาม', 'Followers')} value={form.otherFollowers} onChange={(otherFollowers) => setForm(current => ({ ...current, otherFollowers }))} placeholder="2500" inputMode="numeric" />
              </>
            )}
          </div>
        </div>
      </div>
    ),
    2: (
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <OnboardingField label={t.creatorName} value={form.creatorName} onChange={(creatorName) => setForm(current => ({ ...current, creatorName }))} placeholder="Yunn Yamone Aung" required />
          <OnboardingField label={L('ชื่อเล่น', 'Nickname')} value={form.nickname} onChange={(nickname) => setForm(current => ({ ...current, nickname }))} placeholder="Yoonie" required />
          <OnboardingSelect label={t.university} value={form.university} onChange={(university) => setForm(current => ({ ...current, university }))} placeholder={t.university} options={SIGNUP_UNIVERSITIES} required />
          <OnboardingField label={t.faculty} value={form.faculty} onChange={(faculty) => setForm(current => ({ ...current, faculty }))} placeholder="Communication Arts" required />
          <OnboardingSelect label={L('ชั้นปี', 'Year of study')} value={form.studyYear} onChange={(studyYear) => setForm(current => ({ ...current, studyYear }))} placeholder={L('เลือกชั้นปี', 'Select year')} options={STUDY_YEARS} required />
          <OnboardingSelect label={t.languageField} value={form.language} onChange={(language) => setForm(current => ({ ...current, language }))} placeholder={t.languageField} options={['Thai', 'English', 'Myanmar']} />
          <OnboardingField label={L('เบอร์โทรศัพท์', 'Phone number')} value={form.phoneNumber} onChange={(phoneNumber) => setForm(current => ({ ...current, phoneNumber }))} placeholder="08x xxx xxxx" />
          <OnboardingField label="LINE ID" value={form.lineId} onChange={(lineId) => setForm(current => ({ ...current, lineId }))} placeholder="yourlineid" />
          <OnboardingField label={t.provinceState} value={form.province} onChange={(province) => setForm(current => ({ ...current, province }))} placeholder="e.g. Bangkok" />
          <OnboardingField label={t.country} value={form.country} onChange={(country) => setForm(current => ({ ...current, country }))} placeholder="e.g. Thailand" />
          <div className="grid gap-2 sm:col-span-2">
            <span className="text-sm font-semibold text-foreground">{t.scholarshipQuestion}</span>
            <div className="flex flex-wrap gap-2">
              {[
                { label: t.no, value: false },
                { label: t.yes, value: true },
              ].map(option => (
                <button
                  key={option.label}
                  type="button"
                  onClick={() => setForm(current => ({ ...current, isScholarshipStudent: option.value }))}
                  className={cn(
                    'rounded-full border px-4 py-2 text-sm font-semibold transition',
                    form.isScholarshipStudent === option.value ? 'border-primary bg-primary text-white' : 'border-border bg-white text-muted-foreground hover:border-primary/40 hover:text-foreground',
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    ),
    3: (
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2 sm:col-span-2">
            <span className="text-sm font-semibold text-foreground">{t.contentCategories}</span>
            <div className="flex flex-wrap gap-2">
              {onboardingContentCategories.map(category => {
                const selected = form.categories.includes(category);
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setForm(current => ({
                      ...current,
                      categories: selected
                        ? current.categories.filter(item => item !== category)
                        : [...current.categories, category],
                    }))}
                    className={cn(
                      'rounded-full border px-3 py-1.5 text-sm font-semibold transition',
                      selected ? 'border-primary bg-primary text-white' : 'border-border bg-white text-muted-foreground hover:border-primary/40 hover:text-foreground',
                    )}
                  >
                    {categoryLabel(category)}
                  </button>
                );
              })}
            </div>
          </div>
          <ChipChoice
            label={L('งานสร้างสรรค์หลักของคุณ', 'Primary creative focus')}
            multiple
            options={CREATIVE_FOCUS.map(item => ({ value: item.en, label: L(item.th, item.en) }))}
            value={form.creativeFocus}
            onChange={(creativeFocus) => setForm(current => ({ ...current, creativeFocus }))}
          />
          <ChipChoice
            label={L('ระดับประสบการณ์', 'Experience level')}
            options={EXPERIENCE_LEVELS.map(item => ({ value: item.en, label: L(item.th, item.en) }))}
            value={form.experienceLevel ? [form.experienceLevel] : []}
            onChange={(values) => setForm(current => ({ ...current, experienceLevel: values[0] ?? '' }))}
          />
          <OnboardingField label={L('ชั่วโมงที่ว่างต่อสัปดาห์', 'Hours available each week')} value={form.hoursAvailable} onChange={(hoursAvailable) => setForm(current => ({ ...current, hoursAvailable }))} placeholder="10" inputMode="numeric" />
          <OnboardingField label={L('ลิงก์ผลงาน / พอร์ตโฟลิโอ', 'Portfolio / content links')} value={form.portfolioLinks} onChange={(portfolioLinks) => setForm(current => ({ ...current, portfolioLinks }))} placeholder="https://..." />
          <label className="grid gap-2 sm:col-span-2">
            <span className="text-sm font-semibold text-foreground">{L('คุณอยากช่วยด้านไหน', 'What do you want to contribute?')}</span>
            <Input value={form.contribution} onChange={(event) => setForm(current => ({ ...current, contribution: event.target.value }))} placeholder={L('ถ่ายทำแคมเปญ ตัดต่อ รีเสิร์ช สร้างคอมมูนิตี้', 'Campaign production, editing, research, community growth')} className="h-11 bg-white" />
          </label>
        </div>
        <label className="grid gap-2">
          <span className="text-sm font-semibold text-foreground">{t.shortBio}</span>
          <textarea
            value={form.bio}
            onChange={(event) => setForm(current => ({ ...current, bio: event.target.value }))}
            placeholder={t.shortBioPlaceholder}
            className="min-h-28 rounded-md border border-input bg-white px-3 py-2 text-sm shadow-xs outline-none transition focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </label>
      </div>
    ),
  }[step];

  const { lang, toggleLang } = useLanguage();

  return (
    <main className="min-h-screen overflow-x-hidden bg-background px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="mx-auto mb-3 flex w-full max-w-[1120px] justify-end">
        <button
          type="button"
          onClick={toggleLang}
          className="flex items-center gap-1 rounded-md border border-border bg-white px-3 py-1.5 text-[12px] font-bold text-muted-foreground shadow-sm transition hover:text-primary"
        >
          <span className={cn(lang === 'en' ? 'text-primary' : 'opacity-40')}>EN</span>
          <span className="opacity-30">/</span>
          <span className={cn(lang === 'th' ? 'text-primary' : 'opacity-40')}>TH</span>
        </button>
      </div>
      <section className="mx-auto w-full max-w-[1120px]">
        <form className="panel min-w-0 overflow-hidden" onSubmit={(event) => event.preventDefault()}>
          <div className="border-b border-border px-5 py-4 sm:px-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase text-muted-foreground">{t.stepOf(step, totalSteps)}</p>
                <h2 className="mt-1 text-xl font-semibold text-foreground">{t.stepTitles[step - 1]}</h2>
              </div>
            </div>
          </div>
          <div className="p-5 sm:p-6">
            {stepContent}
            {error && <p className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
            <div className="mt-6 flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
              <Button type="button" variant="outline" className="w-full border-border bg-white sm:w-auto" disabled={step === 1 || saving} onClick={() => setStep(current => Math.max(1, current - 1))}>
                <ArrowLeft className="size-4" />
                {t.back}
              </Button>
              {step < totalSteps ? (
                <Button type="button" className="w-full bg-primary text-white sm:w-auto" onClick={goNext}>
                  {t.continue}
                  <ArrowRight className="size-4" />
                </Button>
              ) : (
                <Button type="button" className="w-full bg-primary text-white sm:w-auto" disabled={saving} onClick={() => void submit()}>
                  {saving ? t.savingProfile : t.enterDashboard}
                </Button>
              )}
            </div>
          </div>
        </form>
      </section>
    </main>
  );
}

function normalizeOnboardingPlatform(value: string | null): OnboardingPlatform | null {
  if (!value) return null;
  const normalizedValue = value.trim().toLowerCase();
  return onboardingPlatforms.find(platform => platform.toLowerCase() === normalizedValue) ?? null;
}

function OnboardingField({
  label,
  value,
  onChange,
  placeholder,
  inputMode,
  required = false,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  inputMode?: 'numeric' | 'decimal';
  required?: boolean;
  hint?: string;
}) {
  return (
    <label className="grid gap-2">
      <span className="text-sm font-semibold text-foreground">
        {label}
        {required && <span className="text-primary"> *</span>}
      </span>
      <Input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} inputMode={inputMode} required={required} className="h-11 bg-white" />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </label>
  );
}

// Universities offered at sign-up (creators and brand / campaign managers).
const SIGNUP_UNIVERSITIES = ['Assumption University', 'Khon Kaen University', 'Chiang Mai University'];

function ChipChoice({
  label,
  options,
  value,
  onChange,
  multiple = false,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string[];
  onChange: (value: string[]) => void;
  multiple?: boolean;
}) {
  return (
    <div className="grid gap-2 sm:col-span-2">
      <span className="text-sm font-semibold text-foreground">{label}</span>
      <div className="flex flex-wrap gap-2">
        {options.map(option => {
          const selected = value.includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(
                multiple
                  ? (selected ? value.filter(item => item !== option.value) : [...value, option.value])
                  : (selected ? [] : [option.value]),
              )}
              className={cn(
                'rounded-full border px-3 py-1.5 text-sm font-semibold transition',
                selected ? 'border-primary bg-primary text-white' : 'border-border bg-white text-muted-foreground hover:border-primary/40 hover:text-foreground',
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function OnboardingSelect({
  label,
  value,
  onChange,
  placeholder,
  options,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  options: string[];
  required?: boolean;
}) {
  return (
    <label className="grid gap-2">
      <span className="text-sm font-semibold text-foreground">
        {label}
        {required && <span className="text-primary"> *</span>}
      </span>
      {/* Radix Select inside a <form> can fire an empty value on mount; ignore it so a choice is never wiped. */}
      <Select value={value} onValueChange={(next) => { if (next) onChange(next); }}>
        <SelectTrigger className="h-11 w-full bg-white"><SelectValue placeholder={placeholder} /></SelectTrigger>
        <SelectContent>{options.map(option => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
      </Select>
    </label>
  );
}
