import type { Metadata } from "next";
import { ThemeProvider, ThemedToaster } from "@/components/theme-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Kaashify ERP", template: "%s · Kaashify ERP" },
  description: "Unified operations platform for MedTech",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning data-scroll-behavior="smooth">
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('kaashify-theme');var d=t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}})()`,
          }}
        />
      </head>
      <body>
        <ThemeProvider>
          {children}
          <ThemedToaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
