import { describe, expect, it } from 'vitest';
import { parseAuthors } from '../scripts/parseAuthors.js';
import { splitSql } from '../scripts/sqlFiles.js';
import { toBooleanQuery } from '../src/lib/catalogQuery.js';
import { toCsv, toXml } from '../src/lib/export.js';

describe('parseAuthors (dataset "Authors" column)', () => {
  it('parses a single "Last, First" author', () => {
    expect(parseAuthors('By Colton, Larry')).toEqual([{ last: 'Colton', first: 'Larry', role: 'AUT' }]);
  });

  it('parses several contributors with role codes and "and"', () => {
    expect(parseAuthors('By Kulka, John (EDT), Danford, Natalie (EDT), and Oates, Joyce Carol (EDT)')).toEqual([
      { last: 'Kulka', first: 'John', role: 'EDT' },
      { last: 'Danford', first: 'Natalie', role: 'EDT' },
      { last: 'Oates', first: 'Joyce Carol', role: 'EDT' },
    ]);
  });

  it('keeps suffixes such as Jr. with the first name', () => {
    expect(parseAuthors('By Ripken, Cal, Jr., Iooss, Walter (PHT), and Vancil, Mark (EDT)')).toEqual([
      { last: 'Ripken', first: 'Cal Jr.', role: 'AUT' },
      { last: 'Iooss', first: 'Walter', role: 'PHT' },
      { last: 'Vancil', first: 'Mark', role: 'EDT' },
    ]);
  });

  it('treats corporate names with a role code as single-part names', () => {
    expect(parseAuthors('By Time-Life for Children (Firm) (COR), Singer, Muff, and Hoggan, Pat (ILT)')).toEqual([
      { last: 'Time-Life for Children (Firm)', first: null, role: 'COR' },
      { last: 'Singer', first: 'Muff', role: 'AUT' },
      { last: 'Hoggan', first: 'Pat', role: 'ILT' },
    ]);
  });

  it('returns nothing for a bare "By"', () => {
    expect(parseAuthors('By')).toEqual([]);
  });
});

describe('splitSql', () => {
  it('splits on ; and honours DELIMITER blocks', () => {
    const sql = `-- comment\nCREATE TABLE a (x INT);\nDELIMITER $$\nCREATE TRIGGER t BEFORE INSERT ON a FOR EACH ROW\nBEGIN\n  SET NEW.x = 1;\nEND$$\nDELIMITER ;\nSELECT 1;`;
    const parts = splitSql(sql);
    expect(parts).toHaveLength(3);
    expect(parts[1]).toContain('SET NEW.x = 1;');
    expect(parts[1].endsWith('END')).toBe(true);
  });
});

describe('toBooleanQuery', () => {
  it('requires each meaningful word and allows prefixes', () => {
    expect(toBooleanQuery('Harry Potter')).toBe('+harry* +potter*');
  });
  it('drops stopwords, short words and boolean operators typed by the user', () => {
    expect(toBooleanQuery('the -war "of" +worlds* ~a')).toBe('+war* +worlds*');
  });
  it('returns null when nothing searchable remains', () => {
    expect(toBooleanQuery('of a')).toBeNull();
  });
});

describe('export formats', () => {
  const rows = [{ id: 1, title: 'Cats, "Dogs" & <Mice>', note: '=SUM(A1)' }];
  it('escapes CSV quotes/commas and neutralises formulas', () => {
    const csv = toCsv(rows);
    expect(csv).toContain('"Cats, ""Dogs"" & <Mice>"');
    expect(csv).toContain("'=SUM(A1)");
  });
  it('escapes XML special characters', () => {
    const xml = toXml(rows, 'books', 'book');
    expect(xml).toContain('<title>Cats, &quot;Dogs&quot; &amp; &lt;Mice&gt;</title>');
    expect(xml.startsWith('<?xml')).toBe(true);
  });
});
