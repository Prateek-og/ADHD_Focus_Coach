/**
 * Line icons from the v2 design (docs/design/v2). 24 x 24, drawn with a stroke.
 * Icons are decoration: the text next to them (or an aria-label on the
 * button) says what they mean, so they are always aria-hidden.
 */
const PATHS = {
  today: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M8 3v4M16 3v4M3 10h18" /></>,
  focus: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r=".6" /></>,
  me: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7.5 8-7.5s8 3.1 8 7.5" /></>,
  market: <path d="M5 8h14l-1.2 12.2a1 1 0 01-1 .8H7.2a1 1 0 01-1-.8zM9 8V6a3 3 0 016 0v2" />,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2.5" /><path d="M8 11V8a4 4 0 018 0v3" /></>,
  play: <path d="M7 4l13 8-13 8z" />,
  list: <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  star: <path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8z" />,
  flame: <path d="M12 3c1.2 3.2 5 5.4 5 10a5 5 0 01-10 0c0-2.3 1.1-3.8 2.4-4.8.1 1.9 1 3 2.1 3.3-.4-3 .1-5.7-.5-8.5z" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  stuck: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 015 .5c0 2-2.5 2-2.5 4M12 17h.01" /></>,
  break: <path d="M4 8h13v5a6 6 0 01-6 6h-1a6 6 0 01-6-6zM17 10h1.5a2.5 2.5 0 010 5H17M8 3v2M12 3v2" />,
  back: <path d="M15 5l-7 7 7 7" />,
  backspace: <path d="M9 5h11v14H9l-6-7zM12 9l5 6M17 9l-5 6" />,
  home: <path d="M4 11l8-7 8 7v9a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1z" />,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></>,
  shield: <><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /><path d="M9 12l2 2 4-4" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  sound: <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11" />,
  soundOff: <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16 9.5l5 5M21 9.5l-5 5" />,
  bell: <path d="M18 8a6 6 0 10-12 0c0 7-3 8-3 8h18s-3-1-3-8M13.7 21a2 2 0 01-3.4 0" />,
  edit: <path d="M4 20h4L19 9a2.8 2.8 0 00-4-4L4 16z" />,
  trash: <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />,
  // Accessories (Market, closet)
  cap: <path d="M3 15a9 9 0 0118 0zM21 15h2M12 6V4" />,
  scarf: <path d="M5 7c4 3 10 3 14 0v4c-4 3-10 3-14 0zM14 12l1 9h-3l-1-8" />,
  glasses: <><circle cx="7" cy="14" r="3.5" /><circle cx="17" cy="14" r="3.5" /><path d="M10.5 14h3M3.5 14L5 8M20.5 14L19 8" /></>,
  bow: <path d="M12 12L4 7v10zM12 12l8-5v10zM12 10.5v3" />,
  // Task tiles (the backend has no task category, so tiles rotate through these)
  desk: <path d="M3 10h18M5 10v10M19 10v10M13 14h6M8 10V5h5v5" />,
  book: <path d="M4 5h6a2 2 0 012 2v12a2 2 0 00-2-2H4zM20 5h-6a2 2 0 00-2 2v12a2 2 0 012-2h6z" />,
  sheet: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h3M9.5 6.5v3M13 8h3M8 15l3 3M11 15l-3 3M13 16.5h3" /></>,
  bag: <path d="M6 8a6 6 0 0112 0v11a2 2 0 01-2 2H8a2 2 0 01-2-2zM9 4.5V3h6v1.5M9 13h6" />,
  // Feedback faces (Done)
  faceEasy: <><circle cx="12" cy="12" r="10" /><path d="M9 9.5h.01M15 9.5h.01" /><path d="M8 14q4 4 8 0" /></>,
  faceOkay: <><circle cx="12" cy="12" r="10" /><path d="M9 9.5h.01M15 9.5h.01" /><path d="M8.5 14.5q3.5 2.5 7 0" /></>,
  // As in the design (Done): "Hard" frowns, "Very hard" has a flat mouth.
  faceHard: <><circle cx="12" cy="12" r="10" /><path d="M9 9.5h.01M15 9.5h.01" /><path d="M8 16.5q4-3.5 8 0" /></>,
  faceVeryHard: <><circle cx="12" cy="12" r="10" /><path d="M9 9.5h.01M15 9.5h.01" /><path d="M8 15.5h8" /></>,
};

// Star and flame are filled in the design (gold fill, darker gold line).
const FILLED = { star: '#FFB020', flame: '#FFB020' };

export const ICON_NAMES = Object.keys(PATHS);

export default function Icon({ name, size = 24, color = 'currentColor', strokeWidth = 2.2, fill, className, style }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ?? FILLED[name] ?? 'none'}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
      style={{ flexShrink: 0, ...style }}
    >
      {PATHS[name]}
    </svg>
  );
}
