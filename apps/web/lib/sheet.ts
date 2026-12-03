// Bounds for the overview sheet's width, shared by the resize handle in the browser and the script the server
// writes into the page. app/desktop.css clamps to the same numbers.
export const sheetWidth = { min: 420, max: 880, base: 576, room: 320, key: 'sheet-width' };
// Runs before first paint, so a reload opens the sheet at the saved width instead of jumping to it.
export const sheetWidthScript = `try{var w=+localStorage.getItem('${sheetWidth.key}');if(w>=${sheetWidth.min}&&w<=${sheetWidth.max})document.documentElement.style.setProperty('--sheet-width',w+'px')}catch(e){}`;
