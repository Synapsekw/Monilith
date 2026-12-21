import { AssemblyPieces } from "./monolith-mark";

/** The small Assembly mark with Ask's spark above the centre joint. */
export function AskAiMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true">
      <g transform="translate(0 2)">
        <AssemblyPieces small />
      </g>
      <path d="M8 0L10.5 2.5L8 5L5.5 2.5Z" fill="currentColor" />
    </svg>
  );
}
