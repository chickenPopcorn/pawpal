/** Icons drawn with the same stroke as the toolbar's own. */
const paths = {
  play: "M7 4.5v15l12-7.5z",
  stop: "M6 6h12v12H6z",
  replay: "M3 4v6h6M3.5 10a9 9 0 1 1 1.8 8",
};

export function Icon({
  name,
  size = 16,
}: {
  name: keyof typeof paths;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
