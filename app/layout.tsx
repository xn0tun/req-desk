import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AppShell } from "../components/app-shell/app-shell";
import { DemoProvider } from "../lib/demo-state";
import "./globals.css";

export const metadata: Metadata = {
  title: "RFQ Desk",
  description: "Локальное микро-демо рабочего процесса обработки RFQ.",
};

type RootLayoutProps = Readonly<{
  children: ReactNode;
}>;

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="ru">
      <body>
        <DemoProvider>
          <AppShell>{children}</AppShell>
        </DemoProvider>
      </body>
    </html>
  );
}
