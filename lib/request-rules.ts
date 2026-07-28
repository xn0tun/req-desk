import { missingFieldLabels } from "./labels";
import type {
  MissingField,
  MissingFieldCode,
  ParsingIssue,
  RFQRequest,
} from "./types";

const SOURCE_FIELD_ORDER: readonly MissingFieldCode[] = [
  "company_name",
  "contact_name",
  "contact_email",
  "items",
  "delivery_deadline",
  "delivery_address",
];

function hasCompleteItems(request: RFQRequest): boolean {
  return (
    request.items.length > 0 &&
    request.items.every(
      (item) =>
        item.name !== null &&
        item.quantity !== null &&
        item.quantity > 0 &&
        item.unit !== null,
    )
  );
}

function toMissingFields(codes: readonly MissingFieldCode[]): MissingField[] {
  return codes.map((code) => ({
    code,
    label: missingFieldLabels[code],
  }));
}

export function getMissingFields(request: RFQRequest): MissingField[] {
  if (request.status === "not_rfq") {
    return [];
  }

  const missing = new Set<MissingFieldCode>();

  if (request.companyName === null) {
    missing.add("company_name");
  }
  if (request.contactName === null) {
    missing.add("contact_name");
  }
  if (request.contactEmail === null) {
    missing.add("contact_email");
  }
  if (!hasCompleteItems(request)) {
    missing.add("items");
  }
  if (request.deliveryDeadline === null) {
    missing.add("delivery_deadline");
  }
  if (request.deliveryAddress === null) {
    missing.add("delivery_address");
  }

  return toMissingFields(
    SOURCE_FIELD_ORDER.filter((field) => missing.has(field)),
  );
}

export function getConfirmationMissingFields(
  request: RFQRequest,
): MissingField[] {
  if (request.status === "not_rfq") {
    return [];
  }

  const missing: MissingFieldCode[] = [];

  if (request.companyName === null) {
    missing.push("company_name");
  }
  if (request.contactEmail === null) {
    missing.push("contact_email");
  }
  if (!hasCompleteItems(request)) {
    missing.push("items");
  }
  if (request.managerId === null) {
    missing.push("manager");
  }
  if (request.responseDeadline === null) {
    missing.push("response_deadline");
  }

  return toMissingFields(missing);
}

export function isRequestComplete(request: RFQRequest): boolean {
  return getMissingFields(request).length === 0;
}

export function getBlockingParsingIssues(
  request: RFQRequest,
): ParsingIssue[] {
  return request.issues.filter(
    (issue) => !issue.resolved && issue.kind === "uncertain",
  );
}

export function canConfirmRequest(request: RFQRequest): boolean {
  return (
    request.status !== "not_rfq" &&
    request.status !== "completed" &&
    getConfirmationMissingFields(request).length === 0 &&
    getBlockingParsingIssues(request).length === 0
  );
}

export function hasNextStep(request: RFQRequest): boolean {
  return (
    request.nextFollowUpAt !== null && request.nextFollowUpNote !== null
  );
}
