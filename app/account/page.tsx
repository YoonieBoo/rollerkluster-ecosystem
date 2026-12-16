'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Sidebar } from '@/components/sidebar';
import { PageFrame } from '@/components/portal/page-frame';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, ExternalLink, Plus, Trash2, UserCircle } from 'lucide-react';
import { useUiStore } from '@/lib/ui-store';
import { useCategoryLabel, useL, useT } from '@/lib/language-context';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  onboardingContentCategories,
  onboardingPlatforms,
  type AdditionalPlatform,
  type OnboardingPlatform,
  CREATIVE_FOCUS,
  EXPERIENCE_LEVELS,
  STUDY_YEARS,
  NATIONALITIES,
} from '@/lib/creator-onboarding';

// Same list as onboarding step 2 (components/auth-gate.tsx).
const universityOptions = ['Assumption University', 'Khon Kaen University', 'Chiang Mai University'];

type ExtraPlatformForm = { platform: OnboardingPlatform; handle: string; url: string; followers: string };
import { getSessionDisplayName } from '@/lib/current-creator';

export default function AccountPage() {
  const { activeRole, sessionEmail, sessionUser, updateAccountName } = useUiStore();
  const [brandEditing, setBrandEditing] = useState(false);
  const [brandSaving, setBrandSaving] = useState(false);
  const [brandError, setBrandError] = useState('');
  const [brandSaved, setBrandSaved] = useState(false);
  const [brandName, setBrandName] = useState('');

  useEffect(() => {
    setBrandName(getSessionDisplayName(sessionUser, sessionEmail));
  }, [sessionEmail, sessionUser]);

  const saveBrandName = async () => {
    setBrandError('');
    setBrandSaved(false);
    setBrandSaving(true);
    try {
      await updateAccountName(brandName);
      setBrandEditing(false);
      setBrandSaved(true);
    } catch (error) {
      setBrandError(error instanceof Error ? error.message : 'Could not update account name.');
    } finally {
      setBrandSaving(false);
    }
  };

  if (activeRole === 'creator') return <CreatorProfileSetup />;

  return (
    <div className="flex h-screen ecosystem-shell">
      <Sidebar />
      <main className="flex-1 overflow-auto">
        <div className="page-wrap max-w-[980px]">
          <header className="page-header">
            <div>
              <p className="section-label">Account</p>
              <h1 className="page-title mt-2">Brand profile</h1>
              <p className="page-description">Workspace role, permissions, and access across creator discovery, campaign matching, collaborations, and reports.</p>
            </div>
          </header>

          <Card className="p-6">
            <div className="flex flex-col gap-5 md:flex-row md:items-start">
              <div className="flex size-16 items-center justify-center rounded-full bg-primary text-white">
                <UserCircle className="size-8" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-semibold">{brandName || 'Brand account'}</h2>
                  <Badge className="rounded-full bg-primary/10 text-primary hover:bg-blue-50">Brand Side</Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">Authenticated brand workspace</p>
                {brandEditing && (
                  <div className="mt-5 max-w-sm">
                    <EditField label="User name" value={brandName} onChange={setBrandName} placeholder="Your display name" />
                  </div>
                )}
                <div className="mt-5 grid gap-3 md:grid-cols-3">
                  {[
                    ['Role', 'Campaign Owner'],
                    ['Access', 'Creators, Campaigns, Collaborations, Reports'],
                    ['Workspace', 'RollerKluster'],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-[12px] border border-border bg-muted/35 p-4">
                      <p className="text-xs font-semibold uppercase text-muted-foreground">{label}</p>
                      <p className="mt-1 text-sm font-semibold">{value}</p>
                    </div>
                  ))}
                </div>
                {brandError && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{brandError}</p>}
                {brandSaved && <p className="mt-4 rounded-lg border border-primary/20 bg-primary/10 px-3 py-2 text-sm font-medium text-primary">Account name updated.</p>}
              </div>
              {brandEditing ? (
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button className="bg-primary text-white" disabled={brandSaving} onClick={() => void saveBrandName()}>{brandSaving ? 'Saving...' : 'Save'}</Button>
                  <Button variant="outline" className="border-border bg-white" disabled={brandSaving} onClick={() => setBrandEditing(false)}>Cancel</Button>
                </div>
              ) : (
                <Button variant="outline" className="border-border bg-white" onClick={() => setBrandEditing(true)}>Edit profile</Button>
              )}
            </div>
          </Card>
        </div>
      </main>
    </div>
  );
}

