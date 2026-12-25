export function WorkspaceSkeleton({ label }: { label: string }) {
  return (
    <div className="sesen-skeleton" role="status" aria-busy="true" aria-label={label}>
      <div className="sesen-skeleton-row sesen-skeleton-lg" />
      <div className="sesen-skeleton-grid">
        <div className="sesen-skeleton-card" />
        <div className="sesen-skeleton-card" />
        <div className="sesen-skeleton-card" />
      </div>
      <div className="sesen-skeleton-row sesen-skeleton-md" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
