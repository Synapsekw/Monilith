/** The Assembly M. Use the wider gaps from the small cut in dense controls. */
export function AssemblyPieces({ small = false }: { small?: boolean }) {
  return small ? (
    <>
      <path d="M1 4L4 2V12L1 14Z" fill="currentColor" />
      <path d="M5 2L7 4V8L5 6Z" fill="currentColor" />
      <path d="M9 4L11 2V6L9 8Z" fill="currentColor" />
      <path d="M12 2L15 4V14L12 12Z" fill="currentColor" />
    </>
  ) : (
    <>
      <path d="M6 27L24 16V73L6 84Z" fill="currentColor" />
      <path d="M30 16L47 27V53L30 42Z" fill="currentColor" />
      <path d="M53 27L70 16V42L53 53Z" fill="currentColor" />
      <path d="M76 16L94 27V84L76 73Z" fill="currentColor" />
    </>
  );
}

/** Decorative. The surrounding link or button supplies the accessible name. */
export function MonolithMark({
  className,
  small = false,
}: {
  className?: string;
  small?: boolean;
}) {
  return (
    <svg
      viewBox={small ? "0 0 16 16" : "0 0 100 100"}
      className={className}
      aria-hidden="true"
    >
      <AssemblyPieces small={small} />
    </svg>
  );
}