function CreatorProfileSetup() {
  const t = useT();
  const categoryLabel = useCategoryLabel();
  const { creatorProfile, sessionEmail, sessionUser, updateCreatorProfile } = useUiStore();
  const searchParams = useSearchParams();
  const requestedMode = searchParams.get('mode');
  const opensInEditMode = requestedMode === 'edit' || requestedMode === 'platforms';
  const [editing, setEditing] = useState(opensInEditMode);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState({
    creatorName: '',
    platform: 'Instagram' as OnboardingPlatform,
    socialHandle: '',
    socialProfileUrl: '',
    followerCount: '',
    language: '',
    province: '',
    country: '',
    university: '',
    faculty: '',
    bio: '',
    contentCategories: [] as string[],
    isScholarshipStudent: false,
    additionalPlatforms: [] as ExtraPlatformForm[],
    nickname: '',
    studyYear: '',
    nationality: '',
    phoneNumber: '',
    lineId: '',
    creativeFocus: '',
    experienceLevel: '',
    hoursAvailable: '',
    portfolioLinks: '',
    contribution: '',
  });
  const L = useL();

  useEffect(() => {
    if (!creatorProfile) return;
    setForm({
      creatorName: creatorProfile.creatorName || sessionEmail.split('@')[0] || '',
      platform: creatorProfile.platform,
      socialHandle: creatorProfile.socialHandle,
      socialProfileUrl: creatorProfile.socialProfileUrl,
      followerCount: String(creatorProfile.followerCount),
      language: creatorProfile.language ?? '',
      province: creatorProfile.province ?? '',
      country: creatorProfile.country ?? '',
      university: creatorProfile.university ?? '',
      faculty: creatorProfile.faculty ?? '',
      bio: creatorProfile.bio ?? '',
      contentCategories: creatorProfile.contentCategories,
      isScholarshipStudent: creatorProfile.isScholarshipStudent,
      additionalPlatforms: creatorProfile.additionalPlatforms.map(extra => ({
        platform: extra.platform,
        handle: extra.handle,
        url: extra.url,
        followers: String(extra.followers),
      })),
      nickname: creatorProfile.nickname ?? '',
      studyYear: creatorProfile.studyYear ?? '',
      nationality: creatorProfile.nationality ?? '',
      phoneNumber: creatorProfile.phoneNumber ?? '',
      lineId: creatorProfile.lineId ?? '',
      creativeFocus: creatorProfile.creativeFocus ?? '',
      experienceLevel: creatorProfile.experienceLevel ?? '',
      hoursAvailable: typeof creatorProfile.hoursAvailable === 'number' ? String(creatorProfile.hoursAvailable) : '',
      portfolioLinks: creatorProfile.portfolioLinks ?? '',
      contribution: creatorProfile.contribution ?? '',
    });
  }, [creatorProfile, sessionEmail]);

  const updateExtra = (index: number, patch: Partial<ExtraPlatformForm>) =>
    setForm(current => ({
      ...current,
      additionalPlatforms: current.additionalPlatforms.map((extra, i) => (i === index ? { ...extra, ...patch } : extra)),
    }));
  const toggleCategory = (category: string) =>
    setForm(current => ({
      ...current,
      contentCategories: current.contentCategories.includes(category)
        ? current.contentCategories.filter(item => item !== category)
        : [...current.contentCategories, category],
    }));

  useEffect(() => {
    if (opensInEditMode) setEditing(true);
  }, [opensInEditMode]);

  const saveProfile = async () => {
    setError('');
    setSaved(false);
    const followerCount = Number(form.followerCount);
    if (!form.creatorName.trim()) {
      setError(t.addUserName);
      return;
    }
    if (!form.socialHandle.trim()) {
      setError(t.addSocialHandle);
      return;
    }
    if (Number.isNaN(followerCount) || followerCount < 0) {
      setError(t.invalidFollowerCount);
      return;
    }
    if (form.contentCategories.length === 0) {
      setError(t.validationCategories);
      return;
    }
    if (form.hoursAvailable.trim() && Number.isNaN(Number(form.hoursAvailable))) {
      setError(L('ชั่วโมงต่อสัปดาห์ต้องเป็นตัวเลข', 'Hours per week must be a number.'));
      return;
    }
    const additionalPlatforms: AdditionalPlatform[] = [];
    for (const extra of form.additionalPlatforms) {
      if (!extra.handle.trim()) continue; // blank rows are just dropped
      const followers = Number(extra.followers || 0);
      if (Number.isNaN(followers) || followers < 0) {
        setError(t.invalidFollowerCount);
        return;
      }
      additionalPlatforms.push({ platform: extra.platform, handle: extra.handle.trim(), url: extra.url.trim(), followers });
    }

    setSaving(true);
    try {
      await updateCreatorProfile({
        creatorName: form.creatorName.trim(),
        platform: form.platform,
        socialHandle: form.socialHandle.trim(),
        socialProfileUrl: form.socialProfileUrl.trim(),
        followerCount,
        language: form.language.trim() || undefined,
        province: form.province.trim() || undefined,
        country: form.country.trim() || undefined,
        university: form.university || undefined,
        faculty: form.faculty.trim() || undefined,
        bio: form.bio.trim() || undefined,
        contentCategories: form.contentCategories,
        isScholarshipStudent: form.isScholarshipStudent,
        additionalPlatforms,
        nickname: form.nickname.trim(),
        studyYear: form.studyYear,
        nationality: form.nationality || undefined,
        phoneNumber: form.phoneNumber.trim(),
        lineId: form.lineId.trim(),
        creativeFocus: form.creativeFocus.trim(),
        experienceLevel: form.experienceLevel,
        hoursAvailable: form.hoursAvailable.trim() ? Math.round(Number(form.hoursAvailable)) : undefined,
        portfolioLinks: form.portfolioLinks.trim(),
        contribution: form.contribution.trim(),
      });
      setEditing(false);
      setSaved(true);
    } catch (profileError) {
      setError(profileError instanceof Error ? profileError.message : 'Could not update creator profile.');
    } finally {
      setSaving(false);
    }
  };

  const profileHref = `/creators/${creatorProfile?.userId ?? 'creator-1'}`;
  const pageTitle = editing ? (requestedMode === 'platforms' ? t.updatePlatforms : t.editCreatorProfile) : t.creatorProfile;
  const pageDescription = editing
    ? t.editModeSub
    : t.viewModeSub;

  return (
    <PageFrame page="profile" title={{ th: 'แก้ไขโปรไฟล์', en: 'Edit Profile' }}>
        <div className="page-wrap max-w-[980px]">
          <Link href={profileHref} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-primary">
            <ArrowLeft className="size-4" />
            {t.backToMyProfile}
          </Link>
          <header className="page-header">
            <div>
              <p className="section-label">{t.creatorEcosystemPortal}</p>
              <h1 className="page-title mt-2">{pageTitle}</h1>
              <p className="page-description">{pageDescription}</p>
            </div>
          </header>

          <Card className="p-6">
            <div className="flex flex-col gap-6 md:flex-row md:items-start">
              <div className="flex size-16 items-center justify-center rounded-full bg-primary text-white">
                <UserCircle className="size-8" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-semibold">{sessionEmail || 'Creator account'}</h2>
                  <Badge className="rounded-full bg-primary/10 text-primary hover:bg-blue-50">{creatorProfile?.creatorRank ?? 'Bronze I'}</Badge>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {editing ? t.editFieldsSub : t.viewModeSub}
                </p>

                {editing ? (
                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    <EditField label={t.userName} value={form.creatorName} onChange={(creatorName) => setForm(current => ({ ...current, creatorName }))} placeholder="Your display name" />
                    <label className="grid gap-2">
                      <span className="text-xs font-semibold uppercase text-muted-foreground">{t.primaryPlatform}</span>
                      <Select value={form.platform} onValueChange={(platform) => { if (platform) setForm(current => ({ ...current, platform: platform as OnboardingPlatform })); }}>
                        <SelectTrigger className="h-10 bg-white"><SelectValue placeholder={t.choosePlatform} /></SelectTrigger>
                        <SelectContent>{onboardingPlatforms.map(platform => <SelectItem key={platform} value={platform}>{platform}</SelectItem>)}</SelectContent>
                      </Select>
                    </label>
                    <EditField label={t.socialHandle} value={form.socialHandle} onChange={(socialHandle) => setForm(current => ({ ...current, socialHandle }))} placeholder="@yourhandle" />
                    <EditField label={t.profileUrl} value={form.socialProfileUrl} onChange={(socialProfileUrl) => setForm(current => ({ ...current, socialProfileUrl }))} placeholder="https://..." />
                    <EditField label={t.followerCount} value={form.followerCount} onChange={(followerCount) => setForm(current => ({ ...current, followerCount }))} placeholder="15000" inputMode="numeric" />
                    {creatorProfile?.verificationStatus === 'verified' && (
                      <p className="self-end rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">{t.reverifyWarning}</p>
                    )}
                    <label className="grid gap-2">
                      <span className="text-xs font-semibold uppercase text-muted-foreground">{L('สัญชาติ', 'Nationality')}</span>
                      <Select value={form.nationality} onValueChange={(nationality) => { if (nationality) setForm(current => ({ ...current, nationality })); }}>
                        <SelectTrigger className="h-10 w-full bg-white"><SelectValue placeholder={L('เลือกสัญชาติ', 'Select nationality')} /></SelectTrigger>
                        <SelectContent>{NATIONALITIES.map(option => <SelectItem key={option.en} value={option.en}>{L(option.th, option.en)}</SelectItem>)}</SelectContent>
                      </Select>
                    </label>
                    <EditField label={t.provinceState} value={form.province} onChange={(province) => setForm(current => ({ ...current, province }))} placeholder="e.g. Bangkok" />
                    <EditField label={t.country} value={form.country} onChange={(country) => setForm(current => ({ ...current, country }))} placeholder="e.g. Thailand" />
                    <label className="grid gap-2">
                      <span className="text-xs font-semibold uppercase text-muted-foreground">{t.university}</span>
                      <Select value={form.university} onValueChange={(university) => { if (university) setForm(current => ({ ...current, university })); }}>
                        <SelectTrigger className="h-10 bg-white"><SelectValue placeholder={t.university} /></SelectTrigger>
                        <SelectContent>
                          {[...new Set([...universityOptions, ...(form.university ? [form.university] : [])])].map(option => (
                            <SelectItem key={option} value={option}>{option}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </label>
                    <EditField label={t.faculty} value={form.faculty} onChange={(faculty) => setForm(current => ({ ...current, faculty }))} placeholder={t.faculty} />
                    <EditField label={L('ชื่อเล่น', 'Nickname')} value={form.nickname} onChange={(nickname) => setForm(current => ({ ...current, nickname }))} placeholder="Yoonie" />
                    <label className="grid gap-2">
                      <span className="text-xs font-semibold uppercase text-muted-foreground">{L('ชั้นปี', 'Year of study')}</span>
                      <Select value={form.studyYear} onValueChange={(studyYear) => { if (studyYear) setForm(current => ({ ...current, studyYear })); }}>
                        <SelectTrigger className="h-10 w-full bg-white"><SelectValue placeholder={L('เลือกชั้นปี', 'Select year')} /></SelectTrigger>
                        <SelectContent>{STUDY_YEARS.map(option => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
                      </Select>
                    </label>
                    <EditField label={L('เบอร์โทรศัพท์', 'Phone number')} value={form.phoneNumber} onChange={(phoneNumber) => setForm(current => ({ ...current, phoneNumber }))} placeholder="08x xxx xxxx" />
                    <EditField label="LINE ID" value={form.lineId} onChange={(lineId) => setForm(current => ({ ...current, lineId }))} placeholder="yourlineid" />
                    <EditField label={L('งานสร้างสรรค์หลัก', 'Primary creative focus')} value={form.creativeFocus} onChange={(creativeFocus) => setForm(current => ({ ...current, creativeFocus }))} placeholder={CREATIVE_FOCUS.map(item => item.en).join(', ')} />
                    <label className="grid gap-2">
                      <span className="text-xs font-semibold uppercase text-muted-foreground">{L('ระดับประสบการณ์', 'Experience level')}</span>
                      <Select value={form.experienceLevel} onValueChange={(experienceLevel) => { if (experienceLevel) setForm(current => ({ ...current, experienceLevel })); }}>
                        <SelectTrigger className="h-10 w-full bg-white"><SelectValue placeholder={L('เลือกระดับ', 'Select level')} /></SelectTrigger>
                        <SelectContent>{EXPERIENCE_LEVELS.map(option => <SelectItem key={option.en} value={option.en}>{L(option.th, option.en)}</SelectItem>)}</SelectContent>
                      </Select>
                    </label>
                    <EditField label={L('ชั่วโมงที่ว่างต่อสัปดาห์', 'Hours available each week')} value={form.hoursAvailable} onChange={(hoursAvailable) => setForm(current => ({ ...current, hoursAvailable }))} placeholder="10" inputMode="numeric" />
                    <EditField label={L('ลิงก์ผลงาน / พอร์ตโฟลิโอ', 'Portfolio / content links')} value={form.portfolioLinks} onChange={(portfolioLinks) => setForm(current => ({ ...current, portfolioLinks }))} placeholder="https://..." />
                    <div className="md:col-span-2">
                      <EditField label={L('คุณอยากช่วยด้านไหน', 'What do you want to contribute?')} value={form.contribution} onChange={(contribution) => setForm(current => ({ ...current, contribution }))} placeholder="Campaign production, editing, research, community growth" />
                    </div>
                    <label className="grid gap-2 md:col-span-2">
                      <span className="text-xs font-semibold uppercase text-muted-foreground">{t.shortBio}</span>
                      <Textarea value={form.bio} onChange={(event) => setForm(current => ({ ...current, bio: event.target.value }))} placeholder={t.shortBioPlaceholder} className="min-h-24 bg-white" />
                    </label>
                    <div className="grid gap-2 md:col-span-2">
                      <span className="text-xs font-semibold uppercase text-muted-foreground">{t.contentCategories}</span>
                      <div className="flex flex-wrap gap-2">
                        {onboardingContentCategories.map(category => {
                          const selected = form.contentCategories.includes(category);
                          return (
                            <button
                              key={category}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => toggleCategory(category)}
                              className={cn(
                                'rounded-full border px-3 py-1.5 text-sm font-medium transition',
                                selected ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-white text-muted-foreground hover:border-primary/40',
                              )}
                            >
                              {categoryLabel(category)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="grid gap-2 md:col-span-2">
                      <span className="text-xs font-semibold uppercase text-muted-foreground">{t.scholarshipQuestion}</span>
                      <div className="flex gap-2">
                        {[false, true].map(value => (
                          <button
                            key={String(value)}
                            type="button"
                            aria-pressed={form.isScholarshipStudent === value}
                            onClick={() => setForm(current => ({ ...current, isScholarshipStudent: value }))}
                            className={cn(
                              'rounded-full border px-4 py-1.5 text-sm font-medium transition',
                              form.isScholarshipStudent === value ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-white text-muted-foreground',
                            )}
                          >
                            {value ? t.yes : t.no}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid gap-3 rounded-[12px] border border-border bg-muted/20 p-4 md:col-span-2">
                      <div>
                        <p className="text-sm font-semibold">{t.otherPlatforms}</p>
                        <p className="text-xs text-muted-foreground">{t.otherPlatformsSub}</p>
                      </div>
                      {form.additionalPlatforms.map((extra, index) => (
                        <div key={index} className="grid gap-2 rounded-[10px] border border-border bg-white p-3 sm:grid-cols-[140px_1fr_1fr_110px_auto] sm:items-end">
                          <Select value={extra.platform} onValueChange={(platform) => { if (platform) updateExtra(index, { platform: platform as OnboardingPlatform }); }}>
                            <SelectTrigger className="h-10 bg-white" aria-label={t.platform}><SelectValue /></SelectTrigger>
                            <SelectContent>{onboardingPlatforms.map(platform => <SelectItem key={platform} value={platform}>{platform}</SelectItem>)}</SelectContent>
                          </Select>
                          <Input aria-label={t.socialHandle} className="h-10" value={extra.handle} onChange={(event) => updateExtra(index, { handle: event.target.value })} placeholder="@yourhandle" />
                          <Input aria-label={t.profileUrl} className="h-10" value={extra.url} onChange={(event) => updateExtra(index, { url: event.target.value })} placeholder="https://..." />
                          <Input aria-label={t.followerCount} className="h-10" value={extra.followers} onChange={(event) => updateExtra(index, { followers: event.target.value })} placeholder={t.followers} inputMode="numeric" />
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-10 w-10 border-border bg-white"
                            aria-label={t.remove}
                            title={t.remove}
                            onClick={() => setForm(current => ({ ...current, additionalPlatforms: current.additionalPlatforms.filter((_, i) => i !== index) }))}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      ))}
                      <Button
                        type="button"
                        variant="outline"
                        className="w-fit border-border bg-white"
                        onClick={() => setForm(current => ({
                          ...current,
                          additionalPlatforms: [...current.additionalPlatforms, { platform: 'TikTok', handle: '', url: '', followers: '' }],
                        }))}
                      >
                        <Plus className="size-4" />
                        {t.addPlatform}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-5 grid gap-3 md:grid-cols-2">
                    <ProfileMetric label={t.userName} value={creatorProfile?.creatorName ?? sessionEmail.split('@')[0] ?? 'Creator account'} />
                    <ProfileMetric label={t.primaryPlatform} value={creatorProfile?.platform ?? t.notConnected} />
                    <ProfileMetric label={t.socialHandle} value={creatorProfile?.socialHandle ?? t.notConnected} />
                    <ProfileMetric label={t.followerCount} value={(creatorProfile?.followerCount ?? 0).toLocaleString()} />
                    <ProfileMetric label={t.languageField} value={creatorProfile?.language ?? '—'} />
                    <ProfileMetric label={t.provinceState} value={creatorProfile?.province ?? '—'} />
                    <ProfileMetric label={t.country} value={creatorProfile?.country ?? '—'} />
                    <ProfileMetric label={t.university} value={creatorProfile?.university ?? '—'} />
                    <ProfileMetric label={t.faculty} value={creatorProfile?.faculty ?? '—'} />
                    <ProfileMetric
                      label={t.otherPlatforms}
                      value={creatorProfile?.additionalPlatforms.length
                        ? creatorProfile.additionalPlatforms.map(extra => `${extra.platform} ${extra.handle}`).join(', ')
                        : '—'}
                    />
                  </div>
                )}

                {error && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
                {saved && <p className="mt-4 rounded-lg border border-primary/20 bg-primary/10 px-3 py-2 text-sm font-medium text-primary">{t.profileUpdated}</p>}

                <div className="mt-5 flex flex-wrap gap-2">
                  {editing ? (
                    <>
                      <Button className="bg-primary text-white" disabled={saving} onClick={() => void saveProfile()}>{saving ? t.savingProfile : t.saveChanges}</Button>
                      <Button variant="outline" className="border-border bg-white" disabled={saving} onClick={() => setEditing(false)}>{t.cancel}</Button>
                    </>
                  ) : (
                    <>
                      <Button className="bg-primary text-white" onClick={() => setEditing(true)}>{t.editProfile}</Button>
                      {creatorProfile?.socialProfileUrl && (
                        <Button asChild variant="outline" className="border-border bg-white">
                          <a href={creatorProfile.socialProfileUrl} target="_blank" rel="noreferrer">
                            <ExternalLink className="size-4" />
                            {t.openSocialProfile}
                          </a>
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </Card>
        </div>
      </PageFrame>
  );
}

function ProfileMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[12px] border border-border bg-muted/35 p-4">
      <p className="text-xs font-semibold uppercase text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-sm font-semibold">{value}</p>
    </div>
  );
}

function EditField({
  label,
  value,
  onChange,
  placeholder,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  inputMode?: 'numeric' | 'decimal';
}) {
  return (
    <label className="grid gap-2">
      <span className="text-xs font-semibold uppercase text-muted-foreground">{label}</span>
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        inputMode={inputMode}
        className="h-10 bg-white"
      />
    </label>
  );
}
