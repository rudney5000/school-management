import { describe, expect, it } from 'vitest';
import { isLastLevel, nextClassOf, nextLevelOf } from '@/modules/promotions/level-ladders';

describe('the next level of a school system', () => {
  it('follows the Congo-Brazzaville primary school, then the collège and the lycée', () => {
    expect(nextLevelOf('COG', 'CP1')).toBe('CP2');
    expect(nextLevelOf('COG', 'CP2')).toBe('CE1');
    expect(nextLevelOf('COG', 'CE1')).toBe('CE2');
    expect(nextLevelOf('COG', 'CE2')).toBe('CM1');
    expect(nextLevelOf('COG', 'CM1')).toBe('CM2');
    expect(nextLevelOf('COG', 'CM2')).toBe('6ème');
    expect(nextLevelOf('COG', '3ème')).toBe('2nde');
    expect(nextLevelOf('COG', '1ère')).toBe('Terminale');
  });

  it('has nothing after the last level', () => {
    expect(nextLevelOf('COG', 'Terminale')).toBeNull();
    expect(nextLevelOf('COD', '6ème année secondaire')).toBeNull();
  });

  it('follows the DRC primary and secondary years', () => {
    expect(nextLevelOf('COD', '1ère année primaire')).toBe('2ème année primaire');
    expect(nextLevelOf('COD', '6ème année primaire')).toBe('1ère année secondaire');
    expect(nextLevelOf('COD', 'Secondaire 1')).toBe('2ème année secondaire');
  });

  it('reads the way people write a level', () => {
    expect(nextLevelOf('COG', 'cm 1')).toBe('CM2');
    expect(nextLevelOf('COG', ' Cm-2 ')).toBe('6ème');
    expect(nextLevelOf('COG', '6e')).toBe('5ème');
    expect(nextLevelOf('COG', 'Première')).toBe('Terminale');
    expect(nextLevelOf('COG', 'Seconde')).toBe('1ère');
    expect(nextLevelOf('COD', 'primaire 3')).toBe('4ème année primaire');
  });

  it('follows the Guinean primary school, collège and lycée', () => {
    expect(nextLevelOf('GIN', '1ère année')).toBe('2ème année');
    expect(nextLevelOf('GIN', 'CM2')).toBe('7ème année');
    expect(nextLevelOf('GIN', '6ème année')).toBe('7ème année');
    expect(nextLevelOf('GIN', '10ème année')).toBe('11ème année');
    expect(nextLevelOf('GIN', '11e')).toBe('12ème année');
    expect(nextLevelOf('GIN', '12ème année')).toBe('Terminale');
    expect(nextLevelOf('GIN', 'Terminale')).toBeNull();
    expect(isLastLevel('GIN', 'Terminale')).toBe(true);
    expect(isLastLevel('GIN', '12ème année')).toBe(false);
  });

  it('guesses nothing for an unknown country or an unknown level', () => {
    expect(nextLevelOf('CIV', 'CM1')).toBeNull();
    expect(nextLevelOf('COG', 'Maternelle')).toBeNull();
    expect(nextLevelOf('COG', null)).toBeNull();
    expect(nextLevelOf('COG', '')).toBeNull();
  });
});

describe('the last level of a school system', () => {
  it('is the one nothing follows', () => {
    expect(isLastLevel('COG', 'Terminale')).toBe(true);
    expect(isLastLevel('COG', 'tle')).toBe(true);
    expect(isLastLevel('COD', '6ème année secondaire')).toBe(true);
  });

  it('is not said of a level that is not in the ladder, nor of one with a next level', () => {
    expect(isLastLevel('COG', '1ère')).toBe(false);
    expect(isLastLevel('COG', 'Maternelle')).toBe(false);
    expect(isLastLevel('CIV', 'Terminale')).toBe(false);
    expect(isLastLevel('COG', null)).toBe(false);
  });
});

