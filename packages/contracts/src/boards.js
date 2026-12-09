export const boardLimits = Object.freeze({ elements: 2000, points: 10000, text: 4000, width: 1000, height: 650 });
export const boardEvents = Object.freeze({ join: 'board:join', operation: 'board:operation', permission: 'board:permission', state: 'board:state', revoked: 'board:revoked' });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = () => { throw new TypeError('Invalid board document'); };
export function validateBoardDocument(value) {
  if (!value || !uuid.test(value.id) || !Number.isInteger(value.revision) || value.revision < 0 || !Array.isArray(value.elements) || value.elements.length > boardLimits.elements) bad();
  const ids = new Set();
  const coordinate = (n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 10000;
  const elements = value.elements.map((e) => {
    if (!e || !uuid.test(e.id) || ids.has(e.id) || !['pen', 'rectangle', 'ellipse', 'text'].includes(e.kind)
      || !['x', 'y', 'width', 'height'].every((k) => coordinate(e[k])) || e.width < 0 || e.height < 0
      || !/^#[a-f0-9]{6}$/i.test(e.color) || !coordinate(e.strokeWidth) || e.strokeWidth < 1 || e.strokeWidth > 50) bad();
    ids.add(e.id);
    const result = { id: e.id, kind: e.kind, x: e.x, y: e.y, width: e.width, height: e.height, color: e.color, strokeWidth: e.strokeWidth };
    if (e.kind === 'text') {
      if (typeof e.text !== 'string' || e.text.length > boardLimits.text || /[\u0000\uD800-\uDFFF]/u.test(e.text)) bad();
      result.text = e.text;
    }
    if (e.kind === 'pen') {
      if (!Array.isArray(e.points) || !e.points.length || e.points.length > boardLimits.points) bad();
      result.points = e.points.map((p) => { if (!p || !coordinate(p.x) || !coordinate(p.y)) bad(); return { x: p.x, y: p.y }; });
    }
    return result;
  });
  return { id: value.id, revision: value.revision, elements };
}
