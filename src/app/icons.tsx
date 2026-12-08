// Line icons, drawn on a 24 px grid with a 1.8 px stroke.

const paths: Record<string, string> = {
  today: 'M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5zM4 9h16M8 2.5v3M16 2.5v3M8 13h3',
  topics: 'M12 4v6M12 10l-6 5M12 10l6 5M4 15h4v5H4zM16 15h4v5h-4zM10 2h4v4h-4z',
  search: 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5 20 20',
  notebooks: 'M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 3v18M11 8h4',
  library: 'M4 4h3v16H4zM9 6h3v14H9zM14.5 5.2l2.9-.8 3.6 15-2.9.8z',
  films: 'M4 5h16v14H4zM4 9h16M8 5l-1 4M13 5l-1 4M18 5l-1 4',
  boards: 'M3 5h18v12H3zM8 21l4-4 4 4M7 9h4M7 12h7',
  collections: 'M4 5h16v4H4zM4 11h16v4H4zM4 17h10',
  settings:
    'M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3.6 15H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 9.7 4.6V4a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z',
  recipes: 'M3 11h18a9 9 0 0 1-18 0zM8 8c0-2 2-2 2-4M13 8c0-2 2-2 2-4',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  pen: 'M4 20l4.5-1L19 8.5 15.5 5 5 15.5zM13.5 7l3.5 3.5',
  contents: 'M5 6h14M5 12h14M5 18h9',
  map: 'M4 6.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0zM15 5.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0zM9.5 17.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0zM9 6.3l6-.6M7.6 8.8l3.6 6.6M16.5 7.9l-3.6 7.4',
  back: 'M15 5l-7 7 7 7',
  camera: 'M4 8h3.5l1.5-2h6l1.5 2H20v11H4zM9 13a3 3 0 1 0 6 0a3 3 0 1 0-6 0z',
  barcode: 'M4 6v12M7 6v12M10 6v12M13.5 6v12M16 6v12M20 6v12',
};

export type IconName = keyof typeof paths;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width={1.8} stroke-linecap="round" stroke-linejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
