/** The rulebook toolbar's line icons, 16px, in the control's colour. */
function icon(paths: React.ReactNode) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {paths}
    </svg>
  );
}

export const CloseIcon = () => icon(<path d="M4 4l8 8M12 4l-8 8" />);
export const DownloadIcon = () => icon(<path d="M8 2.5v8M4.8 7.5L8 10.7l3.2-3.2M3 13.2h10" />);
export const OpenIcon = () => icon(<path d="M9 2.5h4.5V7M13.5 2.5L7.5 8.5M12 10v3H3V4h3" />);
