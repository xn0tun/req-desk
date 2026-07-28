import { rfqStatusLabels } from "../../lib/labels";
import type { RFQStatus } from "../../lib/types";

type StatusBadgeProps = {
  status: RFQStatus;
};

export function StatusBadge({ status }: StatusBadgeProps) {
  return (
    <span className={`status-badge status-${status}`}>
      <span className="status-dot" aria-hidden="true" />
      {rfqStatusLabels[status]}
    </span>
  );
}
