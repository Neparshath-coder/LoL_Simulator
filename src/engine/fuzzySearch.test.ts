import { describe, expect, it } from 'vitest';
import { damerauLevenshtein, fuzzyScore, normalizeSearch, searchChampions, typoBudget } from './fuzzySearch';

describe('normalizeSearch', () => {
  it('handles apostrophes, dots, accents, symbols', () => {
    expect(normalizeSearch("Kai'Sa")).toBe('kaisa');
    expect(normalizeSearch("Cho'Gath")).toBe('chogath');
    expect(normalizeSearch('B. F. Sword')).toBe('b f sword');
    expect(fuzzyScore('bf sword', 'B. F. Sword')).toBe(100);
    expect(normalizeSearch('Nunu & Willump')).toBe('nunu willump');
    expect(normalizeSearch('  Renata Glasc ')).toBe('renata glasc');
    expect(normalizeSearch('Café Éclair')).toBe('cafe eclair');
    expect(normalizeSearch('   ')).toBe('');
  });
});

describe('damerauLevenshtein', () => {
  it('computes distances', () => {
    expect(damerauLevenshtein('', 'abc')).toBe(3);
    expect(damerauLevenshtein('abc', '')).toBe(3);
    expect(damerauLevenshtein('abc', 'abc')).toBe(0);
    expect(damerauLevenshtein('abc', 'abd')).toBe(1);
    expect(damerauLevenshtein('abc', 'acb')).toBe(1);
    expect(damerauLevenshtein('kitten', 'sitting')).toBe(3);
  });
});

describe('typoBudget', () => {
  it('boundaries 3/4/7/8', () => {
    expect([3, 4, 7, 8].map(typoBudget)).toEqual([0, 1, 1, 2]);
  });
});

describe('fuzzyScore strong aliases', () => {
  it('exact strong alias scores 95, above a name prefix', () => {
    expect(fuzzyScore('th', 'Titanic Hydra', [], ['th'])).toBe(95);
    expect(fuzzyScore('th', 'Thornmail')).toBe(90);
  });
  it('strong aliases take part in the alias prefix rule', () => {
    expect(fuzzyScore('rabad', 'Zzz Item', [], ['rabadons'])).toBe(65);
    expect(fuzzyScore('ra', 'Zzz Item', [], ['rabadons'])).toBeNull();
  });
  it('no typo matching on aliases', () => {
    expect(fuzzyScore('dcpa', 'Zzz Item', [], ['dcap'])).toBeNull();
  });
});

