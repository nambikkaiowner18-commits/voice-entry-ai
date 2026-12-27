export function parseCsvRows(input) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const source = String(input ?? '').replace(/^\uFEFF/, '');

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === '"') {
      if (quoted && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === ',' && !quoted) {
      row.push(cell);
      cell = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && source[index + 1] === '\n') index += 1;
      row.push(cell);
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += character;
    }
  }

  if (quoted) {
    throw new Error('CSV contains an unclosed quoted field.');
  }

  row.push(cell);
  if (row.some((value) => value.length > 0)) rows.push(row);
  return rows;
}

function decodeXmlEntities(value) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
}

export function parseDocxText(arrayBuffer, unzipSync, strFromU8) {
  const files = unzipSync(new Uint8Array(arrayBuffer));
  const documentXml = files['word/document.xml'];
  if (!documentXml) throw new Error('DOCX document content was not found.');
  const xml = strFromU8(documentXml);
  const paragraphs = xml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
  return paragraphs.map((paragraph) => {
    const pieces = paragraph.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [];
    return pieces.map((piece) => decodeXmlEntities(piece.replace(/^<w:t(?:\s[^>]*)?>/, '').replace(/<\/w:t>$/, ''))).join('');
  }).filter(Boolean).join('\n\n');
}

export function parseExcelBase64(base64, XLSX) {
  const workbook = XLSX.read(base64, { type: 'base64' });
  return workbook.SheetNames.map((sheetName) => {
    const worksheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, raw: false, defval: '' });
    const preview = rows.slice(0, 100).map((row) => row.map((cell) => String(cell)).join('  |  ')).join('\n');
    return { sheetName, preview, rowCount: rows.length };
  });
}
