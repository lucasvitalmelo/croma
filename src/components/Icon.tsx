import type { JSX } from "react";

// Ícones da interface, em traço de 24x24. O nome acessível fica no botão.
const ICONS = {
  link: <path d="M9 7H7a5 5 0 0 0 0 10h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8" />,
  unlink: <path d="M9 7H7a5 5 0 0 0-3 9M9 17H8M15 7h2a5 5 0 0 1 3 9M4 4l16 16" />,
  edit: <path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8 18.8zM14.5 6l3.5 3.5" />,
  done: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  undo: <path d="M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3" />,
  settings: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="3" /><circle cx="8" cy="17" r="3" /></>,
  blackout: <path d="M9 18h6M10 21h4M8.2 14.5A6 6 0 0 1 7 8M10 4.3A6 6 0 0 1 16 13.5M4 3l16 17" />,
  add: <path d="M12 5v14M5 12h14" />,
  line: <><circle cx="5" cy="17" r="2.2" /><circle cx="19" cy="7" r="2.2" /><path d="M7 15.5l10-7" /></>,
  shortcut: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M12 9v6M9 12h6" />,
  all: <><circle cx="7" cy="7" r="2.6" /><circle cx="17" cy="7" r="2.6" /><circle cx="7" cy="17" r="2.6" /><circle cx="17" cy="17" r="2.6" /></>,
  star: <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z" />,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" /></>,
  music: <><circle cx="7" cy="17.5" r="2.8" /><circle cx="17" cy="15.5" r="2.8" /><path d="M9.8 17.5V6l10-2v11.5" /></>,
  people: <><circle cx="9" cy="8" r="3.2" /><path d="M3 19.5a6 6 0 0 1 12 0M15.5 5.2a3.2 3.2 0 0 1 0 5.7M17.5 14.2a6 6 0 0 1 3.5 5.3" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" /></>,
  none: <><circle cx="12" cy="12" r="8" /><path d="M6.5 6.5l11 11" /></>,
  camera: <><path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z" /><circle cx="12" cy="13" r="3.3" /></>,
  clear: <path d="M6 6l12 12M18 6L6 18" />,
  flash: <path d="M13 3L6 13.5h5L10 21l8-11h-5.5z" />,
  smoke: <path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6.3 11 3.6 3.6 0 0 0 7 18z" />,
};

function Icon({ name }: { name: keyof typeof ICONS }): JSX.Element {
  return <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>;
}

export default Icon;
