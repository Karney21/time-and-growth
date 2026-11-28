// icons.js — all inline SVG art (no emoji anywhere in the app)

function svgWrap(inner, size) {
  return '<svg class="ico" viewBox="0 0 24 24" width="' + (size || 13) + '" height="' + (size || 13) +
    '" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    inner + "</svg>";
}

const ICONS = {
  // categories
  school: (s) => svgWrap('<path d="M2 7l10-4 10 4-10 4L2 7z"/><path d="M6 9v6c0 1.5 2.7 3 6 3s6-1.5 6-3V9"/><path d="M22 7v6"/>', s),
  basketball: (s) => svgWrap('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3 3 3 9.8 0 12.8M18.4 5.6c-3 3-3 9.8 0 12.8"/>', s),
  music: (s) => svgWrap('<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>', s),
  coding: (s) => svgWrap('<path d="M8 6l-5 6 5 6M16 6l5 6-5 6M13 4l-2 16"/>', s),
  mandarin: (s) => svgWrap('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M12 7v10M8 10.5h8M8 14h8"/>', s),
  personal: (s) => svgWrap('<path d="M12 20s-7-4.5-9-9c-1.2-2.8.6-6 3.7-6 2 0 3.5 1.2 4.3 2.6h2C13.8 6.2 15.3 5 17.3 5c3.1 0 4.9 3.2 3.7 6-2 4.5-9 9-9 9z"/>', s),
  other: (s) => svgWrap('<path d="M20.6 13.4L11 3.8A2 2 0 0 0 9.6 3H5a2 2 0 0 0-2 2v4.6a2 2 0 0 0 .6 1.4l9.6 9.6a2 2 0 0 0 2.8 0l4.6-4.6a2 2 0 0 0 0-2.8z"/><circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/>', s),
  // nav
  home: (s) => svgWrap('<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>', s),
  tasks: (s) => svgWrap('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 10l2.5 2.5L15.5 8"/><path d="M8 16h8"/>', s),
  calendar: (s) => svgWrap('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>', s),
  routines: (s) => svgWrap('<path d="M4 12a8 8 0 0 1 14-5"/><path d="M18 3v4h-4"/><path d="M20 12a8 8 0 0 1-14 5"/><path d="M6 21v-4h4"/>', s),
  projects: (s) => svgWrap('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>', s),
  focus: (s) => svgWrap('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M9 2h6"/>', s),
  analytics: (s) => svgWrap('<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>', s),
  review: (s) => svgWrap('<path d="M4 4h13l3 3v13H4z"/><path d="M8 9h8M8 13h8M8 17h5"/>', s),
  assistant: (s) => svgWrap('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/><path d="M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16z"/>', s),
  planner: (s) => svgWrap('<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18"/><path d="M8 13h5M8 17h8"/><path d="M16 2l3 3-3 3" transform="translate(0,1) scale(0.55) translate(11,7)"/>', s),
  settings: (s) => svgWrap('<circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/>', s),
  profile: (s) => svgWrap('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4.2-7 8-7s7 2.5 8 7"/>', s),
  // ui
  bell: (s) => svgWrap('<path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6z"/><path d="M10 20a2 2 0 0 0 4 0"/>', s),
  search: (s) => svgWrap('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.5-4.5"/>', s),
  menu: (s) => svgWrap('<path d="M4 6h16M4 12h16M4 18h16"/>', s),
  collapse: (s) => svgWrap('<path d="M15 6l-6 6 6 6"/>', s),
  plus: (s) => svgWrap('<path d="M12 5v14M5 12h14"/>', s),
  clock: (s) => svgWrap('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>', s),
  flag: (s) => svgWrap('<path d="M5 21V4"/><path d="M5 4h13l-2.5 4L18 12H5"/>', s),
  board: (s) => svgWrap('<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="14" rx="1.5"/>', s),
  list: (s) => svgWrap('<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/>', s),
  chart: (s) => svgWrap('<path d="M3 20h18"/><path d="M6 16l4-6 4 3 5-8"/>', s),
  download: (s) => svgWrap('<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 21h16"/>', s),
  upload: (s) => svgWrap('<path d="M12 15V3"/><path d="M7 8l5-5 5 5"/><path d="M4 21h16"/>', s),
  trash: (s) => svgWrap('<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 14h10l1-14"/>', s),
  undo: (s) => svgWrap('<path d="M4 10h9a5 5 0 0 1 0 10h-3"/><path d="M8 6l-4 4 4 4"/>', s),
  play: (s) => svgWrap('<path d="M7 4l13 8-13 8V4z"/>', s),
  pause: (s) => svgWrap('<path d="M8 4v16M16 4v16"/>', s),
  x: (s) => svgWrap('<path d="M5 5l14 14M19 5L5 19"/>', s),
  chevR: (s) => svgWrap('<path d="M9 6l6 6-6 6"/>', s),
  chevL: (s) => svgWrap('<path d="M15 6l-6 6 6 6"/>', s),
  chevU: (s) => svgWrap('<path d="M6 15l6-6 6 6"/>', s),
  chevD: (s) => svgWrap('<path d="M6 9l6 6 6-6"/>', s),
  scroll: (s) => svgWrap('<rect x="9" y="3" width="6" height="18" rx="3"/><path d="M12 7v5"/>', s),
  moon: (s) => svgWrap('<path d="M21 12.8A8.5 8.5 0 1 1 11.2 3 6.6 6.6 0 0 0 21 12.8z"/>', s || 18),
  sun: (s) => svgWrap('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', s || 18),
  check: (s) => svgWrap('<path d="M4 12l5 5L20 7"/>', s || 14),
  spark: (s) => svgWrap('<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z"/>', s),
  leaf: (s) => svgWrap('<path d="M5 19C5 9 11 4 20 4c0 9-5 15-15 15z"/><path d="M5 19c3-5 7-8 11-10"/>', s),
  arrow: (s) => svgWrap('<circle cx="12" cy="12" r="9"/><path d="M8 12h8M13 8l4 4-4 4"/>', s),
  sound: (s) => svgWrap('<path d="M4 9v6h4l5 5V4L8 9H4z"/><path d="M16 9a4 4 0 0 1 0 6"/>', s),
  target: (s) => svgWrap('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>', s),
  grades: (s) => svgWrap('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3h6v3H9z"/><path d="M9 12l2 2 4-4.5"/><path d="M9 17h6"/>', s),
};