describe('the class that follows a class', () => {
  const classes = [
    { id: 'a1', name: '1ère Année Secondaire A', gradeLevel: 'Secondaire 1' },
    { id: 'b1', name: '1ère Année Secondaire B', gradeLevel: 'Secondaire 1' },
    { id: 'a2', name: '2ème Année Secondaire A', gradeLevel: 'Secondaire 2' },
    { id: 'b2', name: '2ème Année Secondaire B', gradeLevel: 'Secondaire 2' },
    { id: 'a3', name: '3ème Année Secondaire A', gradeLevel: 'Secondaire 3' },
    { id: 'cm1', name: 'CM1', gradeLevel: 'CM1' },
    { id: 'cm2', name: 'CM2', gradeLevel: 'CM2' },
  ];

  it('is the only class of the next level', () => {
    expect(nextClassOf('COD', classes[2]!, classes)?.id).toBe('a3');
    expect(nextClassOf('COG', classes[5]!, classes)?.id).toBe('cm2');
  });

  it('keeps the section when the next level has several classes', () => {
    expect(nextClassOf('COD', classes[0]!, classes)?.id).toBe('a2');
    expect(nextClassOf('COD', classes[1]!, classes)?.id).toBe('b2');
  });

  it('proposes nothing when the section cannot be told', () => {
    const lonely = { id: 'x', name: '1ère Année Secondaire C', gradeLevel: 'Secondaire 1' };
    expect(nextClassOf('COD', lonely, [...classes, lonely])).toBeNull();
  });

  it('proposes nothing at the last level, or when no class exists for the next one', () => {
    expect(nextClassOf('COD', classes[4]!, classes)).toBeNull();
    expect(nextClassOf('COG', classes[6]!, classes)).toBeNull();
  });
});

describe('the class that follows a class, when classes have a series', () => {
  // The names say nothing of the series: only the series field can tell them apart.
  const lycee = [
    { id: 'p-c', name: '1ère Maths', gradeLevel: '1ère', series: 'C' },
    { id: 'p-d', name: '1ère Sciences', gradeLevel: '1ère', series: 'D' },
    { id: 't-c', name: 'Terminale Maths', gradeLevel: 'Terminale', series: 'C' },
    { id: 't-d', name: 'Terminale Sciences', gradeLevel: 'Terminale', series: 'D' },
    { id: 't-a', name: 'Terminale Lettres', gradeLevel: 'Terminale', series: 'A' },
  ];

  it('goes to the class of the same series', () => {
    expect(nextClassOf('COG', lycee[0]!, lycee)?.id).toBe('t-c');
    expect(nextClassOf('COG', lycee[1]!, lycee)?.id).toBe('t-d');
  });

  it('reads a series however it was written', () => {
    const spaced = { id: 'x', name: '1ère Maths', gradeLevel: '1ère', series: ' sm ' };
    const wrong = { id: 'w', name: 'Terminale Lettres', gradeLevel: 'Terminale', series: 'A' };
    const next = { id: 'y', name: 'Terminale Maths', gradeLevel: 'Terminale', series: 'SM' };

    expect(nextClassOf('COG', spaced, [spaced, wrong, next])?.id).toBe('y');
  });

  it('proposes nothing when the only class of the next level is of another series', () => {
    const only = [lycee[0]!, lycee[3]!];

    expect(nextClassOf('COG', only[0]!, only)).toBeNull();
  });

  it('still proposes the only class of the next level when it has no series', () => {
    const open = { id: 'o', name: 'Terminale', gradeLevel: 'Terminale', series: null };

    expect(nextClassOf('COG', lycee[0]!, [lycee[0]!, open])?.id).toBe('o');
  });

  it('keeps the section within a series that has several classes', () => {
    const several = [
      { id: 'a', name: '1ère Maths A', gradeLevel: '1ère', series: 'C' },
      { id: 'b', name: '1ère Maths B', gradeLevel: '1ère', series: 'C' },
      { id: 'x', name: 'Terminale Maths A', gradeLevel: 'Terminale', series: 'C' },
      { id: 'y', name: 'Terminale Maths B', gradeLevel: 'Terminale', series: 'C' },
      { id: 'z', name: 'Terminale Sciences A', gradeLevel: 'Terminale', series: 'D' },
    ];

    expect(nextClassOf('COG', several[0]!, several)?.id).toBe('x');
    expect(nextClassOf('COG', several[1]!, several)?.id).toBe('y');
  });

  it('proposes nothing when a series has several classes and the section cannot be told', () => {
    const several = [
      { id: 'a', name: '1ère Maths', gradeLevel: '1ère', series: 'C' },
      { id: 'x', name: 'Terminale Maths 1', gradeLevel: 'Terminale', series: 'C' },
      { id: 'y', name: 'Terminale Maths 2', gradeLevel: 'Terminale', series: 'C' },
    ];

    expect(nextClassOf('COG', several[0]!, several)).toBeNull();
  });

  it('is unchanged for a class with no series', () => {
    const plain = [
      { id: 'a1', name: '1ère A', gradeLevel: '1ère' },
      { id: 'b1', name: '1ère B', gradeLevel: '1ère' },
      { id: 'a2', name: 'Terminale A', gradeLevel: 'Terminale' },
      { id: 'b2', name: 'Terminale B', gradeLevel: 'Terminale' },
    ];

    expect(nextClassOf('COG', plain[0]!, plain)?.id).toBe('a2');
  });
});
