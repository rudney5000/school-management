import { Document, Page, View, Text, StyleSheet, renderToBuffer } from '@react-pdf/renderer';
import { getPdfLabels, type PdfLocale } from '../i18n/labels';
import { theme } from '../theme';

export interface GradeSheetDocumentProps {
  locale: PdfLocale;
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
    fontFamily: theme.font,
    padding: 36,
    paddingBottom: 56,
    fontSize: 10,
    color: theme.colors.text,
  },
  header: {
    borderBottom: `2px solid ${theme.colors.primary}`,
    paddingBottom: 10,
    marginBottom: 12,
  },
  school: { fontSize: 15, fontWeight: 'bold', color: theme.colors.primary },
  title: {
    fontSize: 10,
    color: theme.colors.muted,
    marginTop: 3,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  facts: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 },
  fact: { width: '33%', marginBottom: 6, paddingRight: 8 },
  factLabel: { fontSize: 8, color: theme.colors.muted, textTransform: 'uppercase' },
  factValue: { fontSize: 10.5, fontWeight: 'bold' },
  hint: { fontSize: 8.5, color: theme.colors.muted, marginBottom: 8 },
  headRow: {
    flexDirection: 'row',
    backgroundColor: theme.colors.primary,
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 9,
  },
  row: { flexDirection: 'row', borderBottom: `1px solid ${theme.colors.border}`, minHeight: 24 },
  rowAlt: { backgroundColor: theme.colors.rowAlt },
  cell: { padding: 5, justifyContent: 'center' },
  number: { width: 30, textAlign: 'center' },
  name: { flex: 3 },
  score: { width: 80, borderLeft: `1px solid ${theme.colors.border}` },
  absent: { width: 34, borderLeft: `1px solid ${theme.colors.border}`, alignItems: 'center' },
  remarks: { flex: 2, borderLeft: `1px solid ${theme.colors.border}` },
  box: { width: 11, height: 11, border: `1px solid ${theme.colors.muted}` },
  signature: { marginTop: 22, alignItems: 'flex-end' },
  signatureLine: {
    width: 190,
    borderTop: `1px solid ${theme.colors.text}`,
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
    color: theme.colors.muted,
    borderTop: `1px solid ${theme.colors.border}`,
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
  const t = getPdfLabels(props.locale);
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
 * are registered there, whichever copy the caller's bundler would have loaded.
 */
export function renderGradeSheet(props: GradeSheetDocumentProps): Promise<Buffer> {
  return renderToBuffer(GradeSheetDocument(props));
}
