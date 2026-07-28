"use client";

type ErrorPageProps = Readonly<{
  reset: () => void;
}>;

export default function ErrorPage({ reset }: ErrorPageProps) {
  return (
    <div className="route-state route-state-error" role="alert">
      <span className="route-state-error-mark" aria-hidden="true">
        !
      </span>
      <div>
        <strong>Не удалось открыть рабочий экран</strong>
        <p>Повторите загрузку. Данные демо не будут изменены.</p>
        <button type="button" onClick={reset}>
          Повторить
        </button>
      </div>
    </div>
  );
}
