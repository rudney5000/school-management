import { useState, type ReactNode } from 'react';
import { useTranslation } from '@shared/lib';
import { CalendarClock, ClipboardList, GraduationCap } from 'lucide-react';
import { Button, Tabs, TabsContent } from '@shared/ui';

/** The page of results and upcoming exams of a family: a title and two tabs. */
export function ReportCardLayout({
  title,
  description,
  results,
  upcoming,
}: {
  title: string;
  description: string;
  results: ReactNode;
  upcoming: ReactNode;
}) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('results');

  const tabs = [
    { value: 'results', label: t('dashboard.exams.reportCard.tabs.results'), icon: ClipboardList },
    {
      value: 'upcoming',
      label: t('dashboard.exams.reportCard.tabs.upcoming'),
      icon: CalendarClock,
    },
  ];

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto px-4 py-8 sm:px-6">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-primary-50 text-primary-600 ring-1 ring-primary-100">
            <GraduationCap className="size-6" strokeWidth={2.2} />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="flex flex-col space-y-6">
          <div className="overflow-x-auto pb-1">
            <div className="flex items-center gap-1 rounded-xl border border-border/70 bg-card p-1 shadow-soft">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                return (
                  <Button
                    variant="ghost"
                    key={tab.value}
                    onClick={() => setActiveTab(tab.value)}
                    className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                      activeTab === tab.value
                        ? 'bg-primary text-primary-foreground shadow-soft'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                    }`}
                  >
                    <Icon className="size-4" />
                    {tab.value === activeTab ? (
                      <span className="font-semibold">{tab.label}</span>
                    ) : (
                      tab.label
                    )}
                  </Button>
                );
              })}
            </div>
          </div>

          <TabsContent value="results">{results}</TabsContent>

          <TabsContent value="upcoming">{upcoming}</TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
