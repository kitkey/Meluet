// Icons share a 24-unit printing grid.
const paths = {
  language:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M3 12h18 M12 3c-5 5-5 13 0 18 M12 3c5 5 5 13 0 18',
  bridge:'M7 17l-2-2a4 4 0 0 1 0-6l4-4a4 4 0 0 1 6 0l1 1 M8 18l1 1a4 4 0 0 0 6 0l4-4a4 4 0 0 0 0-6l-2-2 M8 14l6-6 M10 16l6-6',
  templates:'M3 3h7v10H3z M14 3h7v6h-7z M3 17h7v4H3z M14 13h7v8h-7z',
  sketch:'M3 21l5-1 13-13-4-4-13 13z M14 6l4 4 M4 16l4 4 M13 21h8',
  comment:'M4 4h16v13H9l-5 4z M12 7v7 M8.5 10.5h7',
  photo:'M3 4h18v16H3z M3 16l5-5 5 5 3-3 5 5 M15 8a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0',
  ideas:'M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9H9z M10 21h4 M12 17v-6l-2-2 M12 11l2-2',
  ellipsis:'M5 12h.2 M12 12h.2 M19 12h.2',

  select:'M5 3l15 10-7 1-3 7z',pan:'M7 12V6a1.7 1.7 0 0 1 3.4 0v5-7a1.7 1.7 0 0 1 3.4 0v7-5.3a1.7 1.7 0 0 1 3.4 0V12 9a1.7 1.7 0 0 1 3.4 0v5c0 5-3 8-7 8-3 0-5-1-7-4l-3.5-5a1.8 1.8 0 0 1 2.5-2.5L7 12Z',
  sticky:'M4 4h16v11l-5 5H4z M14.5 20v-5.5H20', text:'M4 7V4h16v3 M12 4v16 M8 20h8',connect:'M4 19h4a4 4 0 0 0 4-4V9a4 4 0 0 1 4-4h5 M17 1l4 4-4 4 M3 17a2 2 0 1 0 .1 0',
  matrix:'M3 3h18v18H3z M12 3v18 M3 12h18 M6.5 7.5h2 M15.5 16.5h2', table:'M3 4h18v16H3z M3 9h18 M3 14.5h18 M9.5 9v11',
  undo:'M9 5 3 11l6 6 M3 11h11a6 6 0 0 1 6 6v2',down:'m6 9 6 6 6-6',
  vote:'M5 12H3v8h18v-8h-2 M7 15h10 M7 11 4 8l7-7 7 7-5 5 M9 7l2 2 3-3',
  timer:'M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M12 10v4l2 1 M10 2h4 M12 2v3 M18 7l2-2',
  new:'M4 3h16v18H4z M12 8v8 M8 12h8',edit:'m4 15 12-12 5 5-12 12-6 1z M13 6l5 5',
  import:'M12 3v12 M6 9l6 6 6-6 M4 15v5h16v-5',export:'M12 15V3 M6 9l6-6 6 6 M4 15v5h16v-5',
  invite:'M10 12a4 4 0 1 0 0-8 4 4 0 1 0 0 8 M3 20v-1a7 5 0 0 1 13-2 M19 8v6 M16 11h6',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 5 2c-2 2-2 1-2 3 M12 17v.2',
  plus:'M5 12h14 M12 5v14',minus:'M5 12h14',fit:'M9 4H4v5 M15 4h5v5 M20 15v5h-5 M4 15v5h5 M9 9h6v6H9z',
  trash:'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',close:'M6 6l12 12 M6 18 18 6',
  copy:'M8 8h12v13H8z M15 5V3H4v13h1',check:'M4 12l5 5L20 6',
  save:'M6 18a5 5 0 0 1-1-9.8A7 7 0 0 1 18 9a4.5 4.5 0 1 1 0 9 M9 15l3 3 5-6',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0 M16 16l5 5',
};
export function icon(name){
  if(!paths[name]) return '';
  return '<svg class="ico ico-'+name+'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
}
export function drawIcons(root=document){
  root.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)));
}
