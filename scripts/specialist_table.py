#!/usr/bin/env python3
"""The table a doctor or anatomist checks a language with (Excel, no packages needed):

    node scripts/locale-texts.mjs /tmp/texts.json ru
    python3 scripts/specialist_table.py /tmp/texts.json ru glossary/review/quark-neuro-ru.xlsx

One row per text: English, Latin, translation, where the name comes from, and two empty columns for the reader.
The first sheet to read holds the names that have no source or a weak one.
"""
import glob
import json
import os
import sys
import zipfile
from xml.sax.saxutils import escape

texts_file, lang, out = sys.argv[1:4]
load = lambda p: json.load(open(p, encoding='utf8'))
T = load(texts_file)
NAMES = load(f'src/i18n/{lang}/names.json')
SRC = load(f'glossary/{lang}-names.json')
TERMS = {t['id']: t for t in load('glossary/terms.json')}
PHRASES = {}
AREA = {}
for f in sorted(glob.glob(f'src/i18n/{lang}/phrases/*.json')):
    for en, tr in load(f).items():
        PHRASES[en] = tr
        AREA[en] = os.path.basename(f)[:-5]
CONTENT = {}
for f in sorted(glob.glob(f'src/i18n/{lang}/content/*.json')):
    CONTENT.update(load(f))

# Headings are in the reader's language.
W = {
    'ru': {
        'cols': ['Английский', 'Латинский', 'Русский на сайте', 'Источник', 'Верно? (да / нет)', 'Как правильно, комментарий'],
        'sheets': ['Как проверять', '1. Начните отсюда', '2. Названия', '3. Структуры срезов', '4. Описания', '5. Уроки и вопросы', '6. Кнопки и подписи'],
        'from': {
            'ifaa': 'Таблица IFAA (TA98), {ta98}: «{ru}»',
            'wiki': 'Русская Википедия, статья «{title}»',
            'web': 'Одна статья: {url}',
            'built': 'Составлено из слов с источником; целиком в источнике не найдено',
            'map': 'Область карты мозга: код и описание, общепринятого русского названия нет',
            'none': 'Источник не найден, на сайте оставлена латынь. Наш вариант: «{suggested}»',
        },
        'part': {'description': 'Описание', 'role': 'Функция', 'clinical': 'Клиника', 'expert': 'Для специалиста'},
        'info': 'Пояснение', 'lesion': 'Поражение', 'name': 'Название',
        'intro': [
            'Quark Neuro: проверка русского перевода',
            'Перевод сделан с помощью ИИ. Специалист его ещё не проверял, поэтому на сайте он не опубликован.',
            'Лист 1: названия без источника или со слабым источником. Если времени мало, проверьте только его.',
            'Листы 2–6: все остальные тексты сайта. Можно проверять выборочно.',
            'Если всё верно, напишите «да» в колонке «Верно?». Если нет, напишите правильный вариант в последней колонке.',
            'Остальные колонки, пожалуйста, не меняйте: по английскому тексту правки возвращаются на сайт.',
            'Проверил(а) (имя, специальность):',
            'Дата:',
        ],
    }
}[lang]


def source(i):
    s = SRC[i]
    if s['from'] != 'terms':
        return W['from'][s['from']].format(**s)
    t = TERMS[i]
    got = []
    if t.get('ifaa'):
        got.append(W['from']['ifaa'].format(ta98=t['ta98'], ru=t['ifaa']['ru']))
    if t.get('wiki'):
        got.append(W['from']['wiki'].format(title=t['wiki']['title']))
    return '; '.join(got)


C = W['cols']
name_row = lambda i: [T['names'][i]['en'], T['names'][i].get('la') or '', NAMES[i][0], source(i), '', '']
ORDER = ['none', 'web', 'built']
first = sorted((i for i in NAMES if SRC[i]['from'] in ORDER), key=lambda i: ORDER.index(SRC[i]['from']))
rest = [i for i in NAMES if SRC[i]['from'] not in ORDER]
plates = []
used = set()
for s in T['structures'].values():
    for kind, en in (('name', s['en']), ('info', s['info']), ('lesion', s.get('lesion'))):
        if en:
            used.add(en)
            plates.append([W[kind], en, (s.get('la') or '') if kind == 'name' else '', PHRASES[en], '', ''])
