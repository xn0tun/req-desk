"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";

import { DEMO_NOW } from "../../lib/demo-clock";
import { useDemoState } from "../../lib/demo-state";

type AppShellProps = Readonly<{
  children: ReactNode;
}>;

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { dispatch } = useDemoState();
  const overdueActive = pathname.startsWith("/overdue");
  const analyticsActive =
    pathname.startsWith("/analytics") || pathname.startsWith("/overview");
  const requestsActive = !overdueActive && !analyticsActive;

  function resetDemo() {
    dispatch({ type: "reset" });
    router.push("/requests");
  }

  return (
    <div className="app-frame">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="brand-mark" aria-hidden="true">
            RF
          </span>
          <span className="brand-copy">
            <strong>RFQ Desk</strong>
            <small>Отдел продаж</small>
          </span>
        </div>

        <nav className="sidebar-nav" aria-label="Основная навигация">
          <p className="nav-section-title">Работа</p>
          <Link
            href="/requests"
            className={`nav-item ${requestsActive ? "nav-item-active" : ""}`}
            aria-current={requestsActive ? "page" : undefined}
          >
            <span className="nav-symbol" aria-hidden="true">
              О
            </span>
            <span className="nav-label">Очередь</span>
          </Link>
          <Link
            href="/overdue"
            className={`nav-item ${overdueActive ? "nav-item-active" : ""}`}
            aria-current={overdueActive ? "page" : undefined}
          >
            <span className="nav-symbol" aria-hidden="true">
              П
            </span>
            <span className="nav-label">Просроченные</span>
          </Link>
          <Link
            href="/analytics"
            className={`nav-item ${analyticsActive ? "nav-item-active" : ""}`}
            aria-current={analyticsActive ? "page" : undefined}
          >
            <span className="nav-symbol" aria-hidden="true">
              А
            </span>
            <span className="nav-label">Аналитика</span>
          </Link>
        </nav>

        <div className="sidebar-footer">
          <span className="demo-indicator" aria-hidden="true" />
          <span>
            <strong>Демо-режим</strong>
            <small>Только синтетические данные</small>
          </span>
        </div>
      </aside>

      <div className="shell-main">
        <header className="topbar">
          <div className="topbar-context">
            <span className="topbar-kicker">Общая почта</span>
            <span className="topbar-separator" aria-hidden="true">
              /
            </span>
            <strong>
              {overdueActive
                ? "Контроль просрочек"
                : analyticsActive
                  ? "Аналитика RFQ"
                  : "Входящие RFQ"}
            </strong>
          </div>

          <div className="topbar-meta">
            <time dateTime={DEMO_NOW} className="demo-time">
              Срез: 27 июля 2026, 09:00
            </time>
            <button
              type="button"
              className="demo-reset-button"
              onClick={resetDemo}
            >
              Сбросить демо
            </button>
            <span className="operator-avatar" aria-hidden="true">
              ИС
            </span>
            <span className="operator-name">
              <strong>Ирина Соколова</strong>
              <small>Демо-оператор</small>
            </span>
          </div>
        </header>

        <main className="shell-content">{children}</main>
      </div>
    </div>
  );
}
