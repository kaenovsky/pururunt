import type { Metadata } from "next";
import { Montserrat, Marck_Script } from "next/font/google";
import "./globals.css";
import { Analytics } from "@vercel/analytics/next"
import { SITE_URL, SITE_TITLE, SITE_DESCRIPTION, baseOpenGraph } from "@/lib/site";

const montserrat = Montserrat({ 
  subsets: ["latin"],
  weight: ["300", "400", "500", "700", "900"],
  variable: "--font-montserrat",
});

const logoFont = Marck_Script({ 
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-logo",
})

export const metadata: Metadata = {
  
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  metadataBase: new URL(SITE_URL),
  // No canonical / og:url here: every page inherits the layout's metadata, and a
  // site-wide canonical pointing at the home made social previews of /film/[id]
  // and /screening/[id] show the home card. Each page sets its own.

  icons: {
    icon: "data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>💡</text></svg>",
  },

  openGraph: {
    ...baseOpenGraph,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    // Fallback card for pages without their own opengraph-image.
    images: [
      {
        url: '/og-image.png',
        width: 1000,
        height: 630,
        alt: 'brand design logo with cinema room in the background',
      },
    ],
  },

  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ['/og-image.png'],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className={`${montserrat.variable} ${logoFont.variable} font-sans bg-background text-foreground antialiased`}>
        {children}
        <Analytics />
      </body>
    </html>
  );
}