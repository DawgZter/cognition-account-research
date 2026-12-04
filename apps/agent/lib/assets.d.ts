// A file imported as text. eve embeds any relative import that ends in `?raw` as a UTF-8 string, at build
// time and in local development alike (see "Asset imports" in eve's TypeScript API reference). This tells
// the type checker what such an import is.
declare module '*?raw' {
  const text: string;
  export default text;
}
