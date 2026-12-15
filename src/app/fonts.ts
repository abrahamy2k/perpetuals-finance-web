import localFont from "next/font/local";

/** Archivo variable (SIL Open Font License 1.1), self hosted, both axes: wght 100 to 900, wdth 62 to 125. */
export const archivo = localFont({
  src: "../fonts/Archivo-Variable.woff2",
  variable: "--font-archivo",
  weight: "100 900",
  style: "normal",
  display: "swap",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});
