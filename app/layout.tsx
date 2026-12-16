import type { Metadata, Viewport } from "next"
import { Geist, Geist_Mono } from "next/font/google"

import "./globals.css"
import { ThemeProvider } from "@/components/theme-provider"
import { AuthProvider } from "@/components/auth/AuthProvider"
import { ValerieTelemetryProvider } from "@/components/telemetry/ValerieTelemetryProvider"
import { getCurrentUserContext } from "@/app/actions/auth"
import { cn } from "@/lib/utils"
import { siteConfig } from "@/config/site"

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" })

const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

export const viewport: Viewport = {
  themeColor: "#020617",
}

export const metadata: Metadata = {
  title: {
    default: siteConfig.title,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  keywords: [
    "The Votary",
    "Civic Consensus Engine",
    "Anti-Sybil",
    "Deliberative Truth",
    "Bivariate Consensus",
    "SunShade Systems",
    "Project Valerie",
  ],
  authors: [
    {
      name: "SunShade Systems",
      url: "https://sunshade.me",
    },
  ],
  creator: "SunShade Systems",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: siteConfig.url,
    title: siteConfig.title,
    description: siteConfig.description,
    siteName: siteConfig.name,
    images: [
      {
        url: siteConfig.ogImage,
        width: 1200,
        height: 630,
        alt: siteConfig.title,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: siteConfig.title,
    description: siteConfig.description,
    images: [siteConfig.ogImage],
    creator: "@sunshadesystems",
  },
  icons: {
    icon: "/favicon.ico",
  },
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  let userContext = undefined
  try {
    userContext = await getCurrentUserContext()
  } catch {}

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("antialiased", fontMono.variable, "font-sans", geist.variable)}
    >
      <body>
        <ThemeProvider>
          <AuthProvider initialUserContext={userContext}>
            <ValerieTelemetryProvider>{children}</ValerieTelemetryProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
