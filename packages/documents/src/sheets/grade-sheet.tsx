import { Document, Page, View, Text, StyleSheet, renderToBuffer } from '@react-pdf/renderer';
import { registerFonts } from '../engine/fonts';
import type { Locale } from '../ports';

/**
 * The exam grade sheet is not a document the school issues: it is printed to be
 * filled in by hand, and carries no number and no signature of the engine. It
 * lives beside the engine for the fonts and the renderer, and is not a template.
 */
const FONT = 'NotoSans';
const COLORS = {
  primary: '#1e3a5f',
  text: '#1a1a1a',
  muted: '#6b7280',
  border: '#e5e7eb',
  rowAlt: '#f8f9fb',
};

interface SheetLabels {
  sheetTitle: string;
  sheetNumber: string;
  sheetAbsent: string;
  sheetRemarks: string;
  sheetExam: string;
  sheetDate: string;
  sheetPeriod: string;
  sheetMaxScore: string;
  sheetTeacherSignature: string;
  sheetCode: string;
  sheetPage: string;
  sheetHint: string;
  class: string;
  course: string;
  coefficient: string;
  student: string;
  score: string;
}

const LABELS: Record<Locale, SheetLabels> = {
  fr: {
    sheetTitle: 'Feuille de notes',
    sheetNumber: 'N°',
    sheetAbsent: 'Abs.',
    sheetRemarks: 'Observations',
    sheetExam: 'Évaluation',
    sheetDate: 'Date',
    sheetPeriod: 'Période',
    sheetMaxScore: 'Barème',
    sheetTeacherSignature: "Signature de l'enseignant",
    sheetCode: 'Code de la feuille',
    sheetPage: 'Page',
    sheetHint: "Écrire la note à l'encre ; cocher « Abs. » si l'élève était absent.",
    class: 'Classe',
    course: 'Cours',
    coefficient: 'Coef.',
    student: 'Élève',
    score: 'Note',
  },
  en: {
    sheetTitle: 'Grade sheet',
    sheetNumber: 'No.',
    sheetAbsent: 'Abs.',
    sheetRemarks: 'Remarks',
    sheetExam: 'Assessment',
    sheetDate: 'Date',
    sheetPeriod: 'Period',
    sheetMaxScore: 'Out of',
    sheetTeacherSignature: "Teacher's signature",
    sheetCode: 'Sheet code',
    sheetPage: 'Page',
    sheetHint: 'Write the grade in ink; tick "Abs." if the student was absent.',
    class: 'Class',
    course: 'Course',
    coefficient: 'Coeff.',
    student: 'Student',
    score: 'Score',
  },
  ru: {
    sheetTitle: 'Ведомость оценок',
    sheetNumber: '№',
    sheetAbsent: 'Отс.',
    sheetRemarks: 'Примечания',
    sheetExam: 'Оценивание',
    sheetDate: 'Дата',
    sheetPeriod: 'Период',
    sheetMaxScore: 'Максимум',
    sheetTeacherSignature: 'Подпись учителя',
    sheetCode: 'Код ведомости',
    sheetPage: 'Страница',
    sheetHint: 'Пишите оценку чернилами; отметьте «Отс.», если ученика не было.',
    class: 'Класс',
    course: 'Предмет',
    coefficient: 'Коэф.',
    student: 'Учащийся',
    score: 'Оценка',
  },
  ln: {
    sheetTitle: 'Lisolo ya ba points',
    sheetNumber: 'Nɔ.',
    sheetAbsent: 'Abs.',
    sheetRemarks: 'Bamɔtɔ',
    sheetExam: 'Bosaleli',
    sheetDate: 'Mokolo',
    sheetPeriod: 'Ntango',
    sheetMaxScore: 'Na kati ya',
    sheetTeacherSignature: 'Elembo ya molakisi',
    sheetCode: 'Nkombo ya lisolo',
    sheetPage: 'Lokasa',
    sheetHint: 'Koma point na encre; tia elembo na «Abs.» soki moyekoli azalaki te.',
    class: 'Kelasi',
    course: 'Kelasi',
    coefficient: 'Koef.',
    student: 'Moyekoli',
    score: 'Point',
  },
};

export interface GradeSheetDocumentProps {
  locale: Locale;
  schoolName: string;
  className: string;
  courseName: string;
  examTitle: string;
  /** Printed as given: the date of the assessment. */
  examDate: string;
  periodName: string;
  maxScore: string;
  coefficient: string;
  teacherName: string | null;
  /** Tells a sheet whose class list has changed since: `K7QM-4XPA`. */
  code: string;
  printedOn: string;
  students: { number: number; name: string }[];
}

