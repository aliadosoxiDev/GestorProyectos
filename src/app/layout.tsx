import type { Metadata } from "next";
import { Geist_Mono, Newsreader, Plus_Jakarta_Sans } from "next/font/google";
import { ProveedorTema } from "@/components/providers/proveedor-tema";
import { SCRIPT_TEMA } from "@/lib/tema";
import "./globals.css";

// Tipografía del sitio de Aliados Oxi y serif editorial para el acceso.
const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const newsreader = Newsreader({
  variable: "--font-editorial",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: { default: "Gestor de Proyectos", template: "%s | Aliados Oxi" },
  description: "Formulación asistida de proyectos de inversión pública",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
      className={`${jakarta.variable} ${geistMono.variable} ${newsreader.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body className="flex min-h-full flex-col bg-slate-50 text-slate-900 dark:bg-[#0b0f17] dark:text-slate-100">
        <ProveedorTema>{children}</ProveedorTema>
      </body>
    </html>
  );
}
