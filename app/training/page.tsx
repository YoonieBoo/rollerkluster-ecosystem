'use client';

import { useMemo, useState } from 'react';
import { Sidebar } from '@/components/sidebar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { BookOpen, CheckCircle2, Clock3, GraduationCap, PlayCircle, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCurrentCreator } from '@/lib/use-current-creator';
import { useT } from '@/lib/language-context';

// Module content comes from lib/mock-data.ts (trainingModules); progress is
// per signed-in creator and saved to creator_training_completions.
export default function TrainingHub() {
  const t = useT();
  const { trainingModules, creator, completeTrainingModule } = useCurrentCreator();
  const creatorId = creator?.id ?? '';
  const [selectedCategory, setSelectedCategory] = useState<string>('__all');

  const categories = Array.from(new Set(trainingModules.map(module => module.category)));
  const isDone = (moduleId: string) => trainingModules.find(module => module.id === moduleId)?.completedBy.includes(creatorId) ?? false;
  const completedCount = trainingModules.filter(module => isDone(module.id)).length;
  const totalMinutes = trainingModules.reduce((sum, module) => sum + module.duration, 0);
  const progress = Math.round((completedCount / Math.max(trainingModules.length, 1)) * 100);
  const visibleModules = useMemo(
    () => trainingModules.filter(module => selectedCategory === '__all' || module.category === selectedCategory),
    [selectedCategory, trainingModules],
  );
  const nextModule = trainingModules.find(module => !module.completedBy.includes(creatorId));

  return (
    <div className="flex h-screen ecosystem-shell">
      <Sidebar />
      <main className="flex-1 overflow-auto">
        <div className="page-wrap">
          <header className="page-header">
            <div>
              <p className="section-label">{t.creatorEcosystemPortal}</p>
              <h1 className="page-title mt-2">{t.trainingTitle}</h1>
              <p className="page-description">{t.trainingSub}</p>
            </div>
            <Badge variant="outline" className="rounded-full border-primary/20 bg-primary/5 px-3 py-1.5 text-primary">
              {t.percentComplete(progress)}
            </Badge>
          </header>

          <section className="mb-6 grid gap-3 md:grid-cols-3">
            <Metric icon={<BookOpen className="size-4" />} label={t.modules} value={trainingModules.length} detail={t.readinessLessons} />
            <Metric icon={<Clock3 className="size-4" />} label={t.timeRequired} value={`${Math.round(totalMinutes / 60)}h`} detail={t.minutesTotal(totalMinutes)} />
            <Metric icon={<CheckCircle2 className="size-4" />} label={t.yourProgress} value={`${completedCount}/${trainingModules.length}`} detail={t.percentComplete(progress)} />
          </section>

          {nextModule ? (
            <section className="panel mb-6 overflow-hidden">
              <div className="grid gap-px bg-border lg:grid-cols-[1fr_280px]">
                <div className="bg-white p-5">
                  <div className="mb-3 flex items-center gap-2">
                    <span className="flex size-8 items-center justify-center rounded-full bg-secondary text-primary">
                      <PlayCircle className="size-4" />
                    </span>
                    <p className="text-sm font-semibold text-primary">{t.nextModule}</p>
                  </div>
                  <h2 className="section-heading">{nextModule.title}</h2>
                  <p className="section-subtitle max-w-3xl">{nextModule.description}</p>
                </div>
                <div className="flex flex-col justify-center bg-white p-5">
                  <p className="text-sm font-semibold">{t.minutes(nextModule.duration)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{nextModule.category}</p>
                  <Button className="mt-4 bg-primary" disabled={!creatorId} onClick={() => completeTrainingModule(nextModule.id, creatorId)}>
                    {t.completeModule}
                  </Button>
                </div>
              </div>
            </section>
          ) : (
            <section className="panel mb-6 flex items-center gap-3 p-5 text-sm font-semibold text-primary">
              <CheckCircle2 className="size-5" />
              {t.allModulesDone}
            </section>
          )}

          <section className="panel overflow-hidden">
            <div className="border-b border-border px-5 py-4">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2 className="section-heading">{t.curriculum}</h2>
                  <p className="section-subtitle">{t.curriculumSub}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {['__all', ...categories].map(category => (
                    <button
                      key={category}
                      type="button"
                      aria-pressed={selectedCategory === category}
                      onClick={() => setSelectedCategory(category)}
                      className={cn(
                        'rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                        selectedCategory === category
                          ? 'border-primary bg-primary text-white'
                          : 'border-border bg-white text-muted-foreground hover:text-primary',
                      )}
                    >
                      {category === '__all' ? t.allCategories : category}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="divide-y divide-border">
              {visibleModules.map((module, index) => {
                const completed = module.completedBy.includes(creatorId);
                return (
                  <div key={module.id} className="grid gap-4 px-5 py-5 lg:grid-cols-[56px_1fr_160px_180px] lg:items-center">
                    <div className={cn(
                      'flex size-10 items-center justify-center rounded-full border text-sm font-semibold',
                      completed ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-border bg-muted text-muted-foreground',
                    )}>
                      {completed ? <CheckCircle2 className="size-4" /> : index + 1}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold">{module.title}</h3>
                        <Badge variant="secondary" className="rounded-full">{module.category}</Badge>
                      </div>
                      <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">{module.description}</p>
                    </div>

                    <div className="text-xs">
                      <span className="font-semibold text-muted-foreground">{t.yourStatus}: </span>
                      <span className={cn('font-semibold', completed ? 'text-emerald-700' : 'text-foreground')}>{completed ? t.done : t.notStarted}</span>
                    </div>

                    <div className="flex items-center justify-between gap-3 lg:justify-end">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <Clock3 className="size-3.5" />
                        {t.minShort(module.duration)}
                      </span>
                      <Button
                        variant={completed ? 'outline' : 'default'}
                        size="sm"
                        className={cn('h-9 text-xs', completed ? 'border-border bg-white' : 'bg-primary')}
                        disabled={completed || !creatorId}
                        onClick={() => completeTrainingModule(module.id, creatorId)}
                      >
                        {completed ? t.done : t.completeModule}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="mt-6 grid gap-4 md:grid-cols-2">
            <Guidance icon={<GraduationCap className="size-4" />} title={t.guideExpectationsTitle} detail={t.guideExpectationsDetail} />
            <Guidance icon={<ShieldCheck className="size-4" />} title={t.guideQualityTitle} detail={t.guideQualityDetail} />
          </section>
        </div>
      </main>
    </div>
  );
}

function Metric({ icon, label, value, detail }: { icon: React.ReactNode; label: string; value: string | number; detail: string }) {
  return (
    <div className="panel p-5">
      <div className="mb-4 flex size-9 items-center justify-center rounded-[10px] bg-secondary text-primary">{icon}</div>
      <p className="text-sm font-semibold text-muted-foreground">{label}</p>
      <p className="mt-3 text-3xl font-semibold tracking-[-0.02em]">{value}</p>
      <p className="mt-1 text-sm text-muted-foreground">{detail}</p>
    </div>
  );
}

function Guidance({ icon, title, detail }: { icon: React.ReactNode; title: string; detail: string }) {
  return (
    <div className="panel-muted p-5">
      <div className="mb-3 flex size-8 items-center justify-center rounded-full bg-white text-primary">{icon}</div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{detail}</p>
    </div>
  );
}
