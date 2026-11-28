import type { ReactNode } from "react";

export const metadata = {
  title: "Fake Athlete — Local Viewer",
  description: "Private local viewer stub for Fake Athlete Shared State.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