const styles = StyleSheet.create({
  page: {
    fontFamily: FONT,
    padding: 36,
    paddingBottom: 56,
    fontSize: 10,
    color: COLORS.text,
  },
  header: {
    borderBottom: `2px solid ${COLORS.primary}`,
    paddingBottom: 10,
    marginBottom: 12,
  },
  school: { fontSize: 15, fontWeight: 'bold', color: COLORS.primary },
  title: {
    fontSize: 10,
    color: COLORS.muted,
    marginTop: 3,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  facts: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 },
  fact: { width: '33%', marginBottom: 6, paddingRight: 8 },
  factLabel: { fontSize: 8, color: COLORS.muted, textTransform: 'uppercase' },
  factValue: { fontSize: 10.5, fontWeight: 'bold' },
  hint: { fontSize: 8.5, color: COLORS.muted, marginBottom: 8 },
  headRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.primary,
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 9,
  },
  row: { flexDirection: 'row', borderBottom: `1px solid ${COLORS.border}`, minHeight: 24 },
  rowAlt: { backgroundColor: COLORS.rowAlt },
  cell: { padding: 5, justifyContent: 'center' },
  number: { width: 30, textAlign: 'center' },
  name: { flex: 3 },
  score: { width: 80, borderLeft: `1px solid ${COLORS.border}` },
  absent: { width: 34, borderLeft: `1px solid ${COLORS.border}`, alignItems: 'center' },
  remarks: { flex: 2, borderLeft: `1px solid ${COLORS.border}` },
  box: { width: 11, height: 11, border: `1px solid ${COLORS.muted}` },
  signature: { marginTop: 22, alignItems: 'flex-end' },
  signatureLine: {
    width: 190,
    borderTop: `1px solid ${COLORS.text}`,
    paddingTop: 3,
    fontSize: 9,
  },
  footer: {
    position: 'absolute',
    left: 36,
    right: 36,
    bottom: 22,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 8,
    color: COLORS.muted,
    borderTop: `1px solid ${COLORS.border}`,
    paddingTop: 4,
  },
});

/**
 * The sheet a teacher fills in by hand where there is no network and no screen
 * (ADR-010 D5): the class list in a fixed order, one box per grade. It is read
 * back by the administration with its code, which says whether the class list
 * is still the one printed.
 */
export function GradeSheetDocument(props: GradeSheetDocumentProps) {
  const t = LABELS[props.locale] ?? LABELS.fr;
  const facts: [string, string][] = [
    [t.class, props.className],
    [t.course, props.courseName],
    [t.sheetExam, props.examTitle],
    [t.sheetDate, props.examDate],
    [t.sheetPeriod, props.periodName],
    [t.sheetMaxScore, `${props.maxScore} · ${t.coefficient} ${props.coefficient}`],
  ];

  return (
    <Document title={`${t.sheetTitle} — ${props.className} — ${props.courseName}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.school}>{props.schoolName}</Text>
          <Text style={styles.title}>{t.sheetTitle}</Text>
        </View>
        <View style={styles.facts}>
          {facts.map(([label, value]) => (
            <View key={label} style={styles.fact}>
              <Text style={styles.factLabel}>{label}</Text>
              <Text style={styles.factValue}>{value}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.hint}>{t.sheetHint}</Text>

        <View style={styles.headRow} fixed>
          <Text style={[styles.cell, styles.number]}>{t.sheetNumber}</Text>
          <Text style={[styles.cell, styles.name]}>{t.student}</Text>
          <Text style={[styles.cell, styles.score]}>
            {t.score} / {props.maxScore}
          </Text>
          <Text style={[styles.cell, styles.absent]}>{t.sheetAbsent}</Text>
          <Text style={[styles.cell, styles.remarks]}>{t.sheetRemarks}</Text>
        </View>
        {props.students.map((student, index) => (
          <View
            key={student.number}
            style={index % 2 === 1 ? [styles.row, styles.rowAlt] : styles.row}
            wrap={false}
          >
            <Text style={[styles.cell, styles.number]}>{student.number}</Text>
            <Text style={[styles.cell, styles.name]}>{student.name}</Text>
            <Text style={[styles.cell, styles.score]} />
            <View style={[styles.cell, styles.absent]}>
              <View style={styles.box} />
            </View>
            <Text style={[styles.cell, styles.remarks]} />
          </View>
        ))}

        <View style={styles.signature} wrap={false}>
          <Text style={styles.signatureLine}>
            {t.sheetTeacherSignature}
            {props.teacherName ? ` — ${props.teacherName}` : ''}
          </Text>
        </View>

        <View style={styles.footer} fixed>
          <Text>
            {t.sheetCode} : {props.code}
          </Text>
          <Text>
            {props.className} · {props.courseName} · {props.examTitle}
          </Text>
          <Text
            render={({ pageNumber, totalPages }) => `${t.sheetPage} ${pageNumber}/${totalPages}`}
          />
        </View>
      </Page>
    </Document>
  );
}

/**
 * The sheet as a PDF, made by this package's own copy of the renderer: the fonts
 * are registered here, whichever copy the caller's bundler would have loaded.
 */
export function renderGradeSheet(props: GradeSheetDocumentProps): Promise<Buffer> {
  registerFonts();
  return renderToBuffer(GradeSheetDocument(props));
}
