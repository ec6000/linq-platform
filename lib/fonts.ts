import { Expletus_Sans, Inter } from "next/font/google"

/**
 * Brand face. Used only for the LiNQ wordmark (components/brand/Logo.tsx);
 * every heading and all other text run on the UI face.
 */
export const expletus = Expletus_Sans({
  subsets: ["latin"],
  weight: "700",
  display: "swap",
  variable: "--font-display",
})

/**
 * UI face. Variable weight, optical sizing, tabular figures for prices.
 */
export const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-ui",
})

export const fontVariables = `${inter.variable} ${expletus.variable}`
