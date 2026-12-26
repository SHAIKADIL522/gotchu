export default function Skeleton({ rows = 3, height = 44 }) {
  return (
    <div role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton" style={{ height }} />
      ))}
    </div>
  );
}
export function ErrorState({ message, onRetry }) {
  return (
    <p className="error" role="alert">
      {message}{" "}
      <button type="button" onClick={onRetry}>
        Retry
      </button>
    </p>
  );
}
