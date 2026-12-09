import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../i18n/provider.jsx';
import { elementAt, normalizeShape } from './board-model.js';
export function BoardCanvas({
  document,
  onOperation,
  onUndo,
  canUndo = true,
  disabled = false,
}) {
  const { translate } = useLocale();
  const [tool, setTool] = useState('pen');
  const [color, setColor] = useState('#153e63');
  const [text, setText] = useState('');
  const [draft, setDraft] = useState(null);
  const drawing = useRef(null);
  const svg = useRef(null);
  useEffect(() => {
    if (disabled) {
      drawing.current = null;
      setDraft(null);
    }
  }, [disabled]);
  function point(event) {
    const box = svg.current.getBoundingClientRect();
    return {
      x: Math.max(
        0,
        Math.min(1000, ((event.clientX - box.left) * 1000) / box.width),
      ),
      y: Math.max(
        0,
        Math.min(650, ((event.clientY - box.top) * 650) / box.height),
      ),
    };
  }
  function down(event) {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    const start = point(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (tool === 'eraser') {
      const hit = elementAt(document.elements, start);
      if (hit) onOperation({ type: 'remove', elementId: hit.id });
      return;
    }
    const element = {
      id: crypto.randomUUID(),
      kind: tool,
      x: start.x,
      y: start.y,
      width: 1,
      height: 1,
      color,
      strokeWidth: 3,
      ...(tool === 'pen' ? { points: [start] } : {}),
      ...(tool === 'text'
        ? {
            text,
            width: Math.min(10000, Math.max(40, text.length * 16)),
            height: 30,
          }
        : {}),
    };
    if (tool === 'text') {
      if (text.trim()) onOperation({ type: 'put', element });
      return;
    }
    drawing.current = { element, start };
    setDraft(element);
  }
  function move(event) {
    if (
      !drawing.current ||
      disabled ||
      drawing.current.element.points?.length >= 10000
    )
      return;
    const { element, start } = drawing.current;
    const end = point(event);
    const updated =
      tool === 'pen'
        ? { ...element, points: [...element.points, end] }
        : normalizeShape(element, start, end);
    drawing.current = { element: updated, start };
    setDraft(updated);
  }
  function end() {
    if (!drawing.current) return;
    const element = drawing.current.element;
    drawing.current = null;
    setDraft(null);
    if (!disabled) onOperation({ type: 'put', element });
  }
  function addTextWithKeyboard() {
    if (disabled || !text.trim()) return;
    const offset = (document.elements.length % 8) * 36;
    onOperation({
      type: 'put',
      element: {
        id: crypto.randomUUID(), kind: 'text', x: 40 + offset, y: 40 + offset,
        width: Math.min(920 - offset, Math.max(40, text.length * 16)), height: 30,
        color, strokeWidth: 3, text,
      },
    });
  }
  async function exportImage() {
    const node = svg.current.cloneNode(true);
    node.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    node.setAttribute('width', '1000');
    node.setAttribute('height', '650');
    const url = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(node)], {
        type: 'image/svg+xml',
      }),
    );
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = globalThis.document.createElement('canvas');
      canvas.width = 1000;
      canvas.height = 650;
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, 1000, 650);
      context.drawImage(img, 0, 0);
      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, 'image/png'),
      );
      if (!blob) return;
      const target = URL.createObjectURL(blob);
      const link = globalThis.document.createElement('a');
      link.href = target;
      link.download = 'whiteboard-' + document.id + '.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(target), 1000);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return (
    <div className="board-workspace">
      <div
        role="toolbar"
        aria-label={translate('boardTools')}
        className="board-toolbar"
      >
        {['pen', 'text', 'rectangle', 'ellipse', 'eraser'].map((value) => (
          <button
            type="button"
            key={value}
            aria-pressed={tool === value}
            disabled={disabled}
            onClick={() => setTool(value)}
          >
            {translate('boardTool_' + value)}
          </button>
        ))}
        <label>
          {translate('boardColor')}
          <input
            type="color"
            value={color}
            disabled={disabled}
            onChange={(e) => setColor(e.target.value)}
          />
        </label>
        <button type="button" disabled={disabled || !canUndo} onClick={onUndo}>
          {translate('boardUndo')}
        </button>
        <button type="button" onClick={() => void exportImage()}>
          {translate('boardExport')}
        </button>
      </div>
      {tool === 'text' && (
        <div className="board-text-entry">
          <label className="field">
            {translate('boardText')}
            <input
              maxLength={4000}
              dir="auto"
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={disabled}
            />
            <small>{translate('boardTextHint')}</small>
          </label>
          <button type="button" disabled={disabled || !text.trim()} onClick={addTextWithKeyboard}>
            {translate('boardAddText')}
          </button>
        </div>
      )}
      <svg
        ref={svg}
        viewBox="0 0 1000 650"
        role="img"
        aria-label={translate('boardDrawingArea')}
        className={'board-canvas' + (disabled ? ' board-readonly' : '')}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={() => {
          drawing.current = null;
          setDraft(null);
        }}
      >
        <rect width="1000" height="650" fill="white" />
        {[...document.elements, ...(draft && !disabled ? [draft] : [])].map(
          (element) => (
            <BoardElement key={element.id} element={element} />
          ),
        )}
      </svg>
      <p className="board-accessible-note">
        {translate(disabled ? 'boardViewerHint' : 'boardCanvasHint')}
      </p>
      <details>
        <summary>{translate('boardContents')}</summary>
        <ul>
          {document.elements.map((element) => (
            <li key={element.id}>
              {translate('boardTool_' + element.kind)}{' '}
              {element.text && <bdi>{element.text}</bdi>}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
function BoardElement({ element: e }) {
  const props = {
    'data-board-element': e.id,
    stroke: e.color,
    strokeWidth: e.strokeWidth,
    fill: 'none',
  };
  if (e.kind === 'pen')
    return (
      <polyline
        {...props}
        points={e.points.map((p) => p.x + ',' + p.y).join(' ')}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  if (e.kind === 'text')
    return (
      <text
        data-board-element={e.id}
        x={e.x}
        y={e.y + 24}
        fill={e.color}
        fontSize="24"
        direction="auto"
        unicodeBidi="plaintext"
      >
        {e.text}
      </text>
    );
  if (e.kind === 'ellipse')
    return (
      <ellipse
        {...props}
        cx={e.x + e.width / 2}
        cy={e.y + e.height / 2}
        rx={e.width / 2}
        ry={e.height / 2}
      />
    );
  return <rect {...props} x={e.x} y={e.y} width={e.width} height={e.height} />;
}
