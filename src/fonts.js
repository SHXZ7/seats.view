/* load fonts before any canvas text is drawn */
const MALAYALAM = [['ml400', '400'], ['ml700', '700']];

export async function registerFonts() {
  await Promise.all([
    ...MALAYALAM.map(([file, weight]) => {
      const url = `url(${import.meta.env.BASE_URL}fonts/${file}.woff2)`;
      return new FontFace('NotoMal', url, { weight, style: 'normal' }).load()
        .then(f => document.fonts.add(f))
        .catch(e => console.warn('font load failed', file, e));
    }),
    // Sora is declared by the CSS imported in main.js
    document.fonts.load('700 40px "Sora Variable"'),
    document.fonts.load('700 40px "Oswald"'),
    document.fonts.load('500 40px "Sora Variable"')
  ]);
  await document.fonts.ready;
}