about = []
for i, c in T['content'].items():
    for k, label in W['part'].items():
        if c.get(k):
            about.append([f"{T['names'].get(i, {}).get('en', i)}", label, c[k], CONTENT[i][k], '', ''])
lessons = [[a, en, PHRASES[en], '', ''] for en, a in AREA.items() if en not in used]
ui = [[s['key'], s['en'], s['tr'], '', ''] for s in T['strings']]
two = C[4:]
SHEETS = [
    (W['sheets'][0], None, [[x] for x in W['intro']], [110]),
    (W['sheets'][1], C, [name_row(i) for i in first], [38, 34, 42, 48, 12, 44]),
    (W['sheets'][2], C, [name_row(i) for i in rest], [38, 34, 42, 48, 12, 44]),
    (W['sheets'][3], ['', C[0], C[1], C[2], *two], plates, [13, 60, 28, 60, 12, 44]),
    (W['sheets'][4], ['', '', C[0], C[2], *two], about, [30, 14, 70, 70, 12, 44]),
    (W['sheets'][5], ['', C[0], C[2], *two], lessons, [11, 70, 70, 12, 44]),
    (W['sheets'][6], ['', C[0], C[2], *two], ui, [18, 60, 60, 12, 44]),
]


def sheet(head, rows, widths):
    col = lambda n: chr(65 + n)
    cell = lambda r, c, v, s: f'<c r="{col(c)}{r}" s="{s}" t="inlineStr"><is><t xml:space="preserve">{escape(str(v))}</t></is></c>' if v != '' else f'<c r="{col(c)}{r}" s="{s}"/>'
    lines = [head] if head else []
    lines += rows
    body = ''
    for r, row in enumerate(lines, 1):
        n = len(row)
        style = lambda c: 1 if head and r == 1 else 2 if head and c >= n - 2 else 1 if not head and r == 1 else 0
        body += f'<row r="{r}">' + ''.join(cell(r, c, v, style(c)) for c, v in enumerate(row)) + '</row>'
    pane = '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' if head else ''
    cols = ''.join(f'<col min="{i}" max="{i}" width="{w}" customWidth="1"/>' for i, w in enumerate(widths, 1))
    flt = f'<autoFilter ref="A1:{col(len(widths) - 1)}{len(lines)}"/>' if head else ''
    return f'<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">{pane}<cols>{cols}</cols><sheetData>{body}</sheetData>{flt}</worksheet>'


NS = 'http://schemas.openxmlformats.org'
n = range(1, len(SHEETS) + 1)
files = {
    '[Content_Types].xml': f'<Types xmlns="{NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    + ''.join(f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' for i in n)
    + '</Types>',
    '_rels/.rels': f'<Relationships xmlns="{NS}/package/2006/relationships"><Relationship Id="rId1" Type="{NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': f'<workbook xmlns="{NS}/spreadsheetml/2006/main" xmlns:r="{NS}/officeDocument/2006/relationships"><sheets>'
    + ''.join(f'<sheet name="{escape(SHEETS[i - 1][0])}" sheetId="{i}" r:id="rId{i}"/>' for i in n)
    + '</sheets></workbook>',
    'xl/_rels/workbook.xml.rels': f'<Relationships xmlns="{NS}/package/2006/relationships">'
    + ''.join(f'<Relationship Id="rId{i}" Type="{NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>' for i in n)
    + f'<Relationship Id="rId99" Type="{NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml': f'<styleSheet xmlns="{NS}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCE9F7"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF8DC"/></patternFill></fill></fills>'
    '<borders count="2"><border/><border><left style="thin"><color rgb="FFD0D0D0"/></left><right style="thin"><color rgb="FFD0D0D0"/></right><top style="thin"><color rgb="FFD0D0D0"/></top><bottom style="thin"><color rgb="FFD0D0D0"/></bottom></border></borders>'
    '<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3">'
    + ''.join(f'<xf fontId="{f}" fillId="{b}" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' for f, b in ((0, 0), (1, 2), (0, 3)))
    + '</cellXfs></styleSheet>',
    **{f'xl/worksheets/sheet{i}.xml': sheet(*SHEETS[i - 1][1:]) for i in n},
}
os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for path, xml in files.items():
        z.writestr(path, xml if xml.startswith('<?xml') else '<?xml version="1.0" encoding="UTF-8"?>' + xml)
for title, _, rows, _ in SHEETS:
    print(f'{title}: {len(rows)}')
