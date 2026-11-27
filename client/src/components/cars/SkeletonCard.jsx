import { Skeleton } from '../ui.jsx';

export default function SkeletonCard({ count = 1 }) {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="car-card" style={{ padding: 0 }}>
          <Skeleton height={180} borderRadius={0} />
          <div style={{ padding: 16 }}>
            <Skeleton height={20} width="75%" style={{ marginBottom: 8 }} />
            <Skeleton height={14} width="50%" style={{ marginBottom: 14 }} />
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <Skeleton height={12} width="25%" />
              <Skeleton height={12} width="25%" />
              <Skeleton height={12} width="25%" />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Skeleton height={24} width="40%" />
              <Skeleton height={32} width="30%" borderRadius={16} />
            </div>
          </div>
        </div>
      ))}
    </>
  );
}
