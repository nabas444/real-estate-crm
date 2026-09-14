import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { api, assetUrl } from '../api.js';
import { Badge } from './ui.jsx';

function isImage(f) {
  const t = f.mime_type || f.type || '';
  if (t.startsWith('image/')) return true;
  const name = f.original_name || f.name || f.url || '';
  return /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(name);
}

function isVideo(f) {
  const t = f.mime_type || f.type || '';
  if (t.startsWith('video/')) return true;
  const name = f.original_name || f.name || f.url || '';
  return /\.(mp4|mov|webm|avi|mkv)$/i.test(name);
}

/**
 * Multi-file uploader.
 * - Immediate mode: pass entityType + entityId → uploads on select, self-manages the list.
 * - Deferred mode: omit entityId, pass onChange(files) → collects File objects for the parent.
 */
export default function FileUploader({
  entityType,
  entityId,
  category = 'document',
  accept,
  label = 'Drop files here or click to browse',
  hint = 'Images, PDF, Office docs & video · up to 20 files',
  onChange,
  onUploaded,
}) {
  const [dragging, setDragging] = useState(false);
  const [items, setItems] = useState([]); // server files (immediate) OR {file, preview} (deferred)
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const immediate = Boolean(entityId);

  const loadExisting = useCallback(async () => {
    if (!immediate) return;
    const files = await api.get(`/files?entity_type=${entityType}&entity_id=${entityId}&category=${category}`);
    setItems(files);
  }, [immediate, entityType, entityId, category]);

  useEffect(() => {
    loadExisting();
  }, [loadExisting]);

  const handleFiles = useCallback(
    async (fileList) => {
      const files = Array.from(fileList);
      if (!files.length) return;

      if (immediate) {
        setBusy(true);
        try {
          const fd = new FormData();
          files.forEach((f) => fd.append('files', f));
          fd.append('entity_type', entityType);
          fd.append('entity_id', String(entityId));
          fd.append('category', category);
          await api.upload('/files', fd);
          await loadExisting();
          onUploaded?.();
        } finally {
          setBusy(false);
        }
      } else {
        const mapped = files.map((f) => ({ file: f, preview: URL.createObjectURL(f), name: f.name, type: f.type }));
        setItems((prev) => {
          const next = [...prev, ...mapped];
          onChange?.(next.map((x) => x.file));
          return next;
        });
      }
    },
    [immediate, entityType, entityId, category, loadExisting, onChange, onUploaded]
  );

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  const removeItem = async (item, idx) => {
    if (immediate) {
      await api.del(`/files/${item.id}`);
      setItems((prev) => prev.filter((x) => x.id !== item.id));
      onUploaded?.();
    } else {
      setItems((prev) => {
        const next = prev.filter((_, i) => i !== idx);
        onChange?.(next.map((x) => x.file));
        return next;
      });
    }
  };

  return (
    <div>
      <div
        className={`uploader ${dragging ? 'drag' : ''}`}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <Icon name="upload" size={30} />
        <div className="u-title">{busy ? 'Uploading…' : label}</div>
        <div className="u-sub">{hint}</div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={accept}
          hidden
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {items.length > 0 && (
        <div className="file-list">
          {items.map((item, idx) => {
            const img = isImage(item);
            const vid = isVideo(item);
            const src = immediate ? assetUrl(item.url) : item.preview;
            const name = item.original_name || item.name;
            return (
              <div className="file-item" key={item.id || idx}>
                <button className="rm" onClick={() => removeItem(item, idx)} title="Remove" type="button">
                  ×
                </button>
                {immediate && item.category && (
                  <span className="badge-cat">
                    <Badge status={item.category}>{item.category}</Badge>
                  </span>
                )}
                <div
                  className="thumb"
                  style={img ? { backgroundImage: `url(${src})` } : undefined}
                >
                  {!img && <Icon name={vid ? 'play' : 'file'} size={28} />}
                </div>
                <div className="fname" title={name}>
                  {name}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
