export default function Loading() {
  return (
    <div
      className="route-state route-state-loading"
      role="status"
      aria-live="polite"
    >
      <span className="route-state-spinner" aria-hidden="true" />
      <div>
        <strong>Загружаем рабочий экран</strong>
        <p>Подготавливаем данные текущей демо-сессии.</p>
      </div>
    </div>
  );
}
