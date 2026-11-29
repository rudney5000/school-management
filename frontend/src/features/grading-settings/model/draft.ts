import { mentionOf, type GradingScale } from '@entities/grading';

/** The form keeps what is typed, in the unit of the school, until it is saved. */
export interface ScaleDraft {
  display: GradingScale['display'];
  pass: string;
  weighted: boolean;
  mentions: Array<{ from: string; label: string }>;
}

/** A result on 20 is the percentage divided by 5. */
const factor = (display: GradingScale['display']) => (display === 'out_of_20' ? 5 : 1);
const round = (n: number) => Math.round(n * 100) / 100;
const parse = (text: string) => (text.trim() === '' ? NaN : Number(text.replace(',', '.')));

export const maxOf = (display: GradingScale['display']) => (display === 'out_of_20' ? 20 : 100);

export function toDraft(scale: GradingScale): ScaleDraft {
  const unit = (percent: number) => String(round(percent / factor(scale.display)));
  return {
    display: scale.display,
    pass: unit(scale.passPercent),
    weighted: scale.weighted,
    mentions: scale.mentions.map((m) => ({ from: unit(m.from), label: m.label })),
  };
}

export type DraftProblem = 'incomplete' | 'range' | 'duplicate' | 'underPass';

/** The scale the draft describes, or what stops it from being saved. */
export function readDraft(draft: ScaleDraft): GradingScale | DraftProblem {
  const percent = (text: string) => round(parse(text) * factor(draft.display));
  const passPercent = percent(draft.pass);
  const mentions = draft.mentions.map((m) => ({ from: percent(m.from), label: m.label.trim() }));
  const thresholds = [passPercent, ...mentions.map((m) => m.from)];

  if (thresholds.some(Number.isNaN) || mentions.some((m) => !m.label)) return 'incomplete';
  if (thresholds.some((n) => n < 0 || n > 100)) return 'range';
  if (new Set(mentions.map((m) => m.from)).size !== mentions.length) return 'duplicate';
  if (mentions.some((m) => m.from < passPercent)) return 'underPass';

  return {
    display: draft.display,
    passPercent,
    weighted: draft.weighted,
    mentions: [...mentions].sort((a, b) => b.from - a.from),
  };
}

/** Changing the unit converts what is typed, so the thresholds keep their meaning. */
export function withDisplay(draft: ScaleDraft, display: GradingScale['display']): ScaleDraft {
  const convert = (text: string) => {
    const value = parse(text);
    return Number.isNaN(value)
      ? text
      : String(round((value * factor(draft.display)) / factor(display)));
  };
  return {
    ...draft,
    display,
    pass: convert(draft.pass),
    mentions: draft.mentions.map((m) => ({ ...m, from: convert(m.from) })),
  };
}

/** The mention a result typed in the school's unit would get, as the server decides it. */
export function mentionFor(scale: GradingScale, typed: string): string | null {
  const percent = parse(typed) * factor(scale.display);
  return Number.isNaN(percent) ? null : mentionOf(percent, scale);
}
