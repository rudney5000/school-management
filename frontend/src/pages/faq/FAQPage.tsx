import { HelpCircle, Rocket, ShieldCheck, FileCheck2, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Card,
  PageHero,
  PublicPage,
  RegisterCta,
} from '@shared/ui';
import { useTranslation } from '@shared/lib';

type Category = { id: string; icon: ReactNode; questionCount: number };

const CATEGORIES: Category[] = [
  { id: 'start', icon: <Rocket className="h-5 w-5" />, questionCount: 3 },
  { id: 'accounts', icon: <ShieldCheck className="h-5 w-5" />, questionCount: 4 },
  { id: 'documents', icon: <FileCheck2 className="h-5 w-5" />, questionCount: 4 },
  { id: 'offline', icon: <WifiOff className="h-5 w-5" />, questionCount: 3 },
];

export function FAQPage() {
  const { t } = useTranslation();

  return (
    <PublicPage>
      <PageHero
        badge={t('faq.hero.badge')}
        title={t('faq.hero.title')}
        description={t('faq.hero.description')}
      />

      <div className="mx-auto max-w-4xl space-y-6">
        {CATEGORIES.map((category) => (
          <Card key={category.id} className="rounded-[2rem] border-0 bg-white p-6 shadow-sm">
            <div className="mb-6 flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-blue-600">
                {category.icon}
              </div>
              <div>
                <h2 className="text-xl font-semibold">
                  {t(`faq.categories.${category.id}.title`)}
                </h2>
                <p className="text-sm text-slate-600">
                  {t('faq.questionsCount', { count: category.questionCount })}
                </p>
              </div>
            </div>

            <Accordion type="single" collapsible className="w-full space-y-3">
              {Array.from({ length: category.questionCount }, (_, index) => (
                <AccordionItem
                  key={index}
                  value={`${category.id}-${index}`}
                  className="rounded-2xl border-0 bg-slate-50 px-6 data-[state=open]:bg-blue-50"
                >
                  <AccordionTrigger className="text-left hover:no-underline">
                    <div className="flex items-center gap-3 pr-4">
                      <HelpCircle className="h-4 w-4 shrink-0 text-blue-600" />
                      <span className="font-medium text-slate-950">
                        {t(`faq.categories.${category.id}.questions.q${index + 1}.question`)}
                      </span>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="text-slate-600">
                    {t(`faq.categories.${category.id}.questions.q${index + 1}.answer`)}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </Card>
        ))}
      </div>

      <div className="mx-auto max-w-4xl">
        <RegisterCta />
      </div>
    </PublicPage>
  );
}
