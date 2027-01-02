import { AARON_REFUND_COLUMNS } from "@/lib/airtable/refunds";
import { AARON_BASE_ID, AARON_TABLE_IDS } from "@/lib/airtable/tables-aaron";
import { refundRoute } from "@/lib/refund-route";

export const dynamic = "force-dynamic";

export const { GET, POST } = refundRoute({ baseId: AARON_BASE_ID, tableId: AARON_TABLE_IDS.refunds!, columns: AARON_REFUND_COLUMNS });
