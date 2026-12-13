import { Baloo_2, Mukta } from "next/font/google";
import LanguageSync from "@/i18n/LanguageSync";
import LocalizedClerkProvider from "@/i18n/LocalizedClerkProvider";
import en from "@/i18n/locales/en.mjs";
import ServiceWorker from "@/components/app/ServiceWorker";
import { THEME } from "./manifest";
import "./globals.css";

// Free Google Fonts (SIL Open Font License) with Latin AND Devanagari glyphs,
// so English and Hindi text use the same typefaces.
const baloo = Baloo_2({
  variable: "--font-baloo",
  subsets: ["latin", "devanagari"],
  weight: ["500", "600", "700", "800"],
});

const mukta = Mukta({
  variable: "--font-mukta",
  subsets: ["latin", "devanagari"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata = {
  title: en["app.metaTitle"],
  description: en["app.metaDescription"],
  applicationName: en["app.name"],
  // iPhone and iPad: "Add to Home Screen" opens it as an app (needed there for web push).
  appleWebApp: { capable: true, title: en["app.name"], statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

// viewport-fit=cover: the phone bars pad themselves with the iPhone safe areas (globals.css).
export const viewport = { themeColor: THEME, viewportFit: 'cover' };

export default function RootLayout({ children }) {
  // Font variables sit on <html> so the :root tokens in globals.css can use them.
  return (
    <html lang="en" className={`${baloo.variable} ${mukta.variable}`} suppressHydrationWarning>
      <body>
        <LocalizedClerkProvider>
          <LanguageSync />
          <ServiceWorker />
          {children}
        </LocalizedClerkProvider>
      </body>
    </html>
  );
}
