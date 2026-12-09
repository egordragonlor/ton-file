import { Badge } from "./primitives";

export function PurchaseStatus({ status }: { status: string }) {
  switch (status) {
    case "paid":
      return <Badge tone="success">Paid</Badge>;
    case "pending":
      return <Badge tone="warn">Pending</Badge>;
    case "partial":
      return <Badge tone="warn">Partial</Badge>;
    case "expired":
      return <Badge>Expired</Badge>;
    case "failed":
      return <Badge tone="danger">Needs review</Badge>;
    default:
      return <Badge>{status}</Badge>;
  }
}

export function FileStatus({ status }: { status: string }) {
  switch (status) {
    case "active":
      return <Badge tone="success">On sale</Badge>;
    case "paused":
      return <Badge tone="warn">Paused</Badge>;
    case "uploading":
      return <Badge tone="blue">Uploading</Badge>;
    case "blocked":
      return <Badge tone="danger">Blocked</Badge>;
    default:
      return <Badge>{status}</Badge>;
  }
}
