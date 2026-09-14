import { useState } from 'react';

/**
 * Generic drag-and-drop kanban.
 * columns: [{ key, title, accent, meta }]
 * items:   { [key]: item[] }
 * getId(item) -> id ; renderCard(item) -> node ; onMove(id, toKey)
 */
export default function Kanban({ columns, items, getId, renderCard, onMove, onCardClick }) {
  const [dragId, setDragId] = useState(null);
  const [over, setOver] = useState(null);

  return (
    <div className="kanban">
      {columns.map((col) => {
        const list = items[col.key] || [];
        return (
          <div
            key={col.key}
            className={`kcol ${over === col.key ? 'drop-target' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setOver(col.key); }}
            onDragLeave={() => setOver((o) => (o === col.key ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              if (dragId != null) onMove(dragId, col.key);
              setDragId(null);
            }}
          >
            <div className="kcol-head">
              <span className="ktitle" style={col.accent ? { color: col.accent } : undefined}>
                {col.accent && <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 3, background: col.accent, marginRight: 6 }} />}
                {col.title}
              </span>
              <span className="kcount">{col.meta != null ? col.meta : list.length}</span>
            </div>
            {list.map((item) => (
              <div
                key={getId(item)}
                className={`kcard ${dragId === getId(item) ? 'dragging' : ''}`}
                draggable
                onDragStart={() => setDragId(getId(item))}
                onDragEnd={() => { setDragId(null); setOver(null); }}
                onClick={() => onCardClick?.(item)}
              >
                {renderCard(item)}
              </div>
            ))}
            {list.length === 0 && (
              <div style={{ textAlign: 'center', color: 'var(--muted-2)', fontSize: 12, padding: '14px 0', fontWeight: 700 }}>
                Drop here
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
