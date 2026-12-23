/** The mark drawing itself, then filling in. For full-page waits. */
export function IFlowLoader() {
  return (
    <div role="status" aria-label="Loading" className="flex-1 w-full min-h-[75vh] flex items-center justify-center">
      <svg width="46" height="96" viewBox="0 0 178 370" className="overflow-visible text-primary" fill="none" aria-hidden="true">
        <path
          className="iflow-loader"
          pathLength={1}
          d="M 28 6 H 150 Q 172 6 172 28 V 76 Q 172 88 162 94 L 112 120 Q 95 128 86 138 Q 80 145 86 152 Q 95 162 112 170 L 162 196 Q 172 202 172 214 V 342 Q 172 364 150 364 H 28 Q 6 364 6 342 V 292 Q 6 280 16 274 L 66 248 Q 84 239 93 229 Q 99 222 93 214 Q 84 205 66 196 L 16 170 Q 6 164 6 152 V 28 Q 6 6 28 6 Z"
          stroke="currentColor"
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
