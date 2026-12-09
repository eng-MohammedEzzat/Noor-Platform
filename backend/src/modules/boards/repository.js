export function boardDto(row) {
  return { id: row.id, revision: row.revision, elements: row.elements, updatedAt: row.updated_at };
}
const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
export function renderBoard(document) {
  const elements = document.elements.map((e) => {
    const style = `stroke="${e.color}" stroke-width="${e.strokeWidth}" fill="none"`;
    if (e.kind === 'pen') return `<polyline points="${e.points.map((p) => p.x + ',' + p.y).join(' ')}" ${style} stroke-linecap="round" stroke-linejoin="round"/>`;
    if (e.kind === 'rectangle') return `<rect x="${e.x}" y="${e.y}" width="${e.width}" height="${e.height}" ${style}/>`;
    if (e.kind === 'ellipse') return `<ellipse cx="${e.x + e.width / 2}" cy="${e.y + e.height / 2}" rx="${e.width / 2}" ry="${e.height / 2}" ${style}/>`;
    return `<text x="${e.x}" y="${e.y + 24}" fill="${e.color}" font-size="24" font-family="sans-serif">${escape(e.text)}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="650" viewBox="0 0 1000 650"><rect width="1000" height="650" fill="white"/>${elements}</svg>`;
}