describe('fuzzyScore match kinds', () => {
  it('empty query matches everything', () => {
    expect(fuzzyScore('', 'Jinx')).toBe(0);
    expect(fuzzyScore('   ', 'Jinx')).toBe(0);
  });
  it('exact 100', () => {
    expect(fuzzyScore('kaisa', "Kai'Sa")).toBe(100);
    expect(fuzzyScore('miss fortune', 'Miss Fortune')).toBe(100);
    expect(fuzzyScore('missfortune', 'Miss Fortune')).toBe(100);
  });
  it('name prefix 90', () => {
    expect(fuzzyScore('malph', 'Malphite')).toBe(90);
    expect(fuzzyScore('missf', 'Miss Fortune')).toBe(90);
  });
  it('alias exact 80', () => {
    expect(fuzzyScore('ie', 'Infinity Edge', ['ie'])).toBe(80);
    expect(fuzzyScore('bork', 'Blade of The Ruined King', ['brk', 'bork', 'botrk'])).toBe(80);
    expect(fuzzyScore('monkeyking', 'Wukong', ['MonkeyKing'])).toBe(80);
  });
  it('initials 75', () => {
    expect(fuzzyScore('mf', 'Miss Fortune')).toBe(75);
    expect(fuzzyScore('tf', 'Twisted Fate')).toBe(75);
    expect(fuzzyScore('botrk', 'Blade of The Ruined King')).toBe(75);
    expect(fuzzyScore('ie', 'Infinity Edge')).toBe(75);
  });
  it('alias beats initials', () => {
    expect(fuzzyScore('botrk', 'Blade of The Ruined King', ['botrk'])).toBe(80);
  });
  it('word prefix 70', () => {
    expect(fuzzyScore('fortune', 'Miss Fortune')).toBe(70);
  });
  it('alias prefix 65 (>= 3 chars only)', () => {
    expect(fuzzyScore('rapidf', 'Zzz Item', ['rapidfire'])).toBe(65);
    expect(fuzzyScore('ra', 'Zzz Item', ['rapidfire'])).toBeNull();
  });
  it('substring 60', () => {
    expect(fuzzyScore('phit', 'Malphite')).toBe(60);
    expect(fuzzyScore('sfort', 'Miss Fortune')).toBe(60);
  });
  it('typo 50 - 10d', () => {
    expect(fuzzyScore('mlphite', 'Malphite')).toBe(40);
    expect(fuzzyScore('jnix', 'Jinx')).toBe(40);
    expect(fuzzyScore('infnity', 'Infinity Edge')).toBe(40);
    expect(fuzzyScore('malphtie', 'Malphite')).toBe(40);
    expect(fuzzyScore('mmlphtie', 'Malphite')).toBe(30);
  });
  it('typo budget boundaries', () => {
    expect(fuzzyScore('jnx', 'Jinx')).toBeNull(); // 3 chars: no typos
    expect(fuzzyScore('jinc', 'Jinx')).toBe(40); // 4 chars: one typo
    expect(fuzzyScore('jonc', 'Jinx')).toBeNull(); // two typos with budget 1
    expect(fuzzyScore('malphxte', 'Malphite')).toBe(40); // 8 chars, d=1
    expect(fuzzyScore('malpxxte', 'Malphite')).toBe(30); // 8 chars, d=2
    expect(fuzzyScore('malxxxte', 'Malphite')).toBeNull(); // d=3
    expect(fuzzyScore('malphte', 'Malphite')).toBe(40); // 7 chars, d=1
    expect(fuzzyScore('mlpxit', 'Malphite')).toBeNull();
  });
  it('short queries do not typo-match', () => {
    expect(fuzzyScore('ie', 'Ivern')).toBeNull();
    expect(fuzzyScore('ie', 'Lee Sin')).toBeNull();
    expect(fuzzyScore('xq', 'Jinx')).toBeNull();
  });
  it('no match', () => {
    expect(fuzzyScore('zzzzz', 'Jinx')).toBeNull();
  });
});

describe('searchChampions', () => {
  const champs = [
    { id: 'Jinx', name: 'Jinx' },
    { id: 'Kaisa', name: "Kai'Sa" },
    { id: 'Malphite', name: 'Malphite' },
    { id: 'MissFortune', name: 'Miss Fortune' },
    { id: 'MonkeyKing', name: 'Wukong' },
    { id: 'TwistedFate', name: 'Twisted Fate' },
  ];
  it('keeps input order without a query', () => {
    expect(searchChampions(champs, '  ')).toBe(champs);
  });
  it('finds by typo, abbreviation, apostrophe, id alias', () => {
    expect(searchChampions(champs, 'mlphite').map((c) => c.name)).toEqual(['Malphite']);
    expect(searchChampions(champs, 'kaisa').map((c) => c.name)).toEqual(["Kai'Sa"]);
    expect(searchChampions(champs, 'mf').map((c) => c.name)).toEqual(['Miss Fortune']);
    expect(searchChampions(champs, 'tf').map((c) => c.name)).toEqual(['Twisted Fate']);
    expect(searchChampions(champs, 'monkeyking').map((c) => c.name)).toEqual(['Wukong']);
  });
  it('jnx does not match Jinx', () => {
    expect(searchChampions(champs, 'jnx')).toEqual([]);
  });
  it('sorts by score then name', () => {
    expect(searchChampions(champs, 'mi').map((c) => c.name)).toEqual(['Miss Fortune']);
    const r = searchChampions(champs, 'm').map((c) => c.name);
    expect(r.slice(0, 2)).toEqual(['Malphite', 'Miss Fortune']);
  });
});
