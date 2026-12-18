import { enUS, fr, ru, type Locale } from 'date-fns/locale';

/** The date-fns names for the interface language; Lingala has none, so it reads in French. */
export const dateFnsLocale = (language: string): Locale => {
  if (language === 'en') return enUS;
  if (language === 'ru') return ru;
  return fr;
};

/** 08:00:00 written the way the interface language writes a time of day. */
export const formatTimeOfDay = (time: string, language: string): string => {
  const [hours, minutes] = time.split(':').map((v) => parseInt(v, 10));
  return new Intl.DateTimeFormat(language, { hour: 'numeric', minute: '2-digit' }).format(
    new Date(2024, 0, 1, hours, minutes),
  );
};
