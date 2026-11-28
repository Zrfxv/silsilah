export default function Loading() {
  return (
    <div className="container" role="status" aria-live="polite">
      <span className="sr-only">Memuat...</span>
      <span className="skeleton" style={{ height: "2rem", width: "12rem", marginBottom: "1.25rem" }} />
      <div className="stack">
        <span className="skeleton" style={{ height: "5rem" }} />
        <span className="skeleton" style={{ height: "5rem" }} />
        <span className="skeleton" style={{ height: "5rem" }} />
      </div>
    </div>
  );
}
