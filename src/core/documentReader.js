export function parseCsvRows(input, maxRows = Number.POSITIVE_INFINITY) {
  if (!(maxRows === Number.POSITIVE_INFINITY || (Number.isInteger(maxRows) && maxRows >= 1))) {
    throw new Error('CSV row limit must be a positive integer.');
  }

  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let storeRow = true;
  const source = String(input ?? '').replace(/^\uFEFF/, '');

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];

    if (character === '"') {
      if (quoted && source[index + 1] === '"') {
        if (storeRow) cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === ',' && !quoted) {
      if (storeRow) row.push(cell);
      cell = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && source[index + 1] === '\n') index += 1;
      if (storeRow) {
        row.push(cell);
        if (row.some((value) => value.length > 0)) rows.push(row);
      }
      row = [];
      cell = '';
      storeRow = rows.length < maxRows;
    } else if (storeRow) {
      cell += character;
    }
  }

  if (quoted) {
    throw new Error('CSV contains an unclosed quoted field.');
  }

  if (storeRow) {
    row.push(cell);
    if (row.some((value) => value.length > 0)) rows.push(row);
  }
  return rows;
}

function decodeXmlCodePoint(rawCode, radix) {
  const codePoint = Number.parseInt(rawCode, radix);
  if (
    !Number.isInteger(codePoint) ||
    codePoint <= 0 ||
    codePoint > 0x10FFFF ||
    (codePoint >= 0xD800 && codePoint <= 0xDFFF)
  ) return '\uFFFD';
  return String.fromCodePoint(codePoint);
}

function decodeXmlEntities(value) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => decodeXmlCodePoint(code, 10))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => decodeXmlCodePoint(code, 16));
}

export function parseDocxText(arrayBuffer, unzipSync, strFromU8) {
  const files = unzipSync(new Uint8Array(arrayBuffer));
  const documentXml = files['word/document.xml'];
  if (!documentXml) throw new Error('DOCX document content was not found.');
  const xml = strFromU8(documentXml);
  if (typeof xml !== 'string' || xml.length > 2_000_000) {
    throw new Error('DOCX document content exceeds the safe 2 MB text limit.');
  }
  const paragraphs = xml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
  return paragraphs.map((paragraph) => {
    const tokens = paragraph.match(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>|<w:cr\s*\/>/g) || [];
    return tokens.map((token) => {
      if (/^<w:tab\s*\/>$/.test(token)) return '\t';
      if (/^<w:(?:br|cr)\s*\/>$/.test(token)) return '\n';
      const text = token.replace(/^<w:t(?:\s[^>]*)?>/, '').replace(/<\/w:t>$/, '');
      return decodeXmlEntities(text);
    }).join('');
  }).filter(Boolean).join('\n\n');
}

export function parseExcelBase64(base64, XLSX) {
  if (typeof base64 !== 'string' || !base64.trim()) {
    throw new Error('Excel file data is empty.');
  }
  if (!XLSX?.read || !XLSX?.utils?.sheet_to_json || !XLSX?.utils?.decode_range) {
    throw new Error('Excel reader is not available.');
  }

  const workbook = XLSX.read(base64, { type: 'base64' });
  if (!Array.isArray(workbook?.SheetNames) || workbook.SheetNames.length === 0) {
    throw new Error('Excel workbook does not contain any sheets.');
  }
  if (workbook.SheetNames.length > 50) {
    throw new Error('Excel workbook exceeds the safe 50-sheet preview limit.');
  }

  return workbook.SheetNames.map((sheetName) => {
    const worksheet = workbook.Sheets?.[sheetName];
    if (!worksheet || typeof worksheet !== 'object') {
      throw new Error('Excel sheet content is missing: ' + String(sheetName));
    }

    if (typeof worksheet['!ref'] !== 'string' || !worksheet['!ref'].trim()) {
      return { sheetName, preview: '', rowCount: 0 };
    }

    const range = XLSX.utils.decode_range(worksheet['!ref']);
    if (
      !range?.s || !range?.e ||
      !Number.isInteger(range.s.r) || !Number.isInteger(range.e.r) ||
      !Number.isInteger(range.s.c) || !Number.isInteger(range.e.c) ||
      range.s.r < 0 || range.e.r < range.s.r || range.e.r > 1048575 ||
      range.s.c < 0 || range.e.c < range.s.c || range.e.c > 16383
    ) {
      throw new Error('Excel sheet range is invalid: ' + String(sheetName));
    }
    if (range.e.c - range.s.c + 1 > 512) {
      throw new Error('Excel sheet exceeds the safe 512-column preview limit: ' + String(sheetName));
    }

    const previewRange = {
      s: range.s,
      e: { ...range.e, r: Math.min(range.e.r, range.s.r + 99) },
    };
    const rows = XLSX.utils.sheet_to_json(worksheet, {
      header: 1,
      raw: false,
      defval: '',
      range: previewRange,
    });
    const preview = rows.map((row) => row.map((cell) => String(cell)).join('  |  ')).join('\n');
    return { sheetName, preview, rowCount: range.e.r - range.s.r + 1 };
  });
}
