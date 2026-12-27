import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { columnName, createXlsx, sheetNames } from '../src/services/xlsx';

const open = async (blob: Blob) => JSZip.loadAsync(await blob.arrayBuffer());

describe('libro de Excel propio', () => {
  it('numera las columnas como Excel', () => {
    expect([0, 25, 26, 51, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'AZ', 'ZZ', 'AAA']);
  });

  it('da a cada hoja un nombre válido y distinto', () => {
    const long = 'Presupuesto de obra del edificio norte';
    const names = sheetNames(['Tabla', 'TABLA', 'a/b:c?*[1]', '', "'cita'", long, long]);
    expect(names).toEqual([
      'Tabla',
      'TABLA (2)',
      'abc1',
      'Hoja 4',
      'cita',
      'Presupuesto de obra del edifici',
      'Presupuesto de obra del edi (2)',
    ]);
    expect(Math.max(...names.map((n) => n.length))).toBeLessThanOrEqual(31);
  });

  it('conserva acentos, espacios y signos, y quita lo que dañaría el archivo', async () => {
    const zip = await open(
      await createXlsx([{ name: 'I+D & «más»', rows: [['Año', '', '<b> "50 €" & más'], ['  0012 ', 'a\u0000\u000Bb\uD800', '😀 _x0041_']] }])
    );
    const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(sheet).toContain('<c r="A1" t="inlineStr"><is><t xml:space="preserve">Año</t>');
    expect(sheet).not.toContain('r="B1"');
    expect(sheet).toContain('&lt;b&gt; &quot;50 €&quot; &amp; más');
    expect(sheet).toContain('>  0012 <');
    expect(sheet).toContain('r="B2" t="inlineStr"><is><t xml:space="preserve">ab</t>');
    expect(sheet).toContain('😀 _x005F_x0041_');
    expect(await zip.file('xl/workbook.xml')!.async('string')).toContain('name="I+D &amp; «más»"');
  });
});