// Floating background symbol shapes (stroke-only, drawn via currentColor)
const FLOAT_ICONS = [
  '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18"/>',
  '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><circle cx="12" cy="12" r="3.4"/>',
  '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  '<path d="M12 21V9M12 9C12 4 8 2 4 2c0 5 4 7 8 7zM12 13c0-4 3-6 7-6 0 5-3 6-7 6z"/>',
  '<path d="M12 3v18M5 8c0 5 3 7 7 7s7-2 7-7"/>',
  '<path d="M8 6l-5 6 5 6M16 6l5 6-5 6"/>',
  '<path d="M12 20s-7-4.5-9-9c-1.2-2.8.6-6 3.7-6 2 0 3.5 1.2 4.3 2.6h2C13.8 6.2 15.3 5 17.3 5c3.1 0 4.9 3.2 3.7 6-2 4.5-9 9-9 9z"/>',
  '<path d="M20.6 13.4L11 3.8A2 2 0 0 0 9.6 3H5a2 2 0 0 0-2 2v4.6a2 2 0 0 0 .6 1.4l9.6 9.6a2 2 0 0 0 2.8 0l4.6-4.6a2 2 0 0 0 0-2.8z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
  '<path d="M2 7l10-4 10 4-10 4L2 7z"/><path d="M6 9v6c0 1.5 2.7 3 6 3s6-1.5 6-3V9"/>',
  '<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z"/>',
];
