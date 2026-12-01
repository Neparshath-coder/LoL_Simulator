export function Loading({ what = 'game data' }: { what?: string }) {
  return <div className="status" role="status">Loading {what}...</div>;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="status error" role="alert">
      <p>Could not load data: {message}</p>
      <button onClick={onRetry}>Retry</button>
    </div>
  );
}
