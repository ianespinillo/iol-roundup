import type { TransactionStatus } from "@iol-roundup/shared";
import { Badge } from "@/components/ui/badge";
import { TRANSACTION_STATUS_LABELS } from "@/lib/labels";

export function StatusBadge({ status }: { status: TransactionStatus }) {
  const variant =
    status === "SETTLED"
      ? "default"
      : status === "DECLINED" || status === "FAILED" || status === "INVESTMENT_CANCELLED"
        ? "destructive"
        : "secondary";
  return <Badge variant={variant}>{TRANSACTION_STATUS_LABELS[status]}</Badge>;
}
